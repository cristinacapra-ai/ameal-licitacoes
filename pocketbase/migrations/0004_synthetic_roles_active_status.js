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
    // Do not allow end users to self-promote, self-reactivate, or delete their own managed identities.
    users.updateRule = null
    users.deleteRule = null
    app.save(users)

    // Existing identities stay active while the new status field is introduced.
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
    users.updateRule = 'id = @request.auth.id'
    users.deleteRule = 'id = @request.auth.id'
    app.save(users)
  },
)
