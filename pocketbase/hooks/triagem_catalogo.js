// F1-T040 / SPEC-1-103 — catálogo consultável, correção humana e publicação de versão.
// Toda a lógica fica DENTRO dos callbacks (pool de VM separado no PocketBase).

// ---------------------------------------------------------------------------
// Catálogo vigente, com histórico de versões
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/triagem/regras',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')

    const todas = $app.findRecordsByFilter('triagem_regras', 'id != ""', 'codigo,versao', 500, 0)
    const porCodigo = {}
    for (const r of todas) {
      const codigo = r.getString('codigo')
      if (!porCodigo[codigo]) porCodigo[codigo] = []
      porCodigo[codigo].push(r)
    }

    const vigentes = []
    for (const codigo in porCodigo) {
      const lista = porCodigo[codigo]
      lista.sort((a, b) => b.getInt('versao') - a.getInt('versao'))
      const r = lista[0]
      vigentes.push({
        codigo,
        titulo: r.getString('titulo'),
        descricao: r.getString('descricao'),
        condicao: r.getString('condicao'),
        parametro: r.getString('parametro'),
        unidade: r.getString('unidade'),
        canais: r.getString('canais'),
        modalidades: r.getString('modalidades'),
        fonte: r.getString('fonte'),
        dono: r.getString('dono'),
        aceite: r.getString('aceite'),
        estado: r.getString('estado'),
        efeito: r.getString('efeito'),
        versao: r.getInt('versao'),
        motivo_pendencia: r.getString('motivo_pendencia'),
        versoes_anteriores: lista.slice(1).map((x) => ({
          versao: x.getInt('versao'),
          estado: x.getString('estado'),
          publicado_em: x.getString('publicado_em'),
        })),
      })
    }

    const aprovadas = vigentes.filter((v) => v.estado === 'APROVADA').length
    return e.json(200, {
      ok: true,
      total: vigentes.length,
      aprovadas,
      pendentes: vigentes.length - aprovadas,
      regras: vigentes,
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Correção humana do caso: não altera a regra, fica auditada
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/oportunidades/{id}/triagem/corrigir',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') {
      throw new ForbiddenError('perfil sem permissão para corrigir triagem')
    }

    const id = String(e.request.pathValue('id') || '')
    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('oportunidades', id)
    } catch (_) {
      throw new NotFoundError('oportunidade não encontrada')
    }

    const body = e.requestInfo().body || {}
    const regraCodigo = String(body.regra || '').trim()
    const resultadoNovo = String(body.resultado || '')
      .trim()
      .toUpperCase()
    const motivo = String(body.motivo || '').trim()

    if (!regraCodigo) throw new BadRequestError('informe a regra que está sendo corrigida')
    if (['APTO', 'NAO_APTO', 'REVISAO_HUMANA'].indexOf(resultadoNovo) === -1) {
      throw new BadRequestError('resultado deve ser APTO, NAO_APTO ou REVISAO_HUMANA')
    }
    if (!motivo) throw new BadRequestError('correção exige motivo')

    const avaliacoes = $app.findRecordsByFilter(
      'triagem_avaliacoes',
      'oportunidade = {:o} && regra_codigo = {:r}',
      '-created',
      1,
      0,
      { o: oportunidade.id, r: regraCodigo },
    )
    const anterior = avaliacoes.length > 0 ? avaliacoes[0].getString('resultado') : ''

    const colecao = $app.findCollectionByNameOrId('triagem_correcoes')
    const correcao = new Record(colecao)
    correcao.set('oportunidade', oportunidade.id)
    if (avaliacoes.length > 0) correcao.set('avaliacao', avaliacoes[0].id)
    correcao.set('regra_codigo', regraCodigo)
    if (anterior) correcao.set('resultado_anterior', anterior)
    correcao.set('resultado_novo', resultadoNovo)
    correcao.set('motivo', motivo)
    correcao.set('autor', auth.getString('name') || auth.email() || auth.id)
    correcao.set('autor_id', auth.id)
    $app.save(correcao)

    return e.json(200, {
      ok: true,
      oportunidade: oportunidade.id,
      regra: regraCodigo,
      resultado_anterior: anterior || 'sem avaliação anterior',
      resultado_novo: resultadoNovo,
      autor: correcao.getString('autor'),
      aviso:
        'Correção registrada com autor, horário e motivo. A regra do catálogo não foi alterada e nenhuma ação externa foi executada.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Publicar nova versão de regra (só ADMIN; versão anterior preservada)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/triagem/regras/{codigo}/publicar',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('publicar versão de regra é ação do ADMIN')
    }

    const codigo = String(e.request.pathValue('codigo') || '').trim()
    if (!codigo) throw new BadRequestError('informe o código da regra')

    const existentes = $app.findRecordsByFilter(
      'triagem_regras',
      'codigo = {:c}',
      '-versao',
      100,
      0,
      { c: codigo },
    )
    if (existentes.length === 0) throw new NotFoundError('regra não encontrada no catálogo')

    const atual = existentes[0]
    const body = e.requestInfo().body || {}
    const novaVersao = atual.getInt('versao') + 1
    const canais = body.canais !== undefined ? String(body.canais) : atual.getString('canais')
    const modalidades =
      body.modalidades !== undefined ? String(body.modalidades) : atual.getString('modalidades')
    const parametro =
      body.parametro !== undefined ? String(body.parametro) : atual.getString('parametro')
    const estado = String(body.estado || atual.getString('estado')).toUpperCase()
    const efeito = String(body.efeito || atual.getString('efeito')).toUpperCase()
    const aceite = String(body.aceite || '').trim()
    const motivoPendencia =
      body.motivo_pendencia !== undefined
        ? String(body.motivo_pendencia)
        : atual.getString('motivo_pendencia')

    if (['APROVADA', 'PENDENTE', 'EXPIRADA'].indexOf(estado) === -1) {
      throw new BadRequestError('estado deve ser APROVADA, PENDENTE ou EXPIRADA')
    }
    if (['APTO', 'NAO_APTO', 'REVISAO_HUMANA'].indexOf(efeito) === -1) {
      throw new BadRequestError('efeito deve ser APTO, NAO_APTO ou REVISAO_HUMANA')
    }
    if (estado === 'APROVADA' && !aceite) {
      throw new BadRequestError('regra APROVADA exige aceite registrado (quem aceitou e quando)')
    }

    const agora = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'
    const colecao = $app.findCollectionByNameOrId('triagem_regras')
    const registro = new Record(colecao)
    registro.set('codigo', codigo)
    registro.set('titulo', String(body.titulo || atual.getString('titulo')))
    registro.set('descricao', String(body.descricao || atual.getString('descricao')))
    registro.set('canais', canais)
    registro.set('modalidades', modalidades)
    registro.set('condicao', String(body.condicao || atual.getString('condicao')))
    registro.set('parametro', parametro)
    registro.set('unidade', String(body.unidade || atual.getString('unidade')))
    registro.set('fonte', String(body.fonte || atual.getString('fonte')))
    registro.set('dono', String(body.dono || atual.getString('dono')))
    registro.set('aceite', aceite || atual.getString('aceite'))
    registro.set('estado', estado)
    registro.set('efeito', efeito)
    registro.set('versao', novaVersao)
    registro.set('codigo_versao', codigo + '-v' + novaVersao)
    registro.set('motivo_pendencia', motivoPendencia)
    registro.set('vigencia_inicio', agora)
    registro.set('publicado_por', auth.getString('name') || auth.email() || auth.id)
    registro.set('publicado_em', agora)
    $app.save(registro)

    return e.json(200, {
      ok: true,
      codigo,
      versao_nova: novaVersao,
      estado,
      efeito,
      versao_anterior_preservada: atual.getInt('versao'),
      aviso:
        'Nova versão publicada. A versão anterior continua consultável e as avaliações antigas não foram apagadas.',
    })
  },
  $apis.requireAuth(),
)
