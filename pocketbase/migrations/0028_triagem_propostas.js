// F1-T045 / SPEC-1-105 — proposta de triagem devolvida pelo Ethos.
//
// Cada proposta nasce ligada a UM evento (event_id) e a UMA versão da
// oportunidade (expected_version). A proposta NUNCA altera a triagem vigente:
// ela fica aguardando confirmação humana (RN-503).
//
// Idempotência (RN-502): o índice único em `result_id` e em `event_id` garante
// que três entregas do mesmo evento produzam UMA proposta, não três.
migrate(
  (app) => {
    const collection = new Collection({
      name: 'triagem_propostas',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'event_id', type: 'text', required: true, max: 64 },
        { name: 'result_id', type: 'text', required: true, max: 64 },
        { name: 'correlation_id', type: 'text', max: 64 },
        { name: 'oportunidade', type: 'text', required: true, max: 64 },
        { name: 'oportunidade_numero', type: 'text', max: 120 },
        { name: 'expected_version', type: 'number' },
        { name: 'versao_vigente_no_recebimento', type: 'number' },
        {
          name: 'recomendacao',
          type: 'select',
          maxSelect: 1,
          values: ['APTO', 'NAO_APTO', 'REVISAO_HUMANA'],
        },
        { name: 'criterios', type: 'text', max: 20000 },
        { name: 'faltantes', type: 'text', max: 5000 },
        { name: 'evaluated_at', type: 'text', max: 64 },
        { name: 'payload_hash', type: 'text', max: 64 },
        { name: 'payload', type: 'text', max: 20000 },
        {
          name: 'estado',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['AGUARDANDO_CONFIRMACAO', 'CONFIRMADA', 'RECUSADA', 'EXCECAO', 'SUBSTITUIDA'],
        },
        { name: 'desatualizada', type: 'bool' },
        { name: 'motivo_excecao', type: 'text', max: 500 },
        { name: 'entregas', type: 'number' },
        { name: 'confirmada_por', type: 'text', max: 64 },
        { name: 'confirmada_por_nome', type: 'text', max: 160 },
        { name: 'confirmada_em', type: 'date' },
        { name: 'decisao_humana', type: 'text', max: 40 },
        { name: 'decisao_motivo', type: 'text', max: 500 },
        { name: 'triagem_anterior', type: 'text', max: 5000 },
        { name: 'triagem_nova', type: 'text', max: 5000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_triagem_propostas_result` ON `triagem_propostas` (`result_id`)',
        'CREATE UNIQUE INDEX `idx_triagem_propostas_event` ON `triagem_propostas` (`event_id`)',
        'CREATE INDEX `idx_triagem_propostas_op` ON `triagem_propostas` (`oportunidade`)',
        'CREATE INDEX `idx_triagem_propostas_estado` ON `triagem_propostas` (`estado`)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('triagem_propostas'))
    } catch (_) {}
  },
)
