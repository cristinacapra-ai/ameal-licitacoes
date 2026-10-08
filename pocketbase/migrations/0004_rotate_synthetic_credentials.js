migrate(
  (app) => {
    const credentials = [
      { email: 'admin.sintetico@ameal.teste', secret: 'F1_T048_ADMIN_PASSWORD' },
      { email: 'usuario.sintetico@ameal.teste', secret: 'F1_T048_USER_PASSWORD' },
    ]
    // Validate all secrets first so a partial credential rotation cannot be committed.
    for (const item of credentials) {
      const password = $secrets.get(item.secret) || ''
      if (password.length < 24) {
        throw new Error('Missing or weak synthetic credential in protected secret store')
      }
    }
    for (const item of credentials) {
      const password = $secrets.get(item.secret)
      const record = app.findAuthRecordByEmail('_pb_users_auth_', item.email)
      record.setPassword(password)
      app.save(record)
    }
  },
  (app) => {
    // Safe rollback for synthetic identities: remove them rather than restore a shared source-code password.
    for (const email of ['admin.sintetico@ameal.teste', 'usuario.sintetico@ameal.teste']) {
      try {
        app.delete(app.findAuthRecordByEmail('_pb_users_auth_', email))
      } catch (_) {}
    }
  },
)
