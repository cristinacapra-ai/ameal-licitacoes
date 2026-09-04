import { useMemo, useState } from 'react'
import {
  Bell,
  ChevronRight,
  CircleCheck,
  FileText,
  Filter,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Target,
  X,
} from 'lucide-react'

const initialOpportunities = [
  {
    id: 1,
    title: 'Manutenção de sistemas de climatização',
    agency: 'Aguardando cadastro de edital',
    value: '—',
    deadline: '—',
    fit: 'Pendente',
    status: 'Nova',
    tone: 'gray',
  },
  {
    id: 2,
    title: 'Serviços de manutenção predial e facilities',
    agency: 'Exemplo de oportunidade',
    value: '—',
    deadline: '—',
    fit: 'Pendente',
    status: 'Em análise',
    tone: 'amber',
  },
]

const statusStyles: Record<string, string> = {
  Nova: 'bg-slate-100 text-slate-600',
  'Em análise': 'bg-amber-50 text-amber-700',
  Enquadrada: 'bg-blue-50 text-blue-700',
  Recusada: 'bg-red-50 text-red-700',
}

export default function Index() {
  const [active, setActive] = useState('Visão geral')
  const [opportunities, setOpportunities] = useState(initialOpportunities)
  const [query, setQuery] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [saved, setSaved] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState('')
  const [form, setForm] = useState({ title: '', agency: '', value: '', deadline: '' })

  const petronectUrl =
    'https://www.petronect.com.br/irj/go/km/docs/pccshrcontent/Site%20Content%20(Legacy)/Portal2018/pt/lista_licitacoes_publicadas_ft.html'
  const syncPetronect = async () => {
    setSyncing(true)
    setSyncMessage('Consultando oportunidades públicas do Petronect...')
    try {
      const response = await fetch(petronectUrl, { mode: 'cors' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const html = await response.text()
      const count = (html.match(/lista|oportunidade/gi) || []).length
      setSyncMessage(
        count > 0
          ? `Fonte Petronect consultada. ${count} referências encontradas; revisão e importação estruturada serão ativadas na próxima camada.`
          : 'Petronect respondeu sem oportunidades estruturadas.',
      )
    } catch {
      setSyncMessage(
        'O Petronect bloqueou a leitura direta no navegador. A coleta precisa rodar por um endpoint seguro do Skip Cloud, sem criar dados fictícios.',
      )
    } finally {
      setSyncing(false)
    }
  }

  const filtered = useMemo(
    () =>
      opportunities.filter((o) =>
        `${o.title} ${o.agency}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [opportunities, query],
  )
  const addOpportunity = () => {
    if (!form.title.trim()) return
    setOpportunities([
      {
        id: Date.now(),
        title: form.title,
        agency: form.agency || 'Órgão não informado',
        value: form.value || '—',
        deadline: form.deadline || '—',
        fit: 'Pendente',
        status: 'Nova',
        tone: 'gray',
      },
      ...opportunities,
    ])
    setForm({ title: '', agency: '', value: '', deadline: '' })
    setShowModal(false)
  }

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-[#172033]">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white lg:flex lg:flex-col">
        <div className="flex h-20 items-center gap-3 border-b border-slate-100 px-7">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0c3754] text-sm font-bold text-white">
            A&M
          </div>
          <div>
            <div className="font-bold tracking-tight">Oportunidades</div>
            <div className="text-[11px] text-slate-400">A&M Engenharia</div>
          </div>
        </div>
        <div className="px-4 py-6">
          <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-slate-400">
            Workspace
          </div>
          {[
            ['Visão geral', LayoutDashboard],
            ['Oportunidades', Target],
            ['Parâmetros da empresa', SlidersHorizontal],
          ].map(([label, Icon]) => (
            <button
              key={label as string}
              onClick={() => setActive(label as string)}
              className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${active === label ? 'bg-[#eaf3f7] text-[#0c5672]' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              <Icon size={17} />
              {label as string}
            </button>
          ))}
          <div className="my-6 border-t border-slate-100" />
          <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-500 hover:bg-slate-50">
            <Settings2 size={17} />
            Configurações
          </button>
        </div>
        <div className="mt-auto border-t border-slate-100 p-5">
          <div className="rounded-xl bg-[#0c3754] p-4 text-white">
            <div className="mb-2 text-xs font-semibold text-cyan-200">Meta do trimestre</div>
            <div className="text-2xl font-bold">R$ 30M</div>
            <div className="mt-1 text-[11px] text-slate-300">Faturamento no Q2</div>
            <div className="mt-3 h-1.5 rounded-full bg-white/20">
              <div className="h-full w-[18%] rounded-full bg-[#e9b949]" />
            </div>
            <div className="mt-2 text-[10px] text-slate-300">Acompanhar no pipeline</div>
          </div>
        </div>
      </aside>
      <main className="lg:ml-64">
        <header className="flex h-20 items-center justify-between border-b border-slate-200 bg-white px-6 lg:px-10">
          <div>
            <div className="text-xs font-medium text-slate-400">Workspace / {active}</div>
            <h1 className="mt-1 text-xl font-bold">{active}</h1>
          </div>
          <div className="flex items-center gap-4">
            <button className="relative rounded-lg p-2 text-slate-400 hover:bg-slate-50">
              <Bell size={19} />
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#e9b949]" />
            </button>
            <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#dcecf2] text-xs font-bold text-[#0c5672]">
                RA
              </div>
              <span className="hidden text-sm font-medium sm:block">Ricardo Alvarez</span>
            </div>
          </div>
        </header>
        <div className="mx-auto max-w-[1400px] p-6 lg:p-10">
          <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#eaf3f7] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0c5672]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Fundação funcional
              </div>
              <h2 className="text-3xl font-bold tracking-tight text-[#172033]">
                Pipeline de oportunidades
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Identifique, filtre e decida onde a A&M deve concorrer.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={syncPetronect}
                disabled={syncing}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#b9d6df] bg-white px-4 py-2.5 text-sm font-semibold text-[#0c5672] shadow-sm transition hover:bg-[#f0f8fa] disabled:opacity-60"
              >
                <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />{' '}
                {syncing ? 'Consultando...' : 'Sincronizar Petronect'}
              </button>
              <button
                onClick={() => setShowModal(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#09465d]"
              >
                <Plus size={17} /> Cadastrar edital
              </button>
            </div>
          </div>
          {syncMessage && (
            <div className="mb-6 flex items-start justify-between gap-4 rounded-lg border border-[#c9e0e7] bg-[#eff8fa] px-4 py-3 text-xs leading-5 text-[#0c5672]">
              <span>
                <strong>Petronect:</strong> {syncMessage}
              </span>
              <button onClick={() => setSyncMessage('')}>
                <X size={15} />
              </button>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Oportunidades no pipeline"
              value={String(opportunities.length)}
              detail="Editais cadastrados"
              icon={Target}
              color="blue"
            />
            <Metric
              label="Novas para revisar"
              value={String(opportunities.filter((o) => o.status === 'Nova').length)}
              detail="Decisão humana pendente"
              icon={FileText}
              color="amber"
            />
            <Metric
              label="Enquadradas"
              value={String(opportunities.filter((o) => o.status === 'Enquadrada').length)}
              detail="Passaram nos parâmetros"
              icon={CircleCheck}
              color="green"
            />
            <Metric
              label="Meta do trimestre"
              value="R$ 30M"
              detail="Meta de faturamento Q2"
              icon={ChevronRight}
              color="navy"
            />
          </div>
          <div className="mt-8 grid gap-6 xl:grid-cols-[1fr_330px]">
            <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="font-bold">Fila de oportunidades</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Revise os editais que passaram ou aguardam triagem.
                  </p>
                </div>
                <div className="flex gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Buscar oportunidade"
                      className="h-9 w-52 rounded-lg border border-slate-200 pl-9 pr-3 text-xs outline-none focus:border-[#0c5672]"
                    />
                  </div>
                  <button className="rounded-lg border border-slate-200 px-3 text-slate-500 hover:bg-slate-50">
                    <Filter size={16} />
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-slate-50/70 text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-bold">Oportunidade</th>
                      <th className="px-4 py-3 font-bold">Valor estimado</th>
                      <th className="px-4 py-3 font-bold">Prazo</th>
                      <th className="px-4 py-3 font-bold">Enquadramento</th>
                      <th className="px-4 py-3 font-bold">Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((o) => (
                      <tr key={o.id} className="group hover:bg-slate-50/60">
                        <td className="px-5 py-4">
                          <div className="font-semibold text-slate-700">{o.title}</div>
                          <div className="mt-1 text-xs text-slate-400">{o.agency}</div>
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-600">{o.value}</td>
                        <td className="px-4 py-4 text-xs text-slate-500">{o.deadline}</td>
                        <td className="px-4 py-4">
                          <span className="text-xs font-medium text-slate-400">{o.fit}</span>
                        </td>
                        <td className="px-4 py-4">
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusStyles[o.status]}`}
                          >
                            {o.status}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-right">
                          <button className="text-slate-300 transition group-hover:text-[#0c5672]">
                            <ChevronRight size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filtered.length === 0 && (
                  <div className="p-10 text-center text-sm text-slate-400">
                    Nenhuma oportunidade encontrada.
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
                <span>{filtered.length} oportunidade(s) exibida(s)</span>
                <button className="font-semibold text-[#0c5672] hover:underline">
                  Ver todas <ChevronRight className="inline" size={13} />
                </button>
              </div>
            </section>
            <aside className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-start justify-between">
                  <div>
                    <h3 className="font-bold">Próxima decisão</h3>
                    <p className="mt-1 text-xs text-slate-400">O humano ainda decide</p>
                  </div>
                  <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
                    <Target size={17} />
                  </div>
                </div>
                <div className="rounded-lg bg-[#fffaf0] p-3 text-xs leading-5 text-slate-600">
                  Revise as novas oportunidades e marque quais são interessantes para análise.
                </div>
                <button
                  onClick={() => setActive('Oportunidades')}
                  className="mt-4 flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-semibold text-[#0c5672] hover:bg-slate-50"
                >
                  Revisar fila <ChevronRight size={15} />
                </button>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal size={16} className="text-[#0c5672]" />
                  <h3 className="font-bold">Parâmetros da empresa</h3>
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  Configure os filtros que a IA usará para comparar os editais com o perfil da A&M.
                </p>
                <button
                  onClick={() => setActive('Parâmetros da empresa')}
                  className="mt-3 text-xs font-semibold text-[#0c5672] hover:underline"
                >
                  Configurar parâmetros <ChevronRight className="inline" size={13} />
                </button>
              </div>
            </aside>
          </div>
          {active === 'Parâmetros da empresa' && (
            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-lg font-bold">Parâmetros da empresa</h3>
              <p className="mt-1 text-sm text-slate-500">
                Base para o filtro automático edital × perfil A&M.
              </p>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Field label="Regiões de atuação" value="Santos/SP; Guamaré/RN; Paracuru/CE" />
                <Field
                  label="Áreas de serviço"
                  value="Engenharia, facilities, manutenção, refrigeração"
                />
                <Field label="Valor mínimo por oportunidade" value="R$ 0" />
                <Field label="Clientes-alvo" value="Energia, telefonia, siderurgia, petroquímica" />
              </div>
              <button
                onClick={() => setSaved(true)}
                className="mt-5 rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white"
              >
                {saved ? 'Parâmetros salvos' : 'Salvar parâmetros'}
              </button>
            </div>
          )}
        </div>
      </main>
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Cadastrar edital</h3>
                <p className="mt-1 text-xs text-slate-400">
                  A primeira etapa do pipeline é manual.
                </p>
              </div>
              <button onClick={() => setShowModal(false)} className="text-slate-400">
                <X size={20} />
              </button>
            </div>
            <div className="mt-6 space-y-4">
              <Field
                label="Objeto do edital *"
                value={form.title}
                onChange={(v) => setForm({ ...form, title: v })}
                placeholder="Ex.: Manutenção de sistemas elétricos"
              />
              <Field
                label="Órgão / portal"
                value={form.agency}
                onChange={(v) => setForm({ ...form, agency: v })}
                placeholder="Nome do órgão ou portal"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Valor estimado"
                  value={form.value}
                  onChange={(v) => setForm({ ...form, value: v })}
                  placeholder="R$ —"
                />
                <Field
                  label="Prazo"
                  value={form.deadline}
                  onChange={(v) => setForm({ ...form, deadline: v })}
                  placeholder="dd/mm/aaaa"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowModal(false)}
                className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-500"
              >
                Cancelar
              </button>
              <button
                onClick={addOpportunity}
                className="rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white"
              >
                Adicionar à fila
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Metric({ label, value, detail, icon: Icon, color }: any) {
  const colors: any = {
    blue: 'bg-blue-50 text-blue-600',
    amber: 'bg-amber-50 text-amber-600',
    green: 'bg-emerald-50 text-emerald-600',
    navy: 'bg-[#eaf3f7] text-[#0c5672]',
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs font-medium text-slate-400">{label}</div>
          <div className="mt-2 text-2xl font-bold tracking-tight">{value}</div>
          <div className="mt-1 text-[11px] text-slate-400">{detail}</div>
        </div>
        <div className={`rounded-lg p-2 ${colors[color]}`}>
          <Icon size={17} />
        </div>
      </div>
    </div>
  )
}
function Field({ label, value, onChange, placeholder }: any) {
  return (
    <label className="block text-sm font-medium text-slate-600">
      {label}
      <input
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        readOnly={!onChange}
        className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal text-slate-700 outline-none placeholder:text-slate-300 focus:border-[#0c5672]"
      />
    </label>
  )
}
