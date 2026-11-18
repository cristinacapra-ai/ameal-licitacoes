// F1-T036 — guarda o nome do responsável na própria oportunidade.
// Motivo: a collection de usuários tem listRule restrita (id = @request.auth.id),
// então o nome de outro responsável não é visível por expansão de relação.
// Guardar o nome garante que o responsável apareça na fila e no detalhe (CA-1-101).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('oportunidades')
    if (!col.fields.getByName('responsavel_nome')) {
      col.fields.add(new TextField({ name: 'responsavel_nome' }))
    }
    app.save(col)

    const registros = app.findRecordsByFilter('oportunidades', 'id != ""', 'created', 500, 0)
    for (const r of registros) {
      const id = r.getString('responsavel')
      if (!id) continue
      try {
        const u = app.findRecordById('_pb_users_auth_', id)
        r.set('responsavel_nome', u.getString('name') || u.email())
        app.save(r)
      } catch (_) {}
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('oportunidades')
    col.fields.removeByName('responsavel_nome')
    app.save(col)
  },
)
