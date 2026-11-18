// F1-T037 / SPEC-1-101 — rota autorizada de alteração com auditoria e controle de versão.
// RN-103: registra autor, horário e antes/depois; conflito de versão bloqueia e pede releitura.
// RN-106: override de prioridade exige motivo.
// CA-1-106: é a única via de gravação — as regras da collection negam update direto.
routerAdd(
  'POST',
  '/backend/v1/oportunidades/{id}/alterar',
  (e) => {
    // ---- 1) sessão e perfil ----
    const auth = e.auth
    if (!auth || !auth.id) {
      throw new UnauthorizedError('sessão ausente ou expirada')
    }
    if (auth.getBool('active') === false) {
      throw new ForbiddenError('conta inativa')
    }
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') {
      throw new ForbiddenError('perfil sem permissão para alterar oportunidade')
    }

    const id = String(e.request.pathValue('id') || '')
    if (!id) throw new BadRequestError('oportunidade não informada')

    const body = e.requestInfo().body || {}
    const versaoEsperada = Number(body.versao_esperada)
    if (!Number.isFinite(versaoEsperada)) {
      throw new BadRequestError('informe a versão esperada do registro')
    }

    // ---- 2) carrega o registro atual ----
    let registro
    try {
      registro = $app.findRecordById('oportunidades', id)
    } catch (_) {
      throw new NotFoundError('oportunidade não encontrada')
    }

    const versaoAtual = registro.getInt('sequencia_alteracao')
    if (versaoAtual !== versaoEsperada) {
      // Conflito: outra pessoa alterou depois que a tela foi aberta.
      // Não sobrescreve; devolve os valores atuais para releitura.
      return e.json(409, {
        erro: 'conflito_de_versao',
        mensagem: 'O registro foi alterado por outra pessoa. Releia antes de gravar.',
        versao_atual: versaoAtual,
        versao_esperada: versaoEsperada,
        valores_atuais: {
          status: registro.getString('status'),
          responsavel: registro.getString('responsavel'),
          proxima_acao: registro.getString('proxima_acao'),
          pendencia_critica: registro.getBool('pendencia_critica'),
          prioridade_override: registro.getInt('prioridade_override'),
        },
      })
    }

    // ---- 3) campos alteráveis e validação ----
    const permitidos = [
      'status',
      'responsavel',
      'responsavel_nome',
      'proxima_acao',
      'prazo_pendencia',
      'pendencia_critica',
      'prioridade_override',
      'prioridade_override_motivo',
      'motivo',
      'resultado',
      'valor_apresentado',
      'servico_objeto',
      'vigencia',
      'hora_encerramento',
    ]

    // versao_esperada e correlation_id são parâmetros da chamada, não campos do registro.
    const camposNoCorpo = Object.keys(body).filter(
      (k) => k !== 'versao_esperada' && k !== 'correlation_id',
    )
    if (camposNoCorpo.length === 0) {
      throw new BadRequestError('nenhum campo para alterar foi informado')
    }
    for (const campo of camposNoCorpo) {
      if (permitidos.indexOf(campo) === -1) {
        throw new BadRequestError('campo não alterável por esta rota: ' + campo)
      }
    }

    // RN-106 — override exige motivo
    const temOverride = camposNoCorpo.indexOf('prioridade_override') !== -1
    if (temOverride) {
      const valor = body.prioridade_override
      if (valor !== null && valor !== undefined && valor !== '') {
        const numero = Number(valor)
        if (!Number.isFinite(numero) || numero < 0 || numero > 100) {
          throw new BadRequestError('prioridade manual deve estar entre 0 e 100')
        }
        const motivo = String(
          body.prioridade_override_motivo || registro.getString('prioridade_override_motivo') || '',
        ).trim()
        if (!motivo) {
          throw new BadRequestError('prioridade manual exige motivo')
        }
      }
    }

    // RN-105 — pendência exige responsável, próxima ação e prazo de até 24h
    const statusNovo =
      body.status !== undefined ? String(body.status) : registro.getString('status')
    if (statusNovo === 'PENDENTE_DE_CONFIRMACAO' || statusNovo === 'AGUARDANDO_VALIDACAO') {
      const acao = String(
        body.proxima_acao !== undefined ? body.proxima_acao : registro.getString('proxima_acao'),
      ).trim()
      const resp = String(
        body.responsavel !== undefined ? body.responsavel : registro.getString('responsavel'),
      ).trim()
      const prazoRaw =
        body.prazo_pendencia !== undefined
          ? body.prazo_pendencia
          : registro.getString('prazo_pendencia')
      if (!acao) throw new BadRequestError('pendência exige próxima ação')
      if (!resp) throw new BadRequestError('pendência exige responsável')
      const prazo = prazoRaw ? new Date(String(prazoRaw).replace(' ', 'T')) : null
      if (!prazo || !Number.isFinite(prazo.getTime())) {
        throw new BadRequestError('pendência exige prazo')
      }
      if (prazo.getTime() - Date.now() > 24 * 3600 * 1000) {
        throw new BadRequestError('o prazo da pendência deve ser de até 24 horas')
      }
    }

    // ADMIN é obrigatório para estados terminais e reabertura (matriz aceita na F1-T035)
    const terminais = ['ENCAMINHADA', 'DECLINADA', 'VENCIDA', 'ENCERRADA', 'DECLINIO_PENDENTE']
    const atualTerminal = terminais.indexOf(registro.getString('status')) !== -1
    const novoTerminal = terminais.indexOf(statusNovo) !== -1
    const mudaTerminal = novoTerminal !== atualTerminal
    if (mudaTerminal && perfil !== 'ADMIN') {
      throw new ForbiddenError('encerrar ou reabrir oportunidade é ação do ADMIN')
    }
    if (mudaTerminal) {
      const motivoStatus = String(body.motivo !== undefined ? body.motivo : '').trim()
      if (!motivoStatus) throw new BadRequestError('encerrar ou reabrir exige motivo')
    }

    // ---- 4) aplica e coleta antes/depois ----
    const autor = auth.getString('name') || auth.email() || auth.id
    const correlationId = String(body.correlation_id || '').trim() || 'alt-' + Date.now()
    const antes = []
    for (const campo of camposNoCorpo) {
      const anterior = String(
        registro.get(campo) === null || registro.get(campo) === undefined
          ? ''
          : registro.get(campo),
      )
      let novo = body[campo]
      if (campo === 'responsavel_nome') {
        // derivado do responsável; o cliente pode enviar junto
      }
      if (novo === null) novo = ''
      registro.set(campo, novo)
      const depois = String(novo)
      if (anterior !== depois) {
        antes.push({ campo, valor_anterior: anterior, valor_novo: depois })
      }
    }

    if (antes.length === 0) {
      throw new BadRequestError('nenhum valor mudou em relação ao registro atual')
    }

    registro.set('sequencia_alteracao', versaoAtual + 1)
    $app.save(registro)

    // ---- 5) grava a trilha na mesma operação lógica ----
    let historico
    try {
      historico = $app.findCollectionByNameOrId('oportunidade_historico')
    } catch (_) {
      throw new InternalServerError('trilha de auditoria indisponível; alteração não confirmada')
    }
    for (const mudanca of antes) {
      const h = new Record(historico)
      h.set('oportunidade', registro.id)
      h.set('campo', mudanca.campo)
      h.set('valor_anterior', mudanca.valor_anterior)
      h.set('valor_novo', mudanca.valor_novo)
      h.set('autor', autor)
      h.set('autor_id', auth.id)
      h.set('motivo', String(body.motivo || ''))
      h.set('versao_anterior', versaoAtual)
      h.set('versao_nova', versaoAtual + 1)
      h.set('correlation_id', correlationId)
      $app.save(h)
    }

    return e.json(200, {
      ok: true,
      oportunidade: registro.id,
      versao_nova: versaoAtual + 1,
      campos_alterados: antes.length,
      alteracoes: antes,
      autor,
      correlation_id: correlationId,
    })
  },
  $apis.requireAuth(),
)
