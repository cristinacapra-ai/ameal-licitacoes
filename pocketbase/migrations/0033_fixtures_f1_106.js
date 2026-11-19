// F1-T046 / SPEC-1-106 — fixtures sintéticas do relógio técnico.
//
// Tudo sintético. Três grupos, cada um provando um critério:
//
//  GRUPO "PEQUENO"  — 19 casos válidos em 5 dias úteis
//                     CA-1-602: abaixo de 20 casos → SEM_VEREDITO
//
//  GRUPO "SUFICIENTE" — 25 casos válidos em 5 dias úteis, todos dentro da meta
//                     CA-1-603: p90 <= 45 min e >= 95% <= 60 min → APROVADO
//
//  GRUPO "INVALIDO" — 6 casos que NÃO podem virar caso válido silencioso:
//                     sem first_visible_at, invertido, futuro, só captura (proxy)
//                     e duração implausível. CA-1-605.
//
// Os grupos são separados por prefixo de `publication_id`, para que cada prova
// consiga restringir a população ao seu grupo.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('medicao_marcos')

    const salvar = (pubId, campos) => {
      let existente = null
      try {
        existente = app.findFirstRecordByData('medicao_marcos', 'publication_id', pubId)
      } catch (_) {
        existente = null
      }
      if (existente) return
      const r = new Record(col)
      r.set('publication_id', pubId)
      r.set('ativo', true)
      r.set('canal', 'PETRONECT_DIRETO')
      r.set('fonte', 'fixture F1-T046')
      r.set('timezone', 'America/Sao_Paulo')
      for (const k in campos) r.set(k, campos[k])
      app.save(r)
    }

    const iso = (s) => s // já vem como 'YYYY-MM-DD HH:MM:SS.000Z'

    // ---------- GRUPO PEQUENO: 19 casos válidos, 5 dias úteis ----------
    // durações entre 10 e 40 min → dentro das metas, mas amostra pequena
    const diasPequeno = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']
    for (let i = 0; i < 19; i++) {
      const dia = diasPequeno[i % 5]
      const minutos = 10 + (i % 7) * 5 // 10..40
      const h = 9 + (i % 8)
      const publica = dia + ' ' + String(h).padStart(2, '0') + ':00:00.000Z'
      const mostra =
        dia + ' ' + String(h).padStart(2, '0') + ':' + String(minutos).padStart(2, '0') + ':00.000Z'
      salvar('PEQ-' + String(i + 1).padStart(2, '0'), {
        source_published_at: iso(publica),
        first_visible_at: iso(mostra),
      })
    }

    // ---------- GRUPO SUFICIENTE: 25 casos válidos, 5 dias úteis ----------
    // 24 casos <= 60 min e 1 caso de 50 min; p90 fica bem abaixo de 45.
    const diasSuf = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09']
    for (let i = 0; i < 25; i++) {
      const dia = diasSuf[i % 5]
      const minutos = i === 0 ? 50 : 8 + (i % 9) * 3 // 8..32, com um pico de 50
      const h = 8 + (i % 9)
      const publica = dia + ' ' + String(h).padStart(2, '0') + ':00:00.000Z'
      const mostra =
        dia + ' ' + String(h).padStart(2, '0') + ':' + String(minutos).padStart(2, '0') + ':00.000Z'
      salvar('SUF-' + String(i + 1).padStart(2, '0'), {
        source_published_at: iso(publica),
        first_visible_at: iso(mostra),
      })
    }

    // ---------- GRUPO INVALIDO: cada um cai por um motivo diferente ----------
    // 1) sem first_visible_at
    salvar('INV-SEM-VISIVEL', { source_published_at: iso('2026-11-10 10:00:00.000Z') })
    // 2) invertido: visível antes de publicar
    salvar('INV-INVERTIDO', {
      source_published_at: iso('2026-11-10 11:00:00.000Z'),
      first_visible_at: iso('2026-11-10 10:00:00.000Z'),
    })
    // 3) início no futuro
    salvar('INV-FUTURO', {
      source_published_at: iso('2030-01-01 10:00:00.000Z'),
      first_visible_at: iso('2030-01-01 10:20:00.000Z'),
    })
    // 4) só captura: proxy, fora do veredito (RN-601)
    salvar('INV-PROXY', {
      captured_at: iso('2026-11-10 09:00:00.000Z'),
      first_visible_at: iso('2026-11-10 09:25:00.000Z'),
    })
    // 5) duração implausível (acima de 30 dias)
    salvar('INV-IMPLAUSIVEL', {
      source_published_at: iso('2026-09-01 10:00:00.000Z'),
      first_visible_at: iso('2026-11-10 10:00:00.000Z'),
    })
    // 6) nada de horário de origem, só visível
    salvar('INV-SEM-ORIGEM', { first_visible_at: iso('2026-11-10 12:00:00.000Z') })
  },
  (app) => {
    try {
      const todos = app.findRecordsByFilter('medicao_marcos', 'id != ""', '', 1000, 0)
      for (const r of todos) app.delete(r)
    } catch (_) {}
    try {
      const rels = app.findRecordsByFilter('medicao_relatorios', 'id != ""', '', 500, 0)
      for (const r of rels) app.delete(r)
    } catch (_) {}
  },
)
