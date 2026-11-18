// P9 — prioridade por prazo de encerramento, com pendência crítica e override humano.
// Regras ratificadas: 100 até 24h; 80 até 72h; 60 até 7 dias; 40 acima de 7 dias; 20 desconhecido.
// Pendência crítica soma 10, limitada a 100. Override 0–100 exige motivo.

export function parseData(value: unknown): Date | null {
  if (!value) return null
  const texto = String(value).trim()
  if (!texto) return null
  const normalizado = texto.includes('T') ? texto : texto.replace(' ', 'T')
  const data = new Date(normalizado)
  return Number.isFinite(data.getTime()) ? data : null
}

export function prioridadeBasePorPrazo(fim: unknown, agora = Date.now()): number {
  const dataFim = parseData(fim)
  if (!dataFim) return 20
  const horas = (dataFim.getTime() - agora) / 3600000
  if (horas <= 24) return 100
  if (horas <= 72) return 80
  if (horas <= 24 * 7) return 60
  return 40
}

export type OportunidadePriorizavel = {
  data_fim?: unknown
  pendencia_critica?: boolean
  prioridade_override?: number | null
  prioridade_override_motivo?: string
}

export function prioridadeCalculada(o: OportunidadePriorizavel, agora = Date.now()): number {
  const base = prioridadeBasePorPrazo(o.data_fim, agora)
  const critica = o.pendencia_critica ? 10 : 0
  return Math.min(100, base + critica)
}

export function prioridadeEfetiva(o: OportunidadePriorizavel, agora = Date.now()): number {
  const override = o.prioridade_override
  const temMotivo = Boolean((o.prioridade_override_motivo ?? '').trim())
  if (typeof override === 'number' && Number.isFinite(override) && temMotivo) {
    return Math.max(0, Math.min(100, override))
  }
  return prioridadeCalculada(o, agora)
}

export function explicarPrioridade(o: OportunidadePriorizavel, agora = Date.now()): string {
  const base = prioridadeBasePorPrazo(o.data_fim, agora)
  const critica = o.pendencia_critica ? 10 : 0
  const calculada = Math.min(100, base + critica)
  const efetiva = prioridadeEfetiva(o, agora)
  if (efetiva !== calculada) {
    return `Prioridade ${efetiva} definida por você (calculada seria ${calculada}).`
  }
  const partes = [`Prazo define ${base}`]
  if (critica) partes.push('pendência crítica soma 10')
  return `${partes.join('; ')}. Total ${calculada}.`
}

export function prazoEmTexto(fim: unknown, agora = Date.now()): string {
  const dataFim = parseData(fim)
  if (!dataFim) return 'sem prazo informado'
  const horas = (dataFim.getTime() - agora) / 3600000
  if (horas < 0) return 'prazo vencido'
  if (horas < 24) return `${Math.max(1, Math.round(horas))}h restantes`
  const dias = horas / 24
  if (dias < 2) return `${Math.round(horas)}h restantes`
  return `${Math.round(dias)} dias restantes`
}

// RN-105 — pendência exige responsável, próxima ação e prazo de até 24h.
export function pendenciaEmExcecao(o: {
  status?: string
  proxima_acao?: string
  prazo_pendencia?: unknown
  responsavel?: string
}): boolean {
  const estadosComPendencia = ['PENDENTE_DE_CONFIRMACAO', 'AGUARDANDO_VALIDACAO']
  if (!estadosComPendencia.includes(o.status ?? '')) return false
  const temAcao = Boolean((o.proxima_acao ?? '').trim())
  const temResponsavel = Boolean((o.responsavel ?? '').trim())
  const prazo = parseData(o.prazo_pendencia)
  const dentroDe24h = prazo ? prazo.getTime() - Date.now() <= 24 * 3600 * 1000 : false
  return !(temAcao && temResponsavel && dentroDe24h)
}
