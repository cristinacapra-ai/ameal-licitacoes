// F1-T049 / SPEC-1-107 — fixtures de retenção para a prova.
//
// Cada registro existe para provar uma decisão do descarte:
//
//   RET-VENCIDO-LOG .... classe LOG_TECNICO, venceu, sem hold  → APAGA
//   RET-VENCIDO-AUD .... classe AUDITORIA, venceu, sem hold    → APAGA
//   RET-HOLD ........... venceu, MAS em legal hold             → BLOQUEIA
//   RET-SEM-CLASSE ..... venceu, SEM classe                    → BLOQUEIA
//   RET-NAO-VENCIDO .... classe AUDITORIA, prazo no futuro     → BLOQUEIA
//   RET-ATIVO .......... classe DADO_ATIVO (não descartável)   → BLOQUEIA
//   RET-CLASSE-X ....... classe inexistente no catálogo        → BLOQUEIA
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('retencao_registros')

    const salvar = (rotulo, campos) => {
      let existe = null
      try {
        existe = app.findFirstRecordByData('retencao_registros', 'rotulo', rotulo)
      } catch (_) {
        existe = null
      }
      if (existe) return
      const r = new Record(col)
      r.set('rotulo', rotulo)
      r.set('descartado', false)
      for (const k in campos) r.set(k, campos[k])
      app.save(r)
    }

    salvar('RET-VENCIDO-LOG', {
      classe: 'LOG_TECNICO',
      vencimento: '2026-01-15 00:00:00.000Z',
      legal_hold: false,
    })
    salvar('RET-VENCIDO-AUD', {
      classe: 'AUDITORIA',
      vencimento: '2020-06-01 00:00:00.000Z',
      legal_hold: false,
    })
    salvar('RET-HOLD', {
      classe: 'LOG_TECNICO',
      vencimento: '2026-01-15 00:00:00.000Z',
      legal_hold: true,
      motivo_hold: 'processo administrativo em curso',
    })
    salvar('RET-SEM-CLASSE', {
      vencimento: '2026-01-15 00:00:00.000Z',
      legal_hold: false,
    })
    salvar('RET-NAO-VENCIDO', {
      classe: 'AUDITORIA',
      vencimento: '2030-12-31 00:00:00.000Z',
      legal_hold: false,
    })
    salvar('RET-ATIVO', {
      classe: 'DADO_ATIVO',
      vencimento: '2020-01-01 00:00:00.000Z',
      legal_hold: false,
    })
    salvar('RET-CLASSE-X', {
      classe: 'CLASSE_INEXISTENTE',
      vencimento: '2026-01-15 00:00:00.000Z',
      legal_hold: false,
    })
  },
  (app) => {
    const nomes = ['backup_ensaios', 'snapshots_logicos', 'retencao_registros']
    for (const n of nomes) {
      try {
        const regs = app.findRecordsByFilter(n, 'id != ""', '', 2000, 0)
        for (const r of regs) app.delete(r)
      } catch (_) {}
    }
  },
)
