import { useMemo } from 'react'
import type { SceneDTO } from '@/lib/api'
import { cn, formatSeconds } from '@/components/ui'

const PALETTE = ['bg-brand-500', 'bg-brand-400', 'bg-emerald-500', 'bg-amber-500', 'bg-violet-500', 'bg-sky-500']

export function Timeline({
  scenes,
  selectedId,
  onSelect,
  playhead,
}: {
  scenes: SceneDTO[]
  selectedId: string | null
  onSelect: (id: string) => void
  playhead?: number | null
}) {
  const { total, blocks } = useMemo(() => {
    let cursor = 0
    const blocks = scenes.map((scene) => {
      const duration = scene.visualDurationSec ?? scene.durationSec ?? 0
      const start = cursor
      cursor += duration
      return { scene, start, duration }
    })
    return { total: cursor, blocks }
  }, [scenes])

  if (!scenes.length) return null

  const chapterColor = new Map<string, string>()
  let colorIndex = 0
  for (const scene of scenes) {
    const key = scene.chapterTitle ?? 'sem-capitulo'
    if (!chapterColor.has(key)) chapterColor.set(key, PALETTE[colorIndex++ % PALETTE.length])
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between px-1 text-[11.5px] text-ink-muted">
        <span className="font-semibold uppercase tracking-[0.12em]">Timeline</span>
        <span className="tabular-nums">
          {total > 0 ? formatSeconds(total) : 'aguardando narração'}
          {total > 0 ? ` · ${scenes.length} cenas` : ''}
        </span>
      </div>

      <div className="relative h-11 w-full overflow-hidden rounded-xl border border-line bg-paper-alt">
        {total > 0 ? (
          <div className="flex h-full w-full">
            {blocks.map(({ scene, duration, start }) => {
              const width = (duration / total) * 100
              if (width <= 0) return null
              const selected = scene.id === selectedId
              return (
                <button
                  key={scene.id}
                  onClick={() => onSelect(scene.id)}
                  title={`${String(scene.order + 1).padStart(2, '0')} · ${scene.title ?? ''} · ${formatSeconds(start)} → ${formatSeconds(start + duration)}`}
                  style={{ width: `${width}%` }}
                  className={cn(
                    'group relative h-full min-w-[3px] border-r border-white/45 transition-opacity last:border-r-0',
                    chapterColor.get(scene.chapterTitle ?? 'sem-capitulo'),
                    selected ? 'opacity-100 ring-2 ring-inset ring-ink' : 'opacity-70 hover:opacity-95',
                  )}
                >
                  {width > 5 ? (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center truncate px-1.5 text-[10.5px] font-bold text-white/95">
                      {String(scene.order + 1).padStart(2, '0')}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-[12px] text-ink-muted">
            A timeline aparece quando a narração das cenas for medida.
          </div>
        )}

        {playhead !== null && playhead !== undefined && total > 0 ? (
          <div
            className="pointer-events-none absolute top-0 h-full w-0.5 bg-ink shadow-[0_0_0_1px_rgba(255,255,255,0.6)]"
            style={{ left: `${Math.min(100, (playhead / total) * 100)}%` }}
          />
        ) : null}
      </div>

      {total > 0 ? (
        <div className="flex justify-between px-1 font-mono text-[10.5px] tabular-nums text-ink-muted/70">
          <span>00:00</span>
          <span>{formatSeconds(total / 2)}</span>
          <span>{formatSeconds(total)}</span>
        </div>
      ) : null}
    </div>
  )
}
