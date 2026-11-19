// F1-T045 — limpeza antes da rodada definitiva da prova.
//
// Sem isso, rodar a bateria duas vezes deixa propostas da rodada anterior e a
// contagem "uma proposta" falha por sujeira. A fixture F1-105 é PRESERVADA.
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
  },
  (app) => {},
)
