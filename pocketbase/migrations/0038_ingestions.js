// F1-T042 / SPEC-1-104 — registro durável de cada ingestão.
//
// Guarda a chave de idempotência, a identidade estável (source + channel +
// external_id) e o resultado da operação. A resposta ao Ethos só é positiva
// depois que este registro existe — nada é confirmado antes do commit.
//
// Índices:
//   idempotency_key  único  → mesma chave nunca vira duas ingestões
//   (source, channel, external_id) → identidade estável da publicação
migrate(
  (app) => {
    const collection = new Collection({
      name: 'ingestions',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'idempotency_key', type: 'text', required: true, max: 128 },
        { name: 'source', type: 'text', required: true, max: 40 },
        { name: 'channel', type: 'text', required: true, max: 40 },
        { name: 'external_id', type: 'text', max: 160 },
        { name: 'modality', type: 'text', max: 64 },
        { name: 'title', type: 'text', max: 500 },
        { name: 'summary', type: 'text', max: 2000 },
        { name: 'published_at', type: 'text', max: 40 },
        { name: 'observed_at', type: 'text', max: 40 },
        { name: 'captured_at', type: 'text', max: 40 },
        { name: 'source_url', type: 'text', max: 1000 },
        { name: 'metadata', type: 'text', max: 8000 },
        { name: 'extractor_version', type: 'text', max: 40 },
        { name: 'correlation_id', type: 'text', max: 64 },
        { name: 'payload_hash', type: 'text', max: 64 },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['PERSISTED', 'DUPLICATE', 'REVIEW', 'REJECTED', 'PENDING', 'FAILED'],
        },
        {
          name: 'deduplication_result',
          type: 'select',
          maxSelect: 1,
          values: ['NEW', 'REPEATED_IDEMPOTENT', 'SAME_EXTERNAL_ID', 'CONFLICT'],
        },
        { name: 'opportunity_id', type: 'text', max: 64 },
        { name: 'operator', type: 'text', max: 160 },
        { name: 'review_reason', type: 'text', max: 500 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_ingestions_key` ON `ingestions` (`idempotency_key`)',
        'CREATE INDEX `idx_ingestions_identity` ON `ingestions` (`source`, `channel`, `external_id`)',
        'CREATE INDEX `idx_ingestions_status` ON `ingestions` (`status`)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('ingestions'))
    } catch (_) {}
  },
)
