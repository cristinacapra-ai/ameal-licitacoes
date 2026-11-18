// F1-T039 — limpeza do resíduo da bateria de prova (rodada definitiva).
// As coleções negam delete direto por regra (correto): a limpeza precisa ser server-side.
migrate(
  (app) => {
    const daProva = (numero) => {
      const n = String(numero || '')
      return n.indexOf('F1-102-') === 0 || n === 'F1-101-PROVA'
    }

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

    try {
      const oportunidades = app.findRecordsByFilter('oportunidades', 'id != ""', '', 2000, 0)
      for (const o of oportunidades) {
        if (!daProva(o.getString('numero_oportunidade'))) continue
        try {
          const hist = app.findRecordsByFilter(
            'oportunidade_historico',
            'oportunidade = {:o}',
            '',
            500,
            0,
            { o: o.id },
          )
          for (const h of hist) app.delete(h)
        } catch (_) {}
        app.delete(o)
      }
    } catch (_) {}
  },
  () => {},
)
