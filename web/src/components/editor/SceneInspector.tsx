import { useEffect, useState } from 'react'
import { AudioLines, Image as ImageIcon, Play, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import type { SceneDTO } from '@/lib/api'
import { cn, Spinner, useDebouncedCallback } from '@/components/ui'
import { sceneTypeLabel } from './SceneList'

const SCENE_TYPES = [
  'opening', 'section', 'concept', 'definition', 'example', 'comparison',
  'process', 'timeline', 'numbers', 'list', 'quote', 'diagram',
  'image', 'question', 'recap', 'closing',
]

export interface ScenePatch {
  type?: string
  narration?: string
  title?: string | null
  subtitle?: string | null
  bullets?: string[]
  highlight?: string | null
  data?: Record<string, unknown>
}

export function SceneInspector({
  scene,
  onPatch,
  onRegenerate,
  onDelete,
  saving,
  busy,
  staleAudio,
  staleSlide,
}: {
  scene: SceneDTO
  onPatch: (patch: ScenePatch, immediate?: boolean) => void
  onRegenerate: (opts: { audio: boolean; slide: boolean }) => void
  onDelete: () => void
  saving: boolean
  busy: boolean
  staleAudio: boolean
  staleSlide: boolean
}) {
  const [narration, setNarration] = useState(scene.narration)
  const [title, setTitle] = useState(scene.title ?? '')
  const [subtitle, setSubtitle] = useState(scene.subtitle ?? '')
  const [highlight, setHighlight] = useState(scene.highlight ?? '')
  const [bullets, setBullets] = useState<string[]>(scene.bullets)
  const [audioKey, setAudioKey] = useState(0)

  useEffect(() => {
    setNarration(scene.narration)
    setTitle(scene.title ?? '')
    setSubtitle(scene.subtitle ?? '')
    setHighlight(scene.highlight ?? '')
    setBullets(scene.bullets)
    setAudioKey((k) => k + 1)
  }, [scene.id])

  const push = useDebouncedCallback((patch: ScenePatch) => onPatch(patch), 700)

  const slideWords = [title, subtitle, highlight, ...bullets].join(' ').trim().split(/\s+/).filter(Boolean).length
  const narrationWords = narration.trim().split(/\s+/).filter(Boolean).length

  const data = (scene.data ?? {}) as Record<string, any>
  const updateData = (patch: Record<string, unknown>) => onPatch({ data: { ...data, ...patch } }, true)

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">
            Cena {String(scene.order + 1).padStart(2, '0')}
          </div>
          <div className="mt-0.5 truncate font-display text-[15px] font-bold">
            {scene.title || sceneTypeLabel(scene.type)}
          </div>
        </div>
        <span className="shrink-0 text-[11.5px] text-ink-muted">
          {saving ? <Spinner size={12} /> : 'Salvo'}
        </span>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {(staleAudio || staleSlide) && !busy ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12.5px] leading-relaxed text-amber-900">
            {staleAudio && staleSlide
              ? 'A narração e o slide mudaram.'
              : staleAudio
                ? 'A narração mudou — só o áudio desta cena precisa ser gerado de novo.'
                : 'O slide mudou — o áudio será reaproveitado.'}
            <button
              className="btn-primary btn-sm mt-2 w-full"
              onClick={() => onRegenerate({ audio: staleAudio, slide: staleSlide })}
            >
              <RefreshCw size={13} /> Regenerar apenas esta cena
            </button>
          </div>
        ) : null}

        <section>
          <label className="label">Layout</label>
          <select
            className="field"
            value={scene.type}
            onChange={(e) => onPatch({ type: e.target.value }, true)}
            disabled={busy}
          >
            {SCENE_TYPES.map((t) => (
              <option key={t} value={t}>
                {sceneTypeLabel(t)}
              </option>
            ))}
          </select>
        </section>

        <section>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label className="label mb-0">Narração</label>
            <span className="text-[11.5px] tabular-nums text-ink-muted">{narrationWords} palavras</span>
          </div>
          <textarea
            className="field min-h-[140px] resize-y text-[13.5px] leading-relaxed"
            value={narration}
            onChange={(e) => {
              setNarration(e.target.value)
              push.call({ narration: e.target.value })
            }}
            disabled={busy}
          />
          <div className="mt-2 flex items-center gap-2">
            {scene.audioUrl ? (
              <audio key={audioKey} src={`${scene.audioUrl}?v=${scene.durationSec ?? 0}`} controls className="h-8 flex-1" />
            ) : (
              <span className="flex items-center gap-1.5 text-[12px] text-ink-muted">
                <AudioLines size={13} /> Sem áudio gerado
              </span>
            )}
          </div>
          {scene.durationSec ? (
            <p className="mt-1.5 text-[11.5px] text-ink-muted">
              Duração real medida: <strong className="text-ink">{scene.durationSec.toFixed(2)}s</strong>
              {scene.startSec !== null ? ` · começa em ${scene.startSec.toFixed(2)}s` : ''}
            </p>
          ) : null}
        </section>

        <section className="hairline pt-4">
          <div className="mb-2 flex items-baseline justify-between">
            <h4 className="text-[12.5px] font-bold uppercase tracking-[0.1em] text-ink-muted">Texto do slide</h4>
            <span
              className={cn('text-[11.5px] tabular-nums', slideWords > 40 ? 'font-semibold text-amber-600' : 'text-ink-muted')}
            >
              {slideWords}/40 palavras
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="label">Título</label>
              <input
                className="field"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  push.call({ title: e.target.value || null })
                }}
                disabled={busy}
              />
            </div>
            <div>
              <label className="label">Subtítulo</label>
              <input
                className="field"
                value={subtitle}
                onChange={(e) => {
                  setSubtitle(e.target.value)
                  push.call({ subtitle: e.target.value || null })
                }}
                disabled={busy}
              />
            </div>
            <div>
              <label className="label">Destaque</label>
              <textarea
                className="field min-h-[64px] resize-y"
                value={highlight}
                onChange={(e) => {
                  setHighlight(e.target.value)
                  push.call({ highlight: e.target.value || null })
                }}
                disabled={busy}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="label mb-0">Itens</label>
                <button
                  className="btn-ghost btn-sm"
                  onClick={() => {
                    const next = [...bullets, '']
                    setBullets(next)
                  }}
                  disabled={busy || bullets.length >= 5}
                >
                  <Plus size={13} /> Adicionar
                </button>
              </div>
              <div className="space-y-1.5">
                {bullets.map((bullet, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <span className="w-5 shrink-0 text-right font-mono text-[11px] text-ink-muted">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <input
                      className="field flex-1 py-1.5 text-[13.5px]"
                      value={bullet}
                      onChange={(e) => {
                        const next = bullets.map((b, j) => (j === i ? e.target.value : b))
                        setBullets(next)
                        push.call({ bullets: next.filter((b) => b.trim()) })
                      }}
                      disabled={busy}
                    />
                    <button
                      className="btn-ghost btn-sm px-1.5"
                      onClick={() => {
                        const next = bullets.filter((_, j) => j !== i)
                        setBullets(next)
                        onPatch({ bullets: next.filter((b) => b.trim()) }, true)
                      }}
                      aria-label="Remover item"
                      disabled={busy}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
                {bullets.length === 0 ? (
                  <p className="text-[12px] text-ink-muted">Nenhum item. O ideal são 3 a 5 pontos curtos.</p>
                ) : null}
              </div>
            </div>

            <StructuredFields scene={scene} data={data} onChange={updateData} disabled={busy} />
          </div>
        </section>

        {scene.visualDescription ? (
          <section className="hairline pt-4">
            <h4 className="mb-1.5 text-[12.5px] font-bold uppercase tracking-[0.1em] text-ink-muted">
              Intenção visual
            </h4>
            <p className="text-[12.5px] leading-relaxed text-ink-muted">{scene.visualDescription}</p>
          </section>
        ) : null}

        {scene.error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12.5px] text-red-800">{scene.error}</div>
        ) : null}
      </div>

      <footer className="space-y-2 border-t border-line px-4 py-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            className="btn-outline btn-sm"
            onClick={() => onRegenerate({ audio: false, slide: true })}
            disabled={busy}
          >
            <ImageIcon size={13} /> Só o slide
          </button>
          <button
            className="btn-outline btn-sm"
            onClick={() => onRegenerate({ audio: true, slide: false })}
            disabled={busy}
          >
            <Play size={13} /> Só o áudio
          </button>
        </div>
        <button className="btn-primary btn-sm w-full" onClick={() => onRegenerate({ audio: true, slide: true })} disabled={busy}>
          <RefreshCw size={13} /> Regenerar cena
        </button>
        <button className="btn-danger btn-sm w-full" onClick={onDelete} disabled={busy}>
          <Trash2 size={13} /> Excluir cena
        </button>
      </footer>
    </div>
  )
}

