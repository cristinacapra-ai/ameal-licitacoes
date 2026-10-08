migrate(
  (app) => {
    const credentials = [
      { email: 'admin.sintetico@ameal.teste', secret: 'F1_T048_ADMIN_PASSWORD' },
      { email: 'usuario.sintetico@ameal.teste', secret: 'F1_T048_USER_PASSWORD' },
    ]
    const passwords = []
    for (const item of credentials) {
      const password = $secrets.get(item.secret) || ''
      if (password.length < 24) {
        throw new Error('Missing or weak synthetic credential in protected secret store')
      }
      passwords.push(password)
    }

    // Keep account/profile administration superuser-only; prevent self-escalation and self-reactivation.
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.updateRule = null
    users.deleteRule = null
    app.save(users)

    for (let i = 0; i < credentials.length; i++) {
      const record = app.findAuthRecordByEmail('_pb_users_auth_', credentials[i].email)
      record.setPassword(passwords[i])
      record.set('profile', i === 0 ? 'ADMIN' : 'USUARIO')
      record.set('active', true)
      app.save(record)
    }
  },
  (app) => {
    // Fail closed on rollback: remove only synthetic users and preserve the safer account rules.
    for (const email of ['admin.sintetico@ameal.teste', 'usuario.sintetico@ameal.teste']) {
      try {
        app.delete(app.findAuthRecordByEmail('_pb_users_auth_', email))
      } catch (_) {}
    }
  },
)
