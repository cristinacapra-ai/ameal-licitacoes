// F1-T047 / SPEC-1-106 — fixtures sintéticas do relógio de negócio.
//
// Blocos (prefixo de publication_id identifica o grupo da prova):
//
//  "B1-"  — bloco ANTIGO com 20 casos válidos, mediana alta (120 min)
//  "B2-"  — bloco NOVO com 20 casos válidos, mediana 40% menor (72 min)
//           → dois blocos comparáveis → APROVADO (redução >= 20%)
//
//  "UNI-" — um único bloco com 20 casos, nenhum comparável
//           → SEM_VEREDITO (CA-1-604)
//
//  "PART-" — bloco com 19 casos
//           → SEM_VEREDITO, com o faltante explícito
//
//  "INV2-" — casos inválidos: marco invertido, sem proposta pronta, futuro
//           → excluídos com motivo (CA-1-605)
//
//  "META-" — dois blocos de 20, mas redução de apenas 5%
//           → NAO_ATENDIDO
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
      r.set('elegivel_negocio', true)
      r.set('canal', 'PETRONECT_DIRETO')
      r.set('fonte', 'fixture F1-T047')
      r.set('timezone', 'America/Sao_Paulo')
      for (const k in campos) r.set(k, campos[k])
      app.save(r)
    }

    const dois = (n) => (n < 10 ? '0' + n : String(n))
    const hora = (min) => {
      // devolve 'HH:MM:00.000Z' a partir de minutos desde 08:00
      const total = 8 * 60 + min
      return dois(Math.floor(total / 60)) + ':' + dois(total % 60) + ':00.000Z'
    }

    // ---------- B1: bloco antigo, 20 casos, 120 minutos cada ----------
    for (let i = 0; i < 20; i++) {
      const dia = '2026-08-' + dois(3 + (i % 20))
      salvar('B1-' + dois(i + 1), {
        bloco: '2026-S1',
        em_triagem_em: dia + ' ' + hora(0),
        proposta_pronta_em: dia + ' ' + hora(120),
      })
    }

    // ---------- B2: bloco novo, 20 casos, 72 minutos (redução de 40%) ----------
    for (let i = 0; i < 20; i++) {
      const dia = '2026-09-' + dois(1 + (i % 20))
      salvar('B2-' + dois(i + 1), {
        bloco: '2026-S2',
        em_triagem_em: dia + ' ' + hora(0),
        proposta_pronta_em: dia + ' ' + hora(72),
      })
    }

    // ---------- UNI: um único bloco de 20 (sem comparável) ----------
    for (let i = 0; i < 20; i++) {
      const dia = '2026-07-' + dois(1 + (i % 20))
      salvar('UNI-' + dois(i + 1), {
        bloco: '2026-UNICO',
        em_triagem_em: dia + ' ' + hora(0),
        proposta_pronta_em: dia + ' ' + hora(90),
      })
    }

    // ---------- PART: bloco com 19 casos ----------
    for (let i = 0; i < 19; i++) {
      const dia = '2026-06-' + dois(1 + (i % 19))
      salvar('PART-' + dois(i + 1), {
        bloco: '2026-PARCIAL',
        em_triagem_em: dia + ' ' + hora(0),
        proposta_pronta_em: dia + ' ' + hora(100),
      })
    }

    // ---------- META: dois blocos de 20 com redução de apenas 5% ----------
    for (let i = 0; i < 20; i++) {
      const dia = '2026-05-' + dois(1 + (i % 20))
      salvar('META-A' + dois(i + 1), {
        bloco: '2026-M1',
        em_triagem_em: dia + ' ' + hora(0),
        proposta_pronta_em: dia + ' ' + hora(100),
      })
    }
    for (let i = 0; i < 20; i++) {
      const dia = '2026-05-' + dois(1 + (i % 20))
      salvar('META-B' + dois(i + 1), {
        bloco: '2026-M2',
        em_triagem_em: dia + ' ' + hora(0),
        proposta_pronta_em: dia + ' ' + hora(95),
      })
    }

    // ---------- INV2: casos inválidos ----------
    // invertido
    salvar('INV2-INVERTIDO', {
      bloco: '2026-S2',
      em_triagem_em: '2026-09-10 12:00:00.000Z',
      proposta_pronta_em: '2026-09-10 10:00:00.000Z',
    })
    // sem proposta pronta
    salvar('INV2-SEM-FIM', {
      bloco: '2026-S2',
      em_triagem_em: '2026-09-10 10:00:00.000Z',
    })
    // no futuro
    salvar('INV2-FUTURO', {
      bloco: '2026-S2',
      em_triagem_em: '2030-01-01 10:00:00.000Z',
      proposta_pronta_em: '2030-01-01 11:00:00.000Z',
    })
    // sem bloco
    salvar('INV2-SEM-BLOCO', {
      em_triagem_em: '2026-09-10 10:00:00.000Z',
      proposta_pronta_em: '2026-09-10 11:00:00.000Z',
    })
  },
  (app) => {
    try {
      const rels = app.findRecordsByFilter('medicao_relatorios', 'id != ""', '', 1000, 0)
      for (const r of rels) app.delete(r)
    } catch (_) {}
    try {
      const marcos = app.findRecordsByFilter('medicao_marcos', 'id != ""', '', 2000, 0)
      for (const m of marcos) app.delete(m)
    } catch (_) {}
  },
)
