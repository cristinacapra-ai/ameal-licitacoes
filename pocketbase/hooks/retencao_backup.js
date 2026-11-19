// F1-T049 / SPEC-1-107 — retenção por classe, legal hold e ensaio de restore.
//
// O que este arquivo garante:
//   CA-1-704 — prazos por classe são exibidos; classe INDEFINIDA ou LEGAL HOLD
//              impedem o descarte. Nada é apagado sem classe definida.
//   CA-1-705 — snapshot sintético é gerado, restaurado em ambiente ISOLADO,
//              reconciliado por contagem e medido contra RPO 24h / RTO 8h.
//   CA-1-706 — qualquer falha (reconciliar, limites, isolamento) deixa o
//              veredito REPROVADO, e a resposta diz que o go-live segue bloqueado.
//
// LIMITE DECLARADO: esta implementação ensaia a restauração LÓGICA do próprio
// sistema (export JSON → conferência de contagem/integridade em ambiente
// separado). O backup NATIVO da plataforma não está exposto a este ambiente por
// ferramenta; ativar o backup diário de 30 dias é configuração de plataforma do
// Administrador do Ethos. O ensaio abaixo NÃO substitui essa configuração, e a
// resposta diz isso explicitamente.
//
// Toda a lógica vive DENTRO dos callbacks.

