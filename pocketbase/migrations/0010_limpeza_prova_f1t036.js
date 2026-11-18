// F1-T036 — limpeza dos registros criados pelas execuções da prova.
// A prova grava sempre o mesmo numero (F1-101-PROVA); execuções anteriores deixavam
// resíduo e a checagem "aparece uma única vez" acusava duplicata.
// Esta migration remove apenas registros de prova; fixtures F1-101A/C ficam intactas.
migrate(
  (app) => {
    let registros = []
    try {
      registros = app.findRecordsByFilter(
        'oportunidades',
        'numero_oportunidade ~ "F1-101-PROVA"',
        'created',
        500,
        0,
      )
    } catch (_) {
      registros = []
    }
    for (const r of registros) {
      try {
        app.delete(r)
      } catch (_) {}
    }
  },
  (app) => {
    // Sem reversão: os registros apagados são artefatos de prova descartáveis.
  },
)
