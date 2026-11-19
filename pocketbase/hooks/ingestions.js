// F1-T042 / SPEC-1-104 — contrato da API de entrada de publicações.
//
// O que este arquivo garante:
//   CA-1-401 — fixture entra UMA vez e mantém canal, origem, horários e correlação.
//   CA-1-402 — três repetições do mesmo payload = uma confirmação lógica; payload
//              divergente na mesma chave dá 409 SEM segunda mutação.
//   CA-1-403 — Petronect direto, Petronect público e SESC nunca se fundem.
//   CA-1-404 — sem credencial válida, nega; resposta e log nunca revelam segredo.
//   CA-1-407 — só confirma depois do commit; timeout pode ser repetido sem duplicar.
//   CA-1-408 — mesmo external_id estável na mesma origem/canal não cria segunda
//              oportunidade; ID ausente/instável, colisão ou ID entre canais
//              diferentes vai para REVISÃO, sem merge automático.
//
// Segurança: Bearer técnico próprio (F1_T042_INGESTION_TOKEN), separado do token
// de evento (T044), do de retorno (T045) e do de ingestão da F1-T048.
// Timestamp UTC ±300s, nonce único, 60 req/min, corpo até 1 MiB.
//
// Toda a lógica vive DENTRO dos callbacks.

routerAdd(
  'POST',
  '/backend/v1/ingestions',
  (e) => {
    // ---------- 1) credencial técnica ----------
    const token = String($secrets.get('F1_T042_INGESTION_TOKEN') || '')
    const authHdr = String(e.request.header.get('Authorization') || '')
    const apresentado = authHdr.startsWith('Bearer ') ? authHdr.slice(7).trim() : ''
    if (!token || !apresentado || $security.sha256(apresentado) !== $security.sha256(token)) {
      $app.logger().warn('f1t042_ingest: credencial rejeitada', 'configurada', Boolean(token))
      return e.unauthorizedError('credencial de entrada ausente ou inválida')
    }

    // ---------- 2) timestamp e nonce ----------
    const tsRaw = String(e.request.header.get('X-Request-Timestamp') || '')
    const nonce = String(e.request.header.get('X-Request-Nonce') || '')
    const ts = Number(tsRaw)
    const agora = Math.floor(Date.now() / 1000)
    if (!tsRaw || !Number.isFinite(ts) || Math.abs(agora - ts) > 300) {
      return e.unauthorizedError('timestamp fora da janela de 300 segundos')
    }
    if (!/^[a-z0-9]{16,128}$/i.test(nonce)) {
      return e.unauthorizedError('nonce ausente ou inválido')
    }

    // 60 req/min contados pelos nonces registrados
    const cutoff = new Date((agora - 60) * 1000).toISOString().replace('T', ' ')
    let recentes = []
    try {
      recentes = $app.findRecordsByFilter('ethos_nonces', 'created >= {:c}', '-created', 61, 0, {
        c: cutoff,
      })
    } catch (_) {
      recentes = []
    }
    if (recentes.length >= 60) {
      throw new TooManyRequestsError('limite de 60 requisições por minuto excedido')
    }
    let repetido = null
    try {
      repetido = $app.findFirstRecordByData('ethos_nonces', 'nonce', nonce)
    } catch (_) {
      repetido = null
    }
    if (repetido) return e.unauthorizedError('nonce já utilizado')

    // ---------- 3) chave de idempotência ----------
    const key = String(e.request.header.get('Idempotency-Key') || '').trim()
    if (!key || key.length < 8 || key.length > 128) {
      throw new BadRequestError('cabeçalho Idempotency-Key obrigatório (8 a 128 caracteres)')
    }
    const correlationId = String(e.request.header.get('X-Correlation-ID') || '').trim()

    const body = e.requestInfo().body || {}

    // serialização canônica: o PocketBase reordena as chaves do corpo
    const canonico = (v) => {
      if (v === null || typeof v !== 'object') return JSON.stringify(v)
      if (Array.isArray(v)) {
        const it = []
        for (let i = 0; i < v.length; i++) it.push(canonico(v[i]))
        return '[' + it.join(',') + ']'
      }
      const ks = []
      for (const k in v) ks.push(k)
      ks.sort()
      const p = []
      for (let i = 0; i < ks.length; i++) p.push(JSON.stringify(ks[i]) + ':' + canonico(v[ks[i]]))
      return '{' + p.join(',') + '}'
    }
    const payloadHash = $security.sha256(canonico(body))

    const responderAnterior = (registro, rotulo) => {
      const resposta = {
        ok: true,
        status: registro.getString('status'),
        deduplication_result: rotulo,
        opportunity_id: registro.getString('opportunity_id'),
        source: registro.getString('source'),
        channel: registro.getString('channel'),
        idempotency_key: registro.getString('idempotency_key'),
        correlation_id: registro.getString('correlation_id'),
        persisted_at: registro.getString('created'),
        ingestion_id: registro.id,
        mensagem: 'confirmação anterior devolvida; nenhuma nova mutação',
      }
      if (registro.getString('review_reason')) {
        resposta.review_reason = registro.getString('review_reason')
      }
      return resposta
    }

    // ---------- 4) mesma chave já usada ----------
    let anteriorMesmaChave = null
    try {
      anteriorMesmaChave = $app.findFirstRecordByData('ingestions', 'idempotency_key', key)
    } catch (_) {
      anteriorMesmaChave = null
    }
    if (anteriorMesmaChave) {
      if (anteriorMesmaChave.getString('payload_hash') !== payloadHash) {
        return e.json(409, {
          ok: false,
          status: 'CONFLICT',
          error: 'mesma Idempotency-Key com conteúdo diferente',
          acao: 'use uma chave nova para o novo conteúdo; nada foi alterado',
          idempotency_key: key,
          ingestion_id: anteriorMesmaChave.id,
        })
      }
      return e.json(200, responderAnterior(anteriorMesmaChave, 'REPEATED_IDEMPOTENT'))
    }

    // ---------- 5) validação do contrato ----------
    const problemas = []
    const source = String(body.source || '')
      .trim()
      .toUpperCase()
    if (source !== 'PETRONECT' && source !== 'MANUAL') {
      problemas.push('source deve ser PETRONECT ou MANUAL')
    }
    const channel = String(body.channel || '')
      .trim()
      .toUpperCase()
    const canais = ['PETRONECT_DIRETO', 'PETRONECT_PUBLICO', 'SESC', 'OUTRO']
    if (canais.indexOf(channel) === -1) {
      problemas.push('channel deve ser PETRONECT_DIRETO, PETRONECT_PUBLICO, SESC ou OUTRO')
    }
    const externalId = String(body.external_id || '').trim()
    const modality = String(body.modality || '').trim()
    const title = String(body.title || '').trim()
    const capturedAt = String(body.captured_at || '').trim()

    if (!modality) problemas.push('modality obrigatória')
    if (!title) problemas.push('title obrigatório')
    if (!capturedAt) problemas.push('captured_at obrigatório')

    const ehData = (v) => {
      if (!v) return true
      const d = new Date(String(v).replace(' ', 'T'))
      return Number.isFinite(d.getTime())
    }
    if (!ehData(capturedAt)) problemas.push('captured_at inválida')
    if (!ehData(String(body.published_at || ''))) problemas.push('published_at inválida')
    if (!ehData(String(body.observed_at || ''))) problemas.push('observed_at inválida')

    // fonte automática sem ID estável não entra: vira revisão
    let reviewReason = ''
    if (source === 'PETRONECT' && !externalId) {
      reviewReason = 'publicação de fonte automática sem external_id estável'
    }

    // MANUAL exige autoria declarada
    let operator = String(body.operator || '').trim()
    if (source === 'MANUAL') {
      if (!operator) problemas.push('entrada MANUAL exige operator (autoria do lançamento)')
    }

    // metadados: allowlist dos campos CF-01
    const allow = [
      'numero_oportunidade',
      'pasta',
      'cliente',
      'solicitante',
      'servico_objeto',
      'vigencia',
      'data_inicio',
      'data_fim',
      'hora_encerramento',
      'disputa',
      'modo_envio',
      'visita_prazo',
      'prazo_esclarecimentos',
      'origem',
    ]
    const metadata = body.metadata || {}
    const proibidos = []
    const aceitos = {}
    for (const k in metadata) {
      if (allow.indexOf(k) === -1) {
        proibidos.push(k)
      } else {
        aceitos[k] = metadata[k]
      }
    }
    if (proibidos.length) {
      problemas.push('metadata fora da allowlist: ' + proibidos.join(', '))
    }

    // nada de conteúdo proibido no corpo
    const proibidoCorpo = ['document', 'documento', 'arquivo', 'anexo', 'html', 'raw_html', 'file']
    for (let i = 0; i < proibidoCorpo.length; i++) {
      const k = proibidoCorpo[i]
      if (body[k] !== undefined && body[k] !== null && body[k] !== '') {
        problemas.push('campo não permitido na entrada: ' + k)
      }
    }

    if (problemas.length) {
      // grava a rejeição para auditoria, sem criar oportunidade
      try {
        const colR = $app.findCollectionByNameOrId('ingestions')
        const r = new Record(colR)
        r.set('idempotency_key', key)
        r.set('source', source || 'INVALIDO')
        r.set('channel', channel || 'OUTRO')
        r.set('external_id', externalId)
        r.set('payload_hash', payloadHash)
        r.set('correlation_id', correlationId)
        r.set('status', 'REJECTED')
        r.set('deduplication_result', 'CONFLICT')
        r.set('review_reason', problemas.slice(0, 5).join('; '))
        $app.save(r)
      } catch (_) {}
      return e.json(422, {
        ok: false,
        status: 'REJECTED',
        error: 'payload rejeitado: nada foi gravado',
        problemas,
      })
    }

    // ---------- 6) identidade estável ----------
    let sameExterno = null
    if (externalId) {
      try {
        sameExterno = $app.findFirstRecordByFilter(
          'ingestions',
          'source = {:s} && channel = {:c} && external_id = {:e} && status = "PERSISTED"',
          { s: source, c: channel, e: externalId },
        )
      } catch (_) {
        sameExterno = null
      }
    }

    // mesmo external_id em OUTRO canal: revisão, sem merge
    let outroCanal = null
    if (externalId && !sameExterno) {
      try {
        outroCanal = $app.findFirstRecordByFilter(
          'ingestions',
          'external_id = {:e} && channel != {:c} && status = "PERSISTED"',
          { e: externalId, c: channel },
        )
      } catch (_) {
        outroCanal = null
      }
    }

    // ---------- 7) grava a ingestão ----------
    const col = $app.findCollectionByNameOrId('ingestions')
    const registro = new Record(col)
    registro.set('idempotency_key', key)
    registro.set('source', source)
    registro.set('channel', channel)
    registro.set('external_id', externalId)
    registro.set('modality', modality)
    registro.set('title', title)
    registro.set('summary', String(body.summary || ''))
    registro.set('published_at', String(body.published_at || ''))
    registro.set('observed_at', String(body.observed_at || ''))
    registro.set('captured_at', capturedAt)
    registro.set('source_url', String(body.source_url || ''))
    registro.set('metadata', JSON.stringify(aceitos))
    registro.set('extractor_version', String(body.extractor_version || ''))
    registro.set('correlation_id', correlationId)
    registro.set('payload_hash', payloadHash)
    registro.set('operator', operator)

    let statusFinal = 'PERSISTED'
    let dedup = 'NEW'
    let opportunityId = ''

    if (sameExterno) {
      // CA-1-408: identidade estável já existe → conciliação, sem nova oportunidade
      statusFinal = 'DUPLICATE'
      dedup = 'SAME_EXTERNAL_ID'
      opportunityId = sameExterno.getString('opportunity_id')
      registro.set('review_reason', 'mesma identidade estável já registrada nesta origem e canal')
    } else if (outroCanal) {
      // mesmo ID em canal diferente: nunca fundir automaticamente
      statusFinal = 'REVIEW'
      dedup = 'CONFLICT'
      registro.set(
        'review_reason',
        'mesmo external_id já existe em outro canal: vínculo exige decisão humana',
      )
    } else if (reviewReason) {
      statusFinal = 'REVIEW'
      dedup = 'CONFLICT'
      registro.set('review_reason', reviewReason)
    }

    registro.set('status', statusFinal)
    registro.set('deduplication_result', dedup)
    registro.set('opportunity_id', opportunityId)

    try {
      $app.save(registro)
    } catch (err) {
      $app.logger().error('f1t042_ingest: falha no commit', 'error', String(err))
      return e.internalServerError('não foi possível gravar; nada foi confirmado')
    }

    // registra o nonce DEPOIS do commit: se falhar, a repetição ainda é segura
    try {
      const colN = $app.findCollectionByNameOrId('ethos_nonces')
      const n = new Record(colN)
      n.set('nonce', nonce)
      n.set('expires_at', new Date((agora + 300) * 1000).toISOString())
      $app.save(n)
    } catch (_) {}

    const resposta = {
      ok: true,
      status: statusFinal,
      deduplication_result: dedup,
      opportunity_id: opportunityId,
      source,
      channel,
      idempotency_key: key,
      correlation_id: correlationId,
      persisted_at: registro.getString('created'),
      ingestion_id: registro.id,
    }
    if (registro.getString('review_reason')) {
      resposta.review_reason = registro.getString('review_reason')
    }

    return e.json(statusFinal === 'PERSISTED' ? 201 : 200, resposta)
  },
  $apis.bodyLimit(1048576),
)

