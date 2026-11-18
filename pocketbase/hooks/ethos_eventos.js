// F1-T044 / SPEC-1-105 — receptor de evento do Ethos no sandbox.
//
// Prova que a entrega autenticada chega e que repetição com o MESMO event_id
// não cria efeito lógico duplicado (RN-502). NÃO calcula proposta nem altera
// oportunidade — isso pertence à F1-T045.
routerAdd(
  'POST',
  '/backend/v1/ethos/eventos',
  (e) => {
    const token = String($secrets.get('F1_T044_ETHOS_EVENT_TOKEN') || '')
    const auth = String(e.request.header.get('Authorization') || '')
    const apresentado = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
    if (!token || !apresentado || $security.sha256(apresentado) !== $security.sha256(token)) {
      $app
        .logger()
        .warn('f1t044_ethos: credencial de evento rejeitada', 'configurada', Boolean(token))
      return e.unauthorizedError('credencial de evento ausente ou inválida')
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

    const body = e.requestInfo().body || {}
    if (body.event_type !== 'TRIAGE_RECHECK_REQUESTED') {
      return e.json(400, {
        ok: false,
        error: 'somente TRIAGE_RECHECK_REQUESTED é aceito na Fase 1',
        recebido: String(body.event_type || ''),
      })
    }
    const eventId = String(body.event_id || '').trim()
    if (!eventId) throw new BadRequestError('event_id obrigatório')

    // RN-502: repetição do mesmo event_id devolve o MESMO recibo.
    let anterior = null
    try {
      anterior = $app.findFirstRecordByData('triagem_ethos_recebidos', 'event_id', eventId)
    } catch (_) {
      anterior = null
    }
    if (anterior) {
      return e.json(200, {
        ok: true,
        repetido: true,
        event_id: eventId,
        recibo: anterior.id,
        entrega_numero: anterior.getInt('entrega_numero'),
        aviso: 'evento já recebido; mesmo recibo devolvido, sem novo efeito',
      })
    }

    const corpo = JSON.stringify(body)
    const colecao = $app.findCollectionByNameOrId('triagem_ethos_recebidos')
    const recibo = new Record(colecao)
    recibo.set('event_id', eventId)
    recibo.set('event_type', String(body.event_type))
    recibo.set('correlation_id', String(body.correlation_id || ''))
    recibo.set('opportunity_id', String(body.opportunity_id || ''))
    recibo.set('expected_version', Number(body.expected_version) || 0)
    recibo.set('payload_hash', $security.sha256(corpo))
    recibo.set('payload', corpo)
    recibo.set('entrega_numero', 1)
    recibo.set('nonce', nonce)
    $app.save(recibo)

    return e.json(202, {
      ok: true,
      repetido: false,
      event_id: eventId,
      recibo: recibo.id,
      entrega_numero: 1,
      aviso: 'Evento recebido pelo Ethos de sandbox. Nenhuma proposta é calculada nesta task.',
    })
  },
  $apis.bodyLimit(1048576),
)

// Consulta de recibos para a prova (ADMIN).
routerAdd(
  'GET',
  '/backend/v1/ethos/eventos',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN consulta os recibos')
    }
    const query = e.requestInfo().query || {}
    const eventId = String(query.event_id || '').trim()
    const filtro = eventId ? 'event_id = {:e}' : 'id != ""'
    const params = eventId ? { e: eventId } : {}
    const registros = $app.findRecordsByFilter(
      'triagem_ethos_recebidos',
      filtro,
      '-created',
      100,
      0,
      params,
    )
    const recibos = []
    for (const r of registros) {
      recibos.push({
        recibo: r.id,
        event_id: r.getString('event_id'),
        event_type: r.getString('event_type'),
        opportunity_id: r.getString('opportunity_id'),
        expected_version: r.getInt('expected_version'),
        payload_hash: r.getString('payload_hash'),
        entrega_numero: r.getInt('entrega_numero'),
        created: r.getString('created'),
      })
    }
    return e.json(200, { ok: true, total: recibos.length, recibos })
  },
  $apis.requireAuth(),
)
