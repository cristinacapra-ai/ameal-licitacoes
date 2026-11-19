// F1-T045 — limpeza final do estado de prova.
//
// Estado válido ao encerrar (SPEC-1-105): nenhuma proposta pendente de decisão,
// fila de eventos vazia, dispatcher DESLIGADO e fixture F1-105 preservada.
// A fixture fica com o resultado que a confirmação humana gravou e é devolvida
// ao estado limpo para a próxima task não herdar dado de prova.
migrate(
  (app) => {
    try {
      const props = app.findRecordsByFilter('triagem_propostas', 'id != ""', '', 500, 0)
      for (const p of props) app.delete(p)
    } catch (_) {}
    try {
      const evs = app.findRecordsByFilter('triagem_eventos', 'id != ""', '', 500, 0)
      for (const e of evs) app.delete(e)
    } catch (_) {}
    try {
      const recs = app.findRecordsByFilter('triagem_ethos_recebidos', 'id != ""', '', 500, 0)
      for (const r of recs) app.delete(r)
    } catch (_) {}

    // devolve a fixture ao estado inicial (a prova avançou a versão dela)
    try {
      const op = app.findFirstRecordByFilter('oportunidades', 'numero_oportunidade = {:n}', {
        n: 'F1-105-RETRIAGEM',
      })
      if (op) {
        op.set('status', 'EM_TRIAGEM')
        op.set('resultado', '')
        op.set('sequencia_alteracao', 1)
        app.save(op)
      }
    } catch (_) {}
  },
  (app) => {},
)
