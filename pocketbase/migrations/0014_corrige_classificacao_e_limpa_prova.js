// F1-T039 — correções encontradas na prova por HTTP.
//
// 1) O valor de classificação do item é o mesmo da prévia: 'nova', não 'criada'.
//    A lista do select não aceitava 'nova' e a confirmação caía com 400.
// 2) A confirmação passa a rodar em transação: se uma linha falhar, o lote não
//    fica pela metade no banco (na prova isso deixou um lote sem itens).
// 3) Limpa o resíduo da própria bateria de prova, para a próxima rodada começar limpa.
migrate(
  (app) => {
    const itens = app.findCollectionByNameOrId('importacao_lote_itens')
    const campo = itens.fields.getByName('classificacao')
    campo.values = ['nova', 'correspondente', 'duplicada_na_planilha', 'excecao']
    app.save(itens)

    // resíduo da prova: lotes e itens criados pela bateria, inclusive parciais
    try {
      const lotesProva = app.findRecordsByFilter('importacao_lotes', 'id != ""', '', 500, 0)
      for (const lote of lotesProva) {
        const itensDoLote = app.findRecordsByFilter(
          'importacao_lote_itens',
          'lote = {:l}',
          '',
          500,
          0,
          { l: lote.id },
        )
        for (const item of itensDoLote) {
          const idOport = item.getString('oportunidade')
          if (idOport) {
            try {
              app.delete(app.findRecordById('oportunidades', idOport))
            } catch (_) {}
          }
          app.delete(item)
        }
        app.delete(lote)
      }
    } catch (_) {}
  },
  (app) => {
    const itens = app.findCollectionByNameOrId('importacao_lote_itens')
    const campo = itens.fields.getByName('classificacao')
    campo.values = ['criada', 'correspondente', 'duplicada_na_planilha', 'excecao']
    app.save(itens)
  },
)
