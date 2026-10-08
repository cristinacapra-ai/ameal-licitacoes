// F1-T048 / SPEC-1-107 — technical identity + nonce/replay guard for Ethos.
// Credentials are kept in Skip Cloud secrets, never in this file:
//   F1_T048_ETHOS_TOKEN  — rotate/revoke every 90 days
// The contract's timestamp skew and nonce TTL are 300 seconds (CA-1-707).
routerAdd(
  'POST',
  '/backend/v1/petronect/sync',
  (e) => {
    const TOKEN = $secrets.get('F1_T048_ETHOS_TOKEN') || ''
    const info = e.requestInfo()
    const headers = info.headers || {}
    const auth = String(headers['authorization'] || '')
    const tsRaw = String(headers['x-ethos-timestamp'] || '')
    const nonce = String(headers['x-ethos-nonce'] || '')

    if (!TOKEN) {
      $app.logger().error('f1t048_ethos: token not configured')
      return e.json(500, { error: 'server_token_not_configured' })
    }

    // Deny absent/invalid Bearer before reading or mutating any data.
    const presented = auth.replace(/^Bearer\\s+/i, '')
    if (!presented || $security.sha256(presented) !== $security.sha256(TOKEN)) {
      return e.unauthorizedError('credencial ausente ou inválida')
    }

    // Timestamps are Unix seconds; 300-second skew on both sides is the CA-1-707 window.
    const ts = Number(tsRaw)
    const now = Math.floor(Date.now() / 1000)
    if (!tsRaw || !Number.isFinite(ts) || Math.abs(now - ts) > 300) {
      return e.unauthorizedError('timestamp fora da janela')
    }

    // Strict nonce syntax/length and unique storage. Nonce remains reserved for the full 300s TTL.
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
      return e.unauthorizedError('nonce ausente ou inválido')
    }
    let existing
    try {
      existing = $app.findFirstRecordByData('ethos_nonces', 'nonce', nonce)
    } catch (_) {
      existing = null
    }
    if (existing) {
      return e.unauthorizedError('nonce já utilizado')
    }

    try {
      const collection = $app.findCollectionByNameOrId('ethos_nonces')
      const record = new Record(collection)
      record.set('nonce', nonce)
      record.set('expires_at', new Date((now + 300) * 1000).toISOString())
      $app.save(record)
    } catch (err) {
      $app.logger().error('f1t048_ethos: nonce persistence failed', 'error', String(err))
      return e.internalServerError('não foi possível registrar a solicitação')
    }

    // F1-T048 proves identity only; Petronect work remains behind its separate F1-T043 gate.
    return e.json(200, { ok: true, identity: 'ethos_technical', nonce_registered: true })
  },
  $apis.bodyLimit(1048576),
)
