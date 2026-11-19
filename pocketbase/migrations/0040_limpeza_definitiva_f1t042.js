// F1-T042 — limpeza antes da rodada definitiva da prova.
//
// A bateria usa uma fixture com external_id fixo. Se sobrar registro de uma
// rodada anterior, o primeiro envio legítimo responde DUPLICATE em vez de
// PERSISTED e a prova parece falhar por defeito do produto.
migrate(
  (app) => {
    try {
      const regs = app.findRecordsByFilter('ingestions', 'id != ""', '', 3000, 0)
      for (const r of regs) app.delete(r)
    } catch (_) {}
  },
  (app) => {},
)
