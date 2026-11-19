// F1-T045 — limpeza do estado deixado pelas rodadas de depuração.
//
// A prova da F1-T045 roda várias vezes; cada rodada cria eventos e propostas.
// Rodar sem limpar faz a contagem "uma proposta" falhar por sujeira da rodada
// anterior, não por defeito do produto.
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
