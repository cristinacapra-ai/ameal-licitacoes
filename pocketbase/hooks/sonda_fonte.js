// F2-T050 / SPEC-2-201 — sonda da fonte pública da Petronect, feita DE DENTRO do
// ambiente que vai rodar a coleta.
//
// A pergunta que esta rota responde não é "a Petronect responde?" — ela responde
// bem de qualquer máquina de desenvolvimento. A pergunta é: **o ambiente de
// execução da coleta alcança a Petronect?** Isso decide entre Skip Cloud e Ethos
// agendado e é o primeiro critério binário da F2-T050.
//
// A lista inteira vem numa única requisição (a paginação da tela é feita no
// navegador, clicar em "Next" não chama nada). O JSON traz `d.EvXml`, que é um
// TEXTO contendo outro JSON; a lista está em `TAB`.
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
        headers: { Accept: 'application/json' },
        timeout: 60,
      })
    } catch (err) {
      erro = String((err && err.message) || err)
    }
    const ms = new Date().getTime() - t0

    // $http.send só lança em falha de transporte (DNS, TLS, timeout, recusa).
    if (erro) {
      $app.logger().error('f2t050_sonda_transporte', 'erro', erro)
      return e.json(502, {
        ok: false,
        alcanca: false,
        erro,
        ms,
        diagnostico:
          'O ambiente de execução NÃO alcançou a Petronect. A coleta não pode rodar daqui: decidir entre Ethos agendado ou navegador.',
      })
    }

    const status = resp.statusCode
    if (status !== 200) {
      const amostra = (function () {
        try {
          const bytes = resp.body || []
          let s = ''
          const limite = Math.min(bytes.length, 300)
          for (let i = 0; i < limite; i++) s += String.fromCharCode(bytes[i])
          return s
        } catch (_) {
          return ''
        }
      })()
      return e.json(502, {
        ok: false,
        alcanca: false,
        status_http: status,
        ms,
        amostra,
        diagnostico: 'Resposta diferente de 200. Nada foi coletado.',
      })
    }

    // res.json já vem decodificado pela plataforma
    let externo = resp.json
    if (!externo) {
      return e.json(502, {
        ok: false,
        alcanca: true,
        parse_ok: false,
        status_http: status,
        ms,
        diagnostico: 'Alcançou, mas a resposta não veio como JSON. A coleta deve pausar e avisar.',
      })
    }

    // o payload real é d.EvXml: um TEXTO que contém outro JSON
    const evXml = externo && externo.d && externo.d.EvXml ? String(externo.d.EvXml) : ''
    if (!evXml) {
      return e.json(502, {
        ok: false,
        alcanca: true,
        parse_ok: false,
        status_http: status,
        ms,
        chaves_topo: Object.keys(externo),
        chaves_d: externo && externo.d ? Object.keys(externo.d) : [],
        diagnostico: 'Alcançou e veio JSON, mas sem d.EvXml. Formato mudou: a coleta deve pausar.',
      })
    }

    let tab = []
    try {
      const interno = JSON.parse(evXml)
      tab = (interno && interno.TAB) || []
    } catch (err) {
      return e.json(502, {
        ok: false,
        alcanca: true,
        parse_ok: false,
        status_http: status,
        ms,
        erro_parse: String((err && err.message) || err),
        amostra_evxml: evXml.slice(0, 200),
        diagnostico: 'd.EvXml não é JSON válido. Formato mudou: a coleta deve pausar.',
      })
    }

    const registros = tab.length
    const campos = registros > 0 ? Object.keys(tab[0]) : []
    const amostra = registros > 0 ? tab[0] : null

    // contagens que importam para o mapeamento da T050
    const tipos = {}
    const empresas = {}
    const cobertura = {}
    for (const r of tab) {
      const t = String(r.OPPORT_TYPE || '')
      tipos[t] = (tipos[t] || 0) + 1
      const c = String(r.COMPANY_DESC || '')
      empresas[c] = (empresas[c] || 0) + 1
      const n = String(r.NAT_COVERAGE || '')
      cobertura[n] = (cobertura[n] || 0) + 1
    }

    $app.logger().info('f2t050_sonda', 'status', status, 'registros', registros, 'ms', ms)

    return e.json(200, {
      ok: true,
      alcanca: true,
      status_http: status,
      ms,
      parse_ok: true,
      registros,
      campos,
      campos_total: campos.length,
      por_tipo: tipos,
      por_empresa: empresas,
      por_cobertura: cobertura,
      amostra: amostra
        ? {
            OPPORT_NUM: amostra.OPPORT_NUM,
            COMPANY_DESC: amostra.COMPANY_DESC,
            OPPORT_DESCR: amostra.OPPORT_DESCR,
            DESC_OBJ_CONTRAT: amostra.DESC_OBJ_CONTRAT,
            OPPORT_TYPE: amostra.OPPORT_TYPE,
            DISPUTE_MODE: amostra.DISPUTE_MODE,
            START_DATE: amostra.START_DATE,
            END_DATE: amostra.END_DATE,
            END_HOUR: amostra.END_HOUR,
            NAT_COVERAGE: amostra.NAT_COVERAGE,
            REGIONS: String(amostra.REGIONS || '').slice(0, 200),
          }
        : null,
      aviso: 'Sonda somente leitura. Nenhum dado foi gravado no portal.',
    })
  },
  $apis.requireAuth(),
)
