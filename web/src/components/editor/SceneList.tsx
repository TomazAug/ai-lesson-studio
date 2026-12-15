import { useState } from 'react'
import { AlertCircle, AudioLines, GripVertical, Image as ImageIcon } from 'lucide-react'
import type { SceneDTO } from '@/lib/api'
import { cn, formatSeconds } from '@/components/ui'

const TYPE_LABEL: Record<string, string> = {
  opening: 'Abertura',
  section: 'Capítulo',
  concept: 'Conceito',
  definition: 'Definição',
  example: 'Exemplo',
  comparison: 'Comparação',
  process: 'Processo',
  timeline: 'Linha do tempo',
  numbers: 'Números',
  list: 'Lista',
  quote: 'Citação',
  diagram: 'Diagrama',
  image: 'Imagem',
  question: 'Reflexão',
  recap: 'Recapitulação',
  closing: 'Encerramento',
}

export function sceneTypeLabel(type: string): string {
  return TYPE_LABEL[type] ?? type
}

export function SceneList({
  scenes,
  selectedId,
  onSelect,
  onReorder,
  disabled,
}: {
  scenes: SceneDTO[]
  selectedId: string | null
  onSelect: (id: string) => void
  onReorder: (order: string[]) => void
  disabled?: boolean
}) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) return reset()
    const ids = scenes.map((s) => s.id)
    const from = ids.indexOf(dragId)
    const to = ids.indexOf(targetId)
    ids.splice(to, 0, ...ids.splice(from, 1))
    onReorder(ids)
    reset()
  }
  const reset = () => {
    setDragId(null)
    setOverId(null)
  }

  let lastChapter: string | null = null

  return (
    <ul className="space-y-1" role="listbox" aria-label="Cenas da aula">
      {scenes.map((scene) => {
        const showChapter = scene.chapterTitle && scene.chapterTitle !== lastChapter
        if (scene.chapterTitle) lastChapter = scene.chapterTitle
        const selected = scene.id === selectedId

        return (
          <li key={scene.id}>
            {showChapter ? (
              <div className="px-2 pb-1 pt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted/70">
                {scene.chapterTitle}
              </div>
            ) : null}
            <div
              role="option"
              aria-selected={selected}
              tabIndex={0}
              draggable={!disabled}
              onDragStart={() => setDragId(scene.id)}
              onDragOver={(e) => {
                e.preventDefault()
                setOverId(scene.id)
              }}
              onDragEnd={reset}
              onDrop={(e) => {
                e.preventDefault()
                handleDrop(scene.id)
              }}
              onClick={() => onSelect(scene.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect(scene.id)
                }
              }}
              className={cn(
                'group flex cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 transition-all',
                selected ? 'border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/10' : 'border-transparent hover:bg-paper-alt',
                overId === scene.id && dragId && dragId !== scene.id && 'border-t-2 border-t-brand-500',
                dragId === scene.id && 'opacity-40',
              )}
            >
              <GripVertical
                size={13}
                className={cn('shrink-0 text-ink-muted/30', !disabled && 'cursor-grab group-hover:text-ink-muted/70')}
              />
              <span className="w-6 shrink-0 text-right font-mono text-[11.5px] tabular-nums text-ink-muted">
                {String(scene.order + 1).padStart(2, '0')}
              </span>

              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold leading-tight">
                  {scene.title || sceneTypeLabel(scene.type)}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                  <span className="truncate">{sceneTypeLabel(scene.type)}</span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {scene.status === 'error' ? (
                  <AlertCircle size={13} className="text-red-500" />
                ) : (
                  <>
                    <AudioLines
                      size={12}
                      className={scene.audioReady ? 'text-emerald-500' : 'text-ink-muted/25'}
                      aria-label={scene.audioReady ? 'Áudio pronto' : 'Sem áudio'}
                    />
                    <ImageIcon
                      size={12}
                      className={scene.slideReady ? 'text-emerald-500' : 'text-ink-muted/25'}
                      aria-label={scene.slideReady ? 'Slide pronto' : 'Sem slide'}
                    />
                  </>
                )}
                <span className="w-9 text-right font-mono text-[11px] tabular-nums text-ink-muted">
                  {scene.durationSec ? `${Math.round(scene.durationSec)}s` : '—'}
                </span>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function SceneListSummary({ scenes }: { scenes: SceneDTO[] }) {
  const total = scenes.reduce((n, s) => n + (s.visualDurationSec ?? s.durationSec ?? 0), 0)
  const ready = scenes.filter((s) => s.audioReady && s.slideReady).length
  return (
    <div className="flex items-center justify-between px-2 text-[11.5px] text-ink-muted">
      <span>
        {ready}/{scenes.length} prontas
      </span>
      <span className="tabular-nums">{formatSeconds(total)}</span>
    </div>
  )
}
