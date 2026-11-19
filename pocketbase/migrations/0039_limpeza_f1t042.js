// F1-T042 — limpeza das ingestões de prova.
//
// Rodar a bateria duas vezes deixa registros da rodada anterior, e a prova de
// identidade estável encontra o que já existia em vez de criar o caso novo.
// Limpar antes da rodada definitiva é o que torna a contagem confiável.
migrate(
  (app) => {
    try {
      const regs = app.findRecordsByFilter('ingestions', 'id != ""', '', 3000, 0)
      for (const r of regs) app.delete(r)
    } catch (_) {}
  },
  (app) => {},
)
