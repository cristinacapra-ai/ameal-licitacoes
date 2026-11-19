// F1-T049 — fixture de snapshot CORROMPIDO para provar CA-1-706.
//
// O snapshot abaixo tem a integridade declarada diferente do conteúdo real,
// simulando backup danificado. O ensaio de restauração precisa REPROVAR e
// manter o go-live bloqueado — nunca declarar restauração aprovada.
//
// A marcação é explícita para a prova conseguir restringir a população: o
// snapshot_id começa com "snp-corrompido".
migrate(
  (app) => {
    let existe = null
    try {
      existe = app.findFirstRecordByData('snapshots_logicos', 'snapshot_id', 'snp-corrompido-prova')
    } catch (_) {
      existe = null
    }
    if (existe) return

    const conteudo = JSON.stringify({
      oportunidades: [{ id: 'nao-existe-1', created: '' }],
      oportunidade_historico: [],
    })
    // integridade DELIBERADAMENTE errada
    const integridadeErrada = $security.sha256('conteudo-que-nao-corresponde-ao-snapshot')

    const col = app.findCollectionByNameOrId('snapshots_logicos')
    const r = new Record(col)
    r.set('snapshot_id', 'snp-corrompido-prova')
    r.set('gerado_em', new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z')
    r.set('escopo', 'oportunidades,oportunidade_historico')
    r.set('contagens', JSON.stringify({ oportunidades: 1, oportunidade_historico: 0 }))
    r.set('conteudo', conteudo)
    r.set('integridade', integridadeErrada)
    r.set('origem', 'fixture-corrompida')
    app.save(r)
  },
  (app) => {
    try {
      const r = app.findFirstRecordByData(
        'snapshots_logicos',
        'snapshot_id',
        'snp-corrompido-prova',
      )
      if (r) app.delete(r)
    } catch (_) {}
  },
)
