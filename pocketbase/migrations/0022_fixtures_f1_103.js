// F1-T041 / SPEC-1-103 — fixtures sintéticas dos casos-limite da triagem.
//
// Cada fixture existe para provar UM critério de aceite:
//   F1-103-SESC-COT-ABAIXO  CA-1-303/304  COTAÇÃO abaixo de R$ 25.000 → referência não elimina
//   F1-103-SESC-COT-ACIMA   CA-1-303/304  COTAÇÃO acima de R$ 25.000  → referência NÃO reprova
//   F1-103-SESC-PREG-ACIMA  CA-1-303      PREGÃO acima de R$ 25.000   → NÃO aplica regra de COTAÇÃO
//   F1-103-PET-RODIZIO      CA-1-304      Petronect rodízio          → faixa é referência, não corte
//   F1-103-PET-NORMAL       CA-1-304      Petronect fora de rodízio  → regra de rodízio não se aplica
//   F1-103-MISTO            CA-1-305      objeto misto               → REVISAO_HUMANA
//   F1-103-SEM-EQUIPE       CA-1-307      equipe não confirmada      → REVISAO_HUMANA sem decline
//   F1-103-PL-FORMULA       CA-1-304      PL 5% com valor alto       → em aberto, vai para a Cristina
//
// NENHUM dado real. Todos os clientes/objetos são sintéticos.
migrate(
  (app) => {
    const oportunidades = app.findCollectionByNameOrId('oportunidades')

    // responsável sintético já existente no sandbox
    let responsavel = null
    try {
      responsavel = app.findAuthRecordByEmail('users', 'prova.f1t039.admin@ameal.teste')
    } catch (_) {
      responsavel = null
    }
    if (!responsavel) {
      try {
        responsavel = app.findAuthRecordByEmail('users', 'prova.f1t036@ameal.teste')
      } catch (_) {
        responsavel = null
      }
    }
    const respId = responsavel ? responsavel.id : ''

    const fixture = (numero, canal, modalidade, objeto, valor) => {
      let existente = null
      try {
        existente = app.findFirstRecordByFilter('oportunidades', 'numero_oportunidade = {:n}', {
          n: numero,
        })
      } catch (_) {
        existente = null
      }
      if (existente) return existente.id

      const r = new Record(oportunidades)
      r.set('numero_oportunidade', numero)
      r.set('pasta', 'FIXTURE F1-103')
      r.set('canal', canal)
      r.set('origem', canal)
      r.set('modalidade', modalidade)
      r.set('status', 'NOVA')
      r.set('cliente', 'Cliente sintético F1-103')
      r.set('servico_objeto', objeto)
      r.set('solicitante', 'Solicitante sintético F1-103')
      r.set('data_inicio', '2026-11-20 00:00:00.000Z')
      r.set('data_fim', '2026-12-30 00:00:00.000Z')
      r.set('hora_encerramento', '17:00')
      r.set('vigencia', '12 meses')
      r.set('disputa', 'SIM')
      r.set('modo_envio', 'ELETRONICO')
      r.set('visita_prazo', '2026-11-25 00:00:00.000Z')
      r.set('prazo_esclarecimentos', '2026-11-23 00:00:00.000Z')
      if (respId) {
        r.set('responsavel', respId)
        r.set('responsavel_nome', 'Prova F1-T039 ADMIN')
      }
      if (valor !== null) r.set('valor_apresentado', valor)
      r.set('sequencia_alteracao', 0)
      app.save(r)
      return r.id
    }

    // CA-1-303/304 — COTAÇÃO: referência de R$ 25.000 nunca elimina
    fixture('F1-103-SESC-COT-ABAIXO', 'SESC', 'COTACAO', 'Manutenção preventiva (sintética)', 18000)
    fixture('F1-103-SESC-COT-ACIMA', 'SESC', 'COTACAO', 'Manutenção corretiva (sintética)', 47000)

    // CA-1-303 — PREGÃO acima de R$ 25.000 não herda regra de COTAÇÃO
    fixture('F1-103-SESC-PREG-ACIMA', 'SESC', 'PREGAO_ELETRONICO', 'Facilities (sintética)', 95000)

    // CA-1-304 — faixa R$ 170–180 mil só para Petronect rodízio
    fixture(
      'F1-103-PET-RODIZIO',
      'PETRONECT_DIRETO',
      'DISPENSA',
      'Rodízio de manutenção (sintética)',
      175000,
    )
    fixture(
      'F1-103-PET-NORMAL',
      'PETRONECT_DIRETO',
      'CONCORRENCIA',
      'Obra de montagem (sintética)',
      900000,
    )

    // CA-1-305 — objeto misto não classifica sozinho
    fixture(
      'F1-103-MISTO',
      'PETRONECT_PUBLICO',
      'PREGAO_ELETRONICO',
      'Ar-condicionado e instalação (sintética)',
      120000,
    )

    // CA-1-307 — equipe não confirmada não presume indisponibilidade
    fixture(
      'F1-103-SEM-EQUIPE',
      'PETRONECT_PUBLICO',
      'PREGAO_ELETRONICO',
      'Refrigeração industrial (sintética)',
      310000,
    )

    // CA-1-304 — 5% do PL com valor alto, permanece em aberto para a Cristina
    fixture(
      'F1-103-PL-FORMULA',
      'PETRONECT_DIRETO',
      'CONCORRENCIA',
      'Contrato de grande porte (sintética)',
      80000000,
    )
  },
  (app) => {
    const numeros = [
      'F1-103-SESC-COT-ABAIXO',
      'F1-103-SESC-COT-ACIMA',
      'F1-103-SESC-PREG-ACIMA',
      'F1-103-PET-RODIZIO',
      'F1-103-PET-NORMAL',
      'F1-103-MISTO',
      'F1-103-SEM-EQUIPE',
      'F1-103-PL-FORMULA',
    ]
    for (const n of numeros) {
      try {
        const r = app.findFirstRecordByFilter('oportunidades', 'numero_oportunidade = {:n}', {
          n,
        })
        if (r) app.delete(r)
      } catch (_) {}
    }
  },
)
