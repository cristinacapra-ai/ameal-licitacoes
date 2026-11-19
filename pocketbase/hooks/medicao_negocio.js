// F1-T047 / SPEC-1-106 — relógio de negócio (EM_TRIAGEM → PROPOSTA_PRONTA).
//
// Regras:
//   RN-603 (CA-1-604) — só calcula quando existem DOIS blocos comparáveis com
//                       20 casos válidos cada. Bloco incompleto = SEM_VEREDITO.
//   RN-604 (CA-1-605) — marco ausente, invertido ou no futuro exclui o caso,
//                       com motivo, e o caso é listado.
//   RN-605 (CA-1-606) — mesma população + mesma versão = mesmo relatório.
//   CA-1-607 — contagens preliminares sem período/população NÃO são baseline:
//              o relatório declara a ausência de baseline em vez de usar 349/33/229.
//
// Mediana: com número par de valores, média dos dois centrais (documentado na
// resposta). Meta: redução de 20% na mediana do bloco mais recente.
// Nada aqui altera oportunidade, participação ou ação externa.

routerAdd(
  'POST',
  '/backend/v1/medicao/relogio-negocio',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    const perfil = auth.getString('profile')
    if (perfil !== 'ADMIN' && perfil !== 'USUARIO') throw new ForbiddenError('perfil sem acesso')

    const VERSAO_FORMULA = 'v1'
    const MIN_CASOS_BLOCO = 20
    const META_REDUCAO = 20

    const body = e.requestInfo().body || {}
    const agora = Date.now()
    const emMs = (v) => {
      if (!v) return null
      const t = new Date(String(v).replace(' ', 'T')).getTime()
      return Number.isFinite(t) ? t : null
    }

    // Isola a população por prefixo de publication_id. Cada grupo de prova é
    // calculado sozinho; mudar o filtro cria relatório novo (CA-1-606).
    const filtroPrefixo = String(body.prefixo_publication_id || '').trim()
    const todosBrutos = $app.findRecordsByFilter(
      'medicao_marcos',
      'ativo = true',
      'em_triagem_em',
      5000,
      0,
    )
    const todos = []
    for (const r of todosBrutos) {
      if (filtroPrefixo && r.getString('publication_id').indexOf(filtroPrefixo) !== 0) continue
      todos.push(r)
    }

    // agrupa por bloco, validando cada caso
    const blocos = {}
    const excluidos = []

    for (const r of todos) {
      const pubId = r.getString('publication_id')
      const bloco = String(r.getString('bloco') || '').trim()
      if (!bloco) {
        excluidos.push({ publication_id: pubId, motivo: 'sem bloco definido' })
        continue
      }

      const inicio = emMs(r.getString('em_triagem_em'))
      const fim = emMs(r.getString('proposta_pronta_em'))

      if (inicio === null) {
        excluidos.push({ publication_id: pubId, bloco, motivo: 'sem em_triagem_em' })
        continue
      }
      if (fim === null) {
        excluidos.push({ publication_id: pubId, bloco, motivo: 'sem proposta_pronta_em' })
        continue
      }
      if (inicio > agora) {
        excluidos.push({ publication_id: pubId, bloco, motivo: 'em_triagem_em no futuro' })
        continue
      }
      if (fim > agora) {
        excluidos.push({ publication_id: pubId, bloco, motivo: 'proposta_pronta_em no futuro' })
        continue
      }
      if (fim < inicio) {
        excluidos.push({
          publication_id: pubId,
          bloco,
          motivo: 'marco invertido: proposta pronta antes de entrar em triagem',
        })
        continue
      }
      const duracao = fim - inicio
      if (duracao > 365 * 24 * 3600 * 1000) {
        excluidos.push({
          publication_id: pubId,
          bloco,
          motivo: 'duração acima de 1 ano (implausível)',
        })
        continue
      }

      if (!blocos[bloco]) blocos[bloco] = []
      blocos[bloco].push({
        publication_id: pubId,
        oportunidade: r.getString('oportunidade'),
        inicio: new Date(inicio).toISOString(),
        fim: new Date(fim).toISOString(),
        duracao_segundos: Math.round(duracao / 1000),
        duracao_minutos: Math.round((duracao / 60000) * 100) / 100,
      })
    }

    // mediana (par: média dos dois centrais)
    const mediana = (vals) => {
      if (!vals.length) return null
      const o = []
      for (let i = 0; i < vals.length; i++) o.push(vals[i])
      o.sort((a, b) => a - b)
      const n = o.length
      if (n % 2 === 1) return o[(n - 1) / 2]
      return (o[n / 2 - 1] + o[n / 2]) / 2
    }

    // quais blocos têm amostra suficiente
    const nomes = []
    for (const b in blocos) nomes.push(b)
    nomes.sort()

    const resumoBlocos = []
    for (const b of nomes) {
      const casos = blocos[b]
      const vals = []
      for (const c of casos) vals.push(c.duracao_segundos)
      const med = mediana(vals)
      resumoBlocos.push({
        bloco: b,
        casos_validos: casos.length,
        suficiente: casos.length >= MIN_CASOS_BLOCO,
        mediana_minutos: med !== null ? Math.round((med / 60) * 100) / 100 : null,
        casos: casos,
      })
    }

    // elegíveis: blocos com >= 20 casos. Precisamos de DOIS para comparar.
    const elegiveis = []
    for (const r of resumoBlocos) if (r.suficiente) elegiveis.push(r)

    const faltantes = []
    if (elegiveis.length < 2) {
      faltantes.push('blocos com 20 casos válidos: ' + elegiveis.length + ' de 2 necessários')
      for (const r of resumoBlocos) {
        if (!r.suficiente) {
          faltantes.push(
            'bloco "' + r.bloco + '": ' + r.casos_validos + ' de ' + MIN_CASOS_BLOCO + ' casos',
          )
        }
      }
    }

    let veredito = 'SEM_VEREDITO'
    let comparacao = null

    if (elegiveis.length >= 2) {
      // compara os DOIS blocos mais recentes por ordem de nome (rótulo)
      const anterior = elegiveis[elegiveis.length - 2]
      const atual = elegiveis[elegiveis.length - 1]
      const medAnt = anterior.mediana_minutos
      const medAtual = atual.mediana_minutos
      const variacao = medAnt > 0 ? ((medAtual - medAnt) / medAnt) * 100 : null
      const reducao = variacao !== null ? -variacao : null
      const atingiu = reducao !== null && reducao >= META_REDUCAO
      veredito = atingiu ? 'APROVADO' : 'NAO_ATENDIDO'
      comparacao = {
        bloco_anterior: anterior.bloco,
        bloco_atual: atual.bloco,
        mediana_anterior_minutos: medAnt,
        mediana_atual_minutos: medAtual,
        variacao_percentual: variacao !== null ? Math.round(variacao * 100) / 100 : null,
        reducao_percentual: reducao !== null ? Math.round(reducao * 100) / 100 : null,
        meta_reducao_percentual: META_REDUCAO,
        atingiu_meta: atingiu,
      }
    }

    // hash: mesma população e mesmos valores = mesmo relatório
    const partes = []
    for (const b of nomes) {
      const casos = blocos[b]
      const vals = []
      for (const c of casos) vals.push(c.publication_id + ':' + c.duracao_segundos)
      vals.sort()
      partes.push(b + '[' + vals.join(',') + ']')
    }
    const populacaoHash = $security.sha256(
      VERSAO_FORMULA + '|negocio|' + filtroPrefixo + '|' + partes.join(';'),
    )

    const resultado = {
      relogio: 'negocio',
      versao_formula: VERSAO_FORMULA,
      formula:
        'duração = proposta_pronta_em - em_triagem_em; mediana por bloco (par: média dos dois centrais); veredito exige dois blocos com 20 casos válidos; alvo: redução de 20% na mediana',
      metas: {
        blocos_necessarios: 2,
        casos_por_bloco: MIN_CASOS_BLOCO,
        reducao_percentual: META_REDUCAO,
      },
      populacao: {
        total_avaliados: todos.length,
        casos_validos: (function () {
          let n = 0
          for (const b in blocos) n += blocos[b].length
          return n
        })(),
        casos_excluidos: excluidos.length,
        blocos: resumoBlocos.map((r) => ({
          bloco: r.bloco,
          casos_validos: r.casos_validos,
          suficiente: r.suficiente,
          mediana_minutos: r.mediana_minutos,
        })),
      },
      veredito,
      comparacao,
      faltantes_para_veredito: faltantes,
      excluidos,
      casos_por_bloco: resumoBlocos.map((r) => ({ bloco: r.bloco, casos: r.casos })),
      baseline: {
        declarado: false,
        motivo:
          'Nenhum baseline oficial aprovado. Contagens preliminares da planilha (349 Petronect direto, 33 Petronect público e 229 SESC) não possuem período e população validados e NÃO são usadas como baseline.',
      },
      populacao_hash: populacaoHash,
      aviso:
        'O relógio de negócio compara dois blocos identificados. Sem dois blocos de 20 casos válidos, o resultado é SEM_VEREDITO.',
    }

    const resposta = (repetido, relatorioId, avisoExtra) => {
      const s = {
        ok: true,
        repetido,
        relatorio: relatorioId,
        relogio: resultado.relogio,
        versao_formula: resultado.versao_formula,
        formula: resultado.formula,
        metas: resultado.metas,
        populacao: resultado.populacao,
        veredito: resultado.veredito,
        comparacao: resultado.comparacao,
        faltantes_para_veredito: resultado.faltantes_para_veredito,
        excluidos: resultado.excluidos,
        casos_por_bloco: resultado.casos_por_bloco,
        baseline: resultado.baseline,
        populacao_hash: resultado.populacao_hash,
        aviso: resultado.aviso,
      }
      if (avisoExtra) s.aviso_repeticao = avisoExtra
      return s
    }

    let relatorio = null
    try {
      relatorio = $app.findFirstRecordByData('medicao_relatorios', 'populacao_hash', populacaoHash)
    } catch (_) {
      relatorio = null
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
    rel.set('relatorio_id', 'rln-' + $security.randomString(20).toLowerCase())
    rel.set('relogio', 'negocio')
    rel.set('versao_formula', VERSAO_FORMULA)
    rel.set('populacao_hash', populacaoHash)
    rel.set('casos_validos', resultado.populacao.casos_validos)
    rel.set('casos_excluidos', excluidos.length)
    rel.set('veredito', veredito)
    rel.set('resultado', JSON.stringify(resultado))
    rel.set('substituido', false)
    if (comparacao) {
      rel.set('p90_minutos', comparacao.mediana_atual_minutos)
      rel.set(
        'percentual_60min',
        comparacao.reducao_percentual !== null ? comparacao.reducao_percentual : 0,
      )
    } else {
      rel.set('p90_minutos', 0)
      rel.set('percentual_60min', 0)
    }
    $app.save(rel)

    return e.json(200, resposta(false, rel.getString('relatorio_id'), null))
  },
  $apis.requireAuth(),
)
