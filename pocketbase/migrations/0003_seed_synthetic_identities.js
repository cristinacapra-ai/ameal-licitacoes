migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    // F1-T048 / SPEC-1-107 — synthetic identities with independent credentials.
    // Both credentials are injected by protected deployment secrets; no password is stored in the migration.
    const seeds = [
      {
        email: 'admin.sintetico@ameal.teste',
        name: 'ADMIN sintetico',
        password: $secrets.get('F1_T048_ADMIN_PASSWORD') || '',
      },
      {
        email: 'usuario.sintetico@ameal.teste',
        name: 'USUARIO sintetico',
        password: $secrets.get('F1_T048_USER_PASSWORD') || '',
      },
    ]
    for (const s of seeds) {
      if (!s.password || s.password.length < 8) {
        throw new Error('F1-T048 synthetic identity secret is missing or invalid')
      }
      try {
        app.findAuthRecordByEmail('_pb_users_auth_', s.email)
        continue
      } catch (_) {}
      const record = new Record(users)
      record.setEmail(s.email)
      record.setPassword(s.password)
      record.setVerified(true)
      record.set('name', s.name)
      app.save(record)
    }
  },
  (app) => {
    for (const email of ['admin.sintetico@ameal.teste', 'usuario.sintetico@ameal.teste']) {
      try {
        app.delete(app.findAuthRecordByEmail('_pb_users_auth_', email))
      } catch (_) {}
    }
  },
)
