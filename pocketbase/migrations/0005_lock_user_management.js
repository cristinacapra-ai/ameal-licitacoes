migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    // Only the platform superuser may change/delete auth accounts via PocketBase's native API.
    // Role/status changes for the test are exposed only through the explicit ADMIN route.
    users.updateRule = null
    users.deleteRule = null
    app.save(users)

    const credentials = [
      { email: 'admin.sintetico@ameal.teste', profile: 'ADMIN', secret: 'F1_T048_ADMIN_PASSWORD' },
      {
        email: 'usuario.sintetico@ameal.teste',
        profile: 'USUARIO',
        secret: 'F1_T048_USER_PASSWORD',
      },
    ]
    const passwords = []
    for (const item of credentials) {
      const password = $secrets.get(item.secret) || ''
      if (password.length < 24) {
        throw new Error('Missing or weak synthetic credential in protected secret store')
      }
      passwords.push(password)
    }
    for (let i = 0; i < credentials.length; i++) {
      const record = app.findAuthRecordByEmail('_pb_users_auth_', credentials[i].email)
      record.setPassword(passwords[i])
      record.set('profile', credentials[i].profile)
      record.set('active', true)
      app.save(record)
    }
  },
  (app) => {
    // Fail closed on rollback: delete only synthetic identities; leave native writes locked.
    for (const email of ['admin.sintetico@ameal.teste', 'usuario.sintetico@ameal.teste']) {
      try {
        app.delete(app.findAuthRecordByEmail('_pb_users_auth_', email))
      } catch (_) {}
    }
  },
)
