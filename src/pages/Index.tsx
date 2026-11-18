import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Bell,
  ChevronRight,
  CircleCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Target,
  X,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import PreviaPlanilha from '@/components/PreviaPlanilha'
import TriagemOportunidade from '@/components/TriagemOportunidade'
import {
  explicarPrioridade,
  pendenciaEmExcecao,
  prazoEmTexto,
  prioridadeCalculada,
  prioridadeEfetiva,
} from '@/lib/prioridade'

type Oportunidade = {
  id: string
  pasta?: string
  numero_oportunidade?: string
  data_inicio?: string
  data_fim?: string
  solicitante?: string
  modalidade?: string
  status?: string
  cliente?: string
  servico_objeto?: string
  hora_encerramento?: string
  disputa?: string
  responsavel?: string
  responsavel_nome?: string
  expand?: { responsavel?: { name?: string; email?: string } }
  visita_prazo?: string
  prazo_esclarecimentos?: string
  vigencia?: string
  modo_envio?: string
  valor_apresentado?: number
  motivo?: string
  resultado?: string
  origem?: string
  canal?: string
  prioridade_base?: number
  pendencia_critica?: boolean
  prioridade_override?: number
  prioridade_override_motivo?: string
  proxima_acao?: string
  prazo_pendencia?: string
}

const STATUS_LABEL: Record<string, string> = {
  NOVA: 'Nova',
  EM_TRIAGEM: 'Em triagem',
  PENDENTE_DE_CONFIRMACAO: 'Pendente de confirmação',
  AGUARDANDO_VALIDACAO: 'Aguardando validação',
  PRONTA_PARA_ORCAMENTO: 'Pronta para orçamento',
  ENCAMINHADA: 'Encaminhada',
  DECLINIO_PENDENTE: 'Declínio pendente',
  DECLINADA: 'Declinada',
  VENCIDA: 'Vencida',
  ENCERRADA: 'Encerrada',
}

const CANAL_LABEL: Record<string, string> = {
  PETRONECT_DIRETO: 'Petronect direto',
  PETRONECT_PUBLICO: 'Petronect público',
  SESC: 'SESC',
  OUTRO: 'Outro',
}

const MODALIDADE_LABEL: Record<string, string> = {
  PREGAO_ELETRONICO: 'Pregão eletrônico',
  PREGAO_PRESENCIAL: 'Pregão presencial',
  CONCORRENCIA: 'Concorrência',
  CONVITE: 'Convite',
  DISPENSA: 'Dispensa',
  INEXIGIBILIDADE: 'Inexigibilidade',
  COTACAO: 'Cotação',
  OUTRA: 'Outra',
}

const STATUS_TONE: Record<string, string> = {
  NOVA: 'bg-slate-100 text-slate-600',
  EM_TRIAGEM: 'bg-amber-50 text-amber-700',
  PENDENTE_DE_CONFIRMACAO: 'bg-orange-50 text-orange-700',
  AGUARDANDO_VALIDACAO: 'bg-violet-50 text-violet-700',
  PRONTA_PARA_ORCAMENTO: 'bg-blue-50 text-blue-700',
  ENCAMINHADA: 'bg-emerald-50 text-emerald-700',
  DECLINIO_PENDENTE: 'bg-red-50 text-red-600',
  DECLINADA: 'bg-red-50 text-red-700',
  VENCIDA: 'bg-slate-200 text-slate-600',
  ENCERRADA: 'bg-slate-200 text-slate-600',
}

const FORM_VAZIO = {
  numero_oportunidade: '',
  pasta: '',
  solicitante: '',
  cliente: '',
  servico_objeto: '',
  data_inicio: '',
  data_fim: '',
  hora_encerramento: '',
  vigencia: '',
  modalidade: 'PREGAO_ELETRONICO',
  canal: 'PETRONECT_PUBLICO',
  origem: 'PETRONECT_PUBLICO',
  modo_envio: 'ELETRONICO',
  disputa: 'SIM',
  status: 'NOVA',
  visita_prazo: '',
  prazo_esclarecimentos: '',
  valor_apresentado: '',
  motivo: '',
}

