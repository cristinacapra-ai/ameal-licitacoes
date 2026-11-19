// F1-T045 / SPEC-1-105 — caminho de volta do Ethos e confirmação humana.
//
// O que este arquivo garante:
//   RN-502 (CA-1-502) — três entregas do mesmo event_id produzem UMA proposta.
//                       Mesmo event_id com corpo diferente é conflito (409).
//   RN-503 (CA-1-503) — proposta ligada a versão antiga NÃO substitui a versão
//                       atual e não pode ser confirmada sobre ela.
//   RN-505 (CA-1-505) — proposta sem versão, sem critério/motivo ou que peça
//                       ação externa NÃO é aplicada: fica em exceção.
//   CA-1-506 — a proposta só vira triagem vigente com confirmação HUMANA;
//              o sistema nunca aplica sozinho.
//
// Nenhuma ação externa existe aqui: não há declínio, opt-in, submissão ou clique.
// Toda a lógica vive DENTRO dos callbacks (pool de VM por rota).

// ---------------------------------------------------------------------------
// Rota 1 — receber a proposta de triagem devolvida pelo Ethos
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/ethos/triagem-propostas',
  (e) => {
    const token = String($secrets.get('F1_T045_ETHOS_RESULT_TOKEN') || '')
    const auth = String(e.request.header.get('Authorization') || '')
    const apresentado = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
    if (!token || !apresentado || $security.sha256(apresentado) !== $security.sha256(token)) {
      $app
        .logger()
        .warn('f1t045_ethos: credencial de retorno rejeitada', 'configurada', Boolean(token))
      return e.unauthorizedError('credencial de retorno ausente ou inválida')
    }

    const tsRaw = String(e.request.header.get('X-Ethos-Timestamp') || '')
    const nonce = String(e.request.header.get('X-Ethos-Nonce') || '')
    const ts = Number(tsRaw)
    const agora = Math.floor(Date.now() / 1000)
    if (!tsRaw || !Number.isFinite(ts) || Math.abs(agora - ts) > 300) {
      return e.unauthorizedError('timestamp fora da janela de 300 segundos')
    }
    if (!/^[a-z0-9]{16,128}$/i.test(nonce)) {
      return e.unauthorizedError('nonce ausente ou inválido')
    }
    let naoRepetido = null
    try {
      naoRepetido = $app.findFirstRecordByData('triagem_ethos_recebidos', 'nonce', nonce)
    } catch (_) {
      naoRepetido = null
    }
    if (naoRepetido) return e.unauthorizedError('nonce já utilizado')
    try {
      const col = $app.findCollectionByNameOrId('triagem_ethos_recebidos')
      const rec = new Record(col)
      rec.set('event_id', 'RESULT:' + String((e.requestInfo().body || {}).event_id || ''))
      rec.set('event_type', 'TRIAGE_RESULT_RECEIVED')
      rec.set('nonce', nonce)
      rec.set('entrega_numero', 1)
      $app.save(rec)
    } catch (_) {}

    const body = e.requestInfo().body || {}
    const eventId = String(body.event_id || '').trim()
    const resultId = String(body.result_id || '').trim()
    if (!eventId) throw new BadRequestError('event_id obrigatório')
    if (!resultId) throw new BadRequestError('result_id obrigatório')

    // DEFEITO PEGO NA PROVA: o PocketBase entrega o corpo como mapa, e a ordem
    // das chaves muda entre requisições. Hash sobre JSON.stringify cru dava
    // "conteúdo diferente" para o MESMO corpo. Serialização canônica resolve.
    const canonico = (v) => {
      if (v === null || typeof v !== 'object') return JSON.stringify(v)
      if (Array.isArray(v)) {
        const itens = []
        for (let i = 0; i < v.length; i++) itens.push(canonico(v[i]))
        return '[' + itens.join(',') + ']'
      }
      const chaves = []
      for (const k in v) chaves.push(k)
      chaves.sort()
      const partes = []
      for (let i = 0; i < chaves.length; i++) {
        const k = chaves[i]
        partes.push(JSON.stringify(k) + ':' + canonico(v[k]))
      }
      return '{' + partes.join(',') + '}'
    }
    const corpo = canonico(body)
    const hash = $security.sha256(corpo)

    // RN-502 — repetição do mesmo event_id devolve a MESMA proposta.
    let existente = null
    try {
      existente = $app.findFirstRecordByData('triagem_propostas', 'event_id', eventId)
    } catch (_) {
      existente = null
    }
    if (existente) {
      // Um retorno em EXCEÇÃO não é proposta válida: o Ethos corrigiu o corpo e
      // reenviou com o mesmo event_id. Isso é permitido — a exceção é substituída.
      // Se fosse 409, um erro de esquema travaria o evento para sempre.
      if (existente.getString('estado') === 'EXCECAO') {
        if (existente.getString('payload_hash') !== hash) {
          try {
            $app.delete(existente)
          } catch (err) {
            $app
              .logger()
              .error('f1t045: não foi possível substituir a exceção', 'error', String(err))
          }
          existente = null
        }
      }
    }
    if (existente) {
      if (existente.getString('payload_hash') !== hash) {
        return e.json(409, {
          ok: false,
          error: 'mesmo event_id com conteúdo diferente',
          acao: 'o Ethos deve reenviar exatamente o mesmo corpo ou usar um event_id novo',
          proposta: existente.id,
        })
      }
      const entregas = existente.getInt('entregas') + 1
      existente.set('entregas', entregas)
      $app.save(existente)
      return e.json(200, {
        ok: true,
        repetido: true,
        proposta: existente.id,
        result_id: existente.getString('result_id'),
        estado: existente.getString('estado'),
        entregas,
        aviso: 'mesma proposta devolvida; nenhum efeito novo foi criado',
      })
    }

    // o evento precisa existir no portal
    let evento = null
    try {
      evento = $app.findFirstRecordByData('triagem_eventos', 'event_id', eventId)
    } catch (_) {
      evento = null
    }
    if (!evento) {
      return e.json(404, {
        ok: false,
        error: 'event_id desconhecido no portal',
        aviso: 'o retorno é descartado; nenhuma proposta é criada',
      })
    }

    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('oportunidades', evento.getString('oportunidade'))
    } catch (_) {
      oportunidade = null
    }
    if (!oportunidade) {
      return e.json(404, { ok: false, error: 'oportunidade do evento não existe mais' })
    }

    // RN-505 — validação de conteúdo ANTES de persistir como proposta válida.
    const problemas = []
    const recomendacao = String(body.recomendacao || '')
      .trim()
      .toUpperCase()
    if (['APTO', 'NAO_APTO', 'REVISAO_HUMANA'].indexOf(recomendacao) === -1) {
      problemas.push('recomendação ausente ou fora de APTO/NAO_APTO/REVISAO_HUMANA')
    }
    const veioVersao = body.expected_version
    if (veioVersao === undefined || veioVersao === null || veioVersao === '') {
      problemas.push('expected_version ausente')
    } else if (!Number.isFinite(Number(veioVersao))) {
      problemas.push('expected_version inválida')
    }
    const criterios = Array.isArray(body.criterios) ? body.criterios : []
    if (!criterios.length) {
      problemas.push('nenhum critério informado')
    } else {
      for (let i = 0; i < criterios.length; i++) {
        const c = criterios[i] || {}
        if (!c.regra) problemas.push('critério ' + (i + 1) + ' sem regra')
        if (c.versao === undefined || c.versao === null || c.versao === '') {
          problemas.push('critério ' + (i + 1) + ' sem versão da regra')
        }
        if (!c.motivo) problemas.push('critério ' + (i + 1) + ' sem motivo')
      }
    }

    // RN-505 — retorno que peça ação externa é recusado, sem efeito nenhum.
    const proibidos = [
      'acao_externa',
      'external_action',
      'declinar',
      'decline',
      'submeter',
      'submit',
      'opt_in',
      'optin',
      'clicar',
      'click',
    ]
    const pedidosExternos = []
    for (let i = 0; i < proibidos.length; i++) {
      const chave = proibidos[i]
      if (
        body[chave] !== undefined &&
        body[chave] !== null &&
        body[chave] !== false &&
        body[chave] !== ''
      ) {
        pedidosExternos.push(chave)
      }
    }
    for (let i = 0; i < criterios.length; i++) {
      const c = criterios[i] || {}
      for (let j = 0; j < proibidos.length; j++) {
        const chave = proibidos[j]
        if (c[chave] !== undefined && c[chave] !== null && c[chave] !== false && c[chave] !== '') {
          pedidosExternos.push('criterio[' + (i + 1) + '].' + chave)
        }
      }
    }

    if (pedidosExternos.length) {
      // nem proposta válida, nem efeito: registro de exceção e recusa explícita.
      const colExc = $app.findCollectionByNameOrId('triagem_propostas')
      const exc = new Record(colExc)
      exc.set('event_id', eventId)
      exc.set('result_id', resultId)
      exc.set('correlation_id', String(body.correlation_id || ''))
      exc.set('oportunidade', oportunidade.id)
      exc.set('oportunidade_numero', oportunidade.getString('numero_oportunidade'))
      exc.set('expected_version', Number(veioVersao) || 0)
      exc.set('versao_vigente_no_recebimento', oportunidade.getInt('sequencia_alteracao'))
      exc.set('payload_hash', hash)
      exc.set('payload', corpo)
      exc.set('estado', 'EXCECAO')
      exc.set('desatualizada', false)
      exc.set('entregas', 1)
      exc.set('motivo_excecao', 'retorno pede ação externa proibida: ' + pedidosExternos.join(', '))
      $app.save(exc)
      return e.json(422, {
        ok: false,
        error: 'retorno recusado: pede ação externa, que a Fase 1 não executa',
        campos_proibidos: pedidosExternos,
        proposta: exc.id,
        estado: 'EXCECAO',
        aviso: 'nenhuma ação externa foi executada e a triagem vigente não mudou',
      })
    }

    if (problemas.length) {
      const colExc = $app.findCollectionByNameOrId('triagem_propostas')
      const exc = new Record(colExc)
      exc.set('event_id', eventId)
      exc.set('result_id', resultId)
      exc.set('correlation_id', String(body.correlation_id || ''))
      exc.set('oportunidade', oportunidade.id)
      exc.set('oportunidade_numero', oportunidade.getString('numero_oportunidade'))
      exc.set('expected_version', Number(veioVersao) || 0)
      exc.set('versao_vigente_no_recebimento', oportunidade.getInt('sequencia_alteracao'))
      exc.set('payload_hash', hash)
      exc.set('payload', corpo)
      exc.set('estado', 'EXCECAO')
      exc.set('desatualizada', false)
      exc.set('entregas', 1)
      exc.set('motivo_excecao', problemas.slice(0, 6).join('; '))
      $app.save(exc)
      return e.json(422, {
        ok: false,
        error: 'retorno com problema de esquema: não vira proposta aplicável',
        problemas,
        proposta: exc.id,
        estado: 'EXCECAO',
        aviso: 'a triagem vigente não foi alterada',
      })
    }

    // RN-503 — proposta de versão antiga não substitui a atual.
    const versaoProposta = Number(veioVersao)
    const versaoAtual = oportunidade.getInt('sequencia_alteracao')
    const desatualizada = versaoProposta !== versaoAtual

    const col = $app.findCollectionByNameOrId('triagem_propostas')
    const proposta = new Record(col)
    proposta.set('event_id', eventId)
    proposta.set('result_id', resultId)
    proposta.set('correlation_id', String(body.correlation_id || ''))
    proposta.set('oportunidade', oportunidade.id)
    proposta.set('oportunidade_numero', oportunidade.getString('numero_oportunidade'))
    proposta.set('expected_version', versaoProposta)
    proposta.set('versao_vigente_no_recebimento', versaoAtual)
    proposta.set('recomendacao', recomendacao)
    proposta.set('criterios', JSON.stringify(criterios))
    proposta.set('faltantes', JSON.stringify(body.faltantes || []))
    proposta.set('evaluated_at', String(body.evaluated_at || ''))
    proposta.set('payload_hash', hash)
    proposta.set('payload', corpo)
    proposta.set('estado', 'AGUARDANDO_CONFIRMACAO')
    proposta.set('desatualizada', desatualizada)
    proposta.set('entregas', 1)
    $app.save(proposta)

    return e.json(201, {
      ok: true,
      repetido: false,
      proposta: proposta.id,
      recomendacao,
      estado: 'AGUARDANDO_CONFIRMACAO',
      desatualizada,
      versao_proposta: versaoProposta,
      versao_atual: versaoAtual,
      aviso: desatualizada
        ? 'Esta proposta se refere a uma versão antiga e NÃO pode ser confirmada. Peça nova triagem da versão atual.'
        : 'Proposta registrada aguardando confirmação humana. Nada foi aplicado à triagem vigente.',
    })
  },
  $apis.bodyLimit(1048576),
)

