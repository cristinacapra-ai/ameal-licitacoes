// F1-T044 / SPEC-1-105 — persistir e despachar SOMENTE a nova solicitação de triagem.
//
// Regras que este arquivo garante:
//   RN-501 — usuário autorizado gera UM evento durável TRIAGE_RECHECK_REQUESTED;
//            usuário sem acesso não gera evento nenhum.
//   RN-504 — timeout/erro antes da confirmação deixa estado recuperável e visível;
//            nada é marcado como entregue sem confirmação.
//   CA-1-506 — desligar o dispatcher mantém a fila e a revisão manual operacionais.
//
// O que este arquivo NÃO faz: não altera participação, status terminal, opt-in,
// não declina, não submete e não toca em portal externo (RN-505 fica na F1-T045).
//
// Toda a lógica vive DENTRO dos callbacks: o PocketBase executa cada rota em um
// pool de VM separado e não enxerga declarações de topo.

// ---------------------------------------------------------------------------
// Rota 1 — pedir nova triagem de uma oportunidade (USUARIO ou ADMIN)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/oportunidades/{id}/retriagem',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') {
      throw new ForbiddenError('perfil sem permissão para solicitar nova triagem')
    }

    const id = String(e.request.pathValue('id') || '')
    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('oportunidades', id)
    } catch (_) {
      throw new NotFoundError('oportunidade não encontrada')
    }

    const body = e.requestInfo().body || {}
    const motivo = String(body.motivo || '').trim()
    if (!motivo) throw new BadRequestError('informe o motivo da nova triagem')
    if (motivo.length > 500) throw new BadRequestError('motivo acima de 500 caracteres')

    // RN-501: versão divergente não cria evento — pede recarregar o registro.
    const versaoAtual = oportunidade.getInt('sequencia_alteracao')
    const veioVersao = body.expected_version
    if (veioVersao !== undefined && veioVersao !== null && veioVersao !== '') {
      const informada = Number(veioVersao)
      if (!Number.isFinite(informada)) throw new BadRequestError('expected_version inválida')
      if (informada !== versaoAtual) {
        return e.json(409, {
          ok: false,
          error: 'a oportunidade mudou desde que você abriu o registro',
          versao_atual: versaoAtual,
          acao: 'recarregue o registro e solicite novamente',
        })
      }
    }

    // chave de requisição: repetir o mesmo pedido não cria um segundo evento
    const chaveInformada = String(body.chave_requisicao || '').trim()
    const chave =
      chaveInformada ||
      $security
        .sha256(oportunidade.id + '|' + versaoAtual + '|' + auth.id + '|' + motivo)
        .slice(0, 64)

    let existente = null
    try {
      existente = $app.findFirstRecordByData('triagem_eventos', 'chave_requisicao', chave)
    } catch (_) {
      existente = null
    }
    if (existente) {
      return e.json(200, {
        ok: true,
        repetido: true,
        evento: existente.id,
        event_id: existente.getString('event_id'),
        correlation_id: existente.getString('correlation_id'),
        estado: existente.getString('estado'),
        aviso: 'este pedido já havia sido registrado; o evento é o mesmo',
      })
    }

    // regras/versões vigentes no momento do pedido (fotografia do contexto)
    let regrasVersao = []
    try {
      const todas = $app.findRecordsByFilter('triagem_regras', 'id != ""', 'codigo', 500, 0)
      const maior = {}
      for (const r of todas) {
        const c = r.getString('codigo')
        const v = r.getInt('versao')
        if (!maior[c] || v > maior[c]) maior[c] = v
      }
      for (const c in maior) regrasVersao.push(c + ':' + maior[c])
    } catch (_) {
      regrasVersao = []
    }

    const eventId = $security.randomString(32).toLowerCase()
    const correlationId =
      String(body.correlation_id || '').trim() || $security.randomString(24).toLowerCase()

    // Gravação do evento. Sem evento preservado, o pedido NÃO é confirmado.
    let evento = null
    try {
      const colecao = $app.findCollectionByNameOrId('triagem_eventos')
      evento = new Record(colecao)
      evento.set('event_id', eventId)
      evento.set('correlation_id', correlationId)
      evento.set('chave_requisicao', chave)
      evento.set('event_type', 'TRIAGE_RECHECK_REQUESTED')
      evento.set('oportunidade', oportunidade.id)
      evento.set('oportunidade_numero', oportunidade.getString('numero_oportunidade'))
      evento.set('expected_version', versaoAtual)
      evento.set('motivo', motivo)
      evento.set('ator', auth.id)
      evento.set('ator_nome', auth.getString('name') || auth.email() || auth.id)
      evento.set('canal', oportunidade.getString('canal'))
      evento.set('modalidade', oportunidade.getString('modalidade'))
      evento.set('regras_versao', JSON.stringify(regrasVersao))
      evento.set('estado', 'PENDENTE')
      evento.set('tentativas', 0)
      $app.save(evento)
    } catch (err) {
      $app.logger().error('f1t044: falha ao gravar evento', 'error', String(err))
      return e.internalServerError(
        'não foi possível registrar a solicitação; nada foi enviado e o pedido não foi confirmado',
      )
    }

    // O despacho automático só acontece se o dispatcher estiver LIGADO.
    // Desligado (padrão), o evento permanece PENDENTE e visível na fila.
    const ligado = String($secrets.get('F1_T044_DISPATCHER') || '').toUpperCase() === 'ON'
    let envio = { tentado: false, motivo: 'dispatcher desligado' }

    if (ligado) {
      const url = String($secrets.get('F1_T044_ETHOS_HANDLER_URL') || '').trim()
      const token = String($secrets.get('F1_T044_ETHOS_EVENT_TOKEN') || '').trim()
      if (!url || !token) {
        envio = { tentado: false, motivo: 'handler ou credencial de evento não configurados' }
      } else {
        const payload = {
          event_id: eventId,
          event_type: 'TRIAGE_RECHECK_REQUESTED',
          opportunity_id: oportunidade.id,
          opportunity_number: oportunidade.getString('numero_oportunidade'),
          expected_version: versaoAtual,
          canal: oportunidade.getString('canal'),
          modalidade: oportunidade.getString('modalidade'),
          regras: regrasVersao,
          motivo,
          correlation_id: correlationId,
        }
        const corpo = JSON.stringify(payload)
        const agora = Math.floor(Date.now() / 1000)
        try {
          const resp = $http.send({
            url,
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              Authorization: 'Bearer ' + token,
              'X-Ethos-Timestamp': String(agora),
              'X-Ethos-Nonce': $security.randomString(32).toLowerCase(),
            },
            body: corpo,
            timeout: 30,
          })
          evento.set('tentativas', evento.getInt('tentativas') + 1)
          evento.set('ultima_tentativa_em', new Date().toISOString())
          evento.set('payload_hash', $security.sha256(corpo))
          if (resp.statusCode >= 200 && resp.statusCode < 300) {
            evento.set('estado', 'CONFIRMADO')
            evento.set('ultimo_erro', '')
            envio = { tentado: true, confirmado: true, status: resp.statusCode }
          } else {
            evento.set('estado', 'FALHA_RETRY')
            evento.set('ultimo_erro', 'handler respondeu ' + resp.statusCode)
            envio = { tentado: true, confirmado: false, status: resp.statusCode }
          }
          $app.save(evento)
        } catch (err) {
          // RN-504: nada de sucesso inventado; fica recuperável com o MESMO event_id.
          evento.set('tentativas', evento.getInt('tentativas') + 1)
          evento.set('ultima_tentativa_em', new Date().toISOString())
          evento.set('estado', 'FALHA_RETRY')
          evento.set('ultimo_erro', 'sem confirmação em 30s ou erro de rede')
          $app.save(evento)
          envio = { tentado: true, confirmado: false, motivo: 'sem confirmação do handler' }
        }
      }
    }

    return e.json(201, {
      ok: true,
      repetido: false,
      evento: evento.id,
      event_id: eventId,
      correlation_id: correlationId,
      event_type: 'TRIAGE_RECHECK_REQUESTED',
      oportunidade: oportunidade.id,
      expected_version: versaoAtual,
      estado: evento.getString('estado'),
      despacho: envio,
      aviso:
        'Pedido registrado. A triagem vigente NÃO foi alterada: a proposta do Ethos, quando chegar, exige confirmação humana.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 2 — despachar eventos pendentes (ADMIN). Retry usa o MESMO event_id.
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/eventos/despachar',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN opera a fila de eventos')
    }

    const ligado = String($secrets.get('F1_T044_DISPATCHER') || '').toUpperCase() === 'ON'
    const url = String($secrets.get('F1_T044_ETHOS_HANDLER_URL') || '').trim()
    const token = String($secrets.get('F1_T044_ETHOS_EVENT_TOKEN') || '').trim()

    const pendentes = $app.findRecordsByFilter(
      'triagem_eventos',
      'estado = "PENDENTE" || estado = "FALHA_RETRY"',
      'created',
      50,
      0,
    )

    if (!ligado || !url || !token) {
      return e.json(200, {
        ok: true,
        dispatcher: 'DESLIGADO',
        motivo: !ligado
          ? 'dispatcher desligado por configuração'
          : 'handler ou credencial de evento não configurados',
        na_fila: pendentes.length,
        despachados: 0,
        aviso: 'A fila permanece intacta e a revisão manual continua funcionando.',
      })
    }

    let despachados = 0
    let falharam = 0
    for (const evento of pendentes) {
      const payload = {
        event_id: evento.getString('event_id'),
        event_type: 'TRIAGE_RECHECK_REQUESTED',
        opportunity_id: evento.getString('oportunidade'),
        opportunity_number: evento.getString('oportunidade_numero'),
        expected_version: evento.getInt('expected_version'),
        canal: evento.getString('canal'),
        modalidade: evento.getString('modalidade'),
        motivo: evento.getString('motivo'),
        correlation_id: evento.getString('correlation_id'),
      }
      const corpo = JSON.stringify(payload)
      evento.set('tentativas', evento.getInt('tentativas') + 1)
      evento.set('ultima_tentativa_em', new Date().toISOString())
      evento.set('payload_hash', $security.sha256(corpo))
      try {
        const resp = $http.send({
          url,
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            Authorization: 'Bearer ' + token,
            'X-Ethos-Timestamp': String(Math.floor(Date.now() / 1000)),
            'X-Ethos-Nonce': $security.randomString(32).toLowerCase(),
          },
          body: corpo,
          timeout: 30,
        })
        if (resp.statusCode >= 200 && resp.statusCode < 300) {
          evento.set('estado', 'CONFIRMADO')
          evento.set('ultimo_erro', '')
          despachados++
        } else {
          evento.set('estado', 'FALHA_RETRY')
          evento.set('ultimo_erro', 'handler respondeu ' + resp.statusCode)
          falharam++
        }
      } catch (err) {
        evento.set('estado', 'FALHA_RETRY')
        evento.set('ultimo_erro', 'sem confirmação em 30s ou erro de rede')
        falharam++
      }
      $app.save(evento)
    }

    return e.json(200, {
      ok: true,
      dispatcher: 'LIGADO',
      na_fila: pendentes.length,
      despachados,
      falharam,
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 3 — consultar a fila de eventos (ADMIN)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/eventos',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN consulta a fila de eventos')
    }

    const query = e.requestInfo().query || {}
    const estado = String(query.estado || '').trim()
    const filtro = estado ? 'estado = {:e}' : 'id != ""'
    const params = estado ? { e: estado } : {}

    const registros = $app.findRecordsByFilter(
      'triagem_eventos',
      filtro,
      '-created',
      100,
      0,
      params,
    )
    const eventos = []
    for (const r of registros) {
      eventos.push({
        evento: r.id,
        event_id: r.getString('event_id'),
        correlation_id: r.getString('correlation_id'),
        event_type: r.getString('event_type'),
        oportunidade: r.getString('oportunidade'),
        oportunidade_numero: r.getString('oportunidade_numero'),
        expected_version: r.getInt('expected_version'),
        estado: r.getString('estado'),
        tentativas: r.getInt('tentativas'),
        motivo: r.getString('motivo'),
        ator_nome: r.getString('ator_nome'),
        ultimo_erro: r.getString('ultimo_erro'),
        proposta_estado: r.getString('proposta_estado'),
        created: r.getString('created'),
      })
    }

    const ligado = String($secrets.get('F1_T044_DISPATCHER') || '').toUpperCase() === 'ON'
    return e.json(200, {
      ok: true,
      dispatcher: ligado ? 'LIGADO' : 'DESLIGADO',
      total: eventos.length,
      eventos,
      aviso:
        'Fila de eventos de triagem. Nenhum evento altera participação ou executa ação externa.',
    })
  },
  $apis.requireAuth(),
)
