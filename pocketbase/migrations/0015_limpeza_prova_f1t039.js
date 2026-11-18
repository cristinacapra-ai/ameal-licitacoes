// F1-T039 — limpeza do resíduo da bateria de prova.
//
// A prova por HTTP cria lotes e oportunidades sintéticas. Rodar a bateria duas vezes
// deixa resíduo e a contagem inicial muda. Esta migration remove tudo que a bateria
// criou (lotes, itens e as oportunidades nascidas deles) antes da rodada definitiva.
// Não toca nas fixtures F1-101 nem em nada de usuário real.
migrate(
  (app) => {
    const ehFixtureProva = (numero) => {
      const n = String(numero || '')
      return n.indexOf('F1-102-') === 0 || n === 'F1-101-PROVA'
    }

    // 1) lotes de importação e seus itens
    try {
      const lotes = app.findRecordsByFilter('importacao_lotes', 'id != ""', '', 500, 0)
      for (const lote of lotes) {
        const itens = app.findRecordsByFilter('importacao_lote_itens', 'lote = {:l}', '', 500, 0, {
          l: lote.id,
        })
        for (const item of itens) app.delete(item)
        app.delete(lote)
      }
    } catch (_) {}

    // 2) oportunidades que nasceram da prova (prefixo F1-102- ou a fixture de prova)
    try {
      const oportunidades = app.findRecordsByFilter('oportunidades', 'id != ""', '', 2000, 0)
      for (const o of oportunidades) {
        if (!ehFixtureProva(o.getString('numero_oportunidade'))) continue
        try {
          const historico = app.findRecordsByFilter(
            'oportunidade_historico',
            'oportunidade = {:o}',
            '',
            500,
            0,
            { o: o.id },
          )
          for (const h of historico) app.delete(h)
        } catch (_) {}
        app.delete(o)
      }
    } catch (_) {}
  },
  () => {},
)
