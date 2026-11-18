// F1-T038 / SPEC-1-102 — prévia da planilha: lê, classifica e devolve relatório.
// NÃO grava nada: rota somente leitura (RN-201).
// Usa o leitor de documentos nativo da plataforma ($documents.toMarkdown), sem dependência externa.
// RN-202 duplicata por chave canal+número; RN-203 status sem equivalência preservado;
// RN-205 data inválida, obrigatório vazio e vocabulário desconhecido viram exceção.

routerAdd(
  'POST',
  '/backend/v1/importacao/planilha/previa',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')

    const arquivos = e.findUploadedFiles('arquivo')
    if (!arquivos || arquivos.length === 0) {
      throw new BadRequestError('envie o arquivo da planilha no campo "arquivo"')
    }
    const arquivo = arquivos[0]

    const nome = String(arquivo.name || '')
    if (nome && !/\.(xlsx|xls|csv)$/i.test(nome)) {
      throw new BadRequestError('formato não aceito: envie .xlsx, .xls ou .csv')
    }

    let hashArquivo = ''
    let tamanho = 0
    try {
      const bytes = arquivo.bytes()
      tamanho = bytes.length
      let soma = 0
      let amostra = ''
      for (let i = 0; i < bytes.length; i++) {
        soma = (soma * 31 + bytes[i]) % 2147483647
        if (i < 4096) amostra += String.fromCharCode(bytes[i])
      }
      hashArquivo =
        'tam' + bytes.length + '-soma' + soma + '-sha' + $security.sha256(amostra).slice(0, 32)
    } catch (_) {
      hashArquivo = 'indisponivel'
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

    if (abas.length === 0) {
      throw new BadRequestError('nenhuma tabela foi encontrada na planilha')
    }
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

    // ---- vocabulários (RN-203: só equivalência explícita, sem inferência) ----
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

      linhas.push({
        linha: numeroLinha,
        chave,
        numero_oportunidade: numeroOportunidade,
        pasta: pegar(c, 'Pasta'),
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
        const nOport = r.getString('numero_oportunidade')
        if (cAnal && nOport) existentes[cAnal + '::' + nOport] = r.id
      }
    } catch (_) {}

    let novas = 0
    let correspondentes = 0
    let duplicadas = 0
    let totalExcecoes = 0
    const porCanal = {}
    const porStatus = {}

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
      const ck = l.canal || 'não reconhecido'
      porCanal[ck] = (porCanal[ck] || 0) + 1
      const sk = l.status || 'não mapeado'
      porStatus[sk] = (porStatus[sk] || 0) + 1
    }

    $app
      .logger()
      .info(
        'f1t038_previa',
        'aba',
        abaEscolhida,
        'linhas',
        linhas.length,
        'excecoes',
        totalExcecoes,
        'hash',
        hashArquivo.slice(0, 12),
      )

    return e.json(200, {
      ok: true,
      previa: true,
      gravou: false,
      arquivo: { nome, tamanho_bytes: tamanho, hash_sha256: hashArquivo },
      recorte: { aba: abaEscolhida, linha_cabecalho: linhaCabecalho, abas_encontradas: nomesAbas },
      contagens: {
        linhas_lidas: linhas.length,
        novas,
        correspondentes,
        duplicadas_na_planilha: duplicadas,
        excecoes: totalExcecoes,
      },
      por_canal: porCanal,
      por_status: porStatus,
      linhas,
      aviso: 'Prévia somente leitura. Nenhum registro foi criado ou alterado.',
    })
  },
  $apis.requireAuth(),
)
