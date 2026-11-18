import { useState } from 'react'
import { AlertCircle, CheckCircle2, Upload, X } from 'lucide-react'
import pb from '@/lib/pocketbase/client'

type LinhaPrevia = {
  linha: number
  classificacao: string
  numero_oportunidade?: string
  canal?: string | null
  canal_original?: string
  cliente?: string
  excecoes: { campo: string; motivo: string; valor_original?: string }[]
}

type ResultadoPrevia = {
  contagens: {
    linhas_lidas: number
    novas: number
    correspondentes: number
    duplicadas_na_planilha: number
    excecoes: number
  }
  recorte: { aba: string; abas_encontradas?: string[]; linha_cabecalho: number }
  arquivo: { nome: string; hash_conteudo: string }
  por_canal: Record<string, number>
  linhas: LinhaPrevia[]
  aviso: string
}

const ROTULO_CLASSIFICACAO: Record<string, string> = {
  nova: 'Nova',
  correspondente: 'Já existe no portal',
  duplicada_na_planilha: 'Duplicada na planilha',
  excecao: 'Precisa de correção',
}

const TOM: Record<string, string> = {
  nova: 'bg-emerald-50 text-emerald-700',
  correspondente: 'bg-blue-50 text-blue-700',
  duplicada_na_planilha: 'bg-amber-50 text-amber-700',
  excecao: 'bg-red-50 text-red-700',
}

export default function PreviaPlanilha({ onFechar }: { onFechar: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [aba, setAba] = useState('')
  const [abas, setAbas] = useState<string[]>([])
  const [resultado, setResultado] = useState<ResultadoPrevia | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  const enviar = async (abaEscolhida?: string) => {
    if (!arquivo) {
      setErro('Escolha o arquivo da planilha.')
      return
    }
    setErro('')
    setCarregando(true)
    try {
      const dados = new FormData()
      dados.append('arquivo', arquivo)
      const escolhida = abaEscolhida ?? aba
      if (escolhida) dados.append('aba', escolhida)

      const resposta = await fetch(
        `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/importacao/planilha/previa`,
        {
          method: 'POST',
          headers: { Authorization: pb.authStore.token },
          body: dados,
        },
      )
      const corpo = await resposta.json().catch(() => ({}))

      if (resposta.status === 401) {
        setErro('Sua sessão expirou. Entre novamente.')
        return
      }
      if (!resposta.ok) {
        const mensagem = String(corpo.message || corpo.mensagem || '')
        setErro(mensagem || 'Não foi possível ler a planilha.')
        const achado = mensagem.match(/Abas encontradas: (.+?)\.?$/)
        if (achado) setAbas(achado[1].split(',').map((s) => s.trim()))
        return
      }

      setResultado(corpo as ResultadoPrevia)
      if (corpo?.recorte?.abas_encontradas) setAbas(corpo.recorte.abas_encontradas)
    } catch {
      setErro('Não foi possível falar com o servidor agora.')
    } finally {
      setCarregando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 py-8">
      <div className="w-full max-w-4xl rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-bold">Prévia da planilha</h3>
            <p className="text-xs text-slate-500">
              Só mostra o que entraria. Nada é gravado nesta etapa.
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

          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
            <label className="flex cursor-pointer flex-col items-center gap-2 text-center">
              <Upload size={22} className="text-slate-400" />
              <span className="text-sm font-semibold text-slate-600">
                {arquivo ? arquivo.name : 'Escolher o arquivo da planilha'}
              </span>
              <span className="text-[11px] text-slate-400">.xlsx, .xls ou .csv</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  setArquivo(e.target.files?.[0] ?? null)
                  setResultado(null)
                  setAbas([])
                  setAba('')
                  setErro('')
                }}
              />
            </label>
          </div>

          {abas.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-semibold text-slate-600">Escolha a aba</div>
              <div className="flex flex-wrap gap-2">
                {abas.map((nome) => (
                  <button
                    key={nome}
                    onClick={() => {
                      setAba(nome)
                      enviar(nome)
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                      aba === nome
                        ? 'border-[#0c5672] bg-[#eaf3f7] text-[#0c5672]'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {nome}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!resultado && (
            <button
              onClick={() => enviar()}
              disabled={carregando || !arquivo}
              className="w-full rounded-lg bg-[#0c5672] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#09465d] disabled:opacity-60"
            >
              {carregando ? 'Lendo a planilha...' : 'Ver prévia'}
            </button>
          )}

          {resultado && (
            <>
              <div className="grid gap-3 sm:grid-cols-5">
                <Contador rotulo="Linhas lidas" valor={resultado.contagens.linhas_lidas} />
                <Contador rotulo="Novas" valor={resultado.contagens.novas} tom="verde" />
                <Contador
                  rotulo="Já existem"
                  valor={resultado.contagens.correspondentes}
                  tom="azul"
                />
                <Contador
                  rotulo="Duplicadas"
                  valor={resultado.contagens.duplicadas_na_planilha}
                  tom="ambar"
                />
                <Contador rotulo="Corrigir" valor={resultado.contagens.excecoes} tom="vermelho" />
              </div>

              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 size={14} />
                {resultado.aviso}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
                      <th className="px-3 py-2 font-bold">Linha</th>
                      <th className="px-3 py-2 font-bold">Situação</th>
                      <th className="px-3 py-2 font-bold">Oportunidade</th>
                      <th className="px-3 py-2 font-bold">Canal</th>
                      <th className="px-3 py-2 font-bold">O que precisa de atenção</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.linhas.map((l) => (
                      <tr key={l.linha} className="border-b border-slate-50">
                        <td className="px-3 py-2 text-slate-400">{l.linha}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              TOM[l.classificacao] ?? 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {ROTULO_CLASSIFICACAO[l.classificacao] ?? l.classificacao}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-medium text-[#172033]">
                          {l.numero_oportunidade || '—'}
                          <div className="text-[10px] font-normal text-slate-400">
                            {l.cliente || 'cliente não informado'}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {l.canal || `${l.canal_original} (não reconhecido)`}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {l.excecoes.length === 0 ? (
                            <span className="text-slate-300">—</span>
                          ) : (
                            <ul className="space-y-0.5">
                              {l.excecoes.map((e, i) => (
                                <li key={i} className="flex items-start gap-1 text-[11px]">
                                  <AlertCircle size={11} className="mt-0.5 shrink-0 text-red-500" />
                                  <span>
                                    <strong>{e.campo}:</strong> {e.motivo}
                                    {e.valor_original
                                      ? ` — valor na planilha: “${e.valor_original}”`
                                      : ''}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                Aba <strong>{resultado.recorte.aba}</strong> · identificação do conteúdo{' '}
                {resultado.arquivo.hash_conteudo.slice(0, 16)}…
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

function Contador({
  rotulo,
  valor,
  tom,
}: {
  rotulo: string
  valor: number
  tom?: 'verde' | 'azul' | 'ambar' | 'vermelho'
}) {
  const cores = {
    verde: 'text-emerald-700',
    azul: 'text-blue-700',
    ambar: 'text-amber-700',
    vermelho: 'text-red-700',
  }
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
        {rotulo}
      </div>
      <div className={`mt-1 text-xl font-bold ${tom ? cores[tom] : 'text-[#172033]'}`}>{valor}</div>
    </div>
  )
}
