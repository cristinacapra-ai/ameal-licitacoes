// F1-T047 / SPEC-1-106 — bloco do relógio de negócio.
//
// O relógio de negócio compara DOIS blocos de 20 casos válidos (RN-603).
// Sem o bloco identificado, não há como dizer "antes" e "depois": os casos
// ficariam misturados e a mediana não compararia nada.
//
// `bloco` é um rótulo curto definido pela Operação (ex.: "2026-S1", "2026-S2").
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('medicao_marcos')
    col.fields.add(new Field({ name: 'bloco', type: 'text', max: 40 }))
    col.fields.add(new Field({ name: 'elegivel_negocio', type: 'bool' }))
    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('medicao_marcos')
      col.fields.removeByName('bloco')
      col.fields.removeByName('elegivel_negocio')
      app.save(col)
    } catch (_) {}
  },
)
