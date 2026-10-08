migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    // F1-T048 / SPEC-1-107 — synthetic human identities only (no real accounts).
    // ADMIN and USUARIO are distinct roles proven in the access matrix.
    const seeds = [
      { email: 'admin.sintetico@ameal.teste', name: 'ADMIN sintetico' },
      { email: 'usuario.sintetico@ameal.teste', name: 'USUARIO sintetico' },
    ]
    for (const s of seeds) {
      try {
        app.findAuthRecordByEmail('_pb_users_auth_', s.email)
        continue // already seeded
      } catch (_) {}
      const record = new Record(users)
      record.setEmail(s.email)
      record.setPassword('Synth@2026!')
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
