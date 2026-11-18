// F1-T044 / SPEC-1-105 — evento durável de nova solicitação de triagem.
//
// Só existe UM tipo de evento na Fase 1: TRIAGE_RECHECK_REQUESTED.
// O evento é gravado ANTES de qualquer confirmação ao usuário; se não puder
// ser preservado, o pedido não é confirmado (RN-501).
//
// Nenhuma decisão operacional é tomada aqui: o portal apenas registra o pedido
// e o dispatcher entrega. Participação, status terminal e ação externa ficam
// fora deste fluxo.
migrate(
  (app) => {
    const collection = new Collection({
      name: 'triagem_eventos',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'event_id', type: 'text', required: true, max: 64 },
        { name: 'correlation_id', type: 'text', required: true, max: 64 },
        { name: 'chave_requisicao', type: 'text', required: true, max: 128 },
        { name: 'event_type', type: 'text', required: true, max: 64 },
        { name: 'oportunidade', type: 'text', required: true, max: 64 },
        { name: 'oportunidade_numero', type: 'text', max: 120 },
        { name: 'expected_version', type: 'number' },
        { name: 'motivo', type: 'text', max: 500 },
        { name: 'ator', type: 'text', max: 64 },
        { name: 'ator_nome', type: 'text', max: 160 },
        { name: 'canal', type: 'text', max: 64 },
        { name: 'modalidade', type: 'text', max: 64 },
        { name: 'regras_versao', type: 'text', max: 2000 },
        {
          name: 'estado',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'PENDENTE',
            'ENVIADO',
            'CONFIRMADO',
            'CONCLUIDO',
            'FALHA_RETRY',
            'FALHA_FINAL',
            'CANCELADO',
          ],
        },
        { name: 'tentativas', type: 'number' },
        { name: 'ultima_tentativa_em', type: 'date' },
        { name: 'proxima_tentativa_em', type: 'date' },
        { name: 'ultimo_erro', type: 'text', max: 500 },
        { name: 'resposta_ethos', type: 'text', max: 20000 },
        { name: 'proposta_estado', type: 'text', max: 40 },
        { name: 'payload_hash', type: 'text', max: 64 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_triagem_eventos_event` ON `triagem_eventos` (`event_id`)',
        'CREATE UNIQUE INDEX `idx_triagem_eventos_chave` ON `triagem_eventos` (`chave_requisicao`)',
        'CREATE INDEX `idx_triagem_eventos_estado` ON `triagem_eventos` (`estado`)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('triagem_eventos')
      app.delete(collection)
    } catch (_) {}
  },
)
