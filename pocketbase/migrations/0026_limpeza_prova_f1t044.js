// F1-T044 — limpeza dos eventos e recibos criados pela prova.
//
// A prova deixou eventos sintéticos na fila e recibos no handler do Ethos.
// Estados válidos ao encerrar (SPEC-1-105, instrução 6): evento e handler
// desativados, portal continuando a permitir reavaliação humana.
//
// Remove SOMENTE o que a prova criou: eventos da fixture F1-105 e seus recibos
// correspondentes. Nenhum dado de outra task é tocado.
migrate(
  (app) => {
    const numerosProva = ['F1-105-RETRIAGEM']

    for (const numero of numerosProva) {
      let ops = []
      try {
        ops = app.findRecordsByFilter('oportunidades', 'numero_oportunidade = {:n}', '', 50, 0, {
          n: numero,
        })
      } catch (_) {
        ops = []
      }

      for (const op of ops) {
        let eventos = []
        try {
          eventos = app.findRecordsByFilter('triagem_eventos', 'oportunidade = {:o}', '', 200, 0, {
            o: op.id,
          })
        } catch (_) {
          eventos = []
        }
        for (const ev of eventos) {
          const eventId = ev.getString('event_id')
          try {
            const recibos = app.findRecordsByFilter(
              'triagem_ethos_recebidos',
              'event_id = {:e}',
              '',
              200,
              0,
              { e: eventId },
            )
            for (const r of recibos) app.delete(r)
          } catch (_) {}
          try {
            app.delete(ev)
          } catch (_) {}
        }
      }
    }

    // recibos órfãos de entregas diretas da prova (correlation de teste)
    try {
      const orfaos = app.findRecordsByFilter(
        'triagem_ethos_recebidos',
        'correlation_id = "prova-dup" || correlation_id = "c"',
        '',
        200,
        0,
      )
      for (const r of orfaos) app.delete(r)
    } catch (_) {}
  },
  (app) => {},
)
