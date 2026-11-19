// F1-T046 — limpeza final do estado de prova.
//
// Remove os marcos e relatórios sintéticos. O painel volta a SEM_VEREDITO por
// falta de população — que é o estado honesto antes de existir dado real.
//
// Estado válido ao parar (SPEC-1-106, instrução 6): painel informa SEM_VEREDITO,
// população e pendências; métricas não bloqueiam o portal.
migrate(
  (app) => {
    try {
      const rels = app.findRecordsByFilter('medicao_relatorios', 'id != ""', '', 1000, 0)
      for (const r of rels) app.delete(r)
    } catch (_) {}
    try {
      const corr = app.findRecordsByFilter('medicao_correcoes', 'id != ""', '', 1000, 0)
      for (const c of corr) app.delete(c)
    } catch (_) {}
    try {
      const marcos = app.findRecordsByFilter('medicao_marcos', 'id != ""', '', 2000, 0)
      for (const m of marcos) app.delete(m)
    } catch (_) {}
  },
  (app) => {},
)
