// F1-T038/REV — prévia da planilha: lê, classifica e devolve relatório.
// NÃO grava nada: rota somente leitura (RN-201).
//
// REVISÃO de 24/11/2026, guiada pelas decisões da Cristina (Operação) sobre a
// planilha real da A&M (rev33):
//
//   - canal sai de `SOLICITADO POR` (por onde ENTRA), não de `MODO DE ENVIO`
//     (por onde SAI). Cada portal de entrada é um canal próprio; EMAIL idem.
//   - `STATUS` da planilha é a relação do cliente com a A&M, não a etapa do
//     fluxo: vai para `relacao_cliente` e nunca para `status`.
//   - identidade da licitação é PASTA + OPORTUNIDADE.
//   - modalidade: traduz o óbvio, o resto fica para revisão humana sem eliminar.
//
// O leitor aceita os nomes REAIS da planilha (OPORTUNIDADE, SOLICITADO POR,
// SERVIÇO, DATA INICIO, HORA FIM, VIGENCIA CONTRATUAL) e também os nomes que a
// SPEC usa — sem obrigar ninguém a renomear coluna no arquivo.
//
// Toda a lógica vive DENTRO do callback.

routerAdd(
  'POST',
  '/backend/v1/importacao/planilha/previa',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')

    let arquivos = []
    try {
      arquivos = e.findUploadedFiles('arquivo') || []
    } catch (_) {
      arquivos = []
    }
    if (!arquivos || arquivos.length === 0) {
      throw new BadRequestError(
        'envie o arquivo da planilha no campo "arquivo" (formulário multipart, arquivo .xlsx, .xls ou .csv)',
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

    // ---- converte a planilha em markdown (tabela preservada) ----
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

    // ---- separa blocos por título de aba (## Nome) e tabelas ----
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
    const ehSeparador = (l) => /^\|[\s:\-|]+\|$/.test(l)
    const corpo = tabela.filter((l) => !ehSeparador(l))
    if (corpo.length < linhaCabecalho) {
      throw new BadRequestError('a aba escolhida não tem o cabeçalho na linha indicada')
    }

    // cabeçalho normalizado: minúsculas, sem acento, sem pontuação — a planilha
    // real e a SPEC escrevem o mesmo conceito de formas diferentes
    const semAcento = (t) =>
      String(t)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    const norm = (t) =>
      semAcento(t)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()

    const cabecalhoBruto = celulas(corpo[linhaCabecalho - 1])
    const idxPorNome = {}
    cabecalhoBruto.forEach((nomeCol, i) => {
      const k = norm(nomeCol)
      if (k && idxPorNome[k] === undefined) idxPorNome[k] = i
    })

    // aliases: primeiro o nome real da planilha da A&M, depois o nome da SPEC
    const ler = (c, aliases) => {
      for (const a of aliases) {
        const i = idxPorNome[norm(a)]
        if (i !== undefined) {
          const v = c[i]
          if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim()
        }
      }
      return ''
    }

    // ---- mapa do canal: a planilha escreve com erros e grafias livres ----
    // chave: texto normalizado de SOLICITADO POR
    const mapaCanal = {
      petronect: 'PETRONECT_DIRETO',
      'petronect direto': 'PETRONECT_DIRETO',
      'petronect publico': 'PETRONECT_PUBLICO',
      'portal sesc': 'SESC',
      sesc: 'SESC',
      'portal tbg': 'PORTAL_TBG',
      'portal me': 'PORTAL_ME',
      me: 'PORTAL_ME',
      'portal coupa': 'PORTAL_COUPA',
      'portal energisa': 'PORTAL_ENERGISA',
      'portal enegisa': 'PORTAL_ENERGISA', // grafia errada que existe na planilha
      'portal ariba': 'PORTAL_ARIBA',
      'portal arriba': 'PORTAL_ARIBA', // idem
      'portal gep': 'PORTAL_GEP',
      geppsmart: 'PORTAL_GEP',
      gepsmart: 'PORTAL_GEP',
      'gep smart': 'PORTAL_GEP',
      'gep.smart': 'PORTAL_GEP',
      'portal semap': 'PORTAL_SEMAP',
      'usemol semap': 'PORTAL_SEMAP',
      'usemol semapi': 'PORTAL_SEMAP',
      'portal senac': 'PORTAL_SENAC',
      'portal emae': 'PORTAL_EMAE',
      'portal usiminas': 'PORTAL_USIMINAS',
      'portal tap': 'PORTAL_TAP',
      nimbi: 'PORTAL_NIMBI',
      'portal nimbi': 'PORTAL_NIMBI',
    }

    // EMAIL de alguém da equipe: é canal próprio; guarda quem mandou no detalhe
    const canalDoTexto = (texto) => {
      const k = norm(texto)
      if (!k) return { canal: '', remetente: '' }
      if (k.indexOf('email ') === 0 || k === 'email' || k === 'e mail') {
        const resto = k.replace(/^e ?mail/, '').trim()
        return { canal: 'EMAIL', remetente: resto }
      }
      if (mapaCanal[k]) return { canal: mapaCanal[k], remetente: '' }
      // portal não catalogado continua sendo portal: canal próprio genérico
      if (k.indexOf('portal') === 0) return { canal: 'OUTRO', remetente: '' }
      return { canal: '', remetente: '' }
    }

    // ---- modalidade: traduz o óbvio, o resto vai para revisão (Cristina) ----
    const mapaModalidade = {
      cotacao: 'COTACAO',
      'disp aberta': 'OUTRA',
      rodizio: 'OUTRA',
      convite: 'CONVITE',
    }

    // ---- relação do cliente: NUNCA vai para status (Cristina) ----
    const mapaRelacao = {
      cliente: 'CLIENTE',
      'novo interessado': 'NOVO_INTERESSADO',
      interessado: 'INTERESSADO',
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
    let linhasIgnoradas = 0
    for (let i = linhaCabecalho; i < corpo.length; i++) {
      const c = celulas(corpo[i])
      if (c.every((x) => !x)) continue
      const numeroLinha = i + 1
      const excecoes = []

      const pasta = ler(c, ['PASTA', 'Pasta'])
      const numero = ler(c, ['OPORTUNIDADE', 'Nº Oportunidade', 'Numero Oportunidade', 'Número'])
      const solicitadoPor = ler(c, ['SOLICITADO POR', 'Solicitante'])

      // Resíduo de formatação: a planilha real tem centenas de linhas quase
      // vazias no fim da aba. Linha sem identidade nem conteúdo não é erro do
      // usuário e não deve inflar o relatório de exceções — é ignorada e
      // contabilizada à parte (Cristina, 24/11).
      const temIdentidade = Boolean(pasta || numero)
      const temConteudo = Boolean(
        solicitadoPor || ler(c, ['CLIENTE', 'Cliente']) || ler(c, ['DATA FIM', 'Data Fim']),
      )
      if (!temIdentidade && !temConteudo) {
        linhasIgnoradas++
        continue
      }

      // canal a partir de SOLICITADO POR — decisão Cristina 24/11
      const cn = canalDoTexto(solicitadoPor)
      if (!cn.canal) {
        excecoes.push({
          campo: 'canal',
          motivo:
            'não foi possível saber por onde a licitação entrou (SOLICITADO POR vazio ou desconhecido)',
          valor_original: solicitadoPor,
        })
      }

      // relação do cliente — informativo, nunca reprova
      const statusPlanilha = ler(c, ['STATUS'])
      const relacao = mapaRelacao[norm(statusPlanilha)] || 'NAO_INFORMADO'

      // modalidade: sem equivalência vai para revisão, não para exceção que reprova
      const modalidadeTexto = ler(c, ['MODALIDADE', 'Modalidade'])
      const modalidade = mapaModalidade[norm(modalidadeTexto)] || ''
      let modalidadeRevisao = ''
      if (!modalidade && modalidadeTexto) modalidadeRevisao = modalidadeTexto

      const dIni = normalizarData(ler(c, ['DATA INICIO', 'Data Início', 'Data Inicio']))
      const dFim = normalizarData(ler(c, ['DATA FIM', 'Data Fim']))
      if (!dFim.ok) {
        excecoes.push({
          campo: 'data_fim',
          motivo: dFim.motivo,
          valor_original: ler(c, ['DATA FIM', 'Data Fim']),
        })
      }
      if (dIni.ok && dFim.ok && dFim.iso < dIni.iso) {
        excecoes.push({
          campo: 'data_fim',
          motivo: 'data de fim anterior à data de início',
          valor_original:
            ler(c, ['DATA FIM', 'Data Fim']) + ' x ' + ler(c, ['DATA INICIO', 'Data Início']),
        })
      }

      const cliente = ler(c, ['CLIENTE', 'Cliente'])
      const servico = ler(c, ['SERVIÇO', 'Servico', 'Serviço / Objeto'])
      if (!cliente) {
        excecoes.push({ campo: 'cliente', motivo: 'campo obrigatório vazio', valor_original: '' })
      }
      if (!servico) {
        excecoes.push({
          campo: 'servico_objeto',
          motivo: 'campo obrigatório vazio',
          valor_original: '',
        })
      }
      // identidade é PASTA + OPORTUNIDADE (decisão Cristina 24/11)
      if (!pasta) {
        excecoes.push({
          campo: 'pasta',
          motivo: 'pasta vazia: a identidade da licitação é pasta + número',
          valor_original: '',
        })
      }
      if (!numero) {
        excecoes.push({
          campo: 'numero_oportunidade',
          motivo: 'número da oportunidade vazio',
          valor_original: '',
        })
      }

      const chave = pasta && numero ? cn.canal + '::' + pasta + '::' + numero : ''

      linhas.push({
        linha: numeroLinha,
        chave,
        pasta,
        numero_oportunidade: numero,
        canal_origem_texto: solicitadoPor,
        canal: cn.canal || null,
        remetente_email: cn.remetente || null,
        relacao_cliente: relacao,
        relacao_cliente_origem_texto: statusPlanilha,
        modalidade_original: modalidadeTexto,
        modalidade: modalidade || null,
        modalidade_revisao: modalidadeRevisao || null,
        cliente,
        servico_objeto: servico,
        solicitante: solicitadoPor,
        data_inicio: dIni.ok ? dIni.iso : null,
        data_fim: dFim.ok ? dFim.iso : null,
        hora_encerramento: ler(c, ['HORA FIM', 'Hora Encerramento']),
        vigencia: ler(c, ['VIGENCIA CONTRATUAL', 'Vigência', 'Vigencia']),
        valor_apresentado: ler(c, ['VALOR APRESENTADO', 'Valor apresentado']),
        excecoes,
      })
    }

    // ---- classificação ----
    const chavesVistas = {}
    for (const l of linhas) {
      if (l.chave) chavesVistas[l.chave] = (chavesVistas[l.chave] || 0) + 1
    }

    const existentes = {}
    try {
      const atuais = $app.findRecordsByFilter('oportunidades', 'id != ""', '-created', 2000, 0)
      for (const r of atuais) {
        const cAnal = r.getString('canal')
        const p = r.getString('pasta')
        const n = r.getString('numero_oportunidade')
        if (cAnal && n) existentes[cAnal + '::' + p + '::' + n] = r.id
      }
    } catch (_) {}

    let novas = 0
    let correspondentes = 0
    let duplicadas = 0
    let totalExcecoes = 0
    let emRevisaoModalidade = 0
    const porCanal = {}
    const porRelacao = {}

    for (const l of linhas) {
      if (l.excecoes.length > 0) {
        l.classificacao = 'excecao'
        totalExcecoes++
      } else if (l.chave && existentes[l.chave]) {
        l.classificacao = 'correspondente'
        correspondentes++
      } else if (l.chave && chavesVistas[l.chave] > 1) {
        l.classificacao = 'duplicada_na_planilha'
        duplicadas++
      } else {
        l.classificacao = 'nova'
        novas++
      }
      if (l.modalidade_revisao) emRevisaoModalidade++
      const ck = l.canal || 'não reconhecido'
      porCanal[ck] = (porCanal[ck] || 0) + 1
      porRelacao[l.relacao_cliente] = (porRelacao[l.relacao_cliente] || 0) + 1
    }

    const hashArquivo = 'sha' + $security.sha256(markdown).slice(0, 40)

    $app
      .logger()
      .info(
        'f1t038_previa_rev',
        'aba',
        abaEscolhida,
        'linhas',
        linhas.length,
        'excecoes',
        totalExcecoes,
      )

    return e.json(200, {
      ok: true,
      previa: true,
      gravou: false,
      arquivo: { nome, hash_conteudo: hashArquivo },
      recorte: { aba: abaEscolhida, linha_cabecalho: linhaCabecalho, abas_encontradas: nomesAbas },
      contagens: {
        linhas_lidas: linhas.length,
        linhas_ignoradas_sem_conteudo: linhasIgnoradas,
        novas,
        correspondentes,
        duplicadas_na_planilha: duplicadas,
        excecoes: totalExcecoes,
        modalidade_em_revisao: emRevisaoModalidade,
      },
      por_canal: porCanal,
      por_relacao_cliente: porRelacao,
      linhas,
      decisao_cristina: {
        canal_de: 'SOLICITADO POR (por onde a licitação entra)',
        modo_envio_explicacao: 'MODO DE ENVIO é por onde a proposta sai; não define canal',
        relacao_cliente_vai_para_status: false,
        relacao_cliente_reprova: false,
        identidade: 'PASTA + OPORTUNIDADE',
        emails: 'canal próprio EMAIL (o remetente vai em remetente_email)',
        portais: 'cada portal de entrada é canal próprio',
        pendente_decisao_humana: [
          'STATUS da planilha: o significado dos três valores (CLIENTE, INTERESSADO, NOVO INTERESSADO) será respondido manualmente pela Cristina. Até lá o valor é preservado em relacao_cliente_origem_texto e NÃO é aplicado como etapa do fluxo.',
        ],
      },
      aviso: 'Prévia somente leitura. Nenhum registro foi criado ou alterado.',
    })
  },
  $apis.requireAuth(),
)
