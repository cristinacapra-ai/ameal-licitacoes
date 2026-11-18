// F1-T040 / SPEC-1-103 — catálogo de regras versionado e triagem explicável.
//
// RN-301: regra só se aplica se tiver origem, dono, aceite e vigência atuais, e só
//         aos canais/modalidades indicados — nunca generaliza.
// RN-302: falta dado crítico, dono, aceite ou vigência → REVISAO_HUMANA com os
//         campos faltantes. Ausência NUNCA equivale a reprovação.
// RN-303: nova versão cria avaliação nova sem apagar a anterior nem a decisão humana.
// RN-305: corte numérico não aprovado não é ativado — a regra aparece como pendente.
// RN-306: resultado no portal NÃO confirma participação nem executa ação externa.
// RN-307: disponibilidade de equipe ausente → REVISAO_HUMANA; não presumir.
migrate(
  (app) => {
    const acesso =
      "@request.auth.id != '' && @request.auth.active = true && (@request.auth.profile = 'ADMIN' || @request.auth.profile = 'USUARIO')"

    // ---------------------------------------------------------------------
    // Catálogo: uma linha por versão de regra. Publicar = criar nova versão.
    // ---------------------------------------------------------------------
    const catalogo = new Collection({
      name: 'triagem_regras',
      type: 'base',
      listRule: acesso,
      viewRule: acesso,
      createRule: null, // publicação só pela rota autorizada
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'codigo', type: 'text', required: true }, // R-CANAL, R-PL, R-SESC-COTACAO...
        { name: 'titulo', type: 'text', required: true },
        { name: 'descricao', type: 'text' },
        { name: 'canais', type: 'text' }, // lista separada por vírgula; vazio = todos
        { name: 'modalidades', type: 'text' }, // idem
        { name: 'condicao', type: 'text' }, // o que a regra avalia, em palavras
        { name: 'parametro', type: 'text' }, // o número/valor, quando houver
        { name: 'unidade', type: 'text' }, // % do PL, R$, horas...
        { name: 'fonte', type: 'text', required: true },
        { name: 'dono', type: 'text', required: true },
        { name: 'aceite', type: 'text', required: true }, // quem aceitou e quando
        {
          name: 'estado',
          type: 'select',
          maxSelect: 1,
          required: true,
          values: ['APROVADA', 'PENDENTE', 'EXPIRADA'],
        },
        {
          name: 'efeito',
          type: 'select',
          maxSelect: 1,
          required: true,
          values: ['APTO', 'NAO_APTO', 'REVISAO_HUMANA'],
        },
        { name: 'vigencia_inicio', type: 'date' },
        { name: 'vigencia_fim', type: 'date' },
        { name: 'versao', type: 'number', required: true },
        { name: 'codigo_versao', type: 'text', required: true }, // codigo + "v" + versao
        { name: 'motivo_pendencia', type: 'text' }, // por que ainda não decide sozinha
        { name: 'publicado_por', type: 'text' },
        { name: 'publicado_em', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_regra_codigo_versao ON triagem_regras (codigo_versao)',
        'CREATE INDEX idx_regra_codigo ON triagem_regras (codigo, versao DESC)',
      ],
    })
    app.save(catalogo)

    // ---------------------------------------------------------------------
    // Avaliações: cada avaliação guarda a versão aplicada e a explicação.
    // Nunca sobrescreve: reavaliar cria registro novo (RN-303).
    // ---------------------------------------------------------------------
    const avaliacoes = new Collection({
      name: 'triagem_avaliacoes',
      type: 'base',
      listRule: acesso,
      viewRule: acesso,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'oportunidade',
          type: 'relation',
          required: true,
          collectionId: 'pbc_384056131',
          maxSelect: 1,
          cascadeDelete: false,
        },
        {
          name: 'regra',
          type: 'relation',
          collectionId: catalogo.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'regra_codigo', type: 'text', required: true },
        { name: 'regra_versao', type: 'number' },
        {
          name: 'resultado',
          type: 'select',
          maxSelect: 1,
          required: true,
          values: ['APTO', 'NAO_APTO', 'REVISAO_HUMANA'],
        },
        { name: 'motivo', type: 'text' },
        { name: 'dados_usados', type: 'text' }, // JSON: o que foi lido do registro
        { name: 'campos_faltantes', type: 'text' }, // JSON: o que impediu conclusão
        { name: 'fonte', type: 'text' },
        { name: 'dono_regra', type: 'text' },
        { name: 'executado_em', type: 'date' },
        { name: 'executado_por', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_aval_oportunidade ON triagem_avaliacoes (oportunidade, created DESC)',
      ],
    })
    app.save(avaliacoes)

    // ---------------------------------------------------------------------
    // Correções humanas: o analista confirma ou corrige o resultado do caso,
    // com autor, horário e motivo. Não altera a regra.
    // ---------------------------------------------------------------------
    const correcoes = new Collection({
      name: 'triagem_correcoes',
      type: 'base',
      listRule: acesso,
      viewRule: acesso,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'oportunidade',
          type: 'relation',
          required: true,
          collectionId: 'pbc_384056131',
          maxSelect: 1,
          cascadeDelete: false,
        },
        {
          name: 'avaliacao',
          type: 'relation',
          collectionId: avaliacoes.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'regra_codigo', type: 'text' },
        {
          name: 'resultado_anterior',
          type: 'select',
          maxSelect: 1,
          values: ['APTO', 'NAO_APTO', 'REVISAO_HUMANA'],
        },
        {
          name: 'resultado_novo',
          type: 'select',
          maxSelect: 1,
          required: true,
          values: ['APTO', 'NAO_APTO', 'REVISAO_HUMANA'],
        },
        { name: 'motivo', type: 'text', required: true },
        { name: 'autor', type: 'text', required: true },
        { name: 'autor_id', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_corr_oportunidade ON triagem_correcoes (oportunidade, created DESC)',
      ],
    })
    app.save(correcoes)

    // ---------------------------------------------------------------------
    // Versão inicial do catálogo: as regras da Fase 1, com o estado REAL de cada
    // uma e a origem correta — os parâmetros econômicos são da Direção (Ricardo).
    // ---------------------------------------------------------------------
    const hoje = new Date().toISOString().slice(0, 10)
    const regras = [
      {
        codigo: 'R-CANAL',
        titulo: 'Canal de origem é obrigatório e separado',
        descricao:
          'Cada oportunidade pertence a exatamente um canal. Regra de um canal nunca se aplica a outro.',
        canais: '',
        modalidades: '',
        condicao: 'A oportunidade tem canal preenchido e válido',
        parametro: '',
        unidade: '',
        fonte: 'SPEC-1-103 / mapeamento R001',
        dono: 'Cristina (Operação)',
        aceite: 'SPEC-1-103, regra aplicável após confirmar o campo de origem',
        estado: 'APROVADA',
        efeito: 'APTO',
        motivo_pendencia: '',
      },
      {
        codigo: 'R-DUPLICIDADE',
        titulo: 'Mesma oportunidade não entra duas vezes no mesmo canal',
        descricao:
          'Chave = canal + número da oportunidade. Cor ou letra de coluna não serve como identificador.',
        canais: '',
        modalidades: '',
        condicao: 'Já existe oportunidade com o mesmo canal e o mesmo número',
        parametro: '',
        unidade: '',
        fonte: 'SPEC-1-103 / RN-202',
        dono: 'Cristina (Operação)',
        aceite: 'SPEC-1-103, chave canal+número confirmada',
        estado: 'APROVADA',
        efeito: 'NAO_APTO',
        motivo_pendencia: '',
      },
      {
        codigo: 'R-SESC-COTACAO',
        titulo: 'SESC COTAÇÃO: referência de R$ 25.000',
        descricao:
          'Serve de orientação para revisão. NÃO se aplica a SESC PREGÃO ON LINE, que tem exigências próprias.',
        canais: 'SESC',
        modalidades: 'COTACAO',
        condicao: 'Modalidade é COTAÇÃO no canal SESC',
        parametro: '25000',
        unidade: 'R$',
        fonte: 'Direção — Ricardo Alvarez',
        dono: 'Ricardo Alvarez (Direção)',
        aceite: 'Direção; regra fechada na SPEC-1-103',
        estado: 'APROVADA',
        efeito: 'REVISAO_HUMANA',
        motivo_pendencia: 'Valor é orientação, não corte: exige análise da Operação',
      },
      {
        codigo: 'R-SESC-PREGAO-NAO-COTACAO',
        titulo: 'SESC PREGÃO ON LINE não herda o limite de COTAÇÃO',
        descricao:
          'O limite de R$ 25.000 da COTAÇÃO não pode ser aplicado ao PREGÃO ON LINE. Conferir exigências próprias de cada edital.',
        canais: 'SESC',
        modalidades: 'PREGAO_ELETRONICO',
        condicao: 'Modalidade é PREGÃO no canal SESC',
        parametro: '',
        unidade: '',
        fonte: 'SPEC-1-103 / CA-1-303',
        dono: 'Ricardo Alvarez (Direção)',
        aceite: 'Direção; regra negativa de escopo',
        estado: 'APROVADA',
        efeito: 'REVISAO_HUMANA',
        motivo_pendencia: 'Conferir exigências próprias do edital; nenhum limite automático',
      },
      {
        codigo: 'R-RODIZIO-PETRONECT',
        titulo: 'Rodízio Petronect: faixa de R$ 170.000 a R$ 180.000',
        descricao:
          'Aplica-se EXCLUSIVAMENTE a oportunidades Petronect classificadas como rodízio. Não vale para SESC nem para Petronect fora de rodízio.',
        canais: 'PETRONECT_DIRETO,PETRONECT_PUBLICO',
        modalidades: '',
        condicao: 'Oportunidade Petronect com modalidade/regime de rodízio',
        parametro: '170000-180000',
        unidade: 'R$',
        fonte: 'Direção — Ricardo Alvarez (18/11/2026)',
        dono: 'Ricardo Alvarez (Direção)',
        aceite: 'Direção, 18/11/2026: vale para Petronect rodízio',
        estado: 'APROVADA',
        efeito: 'REVISAO_HUMANA',
        motivo_pendencia:
          'Faixa de referência, não corte: acima ou abaixo, a Operação decide. Rodízio precisa ser confirmado no edital.',
      },
      {
        codigo: 'R-PL-5-PORCENTO',
        titulo: 'Patrimônio Líquido de ao menos 5% do valor da proposta',
        descricao:
          'O PL da empresa deve equivaler a pelo menos 5% do valor da proposta/contrato. Proposta de R$ 80 milhões exige PL de R$ 4 milhões. Nem todo edital traz o valor proposto.',
        canais: '',
        modalidades: '',
        condicao: 'Há valor de proposta/contrato no edital e o PL da empresa é conhecido',
        parametro: '5',
        unidade: '% do valor da proposta',
        fonte: 'Direção — Ricardo Alvarez (18/11/2026)',
        dono: 'Ricardo Alvarez (Direção)',
        aceite: 'Direção definiu a fórmula em 18/11/2026 e decidiu manter EM ABERTO no sistema',
        estado: 'PENDENTE',
        efeito: 'REVISAO_HUMANA',
        motivo_pendencia:
          'DECISÃO DA DIREÇÃO: fica em aberto no sistema. Como nem todo edital traz o valor proposto, o sistema não calcula nem reprova — quem analisa é a Cristina, na triagem.',
      },
      {
        codigo: 'R-OBJETO-BEM-SERVICO',
        titulo: 'Bem, serviço ou misto: classificação do objeto',
        descricao:
          'Bens se limitam a ar-condicionado e peças de refrigeração. Serviços podem ter escopo mais amplo, dependente da cláusula terceira do contrato social.',
        canais: '',
        modalidades: '',
        condicao: 'Identificar se o objeto é bem, serviço ou misto',
        parametro: '',
        unidade: '',
        fonte: 'Declaração da cliente, 23/09; DR-13',
        dono: 'Ricardo Alvarez (Direção)',
        aceite: '',
        estado: 'PENDENTE',
        efeito: 'REVISAO_HUMANA',
        motivo_pendencia:
          'Cláusula terceira do contrato social ainda não validada; serviço e objeto misto não decidem sozinhos',
      },
      {
        codigo: 'R-DISPONIBILIDADE-EQUIPE',
        titulo: 'Disponibilidade de equipe para o local e prazo',
        descricao:
          'Registra a informação trazida pela Operação. Não presume indisponibilidade nem declina automaticamente.',
        canais: '',
        modalidades: '',
        condicao: 'Existe confirmação de equipe/agenda para o local e o prazo do edital',
        parametro: '',
        unidade: '',
        fonte: 'CF-04; R013',
        dono: 'Cristina (Operação)',
        aceite: '',
        estado: 'PENDENTE',
        efeito: 'REVISAO_HUMANA',
        motivo_pendencia:
          'Sem dono/agenda formalizados: ausência de confirmação NÃO é indisponibilidade',
      },
      {
        codigo: 'R-GEOGRAFIA',
        titulo: 'Local e mobilização',
        descricao:
          'Exibe o local e pede confirmação. Não recusa por distância, prazo curto ou falta de equipe.',
        canais: '',
        modalidades: '',
        condicao: 'Local do edital fora de SP/Baixada Santista ou mobilização não confirmada',
        parametro: '',
        unidade: '',
        fonte: 'SPEC-1-103 / mapeamento geográfico',
        dono: 'Cristina (Operação)',
        aceite: '',
        estado: 'PENDENTE',
        efeito: 'REVISAO_HUMANA',
        motivo_pendencia: 'Exceções e limiar não formalizados',
      },
    ]

    for (const r of regras) {
      const registro = new Record(catalogo)
      registro.set('codigo', r.codigo)
      registro.set('titulo', r.titulo)
      registro.set('descricao', r.descricao)
      registro.set('canais', r.canais)
      registro.set('modalidades', r.modalidades)
      registro.set('condicao', r.condicao)
      registro.set('parametro', r.parametro)
      registro.set('unidade', r.unidade)
      registro.set('fonte', r.fonte)
      registro.set('dono', r.dono)
      registro.set('aceite', r.aceite || 'sem aceite registrado')
      registro.set('estado', r.estado)
      registro.set('efeito', r.efeito)
      registro.set('versao', 1)
      registro.set('codigo_versao', r.codigo + '-v1')
      registro.set('motivo_pendencia', r.motivo_pendencia)
      registro.set('vigencia_inicio', hoje + ' 00:00:00.000Z')
      registro.set('publicado_por', 'carga inicial F1-T040')
      registro.set('publicado_em', hoje + ' 00:00:00.000Z')
      app.save(registro)
    }
  },
  (app) => {
    for (const nome of ['triagem_correcoes', 'triagem_avaliacoes', 'triagem_regras']) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (_) {}
    }
  },
)
