// F1-T044 / SPEC-1-105 — handler Ethos de SANDBOX (receptor de prova).
//
// Este arquivo simula o lado do Ethos para PROVAR a entrega do evento:
// ele só RECEBE e registra. Não calcula proposta (isso é F1-T045), não grava
// em oportunidade e não executa ação externa.
//
// Autenticação: Bearer EXCLUSIVO do fluxo de evento (F1_T044_ETHOS_EVENT_TOKEN),
// separado da sessão humana e separado da credencial de ingestão (F1-T048).
// Timestamp UTC + nonce, mesmo padrão da F1-T048.
migrate(
  (app) => {
    const collection = new Collection({
      name: 'triagem_ethos_recebidos',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'event_id', type: 'text', required: true, max: 64 },
        { name: 'event_type', type: 'text', required: true, max: 64 },
        { name: 'correlation_id', type: 'text', max: 64 },
        { name: 'opportunity_id', type: 'text', max: 64 },
        { name: 'expected_version', type: 'number' },
        { name: 'payload_hash', type: 'text', max: 64 },
        { name: 'payload', type: 'text', max: 20000 },
        { name: 'entrega_numero', type: 'number' },
        { name: 'nonce', type: 'text', max: 128 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_ethos_recebidos_nonce` ON `triagem_ethos_recebidos` (`nonce`)',
        'CREATE INDEX `idx_ethos_recebidos_event` ON `triagem_ethos_recebidos` (`event_id`)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('triagem_ethos_recebidos')
      app.delete(collection)
    } catch (_) {}
  },
)