/** Layout-specific fields. Only what the current layout actually renders. */
function StructuredFields({
  scene,
  data,
  onChange,
  disabled,
}: {
  scene: SceneDTO
  data: Record<string, any>
  onChange: (patch: Record<string, unknown>) => void
  disabled?: boolean
}) {
  if (scene.type === 'definition') {
    return (
      <>
        <div>
          <label className="label">Termo</label>
          <input className="field" defaultValue={data.term ?? ''} disabled={disabled}
            onBlur={(e) => onChange({ term: e.target.value })} />
        </div>
        <div>
          <label className="label">Definição</label>
          <textarea className="field min-h-[70px]" defaultValue={data.definition ?? ''} disabled={disabled}
            onBlur={(e) => onChange({ definition: e.target.value })} />
        </div>
      </>
    )
  }

  if (scene.type === 'process' || scene.type === 'diagram') {
    const steps: Array<{ label: string; detail?: string }> = data.steps ?? []
    return (
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="label mb-0">Etapas</label>
          <button
            className="btn-ghost btn-sm"
            disabled={disabled || steps.length >= 6}
            onClick={() => onChange({ steps: [...steps, { label: '' }] })}
          >
            <Plus size={13} /> Etapa
          </button>
        </div>
        <div className="space-y-1.5">
          {steps.map((step, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input
                className="field flex-1 py-1.5 text-[13.5px]"
                defaultValue={step.label}
                disabled={disabled}
                onBlur={(e) => onChange({ steps: steps.map((s, j) => (j === i ? { ...s, label: e.target.value } : s)) })}
              />
              <button
                className="btn-ghost btn-sm px-1.5"
                disabled={disabled}
                onClick={() => onChange({ steps: steps.filter((_, j) => j !== i) })}
                aria-label="Remover etapa"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (scene.type === 'comparison') {
    const side = (key: 'left' | 'right') => {
      const value = data[key] ?? { label: '', items: [] }
      return (
        <div className="rounded-xl border border-line p-3">
          <label className="label">{key === 'left' ? 'Lado esquerdo' : 'Lado direito'}</label>
          <input
            className="field mb-1.5 py-1.5 text-[13.5px]"
            placeholder="Rótulo"
            defaultValue={value.label ?? ''}
            disabled={disabled}
            onBlur={(e) => onChange({ [key]: { ...value, label: e.target.value } })}
          />
          <input
            className="field mb-1.5 py-1.5 text-[13.5px]"
            placeholder="Título"
            defaultValue={value.title ?? ''}
            disabled={disabled}
            onBlur={(e) => onChange({ [key]: { ...value, title: e.target.value } })}
          />
          <textarea
            className="field min-h-[64px] py-1.5 text-[13px]"
            placeholder="Um item por linha"
            defaultValue={(value.items ?? []).join('\n')}
            disabled={disabled}
            onBlur={(e) =>
              onChange({ [key]: { ...value, items: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) } })
            }
          />
        </div>
      )
    }
    return <div className="grid gap-2">{side('left')}{side('right')}</div>
  }

  if (scene.type === 'numbers') {
    const stats: Array<{ value: string; label: string }> = data.stats ?? []
    return (
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="label mb-0">Números</label>
          <button
            className="btn-ghost btn-sm"
            disabled={disabled || stats.length >= 4}
            onClick={() => onChange({ stats: [...stats, { value: '', label: '' }] })}
          >
            <Plus size={13} /> Número
          </button>
        </div>
        <div className="space-y-1.5">
          {stats.map((stat, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input
                className="field w-24 py-1.5 text-[13.5px] font-semibold"
                defaultValue={stat.value}
                placeholder="50.000"
                disabled={disabled}
                onBlur={(e) => onChange({ stats: stats.map((s, j) => (j === i ? { ...s, value: e.target.value } : s)) })}
              />
              <input
                className="field flex-1 py-1.5 text-[13.5px]"
                defaultValue={stat.label}
                placeholder="pessoas"
                disabled={disabled}
                onBlur={(e) => onChange({ stats: stats.map((s, j) => (j === i ? { ...s, label: e.target.value } : s)) })}
              />
              <button
                className="btn-ghost btn-sm px-1.5"
                disabled={disabled}
                onClick={() => onChange({ stats: stats.filter((_, j) => j !== i) })}
                aria-label="Remover número"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-[11.5px] text-ink-muted">Use apenas números que existem no roteiro.</p>
      </div>
    )
  }

  if (scene.type === 'question') {
    return (
      <div>
        <label className="label">Pergunta</label>
        <textarea className="field min-h-[70px]" defaultValue={data.question ?? ''} disabled={disabled}
          onBlur={(e) => onChange({ question: e.target.value })} />
      </div>
    )
  }

  if (scene.type === 'quote') {
    return (
      <>
        <div>
          <label className="label">Citação</label>
          <textarea className="field min-h-[70px]" defaultValue={data.quote ?? ''} disabled={disabled}
            onBlur={(e) => onChange({ quote: e.target.value })} />
        </div>
        <div>
          <label className="label">Autoria</label>
          <input className="field" defaultValue={data.attribution ?? ''} disabled={disabled}
            onBlur={(e) => onChange({ attribution: e.target.value })} />
        </div>
      </>
    )
  }

  if (scene.type === 'recap') {
    const checklist: string[] = data.checklist ?? []
    return (
      <div>
        <label className="label">Checklist</label>
        <textarea
          className="field min-h-[80px]"
          placeholder="Um item por linha"
          defaultValue={checklist.join('\n')}
          disabled={disabled}
          onBlur={(e) => onChange({ checklist: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })}
        />
      </div>
    )
  }

  if (scene.type === 'example') {
    return (
      <div>
        <label className="label">Cenário resumido</label>
        <textarea className="field min-h-[70px]" defaultValue={data.note ?? ''} disabled={disabled}
          onBlur={(e) => onChange({ note: e.target.value })} />
      </div>
    )
  }

  return null
}
