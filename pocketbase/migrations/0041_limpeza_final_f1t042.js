// F1-T042 — limpeza final do estado de prova.
//
// Estado válido ao parar (SPEC-1-104, instrução 6): API e fallback demonstráveis
// com fixtures; agendamento real desativado. As ingestões da prova saem; a
// rota e o contrato permanecem publicados e provados.
migrate(
  (app) => {
    try {
      const regs = app.findRecordsByFilter('ingestions', 'id != ""', '', 3000, 0)
      for (const r of regs) app.delete(r)
    } catch (_) {}
  },
  (app) => {},
)
