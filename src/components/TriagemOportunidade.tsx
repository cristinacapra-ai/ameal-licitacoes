import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, HelpCircle, X, MinusCircle } from 'lucide-react'
import pb from '@/lib/pocketbase/client'

type Criterio = {
  regra: string
  titulo: string
  versao: number
  estado: string
  resultado: string
  motivo: string
  fonte: string
  dono: string
  parametro: string
  unidade: string
  campos_faltantes: string[]
}

type Resposta = {
  resultado_geral: string
  criterios: Criterio[]
  aviso: string
}

const TOM: Record<string, { bg: string; texto: string; rotulo: string; icone: any }> = {
  APTO: { bg: 'bg-emerald-50', texto: 'text-emerald-700', rotulo: 'Apto', icone: CheckCircle2 },
  NAO_APTO: { bg: 'bg-red-50', texto: 'text-red-700', rotulo: 'Não apto', icone: X },
  REVISAO_HUMANA: {
    bg: 'bg-amber-50',
    texto: 'text-amber-700',
    rotulo: 'Revisão humana',
    icone: AlertTriangle,
  },
  NAO_APLICAVEL: {
    bg: 'bg-slate-100',
    texto: 'text-slate-500',
    rotulo: 'Não se aplica',
    icone: MinusCircle,
  },
}

export default function TriagemOportunidade({
  oportunidadeId,
  numero,
  onFechar,
}: {
  oportunidadeId: string
  numero: string
  onFechar: () => void
}) {
  const [dados, setDados] = useState<Resposta | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  useEffect(() => {
    const carregar = async () => {
      try {
        const r = await fetch(
          `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/oportunidades/${oportunidadeId}/triagem`,
          { method: 'POST', headers: { Authorization: pb.authStore.token } },
        )
        if (r.status === 401) {
          setErro('Sua sessão expirou. Entre novamente.')
          return
        }
        if (!r.ok) {
          setErro('Não foi possível avaliar a oportunidade agora.')
          return
        }
        setDados(await r.json())
      } catch {
        setErro('Não foi possível falar com o servidor agora.')
      } finally {
        setCarregando(false)
      }
    }
    carregar()
  }, [oportunidadeId])

  const geral = dados ? (TOM[dados.resultado_geral] ?? TOM.REVISAO_HUMANA) : null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 py-8">
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-bold">Triagem — {numero}</h3>
            <p className="text-xs text-slate-500">
              Critérios aplicados, de onde vem cada um e por que. Nada aqui confirma participação.
            </p>
          </div>
          <button onClick={onFechar} className="text-slate-400">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 p-6">
          {erro && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {erro}
            </div>
          )}

          {carregando && <div className="text-sm text-slate-500">Avaliando...</div>}

          {dados && (
            <>
              <div className={`flex items-center gap-3 rounded-xl ${geral?.bg} px-4 py-3`}>
                {geral && <geral.icone size={20} className={geral.texto} />}
                <div>
                  <div className={`text-sm font-bold ${geral?.texto}`}>
                    Resultado geral: {geral?.rotulo}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {dados.resultado_geral === 'REVISAO_HUMANA'
                      ? 'Há critério que precisa de decisão humana antes de concluir.'
                      : 'Nenhum critério ficou pendente.'}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {dados.criterios.map((c) => {
                  const t = TOM[c.resultado] ?? TOM.REVISAO_HUMANA
                  const Icone = t.icone
                  return (
                    <div key={c.regra} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <Icone size={14} className={t.texto} />
                            <span className="text-sm font-semibold text-[#172033]">{c.titulo}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                              v{c.versao}
                            </span>
                          </div>
                          <div className="mt-1 text-[12px] text-slate-600">{c.motivo}</div>
                          {c.campos_faltantes.length > 0 && (
                            <div className="mt-1 text-[11px] text-amber-700">
                              Falta: {c.campos_faltantes.join(', ')}
                            </div>
                          )}
                          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                            <span>Fonte: {c.fonte}</span>
                            <span>Dono: {c.dono}</span>
                            {c.parametro && (
                              <span>
                                Parâmetro: {c.parametro} {c.unidade}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${t.bg} ${t.texto}`}
                        >
                          {t.rotulo}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                <HelpCircle size={13} className="mt-0.5 shrink-0" />
                {dados.aviso}
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-100 px-6 py-4">
          <button
            onClick={onFechar}
            className="rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
