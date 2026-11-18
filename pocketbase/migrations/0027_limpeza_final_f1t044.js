// F1-T044 — limpeza final: a bateria de prova rodou de novo e recriou eventos.
//
// Estado válido ao encerrar a task (SPEC-1-105, instrução 6):
//   - fila de eventos vazia;
//   - dispatcher DESLIGADO (segredo F1_T044_DISPATCHER = OFF);
//   - portal continuando a permitir reavaliação humana;
//   - fixture F1-105-RETRIAGEM preservada para a F1-T045.
migrate(
  (app) => {
    // remove todos os eventos de prova da fixture F1-105 e seus recibos
    let eventos = []
    try {
      eventos = app.findRecordsByFilter('triagem_eventos', 'id != ""', '', 500, 0)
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

    // recibos que sobraram de entregas diretas da prova
    try {
      const restantes = app.findRecordsByFilter('triagem_ethos_recebidos', 'id != ""', '', 500, 0)
      for (const r of restantes) app.delete(r)
    } catch (_) {}
  },
  (app) => {},
)