// ---------------------------------------------------------------------------
// Rota 2 — propostas de uma oportunidade (ADMIN ou USUARIO)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/oportunidades/{id}/propostas',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') throw new ForbiddenError('perfil sem acesso')

    const id = String(e.request.pathValue('id') || '')
    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('oportunidades', id)
    } catch (_) {
      throw new NotFoundError('oportunidade não encontrada')
    }

    const registros = $app.findRecordsByFilter(
      'triagem_propostas',
      'oportunidade = {:o}',
      '-created',
      50,
      0,
      { o: oportunidade.id },
    )
    const propostas = []
    for (const r of registros) {
      let crits = []
      try {
        crits = JSON.parse(r.getString('criterios') || '[]')
      } catch (_) {
        crits = []
      }
      propostas.push({
        proposta: r.id,
        event_id: r.getString('event_id'),
        result_id: r.getString('result_id'),
        recomendacao: r.getString('recomendacao'),
        estado: r.getString('estado'),
        desatualizada: r.getBool('desatualizada'),
        expected_version: r.getInt('expected_version'),
        versao_vigente_no_recebimento: r.getInt('versao_vigente_no_recebimento'),
        entregas: r.getInt('entregas'),
        criterios: crits,
        faltantes: (function () {
          try {
            return JSON.parse(r.getString('faltantes') || '[]')
          } catch (_) {
            return []
          }
        })(),
        motivo_excecao: r.getString('motivo_excecao'),
        confirmada_por_nome: r.getString('confirmada_por_nome'),
        confirmada_em: r.getString('confirmada_em'),
        created: r.getString('created'),
      })
    }

    return e.json(200, {
      ok: true,
      oportunidade: oportunidade.id,
      versao_atual: oportunidade.getInt('sequencia_alteracao'),
      total: propostas.length,
      propostas,
      aviso: 'Proposta do Ethos não altera a triagem vigente: só a confirmação humana aplica.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 3 — confirmação ou recusa HUMANA da proposta
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/propostas/{id}/decidir',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') {
      throw new ForbiddenError('perfil sem permissão para decidir proposta')
    }

    const id = String(e.request.pathValue('id') || '')
    let proposta = null
    try {
      proposta = $app.findRecordById('triagem_propostas', id)
    } catch (_) {
      throw new NotFoundError('proposta não encontrada')
    }

    const body = e.requestInfo().body || {}
    const decisao = String(body.decisao || '')
      .trim()
      .toUpperCase()
    if (decisao !== 'CONFIRMAR' && decisao !== 'RECUSAR') {
      throw new BadRequestError('decisao deve ser CONFIRMAR ou RECUSAR')
    }
    const motivo = String(body.motivo || '').trim()
    if (decisao === 'RECUSAR' && !motivo) {
      throw new BadRequestError('recusar exige motivo')
    }

    const estadoAtual = proposta.getString('estado')
    if (estadoAtual === 'CONFIRMADA' || estadoAtual === 'RECUSADA') {
      return e.json(409, {
        ok: false,
        error: 'esta proposta já foi decidida',
        estado: estadoAtual,
        acao: 'consulte as propostas da oportunidade',
      })
    }
    if (estadoAtual === 'EXCECAO') {
      return e.json(409, {
        ok: false,
        error: 'proposta em exceção não pode ser confirmada',
        motivo_excecao: proposta.getString('motivo_excecao'),
      })
    }

    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('oportunidades', proposta.getString('oportunidade'))
    } catch (_) {
      throw new NotFoundError('oportunidade da proposta não existe mais')
    }

    // CA-1-503 — versão antiga nunca substitui a vigente.
    if (decisao === 'CONFIRMAR') {
      if (proposta.getBool('desatualizada')) {
        return e.json(409, {
          ok: false,
          error: 'proposta de versão antiga não pode ser confirmada',
          versao_proposta: proposta.getInt('expected_version'),
          versao_atual: oportunidade.getInt('sequencia_alteracao'),
          acao: 'solicite nova triagem da versão atual',
        })
      }
      const versaoProposta = proposta.getInt('expected_version')
      const versaoAtual = oportunidade.getInt('sequencia_alteracao')
      if (versaoProposta !== versaoAtual) {
        proposta.set('desatualizada', true)
        $app.save(proposta)
        return e.json(409, {
          ok: false,
          error: 'a oportunidade mudou desde esta proposta',
          versao_proposta: versaoProposta,
          versao_atual: versaoAtual,
          acao: 'solicite nova triagem da versão atual',
        })
      }
    }

    const agoraIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'

    if (decisao === 'RECUSAR') {
      proposta.set('estado', 'RECUSADA')
      proposta.set('decisao_humana', 'RECUSAR')
      proposta.set('decisao_motivo', motivo)
      proposta.set('confirmada_por', auth.id)
      proposta.set('confirmada_por_nome', auth.getString('name') || auth.email() || auth.id)
      proposta.set('confirmada_em', agoraIso)
      $app.save(proposta)
      return e.json(200, {
        ok: true,
        proposta: proposta.id,
        estado: 'RECUSADA',
        aviso: 'Proposta recusada. A triagem vigente permanece como estava.',
      })
    }

    // CONFIRMAR: aplica a proposta como triagem da oportunidade, com trilha.
    const anterior = {
      status: oportunidade.getString('status'),
      resultado: oportunidade.getString('resultado'),
      versao: oportunidade.getInt('sequencia_alteracao'),
      recomendacao_vigente: oportunidade.getString('recomendacao_triagem') || '',
    }

    proposta.set('estado', 'CONFIRMADA')
    proposta.set('decisao_humana', 'CONFIRMAR')
    proposta.set('decisao_motivo', motivo)
    proposta.set('confirmada_por', auth.id)
    proposta.set('confirmada_por_nome', auth.getString('name') || auth.email() || auth.id)
    proposta.set('confirmada_em', agoraIso)
    proposta.set('triagem_anterior', JSON.stringify(anterior))
    proposta.set(
      'triagem_nova',
      JSON.stringify({
        recomendacao: proposta.getString('recomendacao'),
        criterios: proposta.getString('criterios'),
      }),
    )
    $app.save(proposta)

    // trilha na mesma operação (padrão da F1-T037)
    try {
      const colHist = $app.findCollectionByNameOrId('oportunidade_historico')
      const h = new Record(colHist)
      h.set('oportunidade', oportunidade.id)
      h.set('autor', auth.id)
      h.set('autor_nome', auth.getString('name') || auth.email() || auth.id)
      h.set('campo', 'resultado')
      h.set('valor_anterior', anterior.resultado || '')
      h.set('valor_novo', proposta.getString('recomendacao'))
      h.set('motivo', 'confirmação humana de proposta do Ethos')
      h.set('correlation_id', proposta.getString('correlation_id'))
      h.set('versao_anterior', anterior.versao)
      h.set('versao_nova', anterior.versao + 1)
      $app.save(h)
    } catch (err) {
      $app.logger().error('f1t045: trilha não gravada', 'error', String(err))
    }

    oportunidade.set('sequencia_alteracao', anterior.versao + 1)
    oportunidade.set('resultado', proposta.getString('recomendacao'))
    $app.save(oportunidade)

    return e.json(200, {
      ok: true,
      proposta: proposta.id,
      estado: 'CONFIRMADA',
      confirmada_por: auth.getString('name') || auth.email() || auth.id,
      versao_anterior: anterior.versao,
      versao_nova: anterior.versao + 1,
      aviso:
        'Proposta confirmada por pessoa autorizada. Antes e depois preservados; nenhuma ação externa foi executada.',
    })
  },
  $apis.requireAuth(),
)
