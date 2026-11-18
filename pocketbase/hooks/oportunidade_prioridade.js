// F1-T037 / SPEC-1-101 — cálculo da prioridade P9 no servidor.
// Fonte única do número: a tela apenas exibe o que esta rota calcula.
// RN-105: 100 até 24h; 80 até 72h; 60 até 7 dias; 40 acima; 20 quando o prazo é desconhecido.
// Pendência crítica soma 10 com teto 100. Override 0–100 vale apenas com motivo.
routerAdd(
  'GET',
  '/backend/v1/oportunidades/{id}/prioridade',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) throw new UnauthorizedError('sessão ausente ou expirada')

    const id = String(e.request.pathValue('id') || '')
    let r
    try {
      r = $app.findRecordById('oportunidades', id)
    } catch (_) {
      throw new NotFoundError('oportunidade não encontrada')
    }

    const fimRaw = r.getString('data_fim')
    let base = 20
    let horas = null
    if (fimRaw) {
      const fim = new Date(String(fimRaw).replace(' ', 'T'))
      if (!isNaN(fim.getTime())) {
        horas = (fim.getTime() - Date.now()) / 3600000
        if (horas <= 24) base = 100
        else if (horas <= 72) base = 80
        else if (horas <= 168) base = 60
        else base = 40
      }
    }

    const critica = r.getBool('pendencia_critica')
    const calculada = Math.min(100, base + (critica ? 10 : 0))

    const overrideBruto = r.get('prioridade_override')
    const override =
      overrideBruto === null || overrideBruto === undefined ? null : Number(overrideBruto)
    const motivoOverride = String(r.getString('prioridade_override_motivo') || '').trim()
    const overrideValido =
      override !== null &&
      isFinite(override) &&
      override >= 0 &&
      override <= 100 &&
      motivoOverride !== ''

    const efetiva = overrideValido ? override : calculada

    let explicacao = 'Prazo define ' + base
    if (critica) explicacao += '; pendência crítica soma 10'
    if (overrideValido) {
      explicacao =
        'Prioridade ' + override + ' definida por você (calculada seria ' + calculada + ')'
    } else {
      explicacao += '; total ' + calculada
    }
    if (override !== null && !overrideValido) {
      explicacao += ' — prioridade manual ignorada por falta de motivo'
    }

    return e.json(200, {
      oportunidade: r.id,
      horas_ate_encerrar: horas === null ? null : Math.round(horas * 10) / 10,
      prioridade_base: base,
      pendencia_critica: critica,
      prioridade_calculada: calculada,
      prioridade_override: override,
      override_valido: overrideValido,
      prioridade_efetiva: efetiva,
      explicacao,
    })
  },
  $apis.requireAuth(),
)
