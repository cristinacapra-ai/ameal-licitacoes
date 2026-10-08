// F1-T048 / SPEC-1-107 — delete expired replay nonces, respecting the 10-minute platform wake floor.
cronAdd('ethos_nonce_cleanup', '*/10 * * * *', () => {
  const cutoff = new Date().toISOString().replace('T', ' ')
  try {
    const expired = $app.findRecordsByFilter(
      'ethos_nonces',
      'expires_at < {:cutoff}',
      '-created',
      500,
      0,
      { cutoff },
    )
    for (const record of expired) $app.delete(record)
  } catch (err) {
    $app.logger().error('f1t048_nonce_cleanup failed', 'error', String(err))
  }
})
