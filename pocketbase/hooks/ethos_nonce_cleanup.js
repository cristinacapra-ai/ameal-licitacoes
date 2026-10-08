// F1-T048 / SPEC-1-107 — purge expired nonces (TTL cleanup).
// Runs every 10 minutes (platform minimum wake interval).
cronAdd('ethos_nonce_cleanup', '*/10 * * * *', () => {
  const nowIso = new Date().toISOString()
  try {
    const expired = $app.findRecordsByFilter(
      'ethos_nonces',
      'expires_at < {:now}',
      '-created',
      200,
      0,
      { now: nowIso },
    )
    for (const rec of expired) {
      $app.delete(rec)
    }
  } catch (err) {
    $app.logger().error('ethos_nonce_cleanup failed', 'error', String(err))
  }
})
