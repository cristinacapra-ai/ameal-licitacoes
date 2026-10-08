// F1-T048 / SPEC-1-107 — technical identity + nonce/replay guard for Ethos.
// Credentials are kept in Skip Cloud secrets, never in this file:
//   F1_T048_ETHOS_TOKEN  — rotate/revoke every 90 days
// Contract (CA-1-707): timestamp skew 300s; nonce TTL 300s; body limit 1 MiB; 60 req/min.
routerAdd(
  'POST',
  '/backend/v1/petronect/sync',
  (e) => {
    const TOKEN = $secrets.get('F1_T048_ETHOS_TOKEN') || ''
    const auth = String(e.request.header.get('Authorization') || '')
    const tsRaw = String(e.request.header.get('X-Ethos-Timestamp') || '')
    const nonce = String(e.request.header.get('X-Ethos-Nonce') || '')

    if (!TOKEN) {
      $app.logger().error('f1t048_ethos: token not configured')
      return e.json(500, { error: 'server_token_not_configured' })
    }

    // 1) Bearer — deny absent/invalid BEFORE reading or mutating any data.
    const presented = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
    if (!presented || $security.sha256(presented) !== $security.sha256(TOKEN)) {
      return e.unauthorizedError('credencial ausente ou invalida')
    }

    // 2) Timestamp inside the 300-second window (Unix seconds).
    const ts = Number(tsRaw)
    const now = Math.floor(Date.now() / 1000)
    if (!tsRaw || !Number.isFinite(ts) || Math.abs(now - ts) > 300) {
      return e.unauthorizedError('timestamp fora da janela')
    }

    // 3) Strict nonce syntax/length.
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
      return e.unauthorizedError('nonce ausente ou invalido')
    }

    // 4) Rate limit: count nonces stored in the last 60 seconds (60/min cap).
    //    PocketBase stores autodate with a space separator; the cutoff must match it.
    const cutoff = new Date((now - 60) * 1000).toISOString().replace('T', ' ')
    let recent
    try {
      recent = $app.findRecordsByFilter(
        'ethos_nonces',
        'created >= {:cutoff}',
        '-created',
        200,
        0,
        { cutoff: cutoff },
      )
    } catch (err) {
      $app.logger().error('f1t048_ethos: rate window query failed', 'error', String(err))
      recent = []
    }
    if (recent.length >= 60) {
      throw new TooManyRequestsError('limite de 60 requisicoes por minuto excedido')
    }

    // 5) Replay: nonce reuse denied BEFORE any mutation.
    let existing
    try {
      existing = $app.findFirstRecordByData('ethos_nonces', 'nonce', nonce)
    } catch (_) {
      existing = null
    }
    if (existing) {
      return e.unauthorizedError('nonce ja utilizado')
    }

    try {
      const collection = $app.findCollectionByNameOrId('ethos_nonces')
      const record = new Record(collection)
      record.set('nonce', nonce)
      record.set('expires_at', new Date((now + 300) * 1000).toISOString())
      $app.save(record)
    } catch (err) {
      $app.logger().error('f1t048_ethos: nonce persistence failed', 'error', String(err))
      return e.internalServerError('nao foi possivel registrar a solicitacao')
    }

    // F1-T048 proves identity only; Petronect work remains behind its separate F1-T043 gate.
    return e.json(200, { ok: true, identity: 'ethos_technical', nonce_registered: true })
  },
  $apis.bodyLimit(1048576),
)
