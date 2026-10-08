migrate(
  (app) => {
    const collection = new Collection({
      name: 'ethos_nonces',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'nonce', type: 'text', required: true, min: 8, max: 128 },
        { name: 'expires_at', type: 'date', required: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_ethos_nonces_nonce ON ethos_nonces (nonce)',
        'CREATE INDEX idx_ethos_nonces_expires ON ethos_nonces (expires_at)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('ethos_nonces'))
  },
)
