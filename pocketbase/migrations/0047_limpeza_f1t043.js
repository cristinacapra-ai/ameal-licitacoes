// F1-T043 — limpeza final do estado de prova do piloto.
//
// Devolve os canais ao estado seguro (DESATIVADO, gate removido) e remove os
// eventos e a ingestão assistida criados pela bateria.
//
// Estado válido ao parar (SPEC-1-104, instrução 6): API e fallback demonstráveis
// com fixtures; agendamento real DESATIVADO. Sem autorização documental, nada
// coleta.
migrate(
  (app) => {
    // canais voltam a DESATIVADO, sem gate
    try {
      const canais = app.findRecordsByFilter('piloto_canais', 'id != ""', 'canal', 50, 0)
      for (const c of canais) {
        c.set('estado', 'DESATIVADO')
        c.set('autorizacao_registrada', false)
        c.set('titular_conta', '')
        c.set('termos_aceitos', false)
        c.set('escopo_leitura', false)
        c.set('autorizado_por', '')
        c.set('autorizado_em', '')
        c.set('referencia_documento', '')
        c.set('motivo_pausa', '')
        c.set('pausado_em', '')
        c.set('janela_reconciliar_de', '')
        c.set('janela_reconciliar_ate', '')
        c.set('ultima_coleta_em', '')
        app.save(c)
      }
    } catch (_) {}

    // remove eventos e ingestões de prova
    try {
      const evs = app.findRecordsByFilter('piloto_eventos', 'id != ""', '', 1000, 0)
      for (const e of evs) app.delete(e)
    } catch (_) {}
    try {
      const ings = app.findRecordsByFilter('ingestions', 'id != ""', '', 2000, 0)
      for (const i of ings) app.delete(i)
    } catch (_) {}
  },
  (app) => {},
)
