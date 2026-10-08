// F1-T048 / SPEC-1-107 — technical identity + nonce/replay guard for Ethos.
// Secret F1_T048_ETHOS_TOKEN is held in Skip Cloud; rotate it at least every 90 days.
// CA-1-707 documented window/TTL: +/-300 seconds timestamp; nonce TTL 300 seconds.
routerAdd(
  'POST',
  '/backend/v1/petronect/sync',
  (e) => {
    const token = $secrets.get('F1_T048_ETHOS_TOKEN') || ''
    const auth = String(e.request.header.get('Authorization') || '')
    const tsRaw = String(e.request.header.get('X-Ethos-Timestamp') || '')
    const nonce = String(e.request.header.get('X-Ethos-Nonce') || '')
    const presented = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''

    if (!token || !auth || !presented || $security.sha256(presented) !== $security.sha256(token)) {
      // Log only booleans; never log the credential, its hash, or request headers.
      $app
        .logger()
        .warn(
          'f1t048_ethos: credential rejected',
          'token_configured',
          Boolean(token),
          'header_present',
          Boolean(auth),
          'bearer_present',
          Boolean(presented),
        )
      return e.unauthorizedError('credencial ausente ou inválida')
    }

    const timestamp = Number(tsRaw)
    const now = Math.floor(Date.now() / 1000)
    if (!tsRaw || !Number.isFinite(timestamp) || Math.abs(now - timestamp) > 300) {
      return e.unauthorizedError('timestamp fora da janela de 300 segundos')
    }
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
      return e.unauthorizedError('nonce ausente ou inválido')
    }

    const cutoff = new Date((now - 60) * 1000).toISOString().replace('T', ' ')
    const recent = $app.findRecordsByFilter(
      'ethos_nonces',
      'created >= {:cutoff}',
      '-created',
      61,
      0,
      { cutoff },
    )
    if (recent.length >= 60) {
      throw new TooManyRequestsError('limite de 60 requisições por minuto excedido')
    }

    let duplicate
    try {
      duplicate = $app.findFirstRecordByData('ethos_nonces', 'nonce', nonce)
    } catch (_) {
      duplicate = null
    }
    if (duplicate) return e.unauthorizedError('nonce já utilizado')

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

    // F1-T048 proves identity only; no Petronect call or business mutation happens here.
    return e.json(200, { ok: true, identity: 'ethos_technical', nonce_registered: true })
  },
  $apis.bodyLimit(1048576),
)
