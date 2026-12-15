import { useEffect, useState } from 'react'
import { Brain, Chrome, Film, KeyRound, RefreshCw } from 'lucide-react'
import { api, type StatusDTO } from '@/lib/api'
import { Spinner, StatusDot } from '@/components/ui'

export function SettingsPage() {
  const [status, setStatus] = useState<StatusDTO | null>(null)
  const [credit, setCredit] = useState<number | null | undefined>(undefined)
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const s = await api.status()
      setStatus(s)
      if (s.fish.configured) {
        fetch('/api/fish/credit')
          .then((r) => r.json())
          .then((r) => setCredit(r.credit))
          .catch(() => setCredit(null))
      }
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { void load() }, [])

  if (!status) {
    return (
      <div className="mx-auto flex max-w-[900px] items-center gap-2 px-5 py-20 text-ink-muted">
        <Spinner /> Carregando diagnóstico…
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[900px] px-5 pb-24 pt-10">
      <header className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Configurações</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-muted">
            Tudo é definido por variáveis de ambiente no arquivo <code className="font-mono">.env</code> da raiz.
            Nenhuma chave é exibida por completo nem enviada ao navegador.
          </p>
        </div>
        <button className="btn-outline btn-sm" onClick={load} disabled={loading}>
          {loading ? <Spinner size={14} /> : <RefreshCw size={14} />} Atualizar
        </button>
      </header>

      <div className="space-y-4">
        <Card
          icon={<KeyRound size={17} />}
          title="Fish Audio"
          state={status.fish.configured ? 'ok' : 'warn'}
          stateLabel={status.fish.configured ? 'Configurado' : 'Chave ausente'}
        >
          <Rows
            rows={[
              ['API configurada', status.fish.configured ? `Sim (${status.fish.keyPreview})` : 'Não'],
              ['Modelo', `${status.fish.model} ${status.fish.isFreeModel ? '· gratuito' : '· PAGO'}`],
              ['Modelos gratuitos', status.fish.freeModels.join(', ')],
              ['Permitir modelo pago', status.fish.allowPaidModel ? 'Sim' : 'Não'],
              ['Crédito', credit === undefined ? '—' : credit === null ? 'indisponível' : String(credit)],
            ]}
          />
          {!status.fish.configured ? (
            <Callout>
              Obtenha a chave em{' '}
              <a href="https://fish.audio/go-api/" target="_blank" rel="noreferrer" className="underline">
                fish.audio/go-api
              </a>{' '}
              e adicione <code className="font-mono">FISH_API_KEY=...</code> ao arquivo{' '}
              <code className="font-mono">.env</code> na raiz do projeto. Depois reinicie o servidor.
            </Callout>
          ) : null}
          {!status.fish.isFreeModel && !status.fish.allowPaidModel ? (
            <Callout tone="warn">
              O modelo selecionado não está na lista de gratuitos. A geração será bloqueada até que
              <code className="font-mono"> FISH_ALLOW_PAID_MODEL=true</code> seja definido — nada é cobrado sem essa
              aprovação explícita.
            </Callout>
          ) : null}
        </Card>

        <Card
          icon={<Brain size={17} />}
          title="Planejamento com IA"
          state={status.llm.configured ? 'ok' : 'warn'}
          stateLabel={status.llm.configured ? status.llm.provider : 'Modo heurístico'}
        >
          <Rows
            rows={[
              ['Provedor ativo', status.llm.configured ? `${status.llm.provider} (${status.llm.model})` : 'nenhum'],
              ['Modo', status.llm.mode],
              ['Disponíveis', status.llm.available.map((p) => p.name).join(', ') || 'nenhum'],
            ]}
          />
          {!status.llm.configured ? (
            <Callout>
              Sem LLM configurado o Studio continua funcionando: o roteiro é dividido por parágrafos, listas e
              palavras-chave. Para o planejamento inteligente defina uma destas chaves no{' '}
              <code className="font-mono">.env</code>: <code className="font-mono">GEMINI_API_KEY</code>,{' '}
              <code className="font-mono">ANTHROPIC_API_KEY</code> ou <code className="font-mono">OPENAI_API_KEY</code>.
            </Callout>
          ) : null}
        </Card>

        <Card
          icon={<Film size={17} />}
          title="FFmpeg"
          state={status.ready.ffmpeg ? 'ok' : 'error'}
          stateLabel={status.ready.ffmpeg ? 'Disponível' : 'Não encontrado'}
        >
          <Rows
            rows={[
              ['ffmpeg', status.ffmpeg.ffmpeg.path ?? 'não encontrado'],
              ['versão', status.ffmpeg.ffmpeg.version ?? '—'],
              ['ffprobe', status.ffmpeg.ffprobe.path ?? 'não encontrado'],
            ]}
          />
          {!status.ready.ffmpeg ? (
            <Callout tone="warn">
              Instale o FFmpeg ou defina <code className="font-mono">FFMPEG_PATH</code> e{' '}
              <code className="font-mono">FFPROBE_PATH</code>. Sem eles não é possível medir a duração dos áudios nem
              montar o vídeo.
            </Callout>
          ) : null}
        </Card>

        <Card
          icon={<Chrome size={17} />}
          title="Renderizador de slides"
          state={status.ready.renderer ? 'ok' : 'error'}
          stateLabel={status.ready.renderer ? 'Chromium pronto' : 'Chromium ausente'}
        >
          <Rows
            rows={[
              ['Executável', status.slides.executablePath ?? 'não encontrado'],
              ['Página de render', `${status.slides.origin}/render`],
            ]}
          />
          {!status.ready.renderer ? (
            <Callout tone="warn">
              Rode <code className="font-mono">npx playwright install chromium</code> na raiz do projeto.
            </Callout>
          ) : null}
        </Card>

        <Card icon={<Film size={17} />} title="Render" state="idle" stateLabel="Parâmetros">
          <Rows rows={Object.entries(status.render).map(([k, v]) => [k, String(v)])} />
        </Card>
      </div>
    </div>
  )
}

function Card({
  icon,
  title,
  state,
  stateLabel,
  children,
}: {
  icon: React.ReactNode
  title: string
  state: 'ok' | 'warn' | 'error' | 'idle'
  stateLabel: string
  children: React.ReactNode
}) {
  return (
    <section className="surface p-5">
      <header className="mb-4 flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-paper-alt text-ink-muted">{icon}</span>
        <h2 className="flex-1 font-display text-[16px] font-bold">{title}</h2>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-muted">
          <StatusDot status={state} /> {stateLabel}
        </span>
      </header>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function Rows({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-[180px_minmax(0,1fr)]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-muted">{label}</dt>
          <dd className="break-all font-mono text-[12.5px]">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Callout({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <div
      className={
        tone === 'warn'
          ? 'rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-[13px] leading-relaxed text-amber-900'
          : 'rounded-xl bg-paper-alt p-3.5 text-[13px] leading-relaxed text-ink-muted'
      }
    >
      {children}
    </div>
  )
}
