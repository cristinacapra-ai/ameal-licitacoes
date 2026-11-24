// F1-T038/REV — canal real da planilha e relação do cliente.
//
// Duas decisões da Cristina (Operação) de 24/11/2026 viraram estrutura:
//
//   1. O canal é a coluna `SOLICITADO POR` da planilha — é por onde a licitação
//      ENTRA. `MODO DE ENVIO` é por onde a proposta SAI e não define canal.
//      Cada portal de entrada é um canal próprio, e E-MAIL também.
//
//   2. A coluna `STATUS` da planilha NÃO é a etapa do fluxo: ela diz a relação do
//      cliente com a A&M (já foi cliente / nunca orçou / já orçou e não fechou).
//      Por isso ganha campo próprio (`relacao_cliente`) e NÃO sobrescreve `status`.
//      Ela nunca reprova uma oportunidade — quem decide é habilitação, índice e valor.
//
// `canal_origem_texto` guarda a grafia exata da planilha: a planilha escreve
// ENEGISA, ARRIBA, GEPSMART; o portal guarda a forma canônica e preserva o original
// para auditoria (mesma regra do RN-203).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('oportunidades')

    const canais = [
      'PETRONECT_DIRETO',
      'PETRONECT_PUBLICO',
      'SESC',
      'EMAIL',
      'PORTAL_TBG',
      'PORTAL_ME',
      'PORTAL_COUPA',
      'PORTAL_ENERGISA',
      'PORTAL_ARIBA',
      'PORTAL_GEP',
      'PORTAL_SEMAP',
      'PORTAL_SENAC',
      'PORTAL_EMAE',
      'PORTAL_USIMINAS',
      'PORTAL_TAP',
      'PORTAL_NIMBI',
      'OUTRO',
    ]

    // canal: cada portal de entrada vira canal próprio (decisão Cristina 24/11)
    const canal = col.fields.getByName('canal')
    if (canal) {
      canal.values = canais
      col.fields.add(canal)
    }
    const origem = col.fields.getByName('origem')
    if (origem) {
      origem.values = canais
      col.fields.add(origem)
    }

    // grafia original da planilha, preservada para auditoria
    if (!col.fields.getByName('canal_origem_texto')) {
      col.fields.add(new TextField({ name: 'canal_origem_texto', max: 120 }))
    }

    // relação do cliente — informação, nunca filtro que reprova
    if (!col.fields.getByName('relacao_cliente')) {
      col.fields.add(
        new SelectField({
          name: 'relacao_cliente',
          maxSelect: 1,
          values: ['CLIENTE', 'NOVO_INTERESSADO', 'INTERESSADO', 'NAO_INFORMADO'],
        }),
      )
    }
    if (!col.fields.getByName('relacao_cliente_origem_texto')) {
      col.fields.add(new TextField({ name: 'relacao_cliente_origem_texto', max: 80 }))
    }

    // a identidade da licitação é PASTA + número (decisão Cristina 24/11)
    const num = col.fields.getByName('numero_oportunidade')
    if (num) {
      num.required = false
      col.fields.add(num)
    }

    col.indexes = col.indexes.concat([
      'CREATE INDEX idx_oportunidades_pasta_numero ON oportunidades (pasta, numero_oportunidade)',
    ])

    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('oportunidades')
      col.fields.removeByName('canal_origem_texto')
      col.fields.removeByName('relacao_cliente')
      col.fields.removeByName('relacao_cliente_origem_texto')
      const canal = col.fields.getByName('canal')
      if (canal) {
        canal.values = ['PETRONECT_DIRETO', 'PETRONECT_PUBLICO', 'SESC', 'OUTRO']
        col.fields.add(canal)
      }
      app.save(col)
    } catch (_) {}
  },
)
