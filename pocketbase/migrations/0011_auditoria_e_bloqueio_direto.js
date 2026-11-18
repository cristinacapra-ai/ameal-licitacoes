// F1-T037 / SPEC-1-101 — trilha de alterações e bloqueio de gravação direta.
// RN-103: toda edição registra autor, horário e antes/depois.
// CA-1-106: nenhum perfil cliente grava direto na collection; só a rota autorizada grava.
migrate(
  (app) => {
    // 1) Bloqueia update e delete diretos na collection de oportunidades.
    //    A gravação passa a ser exclusivamente pela rota /backend/v1/oportunidades/:id/alterar.
    const oportunidades = app.findCollectionByNameOrId('oportunidades')
    oportunidades.updateRule = null
    oportunidades.deleteRule = null
    app.save(oportunidades)

    // 2) Trilha de alterações: somente leitura para quem tem sessão; escrita só pelo servidor.
    const acesso = "@request.auth.id != '' && @request.auth.active = true"

    const historico = new Collection({
      name: 'oportunidade_historico',
      type: 'base',
      listRule: acesso,
      viewRule: acesso,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'oportunidade',
          type: 'relation',
          required: true,
          collectionId: oportunidades.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'campo', type: 'text', required: true },
        { name: 'valor_anterior', type: 'text' },
        { name: 'valor_novo', type: 'text' },
        { name: 'autor', type: 'text', required: true },
        { name: 'autor_id', type: 'text' },
        { name: 'motivo', type: 'text' },
        { name: 'versao_anterior', type: 'number' },
        { name: 'versao_nova', type: 'number' },
        { name: 'correlation_id', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_hist_oportunidade ON oportunidade_historico (oportunidade, created DESC)',
      ],
    })
    app.save(historico)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('oportunidade_historico'))
    } catch (_) {}
    const oportunidades = app.findCollectionByNameOrId('oportunidades')
    oportunidades.updateRule =
      "@request.auth.id != '' && @request.auth.active = true && (@request.auth.profile = 'ADMIN' || @request.auth.profile = 'USUARIO')"
    app.save(oportunidades)
  },
)
