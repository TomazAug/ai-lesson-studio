import { AlertTriangle, Ban, RotateCcw } from 'lucide-react'
import type { LessonDTO, ProgressDTO } from '@/lib/api'
import { cn, Spinner } from '@/components/ui'

const STAGES = [
  { key: 'planning', label: 'Analisando roteiro' },
  { key: 'planning2', label: 'Estruturando a aula' },
  { key: 'generating_audio', label: 'Gerando narração' },
  { key: 'generating_slides', label: 'Renderizando slides' },
  { key: 'creating_captions', label: 'Gerando legendas' },
  { key: 'rendering', label: 'Renderizando vídeo' },
  { key: 'complete', label: 'Finalizado' },
]

const ORDER = ['queued', 'planning', 'generating_audio', 'generating_slides', 'creating_captions', 'rendering', 'complete']

export function ProgressPanel({
  progress,
  lesson,
  onCancel,
  onRetry,
  cancelling,
}: {
  progress: ProgressDTO | null
  lesson: LessonDTO
  onCancel: () => void
  onRetry: () => void
  cancelling: boolean
}) {
  const stage = progress?.stage ?? 'queued'
  const failed = stage === 'error' || lesson.status === 'error'
  const cancelled = stage === 'cancelled'
  const current = ORDER.indexOf(stage)

  if (failed) {
    return (
      <div className="surface border-red-200 bg-red-50/70 p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle size={19} className="mt-0.5 shrink-0 text-red-600" />
          <div className="flex-1">
            <h3 className="font-display text-[15px] font-bold text-red-900">Não foi possível concluir a geração</h3>
            <p className="mt-1 text-[13.5px] leading-relaxed text-red-800">
              {lesson.error ?? progress?.message ?? 'Erro desconhecido.'}
            </p>
            <p className="mt-2 text-[12.5px] text-red-700/80">
              As cenas que já foram geradas continuam salvas — a nova tentativa refaz apenas o que falta.
            </p>
            <button className="btn-primary btn-sm mt-3" onClick={onRetry}>
              <RotateCcw size={14} /> Tentar novamente
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (cancelled) {
    return (
      <div className="surface p-5">
        <h3 className="font-display text-[15px] font-bold">Geração cancelada</h3>
        <p className="mt-1 text-[13.5px] text-ink-muted">O que já foi gerado continua salvo.</p>
        <button className="btn-primary btn-sm mt-3" onClick={onRetry}>
          <RotateCcw size={14} /> Retomar geração
        </button>
      </div>
    )
  }

  const percent = Math.round(progress?.percent ?? 0)

  return (
    <div className="surface overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 p-5">
        <Spinner size={18} className="text-brand-500" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="truncate font-display text-[15px] font-bold">{progress?.label ?? 'Preparando…'}</h3>
            <span className="shrink-0 text-[13px] font-semibold tabular-nums text-ink-muted">{percent}%</span>
          </div>
          {progress?.message ? <p className="mt-0.5 truncate text-[13px] text-ink-muted">{progress.message}</p> : null}
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-paper-alt">
            <div
              className="h-full rounded-full bg-brand-500 transition-[width] duration-500 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
        <button className="btn-ghost btn-sm" onClick={onCancel} disabled={cancelling}>
          {cancelling ? <Spinner size={14} /> : <Ban size={14} />} Cancelar
        </button>
      </div>

      <div className="hairline grid gap-3 bg-paper-alt/40 p-5 sm:grid-cols-2">
        <StageList current={current} stage={stage} />
        <div className="space-y-3">
          <Meter label="Narração" done={progress?.audio.done ?? 0} total={progress?.audio.total ?? 0} />
          <Meter label="Slides" done={progress?.slides.done ?? 0} total={progress?.slides.total ?? 0} />
        </div>
      </div>
    </div>
  )
}

function StageList({ current, stage }: { current: number; stage: string }) {
  return (
    <ol className="space-y-1.5">
      {STAGES.filter((s) => s.key !== 'planning2').map((s) => {
        const index = ORDER.indexOf(s.key)
        const done = index < current
        const active = s.key === stage
        return (
          <li
            key={s.key}
            className={cn(
              'flex items-center gap-2.5 text-[13px]',
              active ? 'font-semibold text-ink' : done ? 'text-ink-muted' : 'text-ink-muted/50',
            )}
          >
            <span
              className={cn(
                'grid h-4 w-4 shrink-0 place-items-center rounded-full border text-[9px]',
                done ? 'border-emerald-500 bg-emerald-500 text-white' : active ? 'border-brand-500 bg-brand-500' : 'border-line',
              )}
            >
              {done ? '✓' : null}
            </span>
            {s.label}
          </li>
        )
      })}
    </ol>
  )
}

function Meter({ label, done, total }: { label: string; done: number; total: number }) {
  const pct = total > 0 ? (done / total) * 100 : 0
  const blocks = 14
  const filled = Math.round((pct / 100) * blocks)
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
        <span className="font-semibold text-ink-muted">{label}</span>
        <span className="tabular-nums text-ink-muted">
          {done}/{total || '—'}
        </span>
      </div>
      <div className="flex gap-[3px]" aria-hidden>
        {Array.from({ length: blocks }).map((_, i) => (
          <span
            key={i}
            className={cn('h-2 flex-1 rounded-[2px] transition-colors', i < filled ? 'bg-brand-500' : 'bg-line')}
          />
        ))}
      </div>
    </div>
  )
}
