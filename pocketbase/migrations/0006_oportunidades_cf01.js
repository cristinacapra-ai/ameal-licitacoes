// F1-T036 / SPEC-1-101 — collection de oportunidades com os campos CF-01 aceitos na F1-T035.
// Regras de acesso: nenhum perfil cliente grava sem sessão; ADMIN e USUARIO autenticados operam.
migrate(
  (app) => {
    const acesso =
      "@request.auth.id != '' && @request.auth.active = true && (@request.auth.profile = 'ADMIN' || @request.auth.profile = 'USUARIO')"

    const collection = new Collection({
      name: 'oportunidades',
      type: 'base',
      listRule: acesso,
      viewRule: acesso,
      createRule: acesso,
      updateRule: acesso,
      deleteRule: null,
      fields: [
        // CF-01 — 19 campos
        { name: 'pasta', type: 'text' },
        { name: 'numero_oportunidade', type: 'text' },
        { name: 'data_inicio', type: 'date', required: true },
        { name: 'data_fim', type: 'date', required: true },
        { name: 'solicitante', type: 'text', required: true },
        {
          name: 'modalidade',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'PREGAO_ELETRONICO',
            'PREGAO_PRESENCIAL',
            'CONCORRENCIA',
            'CONVITE',
            'DISPENSA',
            'INEXIGIBILIDADE',
            'COTACAO',
            'OUTRA',
          ],
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'NOVA',
            'EM_TRIAGEM',
            'PENDENTE_DE_CONFIRMACAO',
            'AGUARDANDO_VALIDACAO',
            'PRONTA_PARA_ORCAMENTO',
            'ENCAMINHADA',
            'DECLINIO_PENDENTE',
            'DECLINADA',
            'VENCIDA',
            'ENCERRADA',
          ],
        },
        { name: 'cliente', type: 'text', required: true },
        { name: 'servico_objeto', type: 'text', required: true },
        { name: 'hora_encerramento', type: 'text', required: true },
        {
          name: 'disputa',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['SIM', 'NAO'],
        },
        {
          name: 'responsavel',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'visita_prazo', type: 'date', required: true },
        { name: 'prazo_esclarecimentos', type: 'date', required: true },
        { name: 'vigencia', type: 'text', required: true },
        {
          name: 'modo_envio',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['ELETRONICO', 'FISICO', 'AMBOS'],
        },
        { name: 'valor_apresentado', type: 'number' },
        { name: 'motivo', type: 'text' },
        { name: 'resultado', type: 'text' },
        {
          name: 'origem',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['PETRONECT_DIRETO', 'PETRONECT_PUBLICO', 'SESC', 'OUTRO'],
        },

        // RN-101 — canal é campo próprio, nunca inferido do texto
        {
          name: 'canal',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['PETRONECT_DIRETO', 'PETRONECT_PUBLICO', 'SESC', 'OUTRO'],
        },

        // RN-105 — pendência exige responsável, próxima ação e prazo de até 24h
        { name: 'proxima_acao', type: 'text' },
        { name: 'prazo_pendencia', type: 'date' },

        // P9 — prioridade explicável
        { name: 'prioridade_base', type: 'number' },
        { name: 'pendencia_critica', type: 'bool' },
        { name: 'prioridade_override', type: 'number' },
        { name: 'prioridade_override_motivo', type: 'text' },
        { name: 'sequencia_alteracao', type: 'number' },

        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_oportunidades_status ON oportunidades (status)',
        'CREATE INDEX idx_oportunidades_canal ON oportunidades (canal)',
        'CREATE INDEX idx_oportunidades_data_fim ON oportunidades (data_fim)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('oportunidades'))
  },
)
