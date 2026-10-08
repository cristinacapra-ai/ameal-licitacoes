// F1-T048 / SPEC-1-107 — technical token for the Ethos service on /backend/v1.
// One route per file; all logic inline (goja VM scoping rules).
// Secrets required (set via Skip Cloud secrets panel):
//   ETHOS_TECH_TOKEN   — the shared technical token (rotate every 90 days)
//   ETHOS_NONCE_TTL_S  — nonce TTL in seconds (default 300)
routerAdd(
  'POST',
  '/backend/v1/petronect/sync',
  (e) => {
    const TOKEN = $secrets.get('ETHOS_TECH_TOKEN') || ''
    const TTL_RAW = $secrets.get('ETHOS_NONCE_TTL_S') || '300'
    const TTL = Number(TTL_RAW) || 300

    const info = e.requestInfo()
    const headers = info.headers || {}
    const auth = String(headers['authorization'] || '')
    const tsRaw = String(headers['x-ethos-timestamp'] || '')
    const nonce = String(headers['x-ethos-nonce'] || '')

    // 1) Bearer token — constant-time-ish compare via sha256 digests.
    if (!TOKEN) {
      $app.logger().error('ethos_sync: ETHOS_TECH_TOKEN not configured')
      return e.json(500, { error: 'server_token_not_configured' })
    }
    const presented = auth.replace(/^Bearer\s+/i, '')
    if (!presented || $security.sha256(presented) !== $security.sha256(TOKEN)) {
      return e.unauthorizedError('token ausente ou invalido')
    }

    // 2) Timestamp inside the window (default +/- 5 min).
    const ts = Number(tsRaw)
    const now = Math.floor(Date.now() / 1000)
    if (!tsRaw || !Number.isFinite(ts) || Math.abs(now - ts) > 300) {
      return e.unauthorizedError('timestamp fora da janela')
    }

    // 3) Nonce present, within TTL, never reused (replay denied BEFORE any mutation).
    if (!nonce || nonce.length < 8 || nonce.length > 128) {
      return e.unauthorizedError('nonce ausente ou invalido')
    }
    let dup
    try {
      dup = $app.findFirstRecordByData('ethos_nonces', 'nonce', nonce)
    } catch (_) {
      dup = null
    }
    if (dup) {
      return e.unauthorizedError('nonce reutilizado (replay negado)')
    }

    // 4) Store nonce with expiry for TTL cleanup; revocation = token rotation (90d).
    try {
      const col = $app.findCollectionByNameOrId('ethos_nonces')
      const rec = new Record(col)
      rec.set('nonce', nonce)
      rec.set('expires_at', new Date((now + TTL) * 1000).toISOString())
      $app.save(rec)
    } catch (err) {
      $app.logger().error('ethos_sync: nonce store failed', 'error', String(err))
      return e.internalServerError('falha ao registrar nonce')
    }

    // 5) Mutating work happens ONLY after all identity checks above.
    //    F1-T043 owns the actual Petronect gate; this route proves identity only.
    return e.json(200, {
      ok: true,
      identity: 'ethos_technical',
      nonce_stored: true,
      note: 'F1-T048 identity proof — no Petronect call performed',
    })
  },
  $apis.bodyLimit(1048576),
)
