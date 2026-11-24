// F2-T050 / SPEC-2-201 — sonda da fonte pública da Petronect feita DE DENTRO do
// ambiente que vai rodar a coleta.
//
// A pergunta que esta rota responde não é "a Petronect responde?" — ela responde
// bem da máquina de desenvolvimento. A pergunta é: o ambiente de execução da
// coleta alcança a Petronect? Isso muda o desenho (Skip Cloud x Ethos agendado) e
// é o primeiro critério da F2-T050.
//
// Somente leitura: uma requisição, nada é gravado. Rota de diagnóstico, ADMIN.
routerAdd(
  'GET',
  '/backend/v1/piloto/sonda-fonte',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')
    if (auth.getBool('active') === false) throw new ForbiddenError('conta inativa')
    if (auth.getString('profile') !== 'ADMIN')
      throw new ForbiddenError('somente ADMIN sonda a fonte')

    const url =
      "https://www.petronect.com.br/sap/opu/odata/SAP/YPCON_GET_XML_SRV/getXMLSet('01')?$format=json"

    const t0 = new Date().getTime()
    let resp = null
    let erro = ''
    try {
      resp = $http.send({
        url: url,
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'AMEAL-Portal/1.0' },
        timeout: 60,
      })
    } catch (err) {
      erro = String((err && err.message) || err)
    }
    const ms = new Date().getTime() - t0

    if (erro) {
      return e.json(502, {
        ok: false,
        alcanca: false,
        erro,
        ms,
        diagnostico:
          'O ambiente de execução NÃO alcançou a Petronect. A coleta não pode rodar daqui — decidir entre Ethos agendado ou navegador.',
      })
    }

    const status = resp.statusCode
    // $http.send devolve `body` já decodificado quando a resposta é JSON;
    // quando não é, devolve string. Tratamos os dois casos.
    const corpo = resp.body || ''
    if (status !== 200) {
      return e.json(502, {
        ok: false,
        alcanca: false,
        status_http: status,
        ms,
        amostra: String(corpo).slice(0, 300),
        diagnostico: 'Resposta diferente de 200. Nada foi coletado.',
      })
    }

    // o JSON traz d.EvXml, que é um TEXTO contendo outro JSON
    let registros = 0
    let parseOk = false
    let campos = []
    let amostra = null
    try {
      const externo = typeof corpo === 'object' ? corpo : JSON.parse(String(corpo))
      const chavesTopo = externo ? Object.keys(externo) : []
      const chavesD = externo && externo.d ? Object.keys(externo.d) : []
      const evXml = externo && externo.d && externo.d.EvXml ? String(externo.d.EvXml) : ''
      if (evXml) {
        const interno = JSON.parse(evXml)
        const tab = (interno && interno.TAB) || []
        parseOk = true
        registros = tab.length
        if (registros > 0) {
          campos = Object.keys(tab[0])
          const r = tab[0]
          amostra = {
            OPPORT_NUM: r.OPPORT_NUM,
            COMPANY_DESC: r.COMPANY_DESC,
            OPPORT_TYPE: r.OPPORT_TYPE,
            DISPUTE_MODE: r.DISPUTE_MODE,
            END_DATE: r.END_DATE,
            END_HOUR: r.END_HOUR,
            NAT_COVERAGE: r.NAT_COVERAGE,
          }
        }
      }
    } catch (err) {
      return e.json(502, {
        ok: false,
        alcanca: true,
        parse_ok: false,
        status_http: status,
        ms,
        erro_parse: String((err && err.message) || err),
        diagnostico: 'Alcançou, mas o formato não é o esperado. A coleta deve pausar e avisar.',
      })
    }

    if (!parseOk) {
      let chavesTopo = []
      let chavesD = []
      try {
        const externo = typeof corpo === 'object' ? corpo : JSON.parse(String(corpo))
        chavesTopo = externo ? Object.keys(externo) : []
        chavesD = externo && externo.d ? Object.keys(externo.d) : []
      } catch (_) {}
      return e.json(200, {
        ok: true,
        alcanca: true,
        parse_ok: false,
        status_http: status,
        ms,
        chaves_topo: chavesTopo,
        chaves_d: chavesD,
        corpo_ja_decodificado: typeof corpo === 'object',
        amostra_corpo:
          typeof corpo === 'object'
            ? JSON.stringify(corpo).slice(0, 400)
            : String(corpo).slice(0, 400),
        aviso: 'Alcançou a fonte mas não encontrou a lista. Nada gravado.',
      })
    }

    $app.logger().info('f2t050_sonda', 'status', status, 'registros', registros, 'ms', ms)

    return e.json(200, {
      ok: true,
      alcanca: true,
      status_http: status,
      ms,
      bytes: typeof corpo === 'object' ? 0 : String(corpo).length,
      corpo_ja_decodificado: typeof corpo === 'object',
      parse_ok: parseOk,
      registros,
      campos,
      amostra,
      cache_control: resp.header ? String(resp.header.get('Cache-Control') || '') : '',
      aviso: 'Sonda somente leitura. Nenhum dado foi gravado no portal.',
    })
  },
  $apis.requireAuth(),
)
