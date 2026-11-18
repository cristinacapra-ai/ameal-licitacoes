// F1-T039 / SPEC-1-102 — lote de importação, conciliação e reversão.
// RN-201: prévia não grava; a gravação só acontece na confirmação explícita do lote.
// RN-202: chave canal+número identifica a oportunidade; repetir o lote não cria duplicata.
// RN-204: campo com edição humana posterior NÃO é sobrescrito — vai para conciliação.
// CA-1-205: reversão por ID não apaga oportunidade que sofreu alteração humana depois.
migrate(
  (app) => {
    const acesso =
      "@request.auth.id != '' && @request.auth.active = true && (@request.auth.profile = 'ADMIN' || @request.auth.profile = 'USUARIO')"

    const lotes = new Collection({
      name: 'importacao_lotes',
      type: 'base',
      listRule: acesso,
      viewRule: acesso,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        // chave de idempotência: hash do conteúdo + aba. Repetir a confirmação
        // com o mesmo arquivo e a mesma aba devolve este lote, sem criar outro.
        { name: 'chave_lote', type: 'text', required: true },
        { name: 'arquivo_nome', type: 'text' },
        { name: 'arquivo_hash', type: 'text', required: true },
        { name: 'aba', type: 'text', required: true },
        { name: 'linha_cabecalho', type: 'number' },
        { name: 'autor', type: 'text', required: true },
        { name: 'autor_id', type: 'text' },
        { name: 'manifesto', type: 'text' },
        {
          name: 'estado',
          type: 'select',
          maxSelect: 1,
          required: true,
          values: ['CONFIRMADO', 'REVERTIDO'],
        },
        { name: 'linhas_lidas', type: 'number' },
        { name: 'criadas', type: 'number' },
        { name: 'correspondentes', type: 'number' },
        { name: 'duplicadas', type: 'number' },
        { name: 'excecoes', type: 'number' },
        { name: 'checksum', type: 'text' },
        { name: 'correlation_id', type: 'text' },
        { name: 'revertido_em', type: 'date' },
        { name: 'revertido_por', type: 'text' },
        { name: 'reversao_detalhe', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_lote_chave ON importacao_lotes (chave_lote)',
        'CREATE INDEX idx_lote_created ON importacao_lotes (created DESC)',
      ],
    })
    app.save(lotes)

    const itens = new Collection({
      name: 'importacao_lote_itens',
      type: 'base',
      listRule: acesso,
      viewRule: acesso,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'lote',
          type: 'relation',
          required: true,
          collectionId: lotes.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'linha', type: 'number' },
        { name: 'chave', type: 'text' },
        { name: 'numero_oportunidade', type: 'text' },
        { name: 'canal', type: 'text' },
        {
          name: 'classificacao',
          type: 'select',
          maxSelect: 1,
          required: true,
          values: ['criada', 'correspondente', 'duplicada_na_planilha', 'excecao'],
        },
        {
          name: 'oportunidade',
          type: 'relation',
          collectionId: 'pbc_384056131',
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'versao_criada', type: 'number' },
        {
          name: 'estado_reversao',
          type: 'select',
          maxSelect: 1,
          values: ['nao_aplicavel', 'removida', 'preservada_edicao_humana'],
        },
        { name: 'detalhe', type: 'text' },
        { name: 'valores_snapshot', type: 'text' },
        { name: 'divergencias', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_item_lote ON importacao_lote_itens (lote, linha)',
        'CREATE INDEX idx_item_oportunidade ON importacao_lote_itens (oportunidade)',
      ],
    })
    app.save(itens)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('importacao_lote_itens'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('importacao_lotes'))
    } catch (_) {}
  },
)
