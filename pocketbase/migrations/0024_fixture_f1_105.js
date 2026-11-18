// F1-T044 / SPEC-1-105 — fixture sintética da oportunidade que pede nova triagem.
//
// Existe para provar CA-1-501 (evento durável) e, na F1-T045, CA-1-503
// (resultado de versão antiga não substitui a versão atual).
// NENHUM dado real: cliente, objeto e números são inventados.
//
// ATENÇÃO: o callback NUNCA retorna valor. O PocketBase interpreta o retorno
// de uma migration como erro e a aplicação falha.
migrate(
  (app) => {
    const oportunidades = app.findCollectionByNameOrId('oportunidades')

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
    if (!responsavel) return
    const respId = responsavel.id

    let existente = null
    try {
      existente = app.findFirstRecordByFilter('oportunidades', 'numero_oportunidade = {:n}', {
        n: 'F1-105-RETRIAGEM',
      })
    } catch (_) {
      existente = null
    }
    if (existente) return

    const r = new Record(oportunidades)
    r.set('numero_oportunidade', 'F1-105-RETRIAGEM')
    r.set('pasta', 'FIXTURE F1-105')
    r.set('canal', 'PETRONECT_DIRETO')
    r.set('origem', 'PETRONECT_DIRETO')
    r.set('modalidade', 'CONCORRENCIA')
    r.set('status', 'EM_TRIAGEM')
    r.set('cliente', 'Cliente sintético F1-105')
    r.set('servico_objeto', 'Manutenção predial (sintética)')
    r.set('solicitante', 'Solicitante sintético F1-105')
    r.set('data_inicio', '2026-11-25 00:00:00.000Z')
    r.set('data_fim', '2027-01-30 00:00:00.000Z')
    r.set('hora_encerramento', '17:00')
    r.set('vigencia', '12 meses')
    r.set('disputa', 'SIM')
    r.set('modo_envio', 'ELETRONICO')
    r.set('visita_prazo', '2026-11-28 00:00:00.000Z')
    r.set('prazo_esclarecimentos', '2026-11-26 00:00:00.000Z')
    r.set('responsavel', respId)
    r.set('responsavel_nome', 'Prova F1-T039 ADMIN')
    r.set('valor_apresentado', 250000)
    r.set('sequencia_alteracao', 1)
    app.save(r)
  },
  (app) => {
    try {
      const r = app.findFirstRecordByFilter('oportunidades', 'numero_oportunidade = {:n}', {
        n: 'F1-105-RETRIAGEM',
      })
      if (r) app.delete(r)
    } catch (_) {}
  },
)
