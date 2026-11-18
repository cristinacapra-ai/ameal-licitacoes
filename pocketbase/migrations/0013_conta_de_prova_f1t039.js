// F1-T039 — contas sintéticas de prova para o lote.
// CA-1-205 exige que a reversão seja ação do ADMIN: precisamos de um ADMIN e de um
// USUARIO distintos no sandbox para provar a alçada. Nenhum dado real; senhas geradas
// aqui e guardadas no cofre da instância.
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')

    const criar = (email, nome, perfil, senha) => {
      let existente = null
      try {
        existente = app.findAuthRecordByEmail('users', email)
      } catch (_) {
        existente = null
      }
      const registro = existente || new Record(users)
      registro.setEmail(email)
      registro.setPassword(senha)
      registro.setVerified(true)
      registro.set('name', nome)
      registro.set('profile', perfil)
      registro.set('active', true)
      app.save(registro)
      return registro.id
    }

    criar(
      'prova.f1t039.admin@ameal.teste',
      'Prova F1-T039 ADMIN',
      'ADMIN',
      'ProvaF1T039-admin-2026-Kd7p',
    )
    criar(
      'prova.f1t039.user@ameal.teste',
      'Prova F1-T039 USUARIO',
      'USUARIO',
      'ProvaF1T039-user-2026-Vm3q',
    )
  },
  (app) => {
    for (const email of ['prova.f1t039.admin@ameal.teste', 'prova.f1t039.user@ameal.teste']) {
      try {
        app.delete(app.findAuthRecordByEmail('users', email))
      } catch (_) {}
    }
  },
)
