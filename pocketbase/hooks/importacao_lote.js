// F1-T039 / SPEC-1-102 — confirmação de lote, conciliação e reversão.
//
// RN-201: nada é gravado antes da confirmação explícita do lote.
// RN-202: chave canal+número identifica a oportunidade; confirmar duas vezes não duplica.
// RN-204: valor editado por pessoa depois do snapshot NÃO é sobrescrito; fica como divergência.
// RN-205: linha com data inválida, obrigatório vazio ou vocabulário desconhecido fica em exceção.
// CA-1-202: confirmar cria cada oportunidade aceita uma vez; repetir não cria duplicata.
// CA-1-205: reverter por ID não apaga oportunidade alterada por pessoa depois.
//
// NOTA: toda a lógica fica DENTRO de cada callback — o PocketBase executa os
// callbacks em outro pool de VM e não enxerga declarações de topo do arquivo.

// ---------------------------------------------------------------------------
// Rota 1 — confirmar o lote (única via de gravação da importação)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/importacao/planilha/confirmar',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') {
      throw new ForbiddenError('perfil sem permissão para confirmar lote')
    }

    let arquivos = []
    try {
      arquivos = e.findUploadedFiles('arquivo') || []
    } catch (_) {
      arquivos = []
    }
    if (!arquivos || arquivos.length === 0) {
      throw new BadRequestError(
        'envie o arquivo da planilha no campo "arquivo" (formulário multipart, .xlsx, .xls ou .csv)',
      )
    }
    const arquivo = arquivos[0]
    const nome = String(arquivo.name || '')
    if (nome && !/\.(xlsx|xls|csv)$/i.test(nome)) {
      throw new BadRequestError('formato não aceito: envie .xlsx, .xls ou .csv')
    }

    const body = e.requestInfo().body || {}
    const abaEscolhida = String(body.aba || '').trim()
    const linhaCabecalho = Number(body.linha_cabecalho || 1)

    // ---- converte a planilha em markdown ----
    let markdown = ''
    try {
      const conv = $documents.toMarkdown({ file: arquivo })
      markdown = String((conv && conv.markdown) || '')
    } catch (err) {
      throw new BadRequestError(
        'não foi possível ler a planilha. Nenhum dado foi gravado. Detalhe: ' +
          String((err && err.message) || err),
      )
    }
    if (!markdown.trim()) {
      throw new BadRequestError('a planilha não devolveu conteúdo legível; nada foi gravado')
    }

    // ---- separa abas e tabelas ----
    const blocos = []
    let atual = { nome: '', linhas: [] }
    for (const linhaBruta of markdown.split('\n')) {
      const linha = linhaBruta.trimEnd()
      const titulo = linha.match(/^#{1,6}\s+(.+)$/)
      if (titulo) {
        if (atual.linhas.length || atual.nome) blocos.push(atual)
        atual = { nome: titulo[1].trim(), linhas: [] }
        continue
      }
      if (linha.trim().startsWith('|')) atual.linhas.push(linha.trim())
    }
    if (atual.linhas.length || atual.nome) blocos.push(atual)

    const abas = blocos.filter((b) => b.linhas.length > 0)
    const nomesAbas = abas.map((b) => b.nome || 'Aba 1')
    if (abas.length === 0) throw new BadRequestError('nenhuma tabela foi encontrada na planilha')
    if (!abaEscolhida) {
      throw new BadRequestError(
        'escolha a aba do recorte. Abas encontradas: ' + nomesAbas.join(', '),
      )
    }
    const idxAba = nomesAbas.indexOf(abaEscolhida)
    if (idxAba === -1) {
      throw new BadRequestError(
        'aba "' + abaEscolhida + '" não encontrada. Abas encontradas: ' + nomesAbas.join(', '),
      )
    }

    const celulas = (linha) =>
      linha
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim().replace(/\\\|/g, '|'))

    const tabela = abas[idxAba].linhas
    const ehSeparador = (linha) => /^\|[\s:\-|]+\|$/.test(linha)
    const corpo = tabela.filter((l) => !ehSeparador(l))
    if (corpo.length < linhaCabecalho) {
      throw new BadRequestError('a aba escolhida não tem o cabeçalho na linha indicada')
    }

    const cabecalho = celulas(corpo[linhaCabecalho - 1]).map((c) => c.toLowerCase())
    const col = {}
    cabecalho.forEach((nomeCol, i) => {
      if (nomeCol) col[nomeCol] = i
    })
    const pegar = (linhaCelulas, nomeCol) => {
      const i = col[nomeCol.toLowerCase()]
      if (i === undefined) return ''
      const v = linhaCelulas[i]
      if (v === undefined || v === null) return ''
      return String(v).trim()
    }

    const mapCanal = {
      'petronect público': 'PETRONECT_PUBLICO',
      'petronect publico': 'PETRONECT_PUBLICO',
      'petronect direto': 'PETRONECT_DIRETO',
      sesc: 'SESC',
      outro: 'OUTRO',
    }
    const mapStatus = {
      nova: 'NOVA',
      'em triagem': 'EM_TRIAGEM',
      'pendente de confirmação': 'PENDENTE_DE_CONFIRMACAO',
      'pendente de confirmacao': 'PENDENTE_DE_CONFIRMACAO',
      'aguardando validação': 'AGUARDANDO_VALIDACAO',
      'aguardando validacao': 'AGUARDANDO_VALIDACAO',
      'pronta para orçamento': 'PRONTA_PARA_ORCAMENTO',
      'pronta para orcamento': 'PRONTA_PARA_ORCAMENTO',
      encaminhada: 'ENCAMINHADA',
      declinada: 'DECLINADA',
      vencida: 'VENCIDA',
      encerrada: 'ENCERRADA',
    }
    const mapModalidade = {
      'pregão eletrônico': 'PREGAO_ELETRONICO',
      'pregao eletronico': 'PREGAO_ELETRONICO',
      'pregão presencial': 'PREGAO_PRESENCIAL',
      'pregao presencial': 'PREGAO_PRESENCIAL',
      concorrência: 'CONCORRENCIA',
      concorrencia: 'CONCORRENCIA',
      convite: 'CONVITE',
      dispensa: 'DISPENSA',
      inexigibilidade: 'INEXIGIBILIDADE',
      cotação: 'COTACAO',
      cotacao: 'COTACAO',
      outra: 'OUTRA',
    }

    const isoValido = (ano, mes, dia) => {
      const a = Number(ano)
      const m = Number(mes)
      const d = Number(dia)
      const dt = new Date(Date.UTC(a, m - 1, d))
      const ok = dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
      return ok ? dt.toISOString().slice(0, 10) : null
    }
    const normalizarData = (texto) => {
      const t = String(texto || '').trim()
      if (!t) return { ok: false, motivo: 'data ausente' }
      let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (m) {
        const iso = isoValido(m[1], m[2], m[3])
        return iso ? { ok: true, iso } : { ok: false, motivo: 'data inexistente no calendário' }
      }
      m = t.match(/^(\d{4})\/(\d{2})\/(\d{2})/)
      if (m) {
        const iso = isoValido(m[1], m[2], m[3])
        return iso ? { ok: true, iso } : { ok: false, motivo: 'data inexistente no calendário' }
      }
      m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
      if (m) {
        const iso = isoValido(m[3], m[2], m[1])
        return iso ? { ok: true, iso } : { ok: false, motivo: 'data inexistente no calendário' }
      }
      return { ok: false, motivo: 'data em formato não reconhecido' }
    }

    // ---- lê as linhas ----
    const linhas = []
    for (let i = linhaCabecalho; i < corpo.length; i++) {
      const c = celulas(corpo[i])
      if (c.every((x) => !x)) continue
      const numeroLinha = i + 1
      const excecoes = []

      const canalOriginal = pegar(c, 'Canal')
      const canal = mapCanal[canalOriginal.toLowerCase()] || ''
      if (!canal) {
        excecoes.push({
          campo: 'canal',
          motivo: 'canal não reconhecido (não inferimos pelo texto)',
          valor_original: canalOriginal,
        })
      }

      const statusOriginal = pegar(c, 'Status')
      const status = mapStatus[statusOriginal.toLowerCase()] || ''
      if (!status) {
        excecoes.push({
          campo: 'status',
          motivo: 'status sem equivalência aprovada',
          valor_original: statusOriginal,
        })
      }

      const modalidadeOriginal = pegar(c, 'Modalidade')
      const modalidade = mapModalidade[modalidadeOriginal.toLowerCase()] || ''
      if (!modalidade) {
        excecoes.push({
          campo: 'modalidade',
          motivo: 'modalidade não reconhecida',
          valor_original: modalidadeOriginal,
        })
      }

      const dIni = normalizarData(pegar(c, 'Data Início'))
      const dFim = normalizarData(pegar(c, 'Data Fim'))
      if (!dIni.ok) {
        excecoes.push({
          campo: 'data_inicio',
          motivo: dIni.motivo,
          valor_original: pegar(c, 'Data Início'),
        })
      }
      if (!dFim.ok) {
        excecoes.push({
          campo: 'data_fim',
          motivo: dFim.motivo,
          valor_original: pegar(c, 'Data Fim'),
        })
      }
      if (dIni.ok && dFim.ok && dFim.iso < dIni.iso) {
        excecoes.push({
          campo: 'data_fim',
          motivo: 'data de fim anterior à data de início',
          valor_original: pegar(c, 'Data Fim') + ' x ' + pegar(c, 'Data Início'),
        })
      }

      const obrigatorios = {
        Cliente: 'cliente',
        'Serviço / Objeto': 'servico_objeto',
        Solicitante: 'solicitante',
        'Hora Encerramento': 'hora_encerramento',
        Vigência: 'vigencia',
        'Nº Oportunidade': 'numero_oportunidade',
      }
      for (const rotulo in obrigatorios) {
        if (!pegar(c, rotulo)) {
          excecoes.push({
            campo: obrigatorios[rotulo],
            motivo: 'campo obrigatório vazio',
            valor_original: '',
          })
        }
      }

      const numeroOportunidade = pegar(c, 'Nº Oportunidade')
      const chave = canal && numeroOportunidade ? canal + '::' + numeroOportunidade : ''

      // Campos que a planilha pode trazer: se vier preenchido, vale a planilha;
      // o manifesto é só reserva para o que a planilha não trouxer.
      const disputaCel = pegar(c, 'Disputa').toLowerCase()
      const disputaLinha =
        disputaCel === 'sim' ? 'SIM' : disputaCel === 'não' || disputaCel === 'nao' ? 'NAO' : ''

      const modoCel = pegar(c, 'Modo de envio').toLowerCase()
      const modoLinha =
        modoCel === 'eletrônico' || modoCel === 'eletronico'
          ? 'ELETRONICO'
          : modoCel === 'físico' || modoCel === 'fisico'
            ? 'FISICO'
            : modoCel === 'ambos'
              ? 'AMBOS'
              : ''

      linhas.push({
        disputa: disputaLinha,
        modo_envio: modoLinha,
        visita_prazo: normalizarData(pegar(c, 'Visita até') || pegar(c, 'Visita / até dia')),
        prazo_esclarecimentos: normalizarData(pegar(c, 'Prazo esclarecimentos')),
        linha: numeroLinha,
        chave,
        pasta: pegar(c, 'Pasta'),
        numero_oportunidade: numeroOportunidade,
        canal_original: canalOriginal,
        canal: canal || null,
        status_original: statusOriginal,
        status: status || null,
        modalidade_original: modalidadeOriginal,
        modalidade: modalidade || null,
        cliente: pegar(c, 'Cliente'),
        servico_objeto: pegar(c, 'Serviço / Objeto'),
        solicitante: pegar(c, 'Solicitante'),
        data_inicio: dIni.ok ? dIni.iso : null,
        data_fim: dFim.ok ? dFim.iso : null,
        hora_encerramento: pegar(c, 'Hora Encerramento'),
        vigencia: pegar(c, 'Vigência'),
        valor_apresentado: pegar(c, 'Valor apresentado'),
        excecoes,
      })
    }

    const hashArquivo = 'sha' + $security.sha256(markdown).slice(0, 40)
    const chaveLote = 'sha' + $security.sha256(markdown + '::' + abaEscolhida).slice(0, 40)

    // ---- idempotência: mesmo arquivo + mesma aba devolve o lote existente ----
    try {
      const existente = $app.findFirstRecordByFilter('importacao_lotes', 'chave_lote = {:c}', {
        c: chaveLote,
      })
      if (existente) {
        const itensExist = $app.findRecordsByFilter(
          'importacao_lote_itens',
          'lote = {:l}',
          'linha',
          2000,
          0,
          { l: existente.id },
        )
        return e.json(200, {
          ok: true,
          repetido: true,
          gravou: false,
          lote: existente.id,
          estado: existente.getString('estado'),
          arquivo: {
            nome: existente.getString('arquivo_nome'),
            hash_conteudo: existente.getString('arquivo_hash'),
          },
          contagens: {
            linhas_lidas: existente.getInt('linhas_lidas'),
            criadas: existente.getInt('criadas'),
            correspondentes: existente.getInt('correspondentes'),
            duplicadas: existente.getInt('duplicadas'),
            excecoes: existente.getInt('excecoes'),
          },
          itens: itensExist.map((i) => ({
            linha: i.getInt('linha'),
            classificacao: i.getString('classificacao'),
            numero_oportunidade: i.getString('numero_oportunidade'),
            canal: i.getString('canal'),
            oportunidade: i.getString('oportunidade'),
            detalhe: i.getString('detalhe'),
          })),
          aviso:
            'Este arquivo e esta aba já foram confirmados neste lote. Nada foi gravado de novo.',
        })
      }
    } catch (_) {
      // não encontrado: segue para gravar
    }

    // ---- manifesto: campos que a planilha não traz ----
    let complementos = {}
    try {
      complementos = JSON.parse(String(body.manifesto || '{}'))
    } catch (_) {
      throw new BadRequestError(
        'o manifesto precisa ser um JSON válido com os campos que a planilha não traz',
      )
    }
    const disputaReserva = String(complementos.disputa || '')
      .trim()
      .toUpperCase()
    const modoEnvioReserva = String(complementos.modo_envio || '')
      .trim()
      .toUpperCase()
    const visitaPrazoReserva = String(complementos.visita_prazo || '').trim()
    const prazoEsclarecimentosReserva = String(complementos.prazo_esclarecimentos || '').trim()
    const responsavelId = String(complementos.responsavel || '').trim()

    // A planilha manda quando traz o dado; o manifesto cobre o que ela não trouxer.
    const planilhaTemDisputa = linhas.every((l) => l.disputa)
    const planilhaTemModo = linhas.every((l) => l.modo_envio)
    const planilhaTemVisita = linhas.every((l) => l.visita_prazo && l.visita_prazo.ok)
    const planilhaTemEsclarecimentos = linhas.every(
      (l) => l.prazo_esclarecimentos && l.prazo_esclarecimentos.ok,
    )

    const origemDosCampos = {
      disputa: planilhaTemDisputa ? 'planilha' : 'manifesto',
      modo_envio: planilhaTemModo ? 'planilha' : 'manifesto',
      visita_prazo: planilhaTemVisita ? 'planilha' : 'manifesto',
      prazo_esclarecimentos: planilhaTemEsclarecimentos ? 'planilha' : 'manifesto',
    }

    const falta = []
    if (!planilhaTemDisputa && disputaReserva !== 'SIM' && disputaReserva !== 'NAO') {
      falta.push('disputa (a planilha não traz; informe SIM ou NAO no manifesto)')
    }
    if (!planilhaTemModo && ['ELETRONICO', 'FISICO', 'AMBOS'].indexOf(modoEnvioReserva) === -1) {
      falta.push(
        'modo_envio (a planilha não traz; informe ELETRONICO, FISICO ou AMBOS no manifesto)',
      )
    }
    if (!planilhaTemVisita && !visitaPrazoReserva) {
      falta.push('visita_prazo (a planilha não traz; informe no manifesto)')
    }
    if (!planilhaTemEsclarecimentos && !prazoEsclarecimentosReserva) {
      falta.push('prazo_esclarecimentos (a planilha não traz; informe no manifesto)')
    }
    if (!responsavelId) falta.push('responsavel (sempre vem do manifesto)')
    if (falta.length > 0) {
      throw new BadRequestError('o lote precisa destes dados: ' + falta.join(', '))
    }

    let responsavel = null
    try {
      responsavel = $app.findRecordById('users', responsavelId)
    } catch (_) {
      throw new BadRequestError('responsável informado não existe')
    }
    if (!responsavel.getBool('active')) {
      throw new BadRequestError('responsável informado está inativo')
    }
    const responsavelNome = responsavel.getString('name') || responsavel.email() || responsavel.id

    // ---- classificação (mesma regra da prévia) ----
    const chavesVistas = {}
    for (const l of linhas) {
      if (l.chave) chavesVistas[l.chave] = (chavesVistas[l.chave] || 0) + 1
    }
    const existentes = {}
    try {
      const atuais = $app.findRecordsByFilter('oportunidades', 'id != ""', '-created', 2000, 0)
      for (const r of atuais) {
        const cAnal = r.getString('canal')
        const nOport = r.getString('numero_oportunidade')
        if (cAnal && nOport) existentes[cAnal + '::' + nOport] = r
      }
    } catch (_) {}

    for (const l of linhas) {
      if (l.excecoes.length > 0) {
        l.classificacao = 'excecao'
      } else if (l.chave && existentes[l.chave]) {
        l.classificacao = 'correspondente'
        l.registroExistente = existentes[l.chave]
      } else if (l.chave && chavesVistas[l.chave] > 1) {
        l.classificacao = 'duplicada_na_planilha'
      } else {
        l.classificacao = 'nova'
      }
    }

    const colecaoLotes = $app.findCollectionByNameOrId('importacao_lotes')
    const colecaoItens = $app.findCollectionByNameOrId('importacao_lote_itens')
    const colecaoOport = $app.findCollectionByNameOrId('oportunidades')

    const autor = auth.getString('name') || auth.email() || auth.id
    const correlationId = 'lote-' + Date.now()
    const criadas = linhas.filter((l) => l.classificacao === 'nova').length
    const correspondentes = linhas.filter((l) => l.classificacao === 'correspondente').length
    const duplicadas = linhas.filter((l) => l.classificacao === 'duplicada_na_planilha').length
    const excecoes = linhas.filter((l) => l.classificacao === 'excecao').length
    const dataHora = (iso) => (iso ? iso + ' 00:00:00.000Z' : '')

    const lote = new Record(colecaoLotes)
    lote.set('chave_lote', chaveLote)
    lote.set('arquivo_nome', nome)
    lote.set('arquivo_hash', hashArquivo)
    lote.set('aba', abaEscolhida)
    lote.set('linha_cabecalho', linhaCabecalho)
    lote.set('autor', autor)
    lote.set('autor_id', auth.id)
    lote.set('manifesto', JSON.stringify(complementos))
    lote.set('estado', 'CONFIRMADO')
    lote.set('linhas_lidas', linhas.length)
    lote.set('criadas', criadas)
    lote.set('correspondentes', correspondentes)
    lote.set('duplicadas', duplicadas)
    lote.set('excecoes', excecoes)
    lote.set('correlation_id', correlationId)
    $app.save(lote)

    // ---- grava os itens; só as linhas novas viram oportunidade ----
    // Se qualquer linha falhar, o lote e tudo que ele gravou são desfeitos aqui,
    // para não sobrar lote pela metade (defeito pego na prova por HTTP).
    const resultadoItens = []
    const assinatura = []
    const gravadasNesteLote = []
    try {
      for (const l of linhas) {
        const item = new Record(colecaoItens)
        item.set('lote', lote.id)
        item.set('linha', l.linha)
        item.set('chave', l.chave)
        item.set('numero_oportunidade', l.numero_oportunidade)
        item.set('canal', l.canal || l.canal_original)
        item.set('classificacao', l.classificacao)

        let detalhe = ''
        let oportunidadeId = ''

        if (l.classificacao === 'nova') {
          const o = new Record(colecaoOport)
          o.set('pasta', l.pasta)
          o.set('numero_oportunidade', l.numero_oportunidade)
          o.set('data_inicio', dataHora(l.data_inicio))
          o.set('data_fim', dataHora(l.data_fim))
          o.set('solicitante', l.solicitante)
          o.set('modalidade', l.modalidade)
          o.set('status', l.status)
          o.set('cliente', l.cliente)
          o.set('servico_objeto', l.servico_objeto)
          o.set('hora_encerramento', l.hora_encerramento)
          o.set('vigencia', l.vigencia)
          o.set('canal', l.canal)
          o.set('origem', l.canal)
          o.set('disputa', l.disputa || disputaReserva)
          o.set('modo_envio', l.modo_envio || modoEnvioReserva)
          o.set(
            'visita_prazo',
            dataHora(l.visita_prazo && l.visita_prazo.ok ? l.visita_prazo.iso : visitaPrazoReserva),
          )
          o.set(
            'prazo_esclarecimentos',
            dataHora(
              l.prazo_esclarecimentos && l.prazo_esclarecimentos.ok
                ? l.prazo_esclarecimentos.iso
                : prazoEsclarecimentosReserva,
            ),
          )
          o.set('responsavel', responsavel.id)
          o.set('responsavel_nome', responsavelNome)
          o.set('sequencia_alteracao', 0)
          if (l.valor_apresentado) {
            const numero = Number(
              String(l.valor_apresentado)
                .replace(/[^\d,.-]/g, '')
                .replace(',', '.'),
            )
            if (Number.isFinite(numero)) o.set('valor_apresentado', numero)
          }
          $app.save(o)

          oportunidadeId = o.id
          gravadasNesteLote.push(o.id)
          item.set('oportunidade', o.id)
          item.set('versao_criada', 0)
          item.set('estado_reversao', 'nao_aplicavel')
          item.set(
            'valores_snapshot',
            JSON.stringify({
              status: l.status,
              cliente: l.cliente,
              servico_objeto: l.servico_objeto,
              data_inicio: l.data_inicio,
              data_fim: l.data_fim,
              canal: l.canal,
            }),
          )
          detalhe = 'oportunidade criada pelo lote'
        } else if (l.classificacao === 'correspondente') {
          // RN-204: nunca sobrescreve. Só registra o que diverge para conciliação.
          const registro = l.registroExistente
          const divergencias = []
          const comparar = (campo, valorPlanilha, valorPortal) => {
            if (valorPlanilha === null || valorPlanilha === undefined || valorPlanilha === '') {
              return
            }
            if (String(valorPlanilha) !== String(valorPortal || '')) {
              divergencias.push({
                campo,
                valor_planilha: String(valorPlanilha),
                valor_portal: String(valorPortal || ''),
              })
            }
          }
          comparar('status', l.status, registro.getString('status'))
          comparar('cliente', l.cliente, registro.getString('cliente'))
          comparar('servico_objeto', l.servico_objeto, registro.getString('servico_objeto'))
          comparar('solicitante', l.solicitante, registro.getString('solicitante'))
          comparar('vigencia', l.vigencia, registro.getString('vigencia'))
          comparar(
            'hora_encerramento',
            l.hora_encerramento,
            registro.getString('hora_encerramento'),
          )
          comparar(
            'data_inicio',
            l.data_inicio,
            String(registro.getString('data_inicio')).slice(0, 10),
          )
          comparar('data_fim', l.data_fim, String(registro.getString('data_fim')).slice(0, 10))

          oportunidadeId = registro.id
          item.set('oportunidade', registro.id)
          item.set('versao_criada', registro.getInt('sequencia_alteracao'))
          item.set('estado_reversao', 'nao_aplicavel')
          item.set('divergencias', JSON.stringify(divergencias))
          detalhe =
            divergencias.length === 0
              ? 'já existe no portal com os mesmos valores'
              : 'já existe no portal com ' +
                divergencias.length +
                ' valor(es) diferente(s); valor do portal preservado'
        } else if (l.classificacao === 'duplicada_na_planilha') {
          item.set('estado_reversao', 'nao_aplicavel')
          detalhe = 'mesma chave canal+número aparece mais de uma vez na planilha'
        } else {
          item.set('estado_reversao', 'nao_aplicavel')
          item.set('divergencias', JSON.stringify(l.excecoes))
          detalhe = l.excecoes.map((x) => x.campo + ': ' + x.motivo).join('; ')
        }

        item.set('detalhe', detalhe)
        $app.save(item)

        assinatura.push(
          l.linha + '|' + l.classificacao + '|' + (oportunidadeId || l.chave || '') + '|' + detalhe,
        )
        resultadoItens.push({
          linha: l.linha,
          classificacao: l.classificacao,
          numero_oportunidade: l.numero_oportunidade,
          canal: l.canal || l.canal_original,
          oportunidade: oportunidadeId,
          detalhe,
          excecoes: l.excecoes,
        })
      }
    } catch (falha) {
      // Desfaz o que este lote gravou: nada fica pela metade.
      for (const idOport of gravadasNesteLote) {
        try {
          $app.delete($app.findRecordById('oportunidades', idOport))
        } catch (_) {}
      }
      try {
        const itensDoLote = $app.findRecordsByFilter(
          'importacao_lote_itens',
          'lote = {:l}',
          '',
          2000,
          0,
          { l: lote.id },
        )
        for (const it of itensDoLote) $app.delete(it)
      } catch (_) {}
      try {
        $app.delete(lote)
      } catch (_) {}
      $app.logger().error('f1t039_lote_falhou', 'erro', String((falha && falha.message) || falha))
      throw new BadRequestError(
        'o lote não foi gravado: ' +
          String((falha && falha.message) || falha) +
          '. Nada foi importado.',
      )
    }

    const checksum = 'sha' + $security.sha256(assinatura.join('\n')).slice(0, 40)
    lote.set('checksum', checksum)
    $app.save(lote)

    $app
      .logger()
      .info(
        'f1t039_lote',
        'lote',
        lote.id,
        'criadas',
        criadas,
        'correspondentes',
        correspondentes,
        'excecoes',
        excecoes,
      )

    return e.json(200, {
      ok: true,
      repetido: false,
      gravou: criadas > 0,
      lote: lote.id,
      estado: 'CONFIRMADO',
      checksum,
      correlation_id: correlationId,
      arquivo: { nome, hash_conteudo: hashArquivo },
      recorte: { aba: abaEscolhida, linha_cabecalho: linhaCabecalho },
      campos_completados: origemDosCampos,
      contagens: {
        linhas_lidas: linhas.length,
        criadas,
        correspondentes,
        duplicadas,
        excecoes,
      },
      itens: resultadoItens,
      aviso:
        'Lote confirmado. Somente as linhas novas viraram oportunidade; exceções e divergências ficaram abertas para decisão humana.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 2 — conciliar o lote (somente leitura)
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/importacao/lotes/{id}/conciliacao',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')

    const id = String(e.request.pathValue('id') || '')
    let lote = null
    try {
      lote = $app.findRecordById('importacao_lotes', id)
    } catch (_) {
      throw new NotFoundError('lote não encontrado')
    }

    const itens = $app.findRecordsByFilter(
      'importacao_lote_itens',
      'lote = {:l}',
      'linha',
      2000,
      0,
      { l: lote.id },
    )

    const porCanal = {}
    const porStatus = {}
    let aindaNoPortal = 0
    let alteradosPorPessoa = 0
    let removidos = 0
    const divergencias = []

    for (const item of itens) {
      const canal = item.getString('canal') || 'não reconhecido'
      porCanal[canal] = (porCanal[canal] || 0) + 1

      const idOport = item.getString('oportunidade')
      if (!idOport) continue

      let registro = null
      try {
        registro = $app.findRecordById('oportunidades', idOport)
      } catch (_) {
        registro = null
      }
      if (!registro) {
        removidos++
        continue
      }
      aindaNoPortal++

      const versaoAgora = registro.getInt('sequencia_alteracao')
      const versaoNoLote = item.getInt('versao_criada')
      if (versaoAgora !== versaoNoLote && item.getString('classificacao') === 'nova') {
        alteradosPorPessoa++
        divergencias.push({
          linha: item.getInt('linha'),
          oportunidade: registro.id,
          tipo: 'edicao_humana_depois_do_lote',
          versao_no_lote: versaoNoLote,
          versao_atual: versaoAgora,
          status_atual: registro.getString('status'),
          acao: 'preservar valor humano',
        })
      }

      const statusAtual = registro.getString('status') || 'sem status'
      porStatus[statusAtual] = (porStatus[statusAtual] || 0) + 1
    }

    return e.json(200, {
      ok: true,
      lote: lote.id,
      estado_lote: lote.getString('estado'),
      arquivo: lote.getString('arquivo_nome'),
      hash: lote.getString('arquivo_hash'),
      checksum: lote.getString('checksum'),
      itens_no_lote: itens.length,
      ainda_no_portal: aindaNoPortal,
      alterados_por_pessoa: alteradosPorPessoa,
      removidos_do_portal: removidos,
      por_canal: porCanal,
      por_status: porStatus,
      divergencias,
      aviso: 'Conciliação somente leitura. Nenhum valor do portal foi alterado por esta consulta.',
    })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Rota 3 — reverter o lote por ID (não apaga edição humana posterior)
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/importacao/lotes/{id}/reverter',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')

    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN') throw new ForbiddenError('reverter lote é ação do ADMIN')

    const id = String(e.request.pathValue('id') || '')
    let lote = null
    try {
      lote = $app.findRecordById('importacao_lotes', id)
    } catch (_) {
      throw new NotFoundError('lote não encontrado')
    }
    if (lote.getString('estado') === 'REVERTIDO') {
      throw new BadRequestError('este lote já foi revertido')
    }

    const itens = $app.findRecordsByFilter(
      'importacao_lote_itens',
      'lote = {:l}',
      'linha',
      2000,
      0,
      { l: lote.id },
    )

    let removidas = 0
    let preservadas = 0
    let jaAusentes = 0
    const detalhe = []

    for (const item of itens) {
      if (item.getString('classificacao') !== 'nova') continue
      const idOport = item.getString('oportunidade')
      if (!idOport) continue

      let registro = null
      try {
        registro = $app.findRecordById('oportunidades', idOport)
      } catch (_) {
        registro = null
      }

      if (!registro) {
        item.set('oportunidade', '')
        item.set('estado_reversao', 'removida')
        item.set('detalhe', item.getString('detalhe') + ' | já não estava no portal na reversão')
        $app.save(item)
        jaAusentes++
        continue
      }

      const versaoAgora = registro.getInt('sequencia_alteracao')
      const versaoNoLote = item.getInt('versao_criada')

      if (versaoAgora !== versaoNoLote) {
        // Alguém trabalhou nesta oportunidade depois do lote: não apagamos.
        item.set('estado_reversao', 'preservada_edicao_humana')
        item.set(
          'detalhe',
          item.getString('detalhe') +
            ' | preservada: alterada por pessoa depois do lote (versão ' +
            versaoNoLote +
            ' -> ' +
            versaoAgora +
            ')',
        )
        $app.save(item)
        preservadas++
        detalhe.push({
          linha: item.getInt('linha'),
          oportunidade: idOport,
          decisao: 'preservada_edicao_humana',
          versao_no_lote: versaoNoLote,
          versao_atual: versaoAgora,
        })
        continue
      }

      $app.delete(registro)
      // A oportunidade não existe mais: limpar a relação antes de salvar o item,
      // senão o PocketBase recusa a gravação (relação aponta para registro inexistente).
      item.set('oportunidade', '')
      item.set('estado_reversao', 'removida')
      $app.save(item)
      removidas++
      detalhe.push({
        linha: item.getInt('linha'),
        oportunidade: idOport,
        decisao: 'removida',
        versao_no_lote: versaoNoLote,
      })
    }

    lote.set('estado', 'REVERTIDO')
    lote.set('revertido_em', new Date().toISOString().replace('T', ' '))
    lote.set('revertido_por', auth.getString('name') || auth.email() || auth.id)
    lote.set('reversao_detalhe', JSON.stringify(detalhe))
    $app.save(lote)

    return e.json(200, {
      ok: true,
      lote: lote.id,
      estado: 'REVERTIDO',
      removidas,
      preservadas_edicao_humana: preservadas,
      ja_ausentes: jaAusentes,
      detalhe,
      aviso: 'Lote revertido. Oportunidades alteradas por pessoa depois do lote foram preservadas.',
    })
  },
  $apis.requireAuth(),
)
