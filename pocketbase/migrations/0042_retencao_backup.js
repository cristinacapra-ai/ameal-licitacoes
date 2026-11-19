// F1-T049 / SPEC-1-107 — retenção por classe e ensaio de restauração isolada.
//
// `retencao_classes` — prazos ratificados por classe de dado (CA-1-704).
//   DADO_ATIVO ......... até encerramento (não descarta automaticamente)
//   EVIDENCIA_BRUTA .... 24 meses
//   AUDITORIA .......... 5 anos
//   LOG_TECNICO ........ 90 dias
//   AGREGADO ........... 5 anos
//
// `retencao_registros` — cada lote/registro sujeito a prazo, com classe,
//   data de vencimento e eventual legal hold. Classe ausente ou hold BLOQUEIA
//   o descarte (RN-704): nada é apagado sem classe definida.
//
// `backup_ensaios` — cada ensaio de restauração isolada, com contagens antes e
//   depois, integridade, RPO/RTO medidos e veredito.
//
// `snapshots_logicos` — export lógico (JSON) usado no ensaio. É um snapshot
//   LÓGICO do próprio sistema, não o backup nativo da plataforma.
migrate(
  (app) => {
    const classes = new Collection({
      name: 'retencao_classes',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'classe', type: 'text', required: true, max: 40 },
        { name: 'descricao', type: 'text', max: 300 },
        { name: 'retencao_meses', type: 'number' },
        { name: 'retencao_dias', type: 'number' },
        { name: 'descartavel', type: 'bool' },
        { name: 'base_legal', type: 'text', max: 300 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX `idx_retencao_classe` ON `retencao_classes` (`classe`)'],
    })
    app.save(classes)

    const registros = new Collection({
      name: 'retencao_registros',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'rotulo', type: 'text', required: true, max: 160 },
        { name: 'classe', type: 'text', max: 40 },
        { name: 'vencimento', type: 'date' },
        { name: 'legal_hold', type: 'bool' },
        { name: 'motivo_hold', type: 'text', max: 300 },
        { name: 'descartado', type: 'bool' },
        { name: 'descartado_em', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX `idx_retencao_venc` ON `retencao_registros` (`vencimento`)'],
    })
    app.save(registros)

    const snapshots = new Collection({
      name: 'snapshots_logicos',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'snapshot_id', type: 'text', required: true, max: 64 },
        { name: 'gerado_em', type: 'text', max: 40 },
        { name: 'janela_horas', type: 'number' },
        { name: 'escopo', type: 'text', max: 200 },
        { name: 'contagens', type: 'text', max: 2000 },
        { name: 'conteudo', type: 'text', max: 500000 },
        { name: 'integridade', type: 'text', max: 64 },
        { name: 'origem', type: 'text', max: 40 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_snapshot_logico_id` ON `snapshots_logicos` (`snapshot_id`)',
      ],
    })
    app.save(snapshots)

    const ensaios = new Collection({
      name: 'backup_ensaios',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'ensaio_id', type: 'text', required: true, max: 64 },
        { name: 'snapshot_id', type: 'text', max: 64 },
        { name: 'ambiente', type: 'text', max: 40 },
        { name: 'isolado', type: 'bool' },
        { name: 'contagem_antes', type: 'text', max: 2000 },
        { name: 'contagem_restaurada', type: 'text', max: 2000 },
        { name: 'reconciliado', type: 'bool' },
        { name: 'rpo_horas', type: 'number' },
        { name: 'rto_horas', type: 'number' },
        { name: 'rpo_limite_horas', type: 'number' },
        { name: 'rto_limite_horas', type: 'number' },
        { name: 'dentro_dos_limites', type: 'bool' },
        { name: 'veredito', type: 'text', max: 40 },
        { name: 'detalhe', type: 'text', max: 5000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX `idx_backup_ensaio_id` ON `backup_ensaios` (`ensaio_id`)'],
    })
    app.save(ensaios)

    // ---------- prazos ratificados na SPEC-1-107 ----------
    const prazos = [
      ['DADO_ATIVO', 'Dado operacional ativo do portal', 0, 0, false, 'Ativo até encerramento'],
      [
        'EVIDENCIA_BRUTA',
        'Evidência bruta e timeline identificável',
        24,
        730,
        true,
        'P8 — 24 meses',
      ],
      ['AUDITORIA', 'Trilha de auditoria', 60, 1825, true, 'P8 — 5 anos'],
      ['LOG_TECNICO', 'Log técnico', 0, 90, true, 'P8 — 90 dias'],
      ['AGREGADO', 'Agregado sem dado pessoal', 60, 1825, true, 'P8 — 5 anos'],
    ]
    for (const p of prazos) {
      let existe = null
      try {
        existe = app.findFirstRecordByData('retencao_classes', 'classe', p[0])
      } catch (_) {
        existe = null
      }
      if (existe) continue
      const r = new Record(classes)
      r.set('classe', p[0])
      r.set('descricao', p[1])
      r.set('retencao_meses', p[2])
      r.set('retencao_dias', p[3])
      r.set('descartavel', p[4])
      r.set('base_legal', p[5])
      app.save(r)
    }
  },
  (app) => {
    const nomes = ['backup_ensaios', 'snapshots_logicos', 'retencao_registros', 'retencao_classes']
    for (const n of nomes) {
      try {
        app.delete(app.findCollectionByNameOrId(n))
      } catch (_) {}
    }
  },
)