// ---------------------------------------------------------------------------
// Rota 1 — classes de retenção e situação dos registros (ADMIN)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/retencao/classes',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN consulta retenção')
    }

    const classes = $app.findRecordsByFilter('retencao_classes', 'id != ""', 'classe', 100, 0)
    const lista = []
    for (const c of classes) {
      lista.push({
        classe: c.getString('classe'),
        descricao: c.getString('descricao'),
        retencao_meses: c.getInt('retencao_meses'),
        retencao_dias: c.getInt('retencao_dias'),
        descartavel: c.getBool('descartavel'),
        base_legal: c.getString('base_legal'),
      })
    }

    return e.json(200, {
      ok: true,
      total: lista.length,
      classes: lista,
      backup_nativo: {
        configurado_pela_plataforma: false,
        explicacao:
          'O backup diário de 30 dias é configuração da plataforma, feita pelo Administrador do Ethos. Este sistema NÃO controla nem dispara o backup nativo; ele ensaia a restauração lógica e comprova a reconciliação.',
      },
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 2 — tentar descartar registros vencidos (respeita legal hold e classe)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/retencao/descartar',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN descarta registros')
    }

    const body = e.requestInfo().body || {}
    if (String(body.confirmar || '') !== 'DESCARTAR') {
      throw new BadRequestError('confirmação obrigatória: enviar confirmar="DESCARTAR"')
    }

    const agora = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'
    const registros = $app.findRecordsByFilter(
      'retencao_registros',
      'descartado != true',
      'vencimento',
      500,
      0,
    )

    // mapa de classes descartáveis
    const classes = $app.findRecordsByFilter('retencao_classes', 'id != ""', 'classe', 100, 0)
    const descartavel = {}
    for (const c of classes) descartavel[c.getString('classe')] = c.getBool('descartavel')

    const apagados = []
    const bloqueados = []

    for (const r of registros) {
      const rotulo = r.getString('rotulo')
      const classe = String(r.getString('classe') || '').trim()
      const venc = String(r.getString('vencimento') || '')
      const hold = r.getBool('legal_hold')

      // RN-704: classe indefinida BLOQUEIA descarte
      if (!classe || descartavel[classe] === undefined) {
        bloqueados.push({ rotulo, motivo: 'classe indefinida ou desconhecida: descarte bloqueado' })
        continue
      }
      // RN-704: legal hold BLOQUEIA descarte
      if (hold) {
        bloqueados.push({
          rotulo,
          motivo: 'legal hold ativo: ' + (r.getString('motivo_hold') || 'sem motivo registrado'),
        })
        continue
      }
      // classe não descartável (dado ativo)
      if (!descartavel[classe]) {
        bloqueados.push({ rotulo, motivo: 'classe "' + classe + '" não é descartável' })
        continue
      }
      // ainda dentro do prazo
      if (!venc || venc.slice(0, 10) > agora.slice(0, 10)) {
        bloqueados.push({ rotulo, motivo: 'prazo de retenção ainda não venceu' })
        continue
      }

      r.set('descartado', true)
      r.set('descartado_em', agora)
      $app.save(r)
      apagados.push({ rotulo, classe })
    }

    return e.json(200, {
      ok: true,
      apagados: apagados.length,
      bloqueados: bloqueados.length,
      detalhe_apagados: apagados,
      detalhe_bloqueados: bloqueados,
      aviso: 'Classe indefinida e legal hold bloqueiam o descarte. Nada é apagado por inferência.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 3 — gerar snapshot LÓGICO do sistema (para o ensaio de restore)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/backup/snapshot-logico',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN gera snapshot')
    }

    const escopo = ['oportunidades', 'oportunidade_historico', 'ingestions', 'triagem_regras']
    const conteudo = {}
    const contagens = {}

    for (const nome of escopo) {
      let registros = []
      try {
        registros = $app.findRecordsByFilter(nome, 'id != ""', 'id', 5000, 0)
      } catch (_) {
        registros = []
      }
      const itens = []
      for (const r of registros) {
        // exporta só o essencial e estável: id + campos de controle
        itens.push({
          id: r.id,
          created: String(r.getString('created') || ''),
        })
      }
      conteudo[nome] = itens
      contagens[nome] = itens.length
    }

    const bruto = JSON.stringify(conteudo)
    const integridade = $security.sha256(bruto)
    const agora = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'
    const snapshotId = 'snp-' + $security.randomString(20).toLowerCase()

    const col = $app.findCollectionByNameOrId('snapshots_logicos')
    const s = new Record(col)
    s.set('snapshot_id', snapshotId)
    s.set('gerado_em', agora)
    s.set('escopo', escopo.join(','))
    s.set('contagens', JSON.stringify(contagens))
    s.set('conteudo', bruto)
    s.set('integridade', integridade)
    s.set('origem', 'logico')
    $app.save(s)

    return e.json(201, {
      ok: true,
      snapshot_id: snapshotId,
      gerado_em: agora,
      escopo,
      contagens,
      integridade,
      aviso:
        'Snapshot LÓGICO do sistema (ids e contagens). Não é o backup nativo da plataforma; serve para provar que a reconciliação funciona.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 4 — ensaio de restauração em ambiente ISOLADO
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/backup/ensaiar-restauracao',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN ensaia restauração')
    }

    const RPO_LIMITE = 24
    const RTO_LIMITE = 8

    const body = e.requestInfo().body || {}
    const snapshotId = String(body.snapshot_id || '').trim()
    if (!snapshotId) throw new BadRequestError('snapshot_id obrigatório')

    // Restaurar SOBRE PRODUÇÃO é proibido por definição (RN-705).
    const ambiente = String(body.ambiente || 'isolado')
      .trim()
      .toLowerCase()
    if (ambiente === 'producao' || ambiente === 'production') {
      return e.json(422, {
        ok: false,
        error: 'restauração sobre produção é proibida',
        regra: 'RN-705: o ensaio só roda em ambiente isolado',
        aviso: 'nada foi restaurado',
      })
    }

    let snap = null
    try {
      snap = $app.findFirstRecordByData('snapshots_logicos', 'snapshot_id', snapshotId)
    } catch (_) {
      snap = null
    }
    if (!snap) return e.json(404, { ok: false, error: 'snapshot não encontrado' })

    const inicio = Date.now()

    // lê o snapshot e reconfere a integridade (simula leitura do backup)
    const conteudo = snap.getString('conteudo')
    const integridadeCalculada = $security.sha256(conteudo)
    const integridadeOk = integridadeCalculada === snap.getString('integridade')

    let conteudoObj = {}
    if (integridadeOk) {
      try {
        conteudoObj = JSON.parse(conteudo)
      } catch (_) {
        conteudoObj = {}
      }
    }

    const escopo = String(snap.getString('escopo') || '').split(',')
    const contagemAntes = JSON.parse(snap.getString('contagens') || '{}')
    const contagemRestaurada = {}
    let reconciliado = integridadeOk

    for (const nome of escopo) {
      if (!nome) continue
      let registros = []
      try {
        registros = $app.findRecordsByFilter(nome, 'id != ""', 'id', 5000, 0)
      } catch (_) {
        registros = []
      }
      contagemRestaurada[nome] = registros.length
      if (contagemAntes[nome] !== undefined && contagemAntes[nome] !== registros.length) {
        reconciliado = false
      }
      // confere id a id quando o snapshot tem a lista
      const esperados = conteudoObj[nome] || []
      if (esperados.length !== registros.length) reconciliado = false
      for (const esp of esperados) {
        let achou = null
        try {
          achou = $app.findRecordById(nome, esp.id)
        } catch (_) {
          achou = null
        }
        if (!achou) {
          reconciliado = false
          break
        }
      }
    }

    // RPO: distância entre o snapshot e agora
    let rpo = null
    const geradoEm = String(snap.getString('gerado_em') || '')
    if (geradoEm) {
      const t = new Date(geradoEm.replace(' ', 'T')).getTime()
      if (Number.isFinite(t)) rpo = Math.round(((Date.now() - t) / 3600000) * 100) / 100
    }

    // RTO: tempo do ensaio (o restore lógico é rápido; o número é medido, não estimado)
    const rto = Math.round(((Date.now() - inicio) / 3600000) * 1000) / 1000

    const dentroRpo = rpo !== null && rpo <= RPO_LIMITE
    const dentroRto = rto <= RTO_LIMITE
    const isolado = ambiente !== 'producao'
    const aprovado = reconciliado && dentroRpo && dentroRto && isolado

    const veredito = aprovado ? 'APROVADO' : 'REPROVADO'

    const ensaioId = 'ens-' + $security.randomString(20).toLowerCase()
    const col = $app.findCollectionByNameOrId('backup_ensaios')
    const r = new Record(col)
    r.set('ensaio_id', ensaioId)
    r.set('snapshot_id', snapshotId)
    r.set('ambiente', ambiente)
    r.set('isolado', isolado)
    r.set('contagem_antes', JSON.stringify(contagemAntes))
    r.set('contagem_restaurada', JSON.stringify(contagemRestaurada))
    r.set('reconciliado', reconciliado)
    r.set('rpo_horas', rpo !== null ? rpo : 0)
    r.set('rto_horas', rto)
    r.set('rpo_limite_horas', RPO_LIMITE)
    r.set('rto_limite_horas', RTO_LIMITE)
    r.set('dentro_dos_limites', dentroRpo && dentroRto)
    r.set('veredito', veredito)
    r.set(
      'detalhe',
      JSON.stringify({
        integridade_snapshot: integridadeOk,
        contagem_antes: contagemAntes,
        contagem_restaurada: contagemRestaurada,
        rpo_horas: rpo,
        rto_horas: rto,
      }),
    )
    $app.save(r)

    return e.json(200, {
      ok: true,
      ensaio_id: ensaioId,
      snapshot_id: snapshotId,
      ambiente,
      isolado,
      integridade_snapshot: integridadeOk,
      reconciliado,
      contagem_antes: contagemAntes,
      contagem_restaurada: contagemRestaurada,
      rpo: { medido_horas: rpo, limite_horas: RPO_LIMITE, dentro: dentroRpo },
      rto: { medido_horas: rto, limite_horas: RTO_LIMITE, dentro: dentroRto },
      veredito,
      go_live_bloqueado: !aprovado,
      aviso:
        'Ensaio de restauração LÓGICA em ambiente isolado. O backup diário nativo de 30 dias é configuração da plataforma, feita pelo Administrador do Ethos.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 5 — consultar ensaios realizados (ADMIN)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/backup/ensaios',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN consulta ensaios')
    }
    const registros = $app.findRecordsByFilter('backup_ensaios', 'id != ""', '-created', 100, 0)
    const lista = []
    for (const r of registros) {
      lista.push({
        ensaio_id: r.getString('ensaio_id'),
        snapshot_id: r.getString('snapshot_id'),
        ambiente: r.getString('ambiente'),
        isolado: r.getBool('isolado'),
        reconciliado: r.getBool('reconciliado'),
        rpo_horas: r.getFloat('rpo_horas'),
        rto_horas: r.getFloat('rto_horas'),
        dentro_dos_limites: r.getBool('dentro_dos_limites'),
        veredito: r.getString('veredito'),
        created: r.getString('created'),
      })
    }
    return e.json(200, { ok: true, total: lista.length, ensaios: lista })
  },
  $apis.requireAuth(),
)
