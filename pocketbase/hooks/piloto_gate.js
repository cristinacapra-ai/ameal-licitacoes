// F1-T043 / SPEC-1-104 — gate do piloto, pausa por bloqueio e fallback assistido.
//
// O que este arquivo garante:
//   CA-1-405 — SEM autorização documental completa (registro + titular + termos
//              + escopo), a coleta automática NÃO inicia. A entrada assistida
//              continua disponível e é isso que a resposta diz.
//   CA-1-406 — MFA, CAPTCHA, 401, restrição de termos ou timeout PAUSAM a
//              captura, registram a janela para reconciliação e alertam. Não
//              existe caminho de bypass: a rota recusa qualquer pedido que
//              tente forçar coleta enquanto pausado.
//   RN-705-like — o piloto de leitura não escreve em portal externo; aqui só se
//              lê estado e se registra decisão.
//
// O pedido de coleta é o único ponto onde o sistema poderia "sair de casa" — e é
// exatamente por isso que ele se recusa a agir sem gate completo.
//
// Toda a lógica vive DENTRO dos callbacks.

// ---------------------------------------------------------------------------
// Rota 1 — estado do piloto por canal (ADMIN e USUARIO leem)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/piloto',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') throw new ForbiddenError('perfil sem acesso')

    const registros = $app.findRecordsByFilter('piloto_canais', 'id != ""', 'canal', 50, 0)
    const canais = []
    for (const r of registros) {
      const temGate =
        r.getBool('autorizacao_registrada') &&
        Boolean(String(r.getString('titular_conta') || '').trim()) &&
        r.getBool('termos_aceitos') &&
        r.getBool('escopo_leitura')

      canais.push({
        canal: r.getString('canal'),
        estado: r.getString('estado'),
        pode_coletar: temGate && r.getString('estado') === 'ATIVO',
        cadencia_minutos: r.getInt('cadencia_minutos'),
        horario_comercial_apenas: r.getBool('horario_comercial_apenas'),
        gate_documental: {
          completo: temGate,
          autorizacao_registrada: r.getBool('autorizacao_registrada'),
          titular_conta: r.getString('titular_conta') || null,
          termos_aceitos: r.getBool('termos_aceitos'),
          escopo_leitura: r.getBool('escopo_leitura'),
          autorizado_por: r.getString('autorizado_por') || null,
          referencia_documento: r.getString('referencia_documento') || null,
        },
        pausa: {
          motivo: r.getString('motivo_pausa') || null,
          desde: r.getString('pausado_em') || null,
          janela_reconciliar_de: r.getString('janela_reconciliar_de') || null,
          janela_reconciliar_ate: r.getString('janela_reconciliar_ate') || null,
        },
        ultima_coleta_em: r.getString('ultima_coleta_em') || null,
      })
    }

    return e.json(200, {
      ok: true,
      canais,
      fallback_assistido: {
        disponivel: true,
        como: 'A entrada assistida usa POST /backend/v1/ingestions com source=MANUAL e operator preenchido. Funciona sem qualquer autorização de portal.',
        aviso:
          'Enquanto o gate documental não estiver completo, o fallback assistido é o caminho válido.',
      },
      aviso:
        'Coleta automática exige gate documental completo. Sem ele, nada é coletado e o portal segue operável pela via assistida.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 2 — registrar/alterar o gate documental (SOMENTE ADMIN)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/piloto/autorizar',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN registra autorização de canal')
    }

    const body = e.requestInfo().body || {}
    const canal = String(body.canal || '')
      .trim()
      .toUpperCase()
    if (!canal) throw new BadRequestError('canal obrigatório')

    let registro = null
    try {
      registro = $app.findFirstRecordByData('piloto_canais', 'canal', canal)
    } catch (_) {
      registro = null
    }
    if (!registro) throw new NotFoundError('canal não cadastrado no piloto')

    // desligar é sempre permitido; ligar exige o gate completo
    const ligar = body.ativar === true || String(body.ativar || '') === 'true'

    if (ligar) {
      const titular = String(body.titular_conta || registro.getString('titular_conta') || '').trim()
      const termos = body.termos_aceitos === true || registro.getBool('termos_aceitos')
      const escopo = body.escopo_leitura === true || registro.getBool('escopo_leitura')
      const referencia = String(
        body.referencia_documento || registro.getString('referencia_documento') || '',
      ).trim()

      const faltando = []
      if (!titular) faltando.push('titular_conta')
      if (!termos) faltando.push('termos_aceitos')
      if (!escopo) faltando.push('escopo_leitura')
      if (!referencia) faltando.push('referencia_documento')

      if (faltando.length) {
        return e.json(422, {
          ok: false,
          error: 'gate documental incompleto: a coleta automática NÃO foi ativada',
          faltando,
          estado: registro.getString('estado'),
          aviso: 'A entrada assistida continua disponível.',
        })
      }

      registro.set('autorizacao_registrada', true)
      registro.set('titular_conta', titular)
      registro.set('termos_aceitos', true)
      registro.set('escopo_leitura', true)
      registro.set('referencia_documento', referencia)
      registro.set('autorizado_por', auth.getString('name') || auth.email() || auth.id)
      registro.set('autorizado_em', new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z')
      registro.set('estado', 'ATIVO')
      registro.set('motivo_pausa', '')
      registro.set('pausado_em', '')
      $app.save(registro)

      $app.logger().info('f1t043_piloto: canal ativado com gate completo', 'canal', canal)

      try {
        const colEv = $app.findCollectionByNameOrId('piloto_eventos')
        const ev = new Record(colEv)
        ev.set('canal', canal)
        ev.set('tipo', 'AUTORIZACAO')
        ev.set('detalhe', 'gate documental completo; referência: ' + referencia)
        ev.set('autor', auth.getString('name') || auth.email() || auth.id)
        $app.save(ev)
      } catch (_) {}

      return e.json(200, {
        ok: true,
        canal,
        estado: 'ATIVO',
        cadencia_minutos: registro.getInt('cadencia_minutos'),
        aviso: 'Gate completo registrado. A coleta permanece sujeita a pausa por bloqueio externo.',
      })
    }

    // desativar
    registro.set('estado', 'DESATIVADO')
    registro.set('autorizacao_registrada', false)
    $app.save(registro)

    try {
      const colEv = $app.findCollectionByNameOrId('piloto_eventos')
      const ev = new Record(colEv)
      ev.set('canal', canal)
      ev.set('tipo', 'PAUSA')
      ev.set('detalhe', 'canal desativado por decisão humana')
      ev.set('autor', auth.getString('name') || auth.email() || auth.id)
      $app.save(ev)
    } catch (_) {}

    return e.json(200, {
      ok: true,
      canal,
      estado: 'DESATIVADO',
      aviso: 'Coleta automática desligada. A entrada assistida continua válida.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 3 — pedido de coleta: o teste do gate (CA-1-405/406)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/piloto/coletar',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN dispara coleta do piloto')
    }

    const body = e.requestInfo().body || {}
    const canal = String(body.canal || 'PETRONECT_DIRETO')
      .trim()
      .toUpperCase()

    let registro = null
    try {
      registro = $app.findFirstRecordByData('piloto_canais', 'canal', canal)
    } catch (_) {
      registro = null
    }
    if (!registro) throw new NotFoundError('canal não cadastrado no piloto')

    const estado = registro.getString('estado')
    const temGate =
      registro.getBool('autorizacao_registrada') &&
      Boolean(String(registro.getString('titular_conta') || '').trim()) &&
      registro.getBool('termos_aceitos') &&
      registro.getBool('escopo_leitura')

    const registrarEvento = (tipo, detalhe) => {
      try {
        const colEv = $app.findCollectionByNameOrId('piloto_eventos')
        const ev = new Record(colEv)
        ev.set('canal', canal)
        ev.set('tipo', tipo)
        ev.set('detalhe', detalhe)
        ev.set('autor', auth.getString('name') || auth.email() || auth.id)
        $app.save(ev)
      } catch (_) {}
    }

    // CA-1-406 — pausado: recusa e NÃO tenta contornar
    const bloqueioInformado = String(body.bloqueio || '')
      .trim()
      .toLowerCase()
    const bloqueios = ['mfa', 'captcha', 'restricao', 'restrição', 'timeout', '401']

    if (bloqueioInformado && bloqueios.indexOf(bloqueioInformado) !== -1) {
      const agora = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'
      const de = String(registro.getString('ultima_coleta_em') || agora)
      registro.set('estado', 'PAUSADO')
      registro.set('motivo_pausa', 'bloqueio externo: ' + bloqueioInformado)
      registro.set('pausado_em', agora)
      registro.set('janela_reconciliar_de', de)
      registro.set('janela_reconciliar_ate', agora)
      $app.save(registro)
      registrarEvento('BLOQUEIO_DETECTADO', 'bloqueio: ' + bloqueioInformado)
      return e.json(200, {
        ok: true,
        coletou: false,
        estado: 'PAUSADO',
        motivo: 'bloqueio externo detectado: ' + bloqueioInformado,
        janela_reconciliar: { de, ate: agora },
        tentou_contornar: false,
        aviso:
          'A captura foi PAUSADA. Nenhuma tentativa de contornar o bloqueio. Reconcilie a janela e retome após autorização.',
      })
    }

    if (estado === 'PAUSADO') {
      return e.json(409, {
        ok: false,
        coletou: false,
        estado: 'PAUSADO',
        motivo: registro.getString('motivo_pausa') || 'canal pausado',
        janela_reconciliar: {
          de: registro.getString('janela_reconciliar_de'),
          ate: registro.getString('janela_reconciliar_ate'),
        },
        acao: 'reconcilie a janela e retome com POST /backend/v1/piloto/retomar',
        aviso: 'Não há coleta enquanto o canal estiver pausado.',
      })
    }

    // CA-1-405 — sem gate completo, NÃO inicia
    if (!temGate || estado !== 'ATIVO') {
      registrarEvento('TENTATIVA_COLETA', 'recusada: gate documental incompleto')
      return e.json(403, {
        ok: false,
        coletou: false,
        estado,
        error: 'coleta automática NÃO autorizada',
        gate_documental: {
          completo: temGate,
          autorizacao_registrada: registro.getBool('autorizacao_registrada'),
          titular_conta: registro.getString('titular_conta') || null,
          termos_aceitos: registro.getBool('termos_aceitos'),
          escopo_leitura: registro.getBool('escopo_leitura'),
        },
        fallback: 'A entrada assistida continua disponível (source=MANUAL com operator).',
        aviso: 'Nenhum acesso ao portal foi feito. Nada foi coletado.',
      })
    }

    // gate completo e canal ativo: a coleta é PERMITIDA (aqui não há portal real)
    const agora = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'
    registro.set('ultima_coleta_em', agora)
    $app.save(registro)
    registrarEvento('TENTATIVA_COLETA', 'autorizada: gate completo e canal ativo')

    return e.json(200, {
      ok: true,
      coletou: true,
      estado: 'ATIVO',
      cadencia_minutos: registro.getInt('cadencia_minutos'),
      horario_comercial_apenas: registro.getBool('horario_comercial_apenas'),
      aviso:
        'Coleta autorizada pelo gate. Este sandbox não acessa portal real: nenhuma leitura externa foi executada.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 4 — retomar um canal pausado (ADMIN, com motivo)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/piloto/retomar',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN retoma canal pausado')
    }

    const body = e.requestInfo().body || {}
    const canal = String(body.canal || '')
      .trim()
      .toUpperCase()
    const motivo = String(body.motivo || '').trim()
    if (!motivo) throw new BadRequestError('retomada exige motivo da reconciliação')

    let registro = null
    try {
      registro = $app.findFirstRecordByData('piloto_canais', 'canal', canal)
    } catch (_) {
      registro = null
    }
    if (!registro) throw new NotFoundError('canal não cadastrado no piloto')

    if (registro.getString('estado') !== 'PAUSADO') {
      return e.json(409, {
        ok: false,
        error: 'canal não está pausado',
        estado: registro.getString('estado'),
      })
    }

    // só retoma se o gate continua completo
    const temGate =
      registro.getBool('autorizacao_registrada') &&
      Boolean(String(registro.getString('titular_conta') || '').trim()) &&
      registro.getBool('termos_aceitos') &&
      registro.getBool('escopo_leitura')

    if (!temGate) {
      return e.json(403, {
        ok: false,
        error: 'gate documental incompleto: retomada recusada',
        aviso: 'Registre a autorização antes de retomar.',
      })
    }

    registro.set('estado', 'ATIVO')
    registro.set('motivo_pausa', '')
    registro.set('pausado_em', '')
    $app.save(registro)

    try {
      const colEv = $app.findCollectionByNameOrId('piloto_eventos')
      const ev = new Record(colEv)
      ev.set('canal', canal)
      ev.set('tipo', 'RETOMADA')
      ev.set('detalhe', 'reconciliação: ' + motivo)
      ev.set('autor', auth.getString('name') || auth.email() || auth.id)
      $app.save(ev)
    } catch (_) {}

    return e.json(200, {
      ok: true,
      canal,
      estado: 'ATIVO',
      motivo,
      aviso: 'Canal retomado com motivo registrado.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 5 — histórico do canal (ADMIN)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/piloto/eventos',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN') {
      throw new ForbiddenError('somente ADMIN consulta o histórico do piloto')
    }
    const registros = $app.findRecordsByFilter('piloto_eventos', 'id != ""', '-created', 100, 0)
    const eventos = []
    for (const r of registros) {
      eventos.push({
        canal: r.getString('canal'),
        tipo: r.getString('tipo'),
        detalhe: r.getString('detalhe'),
        autor: r.getString('autor'),
        created: r.getString('created'),
      })
    }
    return e.json(200, { ok: true, total: eventos.length, eventos })
  },
  $apis.requireAuth(),
)
