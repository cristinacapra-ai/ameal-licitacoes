// F1-T043 / SPEC-1-104 — gate do piloto Petronect e pausa segura.
//
// Estado do piloto por canal, com histórico de pausas.
//
// Regra central (CA-1-405): o piloto automático NÃO inicia sem autorização
// documental registrada — titular, termos e escopo de leitura. Enquanto o gate
// documental não estiver completo, `pode_coletar` é falso e o agendamento
// permanece desativado, sem exceção e sem flag de conveniência.
//
// Pausa (CA-1-406): MFA, CAPTCHA, 401, restrição de termos ou timeout PAUSAM a
// captura, registram a janela a reconciliar e alertam. Nunca há tentativa de
// contornar bloqueio.
migrate(
  (app) => {
    const piloto = new Collection({
      name: 'piloto_canais',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'canal', type: 'text', required: true, max: 40 },
        // gate documental — todos os quatro precisam estar registrados
        { name: 'autorizacao_registrada', type: 'bool' },
        { name: 'titular_conta', type: 'text', max: 160 },
        { name: 'termos_aceitos', type: 'bool' },
        { name: 'escopo_leitura', type: 'bool' },
        { name: 'autorizado_por', type: 'text', max: 160 },
        { name: 'autorizado_em', type: 'text', max: 40 },
        { name: 'referencia_documento', type: 'text', max: 300 },
        // estado operacional
        {
          name: 'estado',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['DESATIVADO', 'ATIVO', 'PAUSADO'],
        },
        { name: 'motivo_pausa', type: 'text', max: 300 },
        { name: 'pausado_em', type: 'text', max: 40 },
        { name: 'janela_reconciliar_de', type: 'text', max: 40 },
        { name: 'janela_reconciliar_ate', type: 'text', max: 40 },
        { name: 'ultima_coleta_em', type: 'text', max: 40 },
        { name: 'cadencia_minutos', type: 'number' },
        { name: 'horario_comercial_apenas', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX `idx_piloto_canal` ON `piloto_canais` (`canal`)'],
    })
    app.save(piloto)

    const eventos = new Collection({
      name: 'piloto_eventos',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'canal', type: 'text', required: true, max: 40 },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['TENTATIVA_COLETA', 'PAUSA', 'RETOMADA', 'BLOQUEIO_DETECTADO', 'AUTORIZACAO'],
        },
        { name: 'detalhe', type: 'text', max: 500 },
        { name: 'autor', type: 'text', max: 160 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX `idx_piloto_eventos_canal` ON `piloto_eventos` (`canal`)'],
    })
    app.save(eventos)

    // ---------- estado inicial: DESATIVADO, sem autorização ----------
    const canais = [
      ['PETRONECT_DIRETO', 30],
      ['PETRONECT_PUBLICO', 30],
    ]
    for (const c of canais) {
      let existe = null
      try {
        existe = app.findFirstRecordByData('piloto_canais', 'canal', c[0])
      } catch (_) {
        existe = null
      }
      if (existe) continue
      const r = new Record(piloto)
      r.set('canal', c[0])
      r.set('autorizacao_registrada', false)
      r.set('termos_aceitos', false)
      r.set('escopo_leitura', false)
      r.set('estado', 'DESATIVADO')
      r.set('cadencia_minutos', c[1])
      r.set('horario_comercial_apenas', true)
      app.save(r)
    }
  },
  (app) => {
    const nomes = ['piloto_eventos', 'piloto_canais']
    for (const n of nomes) {
      try {
        app.delete(app.findCollectionByNameOrId(n))
      } catch (_) {}
    }
  },
)
