// F1-T049 — limpeza final do estado de prova.
//
// Remove registros de retenção, snapshots e ensaios criados pela bateria.
// As CLASSES de retenção permanecem: são configuração aprovada, não dado de prova.
//
// Estado válido ao parar (SPEC-1-107, instrução 6): apenas sandbox sintético;
// chamadas reais e go-live desligados.
migrate(
  (app) => {
    const apagarTudo = (colecao) => {
      try {
        const regs = app.findRecordsByFilter(colecao, 'id != ""', '', 3000, 0)
        for (const r of regs) app.delete(r)
      } catch (_) {}
    }
    apagarTudo('backup_ensaios')
    apagarTudo('snapshots_logicos')
    apagarTudo('retencao_registros')
  },
  (app) => {},
)
