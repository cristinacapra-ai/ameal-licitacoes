// F1-T036 — conta de prova dedicada, para a prova por HTTP real sem tocar nas credenciais da F1-T048.
// Senha vem do cofre (F1_T036_TEST_PASSWORD); nunca de literal no código.
migrate(
  (app) => {
    const senha = $secrets.get('F1_T036_TEST_PASSWORD') || ''
    if (!senha || senha.length < 8) {
      throw new Error('F1-T036 test secret is missing or invalid')
    }
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    const email = 'prova.f1t036@ameal.teste'

    let existente = null
    try {
      existente = app.findAuthRecordByEmail('_pb_users_auth_', email)
    } catch (_) {}

    const record = existente || new Record(users)
    if (!existente) record.setEmail(email)
    record.setPassword(senha)
    record.setVerified(true)
    record.set('name', 'Prova F1-T036')
    record.set('profile', 'USUARIO')
    record.set('active', true)
    app.save(record)
  },
  (app) => {
    try {
      app.delete(app.findAuthRecordByEmail('_pb_users_auth_', 'prova.f1t036@ameal.teste'))
    } catch (_) {}
  },
)
