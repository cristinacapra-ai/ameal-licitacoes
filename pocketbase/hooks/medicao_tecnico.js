// F1-T046 / SPEC-1-106 — relógio técnico (fonte → dashboard) e marcos.
//
// Fórmula v1 (P10), transcrita da SPEC:
//   início = source_published_at, ou source_seen_at quando não há publicação
//            (nesse caso o caso é PROXY e fica fora do veredito — RN-601);
//   fim    = first_visible_at
//   veredito exige: >= 20 casos válidos E >= 5 dias úteis (RN-602)
//   metas: p90 <= 45 min E >= 95% dos casos <= 60 min
//
// Regras de exclusão (RN-604), cada uma com motivo explícito:
//   - sem first_visible_at
//   - sem início confiável (só captured_at) → proxy, fora do veredito
//   - início depois do fim (invertido)
//   - início no futuro
//   - duração acima de 30 dias (dado implausível)
//
// Nada aqui bloqueia o portal: amostra pequena devolve SEM_VEREDITO.
// Toda a lógica vive DENTRO dos callbacks.

// ---------------------------------------------------------------------------
// Rota 1 — registrar ou corrigir um marco (ADMIN/OPERACAO)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/medicao/marcos',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') throw new ForbiddenError('perfil sem acesso')

    const body = e.requestInfo().body || {}
    const publicationId = String(body.publication_id || '').trim()
    if (!publicationId) throw new BadRequestError('publication_id obrigatório')

    const camposData = [
      'source_published_at',
      'source_seen_at',
      'captured_at',
      'persisted_at',
      'first_visible_at',
      'em_triagem_em',
      'proposta_pronta_em',
    ]
    for (let i = 0; i < camposData.length; i++) {
      const k = camposData[i]
      if (body[k] === undefined || body[k] === null || body[k] === '') continue
      const d = new Date(String(body[k]).replace(' ', 'T'))
      if (!Number.isFinite(d.getTime())) {
        throw new BadRequestError('data inválida em ' + k + ': ' + String(body[k]))
      }
    }

    let registro = null
    try {
      registro = $app.findFirstRecordByData('medicao_marcos', 'publication_id', publicationId)
    } catch (_) {
      registro = null
    }

    const col = $app.findCollectionByNameOrId('medicao_marcos')
    const novo = !registro
    if (novo) {
      registro = new Record(col)
      registro.set('publication_id', publicationId)
      registro.set('ativo', true)
    }

    for (let i = 0; i < camposData.length; i++) {
      const k = camposData[i]
      if (body[k] === undefined) continue
      if (body[k] === null || body[k] === '') {
        registro.set(k, null)
      } else {
        const d = new Date(String(body[k]).replace(' ', 'T'))
        registro.set(k, d.toISOString().replace('T', ' ').slice(0, 19) + 'Z')
      }
    }
    if (body.oportunidade !== undefined) registro.set('oportunidade', String(body.oportunidade))
    if (body.oportunidade_numero !== undefined) {
      registro.set('oportunidade_numero', String(body.oportunidade_numero))
    }
    if (body.canal !== undefined) registro.set('canal', String(body.canal))
    if (body.fonte !== undefined) registro.set('fonte', String(body.fonte))
    if (body.timezone !== undefined) registro.set('timezone', String(body.timezone))
    if (body.correlation_id !== undefined)
      registro.set('correlation_id', String(body.correlation_id))
    if (body.ativo !== undefined) registro.set('ativo', Boolean(body.ativo))

    // RN-604 — correção preserva o valor anterior e o autor. Nunca apaga.
    if (!novo) {
      const alterados = []
      for (let i = 0; i < camposData.length; i++) {
        const k = camposData[i]
        if (body[k] === undefined) continue
        alterados.push(k)
      }
      if (alterados.length) {
        try {
          const colCorr = $app.findCollectionByNameOrId('medicao_correcoes')
          const c = new Record(colCorr)
          c.set('publication_id', publicationId)
          c.set('campos', JSON.stringify(alterados))
          c.set('autor_id', auth.id)
          c.set('autor', auth.getString('name') || auth.email() || auth.id)
          c.set('motivo', String(body.motivo_correcao || ''))
          $app.save(c)
        } catch (_) {}
      }
    }

    $app.save(registro)

    return e.json(novo ? 201 : 200, {
      ok: true,
      criado: novo,
      marco: registro.id,
      publication_id: publicationId,
      aviso: 'Marco registrado sem inferir horário que não foi informado.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 2 — relatório do relógio técnico, com SEM_VEREDITO quando faltar amostra
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/medicao/relogio-tecnico',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') throw new ForbiddenError('perfil sem acesso')

    const VERSAO_FORMULA = 'v1'
    const META_P90 = 45
    const META_PERCENTUAL = 95
    const LIMITE_SEGUNDOS = 60 * 60
    const MIN_CASOS = 20
    const MIN_DIAS_UTEIS = 5

    const OK = ['APROVADO', 'NAO_ATENDIDO', 'SEM_VEREDITO']

    const body = e.requestInfo().body || {}
    const agora = Date.now()
    const emMs = (v) => {
      if (!v) return null
      const d = new Date(String(v).replace(' ', 'T'))
      const t = d.getTime()
      return Number.isFinite(t) ? t : null
    }

    // População: filtro opcional por prefixo de publication_id, para que cada
    // conjunto de prova seja calculado isoladamente (mudar o filtro cria um
    // relatório novo — CA-1-606).
    const filtroPrefixo = String(body.prefixo_publication_id || '').trim()
    const todosBrutos = $app.findRecordsByFilter(
      'medicao_marcos',
      'ativo = true',
      'first_visible_at',
      5000,
      0,
    )
    const todos = []
    for (const r of todosBrutos) {
      if (filtroPrefixo && r.getString('publication_id').indexOf(filtroPrefixo) !== 0) continue
      todos.push(r)
    }

    const incluidos = []
    const excluidos = []
    const proxies = []

    for (const r of todos) {
      const pubId = r.getString('publication_id')
      const fim = emMs(r.getString('first_visible_at'))
      const publicado = emMs(r.getString('source_published_at'))
      const visto = emMs(r.getString('source_seen_at'))
      const capturado = emMs(r.getString('captured_at'))

      if (fim === null) {
        excluidos.push({ publication_id: pubId, motivo: 'sem first_visible_at' })
        continue
      }
      if (fim > agora) {
        excluidos.push({ publication_id: pubId, motivo: 'first_visible_at no futuro' })
        continue
      }

      let inicio = publicado
      let proxy = false
      if (inicio === null && visto !== null) inicio = visto
      if (inicio === null) {
        if (capturado !== null) {
          // RN-601: captura NÃO é horário de publicação. Vira proxy, fora do veredito.
          proxy = true
          inicio = capturado
        } else {
          excluidos.push({
            publication_id: pubId,
            motivo: 'sem source_published_at, source_seen_at ou captured_at',
          })
          continue
        }
      }

      if (inicio > agora) {
        excluidos.push({ publication_id: pubId, motivo: 'início no futuro' })
        continue
      }
      if (inicio > fim) {
        excluidos.push({
          publication_id: pubId,
          motivo: 'marco invertido: início depois de first_visible_at',
        })
        continue
      }

      const duracao = fim - inicio
      if (duracao > 30 * 24 * 3600 * 1000) {
        excluidos.push({ publication_id: pubId, motivo: 'duração acima de 30 dias (implausível)' })
        continue
      }

      const item = {
        publication_id: pubId,
        oportunidade: r.getString('oportunidade'),
        canal: r.getString('canal'),
        fonte: r.getString('fonte'),
        inicio_origem:
          publicado !== null
            ? 'source_published_at'
            : visto !== null
              ? 'source_seen_at'
              : 'captured_at',
        inicio: new Date(inicio).toISOString(),
        fim: new Date(fim).toISOString(),
        duracao_segundos: Math.round(duracao / 1000),
      }
      if (proxy) {
        proxies.push(item)
      } else {
        incluidos.push(item)
      }
    }

    // ---- cálculo (percentil nearest-rank, documentado na resposta) ----
    const duracoes = []
    for (const it of incluidos) duracoes.push(it.duracao_segundos)
    duracoes.sort((a, b) => a - b)

    const dias = {}
    for (const it of incluidos) dias[String(it.fim).slice(0, 10)] = true
    let diasUteis = 0
    for (const d in dias) {
      const dia = new Date(d + 'T12:00:00Z').getUTCDay()
      if (dia !== 0 && dia !== 6) diasUteis++
    }

    let p90 = null
    if (duracoes.length) {
      const idx = Math.ceil(0.9 * duracoes.length) - 1
      p90 = duracoes[Math.max(0, Math.min(idx, duracoes.length - 1))] / 60
    }
    let dentro60 = 0
    for (let i = 0; i < duracoes.length; i++) if (duracoes[i] <= LIMITE_SEGUNDOS) dentro60++
    const percentual60 = duracoes.length ? (dentro60 / duracoes.length) * 100 : null

    // ---- gate de amostra (RN-602 / CA-1-602) ----
    const faltantes = []
    if (incluidos.length < MIN_CASOS) {
      faltantes.push('casos válidos: ' + incluidos.length + ' de ' + MIN_CASOS + ' necessários')
    }
    if (diasUteis < MIN_DIAS_UTEIS) {
      faltantes.push(
        'dias úteis com casos: ' + diasUteis + ' de ' + MIN_DIAS_UTEIS + ' necessários',
      )
    }

    let veredito = 'SEM_VEREDITO'
    if (!faltantes.length) {
      const passouP90 = p90 !== null && p90 <= META_P90
      const passouPct = percentual60 !== null && percentual60 >= META_PERCENTUAL
      veredito = passouP90 && passouPct ? 'APROVADO' : 'NAO_ATENDIDO'
    }

    const idsIncluidos = []
    for (const it of incluidos) idsIncluidos.push(it.publication_id)
    idsIncluidos.sort()
    // O hash precisa cobrir os VALORES medidos, não só os IDs: se alguém corrige
    // um horário, é um cálculo novo (CA-1-606), e não o relatório antigo de novo.
    const valores = []
    for (const it of incluidos) valores.push(it.publication_id + ':' + it.duracao_segundos)
    valores.sort()
    const populacaoHash = $security.sha256(
      VERSAO_FORMULA +
        '|' +
        filtroPrefixo +
        '|' +
        idsIncluidos.join(',') +
        '|' +
        valores.join(',') +
        '|' +
        incluidos.length +
        '|' +
        diasUteis,
    )

    const resultado = {
      relogio: 'tecnico',
      versao_formula: VERSAO_FORMULA,
      formula:
        'duração = first_visible_at - (source_published_at ou source_seen_at); percentil 90 por nearest-rank; veredito exige >=20 casos válidos e >=5 dias úteis; metas p90 <=45min e >=95% dos casos <=60min',
      metas: { p90_minutos: META_P90, percentual_ate_60min: META_PERCENTUAL },
      populacao: {
        total_avaliados: todos.length,
        casos_validos: incluidos.length,
        casos_proxy: proxies.length,
        casos_excluidos: excluidos.length,
        dias_uteis: diasUteis,
      },
      completude: {
        percentual_validos:
          todos.length > 0 ? Math.round((incluidos.length / todos.length) * 1000) / 10 : 0,
      },
      calculo: {
        p90_minutos: p90 !== null ? Math.round(p90 * 100) / 100 : null,
        percentual_ate_60min: percentual60 !== null ? Math.round(percentual60 * 100) / 100 : null,
      },
      veredito,
      faltantes_para_veredito: faltantes,
      excluidos,
      proxies: proxies,
      casos: incluidos,
      populacao_hash: populacaoHash,
      aviso:
        'Proxy de captura NÃO é horário de publicação e fica fora do veredito. Amostra insuficiente devolve SEM_VEREDITO.',
    }

    // RN-605 — mesma população + mesma versão = mesmo relatório
    let relatorio = null
    try {
      relatorio = $app.findFirstRecordByData('medicao_relatorios', 'populacao_hash', populacaoHash)
    } catch (_) {
      relatorio = null
    }
    // O JSVM do PocketBase NÃO suporta espalhamento de objeto (vira
    // "__spreadValues is not defined"). Montamos a resposta campo a campo.
    const resposta = (repetido, relatorioId, avisoExtra) => {
      const saida = {
        ok: true,
        repetido,
        relatorio: relatorioId,
        relogio: resultado.relogio,
        versao_formula: resultado.versao_formula,
        formula: resultado.formula,
        metas: resultado.metas,
        populacao: resultado.populacao,
        completude: resultado.completude,
        calculo: resultado.calculo,
        veredito: resultado.veredito,
        faltantes_para_veredito: resultado.faltantes_para_veredito,
        excluidos: resultado.excluidos,
        proxies: resultado.proxies,
        casos: resultado.casos,
        populacao_hash: resultado.populacao_hash,
        aviso: resultado.aviso,
      }
      if (avisoExtra) saida.aviso_repeticao = avisoExtra
      return saida
    }

    if (relatorio) {
      return e.json(
        200,
        resposta(
          true,
          relatorio.getString('relatorio_id'),
          'mesma população e mesma versão: relatório anterior devolvido',
        ),
      )
    }

    const colRel = $app.findCollectionByNameOrId('medicao_relatorios')
    const rel = new Record(colRel)
    rel.set('relatorio_id', 'rel-' + $security.randomString(20).toLowerCase())
    rel.set('relogio', 'tecnico')
    rel.set('versao_formula', VERSAO_FORMULA)
    rel.set('populacao_hash', populacaoHash)
    rel.set('casos_validos', incluidos.length)
    rel.set('casos_excluidos', excluidos.length)
    rel.set('dias_uteis', diasUteis)
    rel.set('p90_minutos', p90 !== null ? p90 : 0)
    rel.set('percentual_60min', percentual60 !== null ? percentual60 : 0)
    rel.set('veredito', veredito)
    rel.set('resultado', JSON.stringify(resultado))
    rel.set('substituido', false)
    $app.save(rel)

    return e.json(200, resposta(false, rel.getString('relatorio_id'), null))
  },
  $apis.requireAuth(),
)
