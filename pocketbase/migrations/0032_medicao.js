// F1-T046 / SPEC-1-106 — timeline técnica, correções auditadas e relatórios.
//
// `medicao_marcos` guarda os marcos de UM caso (publicação/fonte → dashboard).
// Nunca inventamos horário: campo ausente fica ausente e o caso é excluído com
// motivo (RN-604).
//
// `medicao_correcoes` registra correção com autor e motivo, sem apagar o valor
// original (RN-604 / CA-1-605).
//
// `medicao_relatorios` guarda o cálculo como fotografia: mesma população e
// mesma versão de fórmula devolvem o mesmo relatório (RN-605 / CA-1-606).
migrate(
  (app) => {
    const marcos = new Collection({
      name: 'medicao_marcos',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'publication_id', type: 'text', required: true, max: 120 },
        { name: 'oportunidade', type: 'text', max: 64 },
        { name: 'oportunidade_numero', type: 'text', max: 120 },
        { name: 'canal', type: 'text', max: 64 },
        { name: 'fonte', type: 'text', max: 120 },
        // relógio técnico: da fonte até aparecer no dashboard
        { name: 'source_published_at', type: 'date' },
        { name: 'source_seen_at', type: 'date' },
        { name: 'captured_at', type: 'date' },
        { name: 'persisted_at', type: 'date' },
        { name: 'first_visible_at', type: 'date' },
        // relógio de negócio (usado pela F1-T047)
        { name: 'em_triagem_em', type: 'date' },
        { name: 'proposta_pronta_em', type: 'date' },
        { name: 'timezone', type: 'text', max: 64 },
        { name: 'correlation_id', type: 'text', max: 64 },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_medicao_marcos_pub` ON `medicao_marcos` (`publication_id`)',
        'CREATE INDEX `idx_medicao_marcos_visivel` ON `medicao_marcos` (`first_visible_at`)',
      ],
    })
    app.save(marcos)

    const correcoes = new Collection({
      name: 'medicao_correcoes',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'publication_id', type: 'text', required: true, max: 120 },
        { name: 'campos', type: 'text', max: 1000 },
        { name: 'autor_id', type: 'text', max: 64 },
        { name: 'autor', type: 'text', max: 160 },
        { name: 'motivo', type: 'text', max: 500 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX `idx_medicao_correcoes_pub` ON `medicao_correcoes` (`publication_id`)',
      ],
    })
    app.save(correcoes)

    const relatorios = new Collection({
      name: 'medicao_relatorios',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'relatorio_id', type: 'text', required: true, max: 64 },
        { name: 'relogio', type: 'text', required: true, max: 40 },
        { name: 'versao_formula', type: 'text', required: true, max: 20 },
        { name: 'populacao_hash', type: 'text', max: 64 },
        { name: 'casos_validos', type: 'number' },
        { name: 'casos_excluidos', type: 'number' },
        { name: 'dias_uteis', type: 'number' },
        { name: 'p90_minutos', type: 'number' },
        { name: 'percentual_60min', type: 'number' },
        { name: 'veredito', type: 'text', max: 40 },
        { name: 'resultado', type: 'text', max: 20000 },
        { name: 'substituido', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_medicao_relatorios_id` ON `medicao_relatorios` (`relatorio_id`)',
        'CREATE INDEX `idx_medicao_relatorios_hash` ON `medicao_relatorios` (`populacao_hash`)',
      ],
    })
    app.save(relatorios)
  },
  (app) => {
    const nomes = ['medicao_relatorios', 'medicao_correcoes', 'medicao_marcos']
    for (const n of nomes) {
      try {
        app.delete(app.findCollectionByNameOrId(n))
      } catch (_) {}
    }
  },
)
