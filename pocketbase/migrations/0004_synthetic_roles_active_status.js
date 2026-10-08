migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')

    if (!users.fields.getByName('profile')) {
      users.fields.add(
        new SelectField({ name: 'profile', values: ['ADMIN', 'USUARIO'], maxSelect: 1 }),
      )
    }
    if (!users.fields.getByName('active')) {
      users.fields.add(new BoolField({ name: 'active' }))
    }
    app.save(users)

    // Preserve access for any pre-existing users when the status field is introduced.
    const existingUsers = app.findRecordsByFilter('_pb_users_auth_', '', 'id', 500, 0)
    for (const user of existingUsers) {
      user.set('active', true)
      app.save(user)
    }

    const credentials = [
      { email: 'admin.sintetico@ameal.teste', profile: 'ADMIN', secret: 'F1_T048_ADMIN_PASSWORD' },
      {
        email: 'usuario.sintetico@ameal.teste',
        profile: 'USUARIO',
        secret: 'F1_T048_USER_PASSWORD',
      },
    ]
    // Validate all secrets before changing either synthetic identity.
    for (const item of credentials) {
      const password = $secrets.get(item.secret) || ''
      if (password.length < 24) {
        throw new Error('Missing or weak synthetic credential in protected secret store')
      }
    }
    for (const item of credentials) {
      const record = app.findAuthRecordByEmail('_pb_users_auth_', item.email)
      record.setPassword($secrets.get(item.secret))
      record.set('profile', item.profile)
      record.set('active', true)
      app.save(record)
    }
  },
  (app) => {
    for (const email of ['admin.sintetico@ameal.teste', 'usuario.sintetico@ameal.teste']) {
      try {
        app.delete(app.findAuthRecordByEmail('_pb_users_auth_', email))
      } catch (_) {}
    }
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    if (users.fields.getByName('active')) users.fields.removeByName('active')
    if (users.fields.getByName('profile')) users.fields.removeByName('profile')
    app.save(users)
  },
)