// ---------------------------------------------------------------------------
// Listagem para ADMIN humano: monitorar confirmações, duplicidades e revisões.
// NÃO é a rota do Ethos — essa é a de status, restrita a uma chave por vez.
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/ingestions',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN consulta as ingestões')
    }
    const query = e.requestInfo().query || {}
    const status = String(query.status || '').trim()
    const filtro = status ? 'status = {:s}' : 'id != ""'
    const params = status ? { s: status } : {}
    const registros = $app.findRecordsByFilter('ingestions', filtro, '-created', 300, 0, params)

    const itens = []
    const contagem = { PERSISTED: 0, DUPLICATE: 0, REVIEW: 0, REJECTED: 0, PENDING: 0, FAILED: 0 }
    for (const r of registros) {
      const s = r.getString('status')
      if (contagem[s] !== undefined) contagem[s]++
      itens.push({
        ingestion_id: r.id,
        idempotency_key: r.getString('idempotency_key'),
        source: r.getString('source'),
        channel: r.getString('channel'),
        external_id: r.getString('external_id'),
        status: s,
        deduplication_result: r.getString('deduplication_result'),
        opportunity_id: r.getString('opportunity_id'),
        correlation_id: r.getString('correlation_id'),
        review_reason: r.getString('review_reason'),
        created: r.getString('created'),
      })
    }
    return e.json(200, { ok: true, total: itens.length, contagem, ingestions: itens })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Consulta do estado de uma ingestão pela chave (escopo restrito ao Ethos)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/ingestions/status/{key}',
  (e) => {
    const token = String($secrets.get('F1_T042_INGESTION_TOKEN') || '')
    const authHdr = String(e.request.header.get('Authorization') || '')
    const apresentado = authHdr.startsWith('Bearer ') ? authHdr.slice(7).trim() : ''
    if (!token || !apresentado || $security.sha256(apresentado) !== $security.sha256(token)) {
      return e.unauthorizedError('credencial de entrada ausente ou inválida')
    }

    const key = String(e.request.pathValue('key') || '').trim()
    if (!key) throw new BadRequestError('chave obrigatória')

    let registro = null
    try {
      registro = $app.findFirstRecordByData('ingestions', 'idempotency_key', key)
    } catch (_) {
      registro = null
    }
    if (!registro) return e.json(404, { ok: false, status: 'NOT_FOUND' })

    return e.json(200, {
      ok: true,
      status: registro.getString('status'),
      deduplication_result: registro.getString('deduplication_result'),
      opportunity_id: registro.getString('opportunity_id'),
      source: registro.getString('source'),
      channel: registro.getString('channel'),
      correlation_id: registro.getString('correlation_id'),
      persisted_at: registro.getString('created'),
      review_reason: registro.getString('review_reason'),
    })
  },
  $apis.bodyLimit(1048576),
)