export default function Index() {
  const [sessao, setSessao] = useState(pb.authStore.record)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erroLogin, setErroLogin] = useState('')
  const [entrando, setEntrando] = useState(false)

  const [active, setActive] = useState('Visão geral')
  const [oportunidades, setOportunidades] = useState<Oportunidade[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erroCarga, setErroCarga] = useState('')
  const [query, setQuery] = useState('')
  const [filtroCanal, setFiltroCanal] = useState('todos')
  const [filtroStatus, setFiltroStatus] = useState('todos')
  const [selecionada, setSelecionada] = useState<Oportunidade | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState({ ...FORM_VAZIO })
  const [salvando, setSalvando] = useState(false)
  const [erroForm, setErroForm] = useState('')
  const [aviso, setAviso] = useState('')
  const [mostrarPrevia, setMostrarPrevia] = useState(false)
  const [triagemAberta, setTriagemAberta] = useState<{ id: string; numero: string } | null>(null)

  useEffect(() => {
    return pb.authStore.onChange(() => setSessao(pb.authStore.record))
  }, [])

  const sair = () => {
    pb.authStore.clear()
    setOportunidades([])
    setSelecionada(null)
  }

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault()
    setErroLogin('')
    setEntrando(true)
    try {
      await pb.collection('users').authWithPassword(email.trim(), senha)
    } catch {
      setErroLogin('E-mail ou senha não conferem, ou a conta está inativa.')
    } finally {
      setEntrando(false)
      setSenha('')
    }
  }

  const carregar = useCallback(async () => {
    if (!sessao) return
    setCarregando(true)
    setErroCarga('')
    try {
      const lista = await pb.collection('oportunidades').getFullList<Oportunidade>({
        sort: '-data_fim',
        expand: 'responsavel',
      })
      setOportunidades(lista)
    } catch {
      setErroCarga('Não foi possível carregar a fila agora.')
    } finally {
      setCarregando(false)
    }
  }, [sessao])

  useEffect(() => {
    if (sessao) carregar()
  }, [sessao, carregar])

  const ordenadas = useMemo(() => {
    return [...oportunidades].sort((a, b) => {
      const pa = prioridadeEfetiva(a)
      const pb_ = prioridadeEfetiva(b)
      if (pb_ !== pa) return pb_ - pa
      const fa = a.data_fim ? new Date(a.data_fim).getTime() : Number.MAX_SAFE_INTEGER
      const fb = b.data_fim ? new Date(b.data_fim).getTime() : Number.MAX_SAFE_INTEGER
      return fa - fb
    })
  }, [oportunidades])

  const filtradas = useMemo(() => {
    const termo = query.trim().toLowerCase()
    return ordenadas.filter((o) => {
      if (filtroCanal !== 'todos' && o.canal !== filtroCanal) return false
      if (filtroStatus !== 'todos' && o.status !== filtroStatus) return false
      if (!termo) return true
      const alvo = `${o.servico_objeto ?? ''} ${o.cliente ?? ''} ${o.numero_oportunidade ?? ''}`
      return alvo.toLowerCase().includes(termo)
    })
  }, [ordenadas, query, filtroCanal, filtroStatus])

  const excecoes = useMemo(
    () =>
      ordenadas.filter((o) =>
        pendenciaEmExcecao({
          status: o.status,
          proxima_acao: o.proxima_acao,
          prazo_pendencia: o.prazo_pendencia,
          responsavel: o.responsavel,
        }),
      ),
    [ordenadas],
  )

  const salvar = async () => {
    setErroForm('')
    if (!form.servico_objeto.trim()) return setErroForm('Informe o serviço ou objeto.')
    if (!form.cliente.trim()) return setErroForm('Informe o cliente.')
    if (!form.solicitante.trim()) return setErroForm('Informe o solicitante.')
    if (!form.data_inicio) return setErroForm('Informe a data de início.')
    if (!form.data_fim) return setErroForm('Informe a data de fim.')
    if (!form.hora_encerramento.trim()) return setErroForm('Informe a hora de encerramento.')
    if (!form.vigencia.trim()) return setErroForm('Informe a vigência do contrato.')
    if (!form.visita_prazo) return setErroForm('Informe a visita / até dia.')
    if (!form.prazo_esclarecimentos) return setErroForm('Informe o prazo de esclarecimentos.')

    setSalvando(true)
    try {
      const corpo: Record<string, unknown> = {
        numero_oportunidade: form.numero_oportunidade.trim() || undefined,
        pasta: form.pasta.trim() || undefined,
        solicitante: form.solicitante.trim(),
        cliente: form.cliente.trim(),
        servico_objeto: form.servico_objeto.trim(),
        data_inicio: new Date(`${form.data_inicio}T12:00:00`).toISOString(),
        data_fim: new Date(`${form.data_fim}T12:00:00`).toISOString(),
        hora_encerramento: form.hora_encerramento.trim(),
        vigencia: form.vigencia.trim(),
        modalidade: form.modalidade,
        canal: form.canal,
        origem: form.origem,
        modo_envio: form.modo_envio,
        disputa: form.disputa,
        status: form.status,
        visita_prazo: new Date(`${form.visita_prazo}T12:00:00`).toISOString(),
        prazo_esclarecimentos: new Date(`${form.prazo_esclarecimentos}T12:00:00`).toISOString(),
        responsavel: sessao?.id,
        responsavel_nome: (sessao as { name?: string; email?: string })?.name || sessao?.email,
        sequencia_alteracao: 1,
      }
      if (form.valor_apresentado.trim()) {
        corpo.valor_apresentado = Number(form.valor_apresentado.replace(',', '.'))
      }
      if (form.motivo.trim()) corpo.motivo = form.motivo.trim()
      corpo.prioridade_base = prioridadeCalculada({
        data_fim: corpo.data_fim,
        pendencia_critica: false,
      })

      await pb.collection('oportunidades').create(corpo)
      setForm({ ...FORM_VAZIO })
      setShowModal(false)
      setAviso('Oportunidade cadastrada. Ela aparece uma única vez na fila.')
      await carregar()
    } catch {
      setErroForm('Não foi possível salvar. Verifique os campos obrigatórios.')
    } finally {
      setSalvando(false)
    }
  }

  // ---------- tela de entrada ----------
  if (!sessao) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-4">
        <form
          onSubmit={entrar}
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
        >
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0c3754] text-sm font-bold text-white">
              A&M
            </div>
            <div>
              <div className="font-bold tracking-tight text-[#172033]">Oportunidades</div>
              <div className="text-[11px] text-slate-400">A&M Engenharia</div>
            </div>
          </div>
          <h1 className="mb-1 text-lg font-bold text-[#172033]">Entrar</h1>
          <p className="mb-6 text-sm text-slate-500">
            O acesso é por conta individual criada pelo administrador. Não existe cadastro público.
          </p>
          {erroLogin && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {erroLogin}
            </div>
          )}
          <label className="mb-1 block text-xs font-semibold text-slate-600">E-mail</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mb-4 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#0c5672]"
            autoComplete="username"
            required
          />
          <label className="mb-1 block text-xs font-semibold text-slate-600">Senha</label>
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="mb-6 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#0c5672]"
            autoComplete="current-password"
            required
          />
          <button
            type="submit"
            disabled={entrando}
            className="w-full rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#09465d] disabled:opacity-60"
          >
            {entrando ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </div>
    )
  }

  const nomeUsuario =
    (sessao as { name?: string; email?: string })?.name || sessao?.email || 'usuário'
  const perfil = (sessao as { profile?: string })?.profile ?? 'USUARIO'

  // ---------- portal ----------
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
              className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                active === label
                  ? 'bg-[#eaf3f7] text-[#0c5672]'
                  : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              <Icon size={17} />
              {label as string}
            </button>
          ))}
          <div className="my-6 border-t border-slate-100" />
          <button
            onClick={sair}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-500 hover:bg-slate-50"
          >
            <LogOut size={17} />
            Sair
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
            </button>
            <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#dcecf2] text-xs font-bold text-[#0c5672]">
                {nomeUsuario.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block">
                <div className="text-sm font-medium leading-tight">{nomeUsuario}</div>
                <div className="text-[10px] text-slate-400">{perfil}</div>
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1400px] p-6 lg:p-10">
          <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#eaf3f7] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0c5672]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Fila operacional
              </div>
              <h2 className="text-3xl font-bold tracking-tight">Pipeline de oportunidades</h2>
              <p className="mt-2 text-sm text-slate-500">
                Identifique, filtre e decida onde a A&M deve concorrer.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={carregar}
                disabled={carregando}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#b9d6df] bg-white px-4 py-2.5 text-sm font-semibold text-[#0c5672] shadow-sm transition hover:bg-[#f0f8fa] disabled:opacity-60"
              >
                <RefreshCw size={16} className={carregando ? 'animate-spin' : ''} />
                {carregando ? 'Atualizando...' : 'Atualizar fila'}
              </button>
              <button
                onClick={() => setMostrarPrevia(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#b9d6df] bg-white px-4 py-2.5 text-sm font-semibold text-[#0c5672] shadow-sm transition hover:bg-[#f0f8fa]"
              >
                <FileText size={16} /> Prévia da planilha
              </button>
              <button
                onClick={() => setShowModal(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#09465d]"
              >
                <Plus size={17} /> Cadastrar oportunidade
              </button>
            </div>
          </div>

          {aviso && (
            <div className="mb-6 flex items-start justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-800">
              <span>{aviso}</span>
              <button onClick={() => setAviso('')}>
                <X size={15} />
              </button>
            </div>
          )}

          {erroCarga && (
            <div className="mb-6 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              <AlertCircle size={15} /> {erroCarga}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Oportunidades na fila"
              value={String(oportunidades.length)}
              detail="Registros carregados"
              icon={Target}
              color="blue"
            />
            <Metric
              label="Novas para revisar"
              value={String(oportunidades.filter((o) => o.status === 'NOVA').length)}
              detail="Decisão humana pendente"
              icon={FileText}
              color="amber"
            />
            <Metric
              label="Prontas para orçamento"
              value={String(
                oportunidades.filter((o) => o.status === 'PRONTA_PARA_ORCAMENTO').length,
              )}
              detail="Triagem concluída"
              icon={CircleCheck}
              color="green"
            />
            <Metric
              label="Pendências em exceção"
              value={String(excecoes.length)}
              detail="Falta ação ou prazo de 24h"
              icon={AlertCircle}
              color="red"
            />
          </div>

          <div className="mt-8 grid gap-6 xl:grid-cols-[1fr_320px]">
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-col gap-3 border-b border-slate-100 p-5 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-base font-bold">Fila de oportunidades</h3>
                  <p className="text-xs text-slate-500">
                    Ordenada pela prioridade do prazo. O item mais urgente aparece primeiro.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      size={15}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Buscar oportunidade"
                      className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#0c5672] md:w-56"
                    />
                  </div>
                  <select
                    value={filtroCanal}
                    onChange={(e) => setFiltroCanal(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2 py-2 text-xs outline-none focus:border-[#0c5672]"
                  >
                    <option value="todos">Todos os canais</option>
                    {Object.entries(CANAL_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select
                    value={filtroStatus}
                    onChange={(e) => setFiltroStatus(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2 py-2 text-xs outline-none focus:border-[#0c5672]"
                  >
                    <option value="todos">Todos os status</option>
                    {Object.entries(STATUS_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400">
                      <th className="px-5 py-3 font-bold">Oportunidade</th>
                      <th className="px-3 py-3 font-bold">Canal</th>
                      <th className="px-3 py-3 font-bold">Prazo</th>
                      <th className="px-3 py-3 font-bold">Prioridade</th>
                      <th className="px-3 py-3 font-bold">Responsável</th>
                      <th className="px-3 py-3 font-bold">Status</th>
                      <th className="px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-400">
                          {carregando
                            ? 'Carregando a fila...'
                            : 'Nenhuma oportunidade com esses filtros.'}
                        </td>
                      </tr>
                    )}
                    {filtradas.map((o) => (
                      <tr
                        key={o.id}
                        className="cursor-pointer border-b border-slate-50 transition hover:bg-slate-50"
                        onClick={() => setSelecionada(o)}
                      >
                        <td className="px-5 py-4">
                          <div className="font-semibold text-[#172033]">
                            {o.servico_objeto || 'Sem descrição'}
                          </div>
                          <div className="text-xs text-slate-400">
                            {o.cliente}
                            {o.numero_oportunidade ? ` · ${o.numero_oportunidade}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-4 text-xs text-slate-600">
                          {CANAL_LABEL[o.canal ?? ''] ?? '—'}
                        </td>
                        <td className="px-3 py-4 text-xs">
                          <div className="font-medium text-slate-700">
                            {prazoEmTexto(o.data_fim)}
                          </div>
                          <div className="text-slate-400">
                            {o.data_fim ? new Date(o.data_fim).toLocaleDateString('pt-BR') : '—'}
                          </div>
                        </td>
                        <td className="px-3 py-4">
                          <span className="inline-flex min-w-9 justify-center rounded-md bg-[#eaf3f7] px-2 py-1 text-xs font-bold text-[#0c5672]">
                            {prioridadeEfetiva(o)}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-xs text-slate-600">
                          {o.responsavel_nome ?? o.expand?.responsavel?.name ?? '—'}
                        </td>
                        <td className="px-3 py-4">
                          <span
                            className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              STATUS_TONE[o.status ?? ''] ?? 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {STATUS_LABEL[o.status ?? ''] ?? o.status ?? '—'}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-slate-300">
                          <ChevronRight size={16} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
                {filtradas.length} oportunidade(s) exibida(s) de {oportunidades.length}
              </div>
            </section>

            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-base font-bold">Próxima decisão</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {excecoes.length > 0
                    ? `${excecoes.length} pendência(s) sem responsável, ação ou prazo de 24h.`
                    : 'Toda pendência tem responsável, próxima ação e prazo dentro de 24h.'}
                </p>
                <button
                  onClick={() => {
                    setFiltroStatus('NOVA')
                    setFiltroCanal('todos')
                  }}
                  className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#0c5672]"
                >
                  Ver novas para revisar <ChevronRight size={15} />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-base font-bold">Como a prioridade é calculada</h3>
                <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <li>Até 24 horas — 100</li>
                  <li>Até 72 horas — 80</li>
                  <li>Até 7 dias — 60</li>
                  <li>Acima de 7 dias — 40</li>
                  <li>Prazo desconhecido — 20</li>
                  <li>Pendência crítica soma 10, até o teto de 100</li>
                </ul>
                <p className="mt-3 text-[11px] text-slate-400">
                  A prioridade ordena a fila e nunca elimina uma oportunidade.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-base font-bold">Parâmetros da empresa</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Os filtros que comparam o edital com o perfil da A&M ficam na próxima etapa.
                </p>
                <button className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#0c5672]">
                  Configurar parâmetros <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {selecionada && <Detalhe o={selecionada} onFechar={() => setSelecionada(null)} />}

      {mostrarPrevia && <PreviaPlanilha onFechar={() => setMostrarPrevia(false)} />}

      {triagemAberta && (
        <TriagemOportunidade
          oportunidadeId={triagemAberta.id}
          numero={triagemAberta.numero}
          onFechar={() => setTriagemAberta(null)}
        />
      )}

      {showModal && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 py-10">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-base font-bold">Cadastrar oportunidade</h3>
                <p className="text-xs text-slate-500">
                  Ambiente sintético. Nenhum dado real deve ser cadastrado nesta etapa.
                </p>
              </div>
              <button onClick={() => setShowModal(false)} className="text-slate-400">
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-4 p-6 sm:grid-cols-2">
              {erroForm && (
                <div className="sm:col-span-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {erroForm}
                </div>
              )}
              <Campo label="Serviço / objeto" obrigatorio>
                <input
                  className={inputCls}
                  value={form.servico_objeto}
                  onChange={(e) => setForm({ ...form, servico_objeto: e.target.value })}
                />
              </Campo>
              <Campo label="Cliente" obrigatorio>
                <input
                  className={inputCls}
                  value={form.cliente}
                  onChange={(e) => setForm({ ...form, cliente: e.target.value })}
                />
              </Campo>
              <Campo label="Solicitante" obrigatorio>
                <input
                  className={inputCls}
                  value={form.solicitante}
                  onChange={(e) => setForm({ ...form, solicitante: e.target.value })}
                />
              </Campo>
              <Campo label="Número da oportunidade">
                <input
                  className={inputCls}
                  value={form.numero_oportunidade}
                  onChange={(e) => setForm({ ...form, numero_oportunidade: e.target.value })}
                />
              </Campo>
              <Campo label="Pasta">
                <input
                  className={inputCls}
                  value={form.pasta}
                  onChange={(e) => setForm({ ...form, pasta: e.target.value })}
                />
              </Campo>
              <Campo label="Modalidade" obrigatorio>
                <select
                  className={inputCls}
                  value={form.modalidade}
                  onChange={(e) => setForm({ ...form, modalidade: e.target.value })}
                >
                  {Object.entries(MODALIDADE_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo label="Canal" obrigatorio>
                <select
                  className={inputCls}
                  value={form.canal}
                  onChange={(e) => setForm({ ...form, canal: e.target.value })}
                >
                  {Object.entries(CANAL_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo label="Origem" obrigatorio>
                <select
                  className={inputCls}
                  value={form.origem}
                  onChange={(e) => setForm({ ...form, origem: e.target.value })}
                >
                  {Object.entries(CANAL_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo label="Data de início" obrigatorio>
                <input
                  type="date"
                  className={inputCls}
                  value={form.data_inicio}
                  onChange={(e) => setForm({ ...form, data_inicio: e.target.value })}
                />
              </Campo>
              <Campo label="Data de fim" obrigatorio>
                <input
                  type="date"
                  className={inputCls}
                  value={form.data_fim}
                  onChange={(e) => setForm({ ...form, data_fim: e.target.value })}
                />
              </Campo>
              <Campo label="Hora de encerramento" obrigatorio>
                <input
                  className={inputCls}
                  placeholder="Ex.: 14:00"
                  value={form.hora_encerramento}
                  onChange={(e) => setForm({ ...form, hora_encerramento: e.target.value })}
                />
              </Campo>
              <Campo label="Disputa" obrigatorio>
                <select
                  className={inputCls}
                  value={form.disputa}
                  onChange={(e) => setForm({ ...form, disputa: e.target.value })}
                >
                  <option value="SIM">Sim</option>
                  <option value="NAO">Não</option>
                </select>
              </Campo>
              <Campo label="Visita / até dia" obrigatorio>
                <input
                  type="date"
                  className={inputCls}
                  value={form.visita_prazo}
                  onChange={(e) => setForm({ ...form, visita_prazo: e.target.value })}
                />
              </Campo>
              <Campo label="Prazo de esclarecimentos" obrigatorio>
                <input
                  type="date"
                  className={inputCls}
                  value={form.prazo_esclarecimentos}
                  onChange={(e) => setForm({ ...form, prazo_esclarecimentos: e.target.value })}
                />
              </Campo>
              <Campo label="Vigência do contrato" obrigatorio>
                <input
                  className={inputCls}
                  placeholder="Ex.: 12 meses"
                  value={form.vigencia}
                  onChange={(e) => setForm({ ...form, vigencia: e.target.value })}
                />
              </Campo>
              <Campo label="Modo de envio" obrigatorio>
                <select
                  className={inputCls}
                  value={form.modo_envio}
                  onChange={(e) => setForm({ ...form, modo_envio: e.target.value })}
                >
                  <option value="ELETRONICO">Eletrônico</option>
                  <option value="FISICO">Físico</option>
                  <option value="AMBOS">Ambos</option>
                </select>
              </Campo>
              <Campo label="Valor apresentado">
                <input
                  className={inputCls}
                  placeholder="Opcional"
                  value={form.valor_apresentado}
                  onChange={(e) => setForm({ ...form, valor_apresentado: e.target.value })}
                />
              </Campo>
              <Campo label="Motivo">
                <input
                  className={inputCls}
                  placeholder="Opcional"
                  value={form.motivo}
                  onChange={(e) => setForm({ ...form, motivo: e.target.value })}
                />
              </Campo>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                onClick={() => setShowModal(false)}
                className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-500 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                onClick={salvar}
                disabled={salvando}
                className="rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#09465d] disabled:opacity-60"
              >
                {salvando ? 'Salvando...' : 'Salvar oportunidade'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const inputCls =
  'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#0c5672]'

function Campo({
  label,
  obrigatorio,
  children,
}: {
  label: string
  obrigatorio?: boolean
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600">
        {label}
        {obrigatorio && <span className="ml-0.5 text-red-500">*</span>}
      </span>
      {children}
    </label>
  )
}

function Metric({
  label,
  value,
  detail,
  icon: Icon,
  color,
}: {
  label: string
  value: string
  detail: string
  icon: React.ComponentType<{ size?: number }>
  color: 'blue' | 'amber' | 'green' | 'red'
}) {
  const cores = {
    blue: 'bg-[#eaf3f7] text-[#0c5672]',
    amber: 'bg-amber-50 text-amber-700',
    green: 'bg-emerald-50 text-emerald-700',
    red: 'bg-red-50 text-red-700',
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">{label}</div>
          <div className="mt-1 text-2xl font-bold">{value}</div>
          <div className="mt-1 text-[11px] text-slate-400">{detail}</div>
        </div>
        <div className={`rounded-lg p-2 ${cores[color]}`}>
          <Icon size={17} />
        </div>
      </div>
    </div>
  )
}

function Detalhe({
  o,
  onFechar,
  onAlterado,
}: {
  o: Oportunidade
  onFechar: () => void
  onAlterado: () => void
}) {
  const [historico, setHistorico] = useState<
    {
      id: string
      campo: string
      valor_anterior?: string
      valor_novo?: string
      autor?: string
      created?: string
      motivo?: string
    }[]
  >([])
  const [carregandoHist, setCarregandoHist] = useState(true)
  const [editando, setEditando] = useState(false)
  const [verTriagem, setVerTriagem] = useState(false)
  const [salvandoEdicao, setSalvandoEdicao] = useState(false)
  const [erroEdicao, setErroEdicao] = useState('')
  const [conflito, setConflito] = useState<{ mensagem: string; versao_atual?: number } | null>(null)
  const [edicao, setEdicao] = useState({
    status: o.status ?? 'NOVA',
    proxima_acao: o.proxima_acao ?? '',
    prazo_pendencia: '',
    pendencia_critica: Boolean(o.pendencia_critica),
    prioridade_override: o.prioridade_override ?? '',
    prioridade_override_motivo: o.prioridade_override_motivo ?? '',
    motivo: '',
  })

  const carregarHistorico = useCallback(async () => {
    setCarregandoHist(true)
    try {
      const lista = await pb.collection('oportunidade_historico').getFullList({
        filter: `oportunidade = "${o.id}"`,
        sort: '-created',
      })
      setHistorico(lista as never)
    } catch {
      setHistorico([])
    } finally {
      setCarregandoHist(false)
    }
  }, [o.id])

  useEffect(() => {
    carregarHistorico()
  }, [carregarHistorico])

  const gravar = async () => {
    setErroEdicao('')
    setConflito(null)
    setSalvandoEdicao(true)
    try {
      const corpo: Record<string, unknown> = {
        versao_esperada: (o as { sequencia_alteracao?: number }).sequencia_alteracao ?? 1,
        status: edicao.status,
        pendencia_critica: edicao.pendencia_critica,
      }
      if (edicao.proxima_acao.trim()) corpo.proxima_acao = edicao.proxima_acao.trim()
      if (edicao.prazo_pendencia) corpo.prazo_pendencia = edicao.prazo_pendencia
      if (edicao.motivo.trim()) corpo.motivo = edicao.motivo.trim()
      if (edicao.prioridade_override !== '' && edicao.prioridade_override !== null) {
        corpo.prioridade_override = Number(edicao.prioridade_override)
        if (edicao.prioridade_override_motivo.trim()) {
          corpo.prioridade_override_motivo = edicao.prioridade_override_motivo.trim()
        }
      }

      const resposta = await fetch(
        `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/oportunidades/${o.id}/alterar`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: pb.authStore.token },
          body: JSON.stringify(corpo),
        },
      )

      if (resposta.status === 409) {
        const dados = await resposta.json()
        setConflito({
          mensagem: dados.mensagem ?? 'O registro mudou.',
          versao_atual: dados.versao_atual,
        })
        return
      }
      if (resposta.status === 401) {
        setErroEdicao('Sua sessão expirou. Entre novamente.')
        return
      }
      if (resposta.status === 403) {
        setErroEdicao('Seu perfil não pode fazer esta alteração.')
        return
      }
      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => ({}))
        setErroEdicao(dados.message || dados.mensagem || 'Não foi possível gravar a alteração.')
        return
      }

      setEditando(false)
      await carregarHistorico()
      onAlterado()
    } catch {
      setErroEdicao('Não foi possível falar com o servidor agora.')
    } finally {
      setSalvandoEdicao(false)
    }
  }
  const linhas: [string, string][] = [
    ['Número da oportunidade', o.numero_oportunidade || '—'],
    ['Pasta', o.pasta || '—'],
    ['Cliente', o.cliente || '—'],
    ['Serviço / objeto', o.servico_objeto || '—'],
    ['Solicitante', o.solicitante || '—'],
    ['Modalidade', MODALIDADE_LABEL[o.modalidade ?? ''] ?? '—'],
    ['Canal', CANAL_LABEL[o.canal ?? ''] ?? '—'],
    ['Origem', CANAL_LABEL[o.origem ?? ''] ?? '—'],
    ['Data de início', o.data_inicio ? new Date(o.data_inicio).toLocaleDateString('pt-BR') : '—'],
    ['Data de fim', o.data_fim ? new Date(o.data_fim).toLocaleDateString('pt-BR') : '—'],
    ['Hora de encerramento', o.hora_encerramento || '—'],
    ['Disputa', o.disputa === 'SIM' ? 'Sim' : o.disputa === 'NAO' ? 'Não' : '—'],
    ['Responsável', o.responsavel_nome ?? o.expand?.responsavel?.name ?? '—'],
    [
      'Visita / até dia',
      o.visita_prazo ? new Date(o.visita_prazo).toLocaleDateString('pt-BR') : '—',
    ],
    [
      'Prazo de esclarecimentos',
      o.prazo_esclarecimentos ? new Date(o.prazo_esclarecimentos).toLocaleDateString('pt-BR') : '—',
    ],
    ['Vigência do contrato', o.vigencia || '—'],
    ['Modo de envio', o.modo_envio || '—'],
    [
      'Valor apresentado',
      typeof o.valor_apresentado === 'number'
        ? o.valor_apresentado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        : '—',
    ],
    ['Motivo', o.motivo || '—'],
    ['Resultado', o.resultado || '—'],
  ]

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 py-10">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-bold">{o.servico_objeto || 'Oportunidade'}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span
                className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  STATUS_TONE[o.status ?? ''] ?? 'bg-slate-100 text-slate-600'
                }`}
              >
                {STATUS_LABEL[o.status ?? ''] ?? o.status}
              </span>
              <span className="text-xs text-slate-400">{prazoEmTexto(o.data_fim)}</span>
            </div>
          </div>
          <button onClick={onFechar} className="text-slate-400">
            <X size={18} />
          </button>
        </div>

        <div className="border-b border-slate-100 bg-[#f7fafb] px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex min-w-10 justify-center rounded-md bg-[#0c5672] px-2 py-1 text-sm font-bold text-white">
              {prioridadeEfetiva(o)}
            </span>
            <p className="text-xs text-slate-600">{explicarPrioridade(o)}</p>
          </div>
        </div>

        <dl className="grid gap-x-6 gap-y-3 p-6 sm:grid-cols-2">
          {linhas.map(([label, valor]) => (
            <div key={label}>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {label}
              </dt>
              <dd className="mt-0.5 text-sm text-[#172033]">{valor}</dd>
            </div>
          ))}
        </dl>

        <div className="border-t border-slate-100 px-6 py-4">
          {!editando && (
            <div className="space-y-2">
              <button
                onClick={() => setVerTriagem(true)}
                className="w-full rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#09465d]"
              >
                Ver triagem desta oportunidade
              </button>
              <button
                onClick={() => setEditando(true)}
                className="w-full rounded-lg border border-[#b9d6df] bg-white px-4 py-2.5 text-sm font-semibold text-[#0c5672]"
              >
                Alterar esta oportunidade
              </button>
            </div>
          )}
          {editando && (
            <div className="space-y-3">
              {erroEdicao && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {erroEdicao}
                </div>
              )}
              {conflito && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <strong>Alguém alterou antes de você.</strong> {conflito.mensagem} Sua alteração
                  não foi gravada. Feche e abra a oportunidade de novo para ver o valor atual.
                </div>
              )}
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">Status</span>
                <select
                  className={inputCls}
                  value={edicao.status}
                  onChange={(e) => setEdicao({ ...edicao, status: e.target.value })}
                >
                  {Object.entries(STATUS_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">
                  Próxima ação
                </span>
                <input
                  className={inputCls}
                  placeholder="O que precisa acontecer agora"
                  value={edicao.proxima_acao}
                  onChange={(e) => setEdicao({ ...edicao, proxima_acao: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">
                  Prazo da pendência (até 24h)
                </span>
                <input
                  type="datetime-local"
                  className={inputCls}
                  value={edicao.prazo_pendencia}
                  onChange={(e) => setEdicao({ ...edicao, prazo_pendencia: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={edicao.pendencia_critica}
                  onChange={(e) => setEdicao({ ...edicao, pendencia_critica: e.target.checked })}
                />
                Pendência crítica (soma 10 na prioridade)
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-600">
                    Prioridade manual (0 a 100)
                  </span>
                  <input
                    className={inputCls}
                    placeholder={`Calculada: ${prioridadeEfetiva(o)}`}
                    value={edicao.prioridade_override}
                    onChange={(e) => setEdicao({ ...edicao, prioridade_override: e.target.value })}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-600">
                    Motivo da prioridade manual
                  </span>
                  <input
                    className={inputCls}
                    placeholder="Obrigatório se definir prioridade"
                    value={edicao.prioridade_override_motivo}
                    onChange={(e) =>
                      setEdicao({ ...edicao, prioridade_override_motivo: e.target.value })
                    }
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">
                  Motivo da alteração
                </span>
                <input
                  className={inputCls}
                  placeholder="Por que esta alteração"
                  value={edicao.motivo}
                  onChange={(e) => setEdicao({ ...edicao, motivo: e.target.value })}
                />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => {
                    setEditando(false)
                    setErroEdicao('')
                    setConflito(null)
                  }}
                  className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-500 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  onClick={gravar}
                  disabled={salvandoEdicao}
                  className="rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#09465d] disabled:opacity-60"
                >
                  {salvandoEdicao ? 'Gravando...' : 'Gravar alteração'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 px-6 py-4">
          <h4 className="mb-2 text-sm font-bold">Histórico de alterações</h4>
          {carregandoHist && <p className="text-xs text-slate-400">Carregando...</p>}
          {!carregandoHist && historico.length === 0 && (
            <p className="text-xs text-slate-400">Nenhuma alteração registrada ainda.</p>
          )}
          {!carregandoHist && historico.length > 0 && (
            <ul className="max-h-56 space-y-2 overflow-y-auto">
              {historico.map((h) => (
                <li key={h.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <div className="font-semibold text-[#172033]">{h.campo}</div>
                  <div className="text-slate-600">
                    {h.valor_anterior || '—'} → {h.valor_novo || '—'}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    {h.autor}
                    {h.created ? ` · ${new Date(h.created).toLocaleString('pt-BR')}` : ''}
                    {h.motivo ? ` · ${h.motivo}` : ''}
                  </div>
                </li>
              ))}
            </ul>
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

      {verTriagem && (
        <TriagemOportunidade
          oportunidadeId={o.id}
          numero={o.numero_oportunidade || 'sem número'}
          onFechar={() => setVerTriagem(false)}
        />
      )}
    </div>
  )
}
