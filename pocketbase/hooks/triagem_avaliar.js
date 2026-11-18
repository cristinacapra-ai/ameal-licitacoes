// F1-T040 / SPEC-1-103 — avaliação da triagem com explicação e revisão humana.
//
// RN-301: só aplica regra compatível com canal e modalidade da oportunidade.
// RN-302: falta de dono, aceite, vigência ou dado crítico → REVISAO_HUMANA.
// RN-305: regra PENDENTE nunca elimina; mostra o motivo da pendência.
// RN-306: nada aqui confirma participação nem executa ação externa.
// RN-307: disponibilidade não confirmada → REVISAO_HUMANA, nunca indisponibilidade.
//
// Toda a lógica fica DENTRO dos callbacks: o PocketBase executa cada rota em um
// pool de VM separado e não enxerga declarações de topo do arquivo.

// ---------------------------------------------------------------------------
// Rota 1 — avaliar uma oportunidade e explicar cada regra
// ---------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/oportunidades/{id}/triagem',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')

    const id = String(e.request.pathValue('id') || '')
    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('oportunidades', id)
    } catch (_) {
      throw new NotFoundError('oportunidade não encontrada')
    }

    const canal = oportunidade.getString('canal')
    const modalidade = oportunidade.getString('modalidade')

    // catálogo: pega a MAIOR versão de cada código
    const todas = $app.findRecordsByFilter('triagem_regras', 'id != ""', 'codigo,versao', 500, 0)
    const vigentePorCodigo = {}
    for (const r of todas) {
      const codigo = r.getString('codigo')
      const versao = r.getInt('versao')
      const atual = vigentePorCodigo[codigo]
      if (!atual || versao > atual.getInt('versao')) vigentePorCodigo[codigo] = r
    }

    const hoje = new Date().toISOString().slice(0, 10)
    const colecaoAval = $app.findCollectionByNameOrId('triagem_avaliacoes')
    const executor = auth.getString('name') || auth.email() || auth.id

    const criterios = []
    let temRevisao = false
    let temNaoApto = false

    for (const codigo in vigentePorCodigo) {
      const regra = vigentePorCodigo[codigo]

      const canaisRegra = regra.getString('canais')
      if (canaisRegra) {
        const lista = canaisRegra.split(',').map((c) => c.trim())
        if (lista.indexOf(canal) === -1) continue
      }
      const modalidadesRegra = regra.getString('modalidades')
      if (modalidadesRegra) {
        const lista = modalidadesRegra.split(',').map((m) => m.trim())
        if (lista.indexOf(modalidade) === -1) continue
      }

      let expirada = false
      const fim = regra.getString('vigencia_fim')
      if (fim && String(fim).slice(0, 10) < hoje) expirada = true

      const estado = expirada ? 'EXPIRADA' : regra.getString('estado')
      const faltantes = []
      let resultado = 'REVISAO_HUMANA'
      let motivo = ''

      // RN-302: sem dono, aceite ou vigência a regra nunca decide
      if (!regra.getString('dono')) faltantes.push('dono da regra')
      if (!regra.getString('aceite') || regra.getString('aceite') === 'sem aceite registrado') {
        faltantes.push('aceite registrado')
      }
      if (expirada) faltantes.push('vigência da regra')

      if (estado !== 'APROVADA') {
        resultado = 'REVISAO_HUMANA'
        motivo =
          regra.getString('motivo_pendencia') ||
          (expirada ? 'regra expirada' : 'regra não aprovada')
      } else if (faltantes.length > 0) {
        resultado = 'REVISAO_HUMANA'
        motivo = 'regra sem ' + faltantes.join(', ')
      } else if (codigo === 'R-DUPLICIDADE') {
        // A duplicidade é avaliada de verdade: só é NAO_APTO se OUTRA
        // oportunidade já ocupar a mesma chave canal+número.
        const numero = oportunidade.getString('numero_oportunidade')
        let duplicadas = 0
        if (canal && numero) {
          try {
            const outras = $app.findRecordsByFilter(
              'oportunidades',
              'canal = {:c} && numero_oportunidade = {:n} && id != {:id}',
              '',
              10,
              0,
              { c: canal, n: numero, id: oportunidade.id },
            )
            duplicadas = outras.length
          } catch (_) {
            duplicadas = 0
          }
        }
        if (!canal || !numero) {
          resultado = 'REVISAO_HUMANA'
          motivo = 'Sem canal ou número: não é possível afirmar se há duplicidade'
          if (!numero) faltantes.push('número da oportunidade')
        } else if (duplicadas > 0) {
          resultado = 'NAO_APTO'
          motivo = 'Já existe outra oportunidade com o mesmo canal e o mesmo número'
        } else {
          resultado = 'APTO'
          motivo = 'Nenhuma outra oportunidade com este canal e este número'
        }
      } else if (codigo === 'R-PL-5-PORCENTO') {
        // Decisão da Direção: fica EM ABERTO no sistema; quem analisa é a Cristina.
        resultado = 'REVISAO_HUMANA'
        motivo =
          'Análise da Cristina na triagem — a Direção manteve esta regra em aberto no sistema'
      } else if (codigo === 'R-RODIZIO-PETRONECT') {
        const objeto = (
          oportunidade.getString('servico_objeto') +
          ' ' +
          oportunidade.getString('pasta')
        ).toLowerCase()
        const ehRodizio = objeto.indexOf('rodízio') !== -1 || objeto.indexOf('rodizio') !== -1
        if (!ehRodizio) {
          criterios.push({
            regra: regra.getString('codigo'),
            titulo: regra.getString('titulo'),
            versao: regra.getInt('versao'),
            estado: 'NAO_APLICAVEL',
            resultado: 'NAO_APLICAVEL',
            motivo:
              'Não está identificada como rodízio; a faixa de R$ 170–180 mil só vale para rodízio Petronect',
            fonte: regra.getString('fonte'),
            dono: regra.getString('dono'),
            parametro: regra.getString('parametro'),
            unidade: regra.getString('unidade'),
            dados_usados: {
              canal,
              modalidade,
              servico_objeto: oportunidade.getString('servico_objeto'),
            },
            campos_faltantes: [],
          })
          continue
        }
        resultado = 'REVISAO_HUMANA'
        motivo =
          'Rodízio Petronect: conferir a faixa de R$ 170.000–R$ 180.000. É referência, não corte.'
      } else if (codigo === 'R-DISPONIBILIDADE-EQUIPE') {
        resultado = 'REVISAO_HUMANA'
        motivo = 'Confirmar disponibilidade de equipe para o local e o prazo do edital'
        faltantes.push('confirmação de equipe pela Operação')
      } else if (codigo === 'R-OBJETO-BEM-SERVICO') {
        resultado = 'REVISAO_HUMANA'
        motivo = 'Classificar o objeto como bem, serviço ou misto'
        faltantes.push('natureza do objeto')
      } else if (codigo === 'R-GEOGRAFIA') {
        resultado = 'REVISAO_HUMANA'
        motivo = 'Confirmar local e mobilização'
      } else {
        resultado = regra.getString('efeito')
        motivo = regra.getString('condicao')
      }

      if (resultado === 'REVISAO_HUMANA') temRevisao = true
      if (resultado === 'NAO_APTO') temNaoApto = true

      const avaliacao = new Record(colecaoAval)
      avaliacao.set('oportunidade', oportunidade.id)
      avaliacao.set('regra', regra.id)
      avaliacao.set('regra_codigo', regra.getString('codigo'))
      avaliacao.set('regra_versao', regra.getInt('versao'))
      avaliacao.set('resultado', resultado)
      avaliacao.set('motivo', motivo)
      avaliacao.set(
        'dados_usados',
        JSON.stringify({
          canal,
          modalidade,
          numero_oportunidade: oportunidade.getString('numero_oportunidade'),
          servico_objeto: oportunidade.getString('servico_objeto'),
        }),
      )
      avaliacao.set('campos_faltantes', JSON.stringify(faltantes))
      avaliacao.set('fonte', regra.getString('fonte'))
      avaliacao.set('dono_regra', regra.getString('dono'))
      avaliacao.set('executado_em', new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z')
      avaliacao.set('executado_por', executor)
      $app.save(avaliacao)

      criterios.push({
        regra: regra.getString('codigo'),
        titulo: regra.getString('titulo'),
        versao: regra.getInt('versao'),
        estado,
        resultado,
        motivo,
        fonte: regra.getString('fonte'),
        dono: regra.getString('dono'),
        parametro: regra.getString('parametro'),
        unidade: regra.getString('unidade'),
        dados_usados: {
          canal,
          modalidade,
          servico_objeto: oportunidade.getString('servico_objeto'),
        },
        campos_faltantes: faltantes,
      })
    }

    const overall = temNaoApto ? 'NAO_APTO' : temRevisao ? 'REVISAO_HUMANA' : 'APTO'

    return e.json(200, {
      ok: true,
      oportunidade: oportunidade.id,
      resultado_geral: overall,
      criterios,
      aviso:
        'Triagem interna. Não confirma participação nem executa ação em portal externo. Dado ausente nunca vira NAO_APTO.',
    })
  },
  $apis.requireAuth(),
)
