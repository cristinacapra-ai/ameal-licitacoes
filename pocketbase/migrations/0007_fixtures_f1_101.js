// F1-T036 / SPEC-1-101 — fixtures sintéticas F1-101A (Petronect público) e F1-101C (SESC).
// Idempotente: repetir a migration não duplica. Nenhum dado real, nenhum documento interno.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('oportunidades')
    let responsavelId = ''
    try {
      responsavelId = app.findAuthRecordByEmail(
        '_pb_users_auth_',
        'usuario.sintetico@ameal.teste',
      ).id
    } catch (_) {
      responsavelId = ''
    }

    const agora = Date.now()
    const emHoras = (h) => new Date(agora + h * 3600 * 1000).toISOString()
    const diasAtras = (d) => new Date(agora - d * 86400 * 1000).toISOString()

    const fixtures = [
      {
        numero_oportunidade: 'F1-101A',
        pasta: 'SINTETICO-A',
        data_inicio: diasAtras(2),
        data_fim: emHoras(20),
        solicitante: 'Solicitante sintético A',
        modalidade: 'PREGAO_ELETRONICO',
        status: 'NOVA',
        cliente: 'Cliente sintético Alfa',
        servico_objeto: 'Manutenção de sistemas de climatização (fixture sintética)',
        hora_encerramento: '14:00',
        disputa: 'SIM',
        visita_prazo: emHoras(12),
        prazo_esclarecimentos: emHoras(6),
        vigencia: '12 meses',
        modo_envio: 'ELETRONICO',
        origem: 'PETRONECT_PUBLICO',
        canal: 'PETRONECT_PUBLICO',
        prioridade_base: 100,
      },
      {
        numero_oportunidade: 'F1-101C',
        pasta: 'SINTETICO-C',
        data_inicio: diasAtras(5),
        data_fim: emHoras(24 * 5),
        solicitante: 'Solicitante sintético C',
        modalidade: 'COTACAO',
        status: 'EM_TRIAGEM',
        cliente: 'Cliente sintético Beta',
        servico_objeto: 'Serviços de manutenção predial e facilities (fixture sintética)',
        hora_encerramento: '17:30',
        disputa: 'NAO',
        visita_prazo: emHoras(24 * 3),
        prazo_esclarecimentos: emHoras(24 * 2),
        vigencia: '6 meses',
        modo_envio: 'AMBOS',
        origem: 'SESC',
        canal: 'SESC',
        prioridade_base: 60,
      },
    ]

    for (const f of fixtures) {
      try {
        app.findFirstRecordByData('oportunidades', 'numero_oportunidade', f.numero_oportunidade)
        continue
      } catch (_) {}

      const record = new Record(collection)
      for (const [k, v] of Object.entries(f)) record.set(k, v)
      if (responsavelId) record.set('responsavel', responsavelId)
      else
        record.set(
          'responsavel',
          app.findAuthRecordByEmail('_pb_users_auth_', 'admin.sintetico@ameal.teste').id,
        )
      record.set('sequencia_alteracao', 1)
      app.save(record)
    }
  },
  (app) => {
    for (const numero of ['F1-101A', 'F1-101C']) {
      try {
        app.delete(app.findFirstRecordByData('oportunidades', 'numero_oportunidade', numero))
      } catch (_) {}
    }
  },
)
