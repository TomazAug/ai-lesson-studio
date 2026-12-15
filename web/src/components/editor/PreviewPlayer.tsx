import { useCallback, useEffect, useRef, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import type { LessonDTO, SceneDTO } from '@/lib/api'
import { formatSeconds } from '@/components/ui'
import { SlidePreview } from '@/slides/Slide'
import type { SlidePayload } from '@/slides/types'

export function payloadFor(lesson: LessonDTO, scene: SceneDTO): SlidePayload {
  return {
    scene: {
      id: scene.id,
      order: scene.order,
      type: scene.type,
      title: scene.title,
      subtitle: scene.subtitle,
      bullets: scene.bullets,
      highlight: scene.highlight,
      data: scene.data,
      chapterTitle: scene.chapterTitle ?? null,
    },
    context: {
      aspect: lesson.aspect,
      stylePreset: lesson.stylePreset as never,
      branding: lesson.branding,
      lessonTitle: lesson.title,
      totalScenes: lesson.scenes.length,
      chapterTitles: lesson.chapters.map((c) => c.title),
    },
  }
}

/**
 * Lightweight review player: plays each scene's narration and swaps the live
 * slide component. Lets the user review the whole lesson before the (much
 * heavier) final render, and works even before a video exists.
 */
export function PreviewPlayer({
  lesson,
  activeSceneId,
  onSceneChange,
  onTime,
  width,
}: {
  lesson: LessonDTO
  activeSceneId: string | null
  onSceneChange: (id: string) => void
  onTime?: (sec: number | null) => void
  width: number
}) {
  const playable = lesson.scenes.filter((s) => s.audioUrl && s.durationSec)
  const [playing, setPlaying] = useState(false)
  const audioRef = useRef<HTMLAudioElement>(null)
  const scene = lesson.scenes.find((s) => s.id === activeSceneId) ?? lesson.scenes[0]
  const index = playable.findIndex((s) => s.id === scene?.id)

  const stop = useCallback(() => {
    setPlaying(false)
    audioRef.current?.pause()
    onTime?.(null)
  }, [onTime])

  useEffect(() => stop, [stop])

  // Report the absolute playhead so the timeline can track it.
  useEffect(() => {
    if (!playing) return
    const el = audioRef.current
    if (!el) return
    const tick = () => {
      const before = lesson.scenes
        .filter((s) => s.order < (scene?.order ?? 0))
        .reduce((n, s) => n + (s.visualDurationSec ?? s.durationSec ?? 0), 0)
      onTime?.(before + el.currentTime)
    }
    const id = setInterval(tick, 120)
    return () => clearInterval(id)
  }, [playing, scene?.order, lesson.scenes, onTime])

  const play = async () => {
    if (!scene?.audioUrl) return
    setPlaying(true)
    try {
      await audioRef.current?.play()
    } catch {
      setPlaying(false)
    }
  }

  const goTo = (delta: number) => {
    const list = playable.length ? playable : lesson.scenes
    const currentIndex = list.findIndex((s) => s.id === scene?.id)
    const next = list[currentIndex + delta]
    if (next) onSceneChange(next.id)
  }

  const onEnded = () => {
    const next = playable[index + 1]
    if (next) {
      onSceneChange(next.id)
      // let the effect below start the next clip once the src swaps
      setTimeout(() => void audioRef.current?.play().catch(() => setPlaying(false)), 60)
    } else {
      stop()
    }
  }

  useEffect(() => {
    if (playing && audioRef.current) void audioRef.current.play().catch(() => setPlaying(false))
  }, [scene?.id])

  if (!scene) return null

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="rounded-2xl border border-line bg-paper-card p-2 shadow-card">
        <SlidePreview payload={payloadFor(lesson, scene)} width={width} />
      </div>

      <div className="flex w-full items-center justify-center gap-2">
        <button className="btn-ghost btn-sm" onClick={() => goTo(-1)} aria-label="Cena anterior">
          <SkipBack size={15} />
        </button>
        <button
          className="btn-primary btn-sm px-4"
          onClick={() => (playing ? stop() : void play())}
          disabled={!scene.audioUrl}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
          {playing ? 'Pausar' : 'Reproduzir'}
        </button>
        <button className="btn-ghost btn-sm" onClick={() => goTo(1)} aria-label="Próxima cena">
          <SkipForward size={15} />
        </button>
        <span className="ml-2 font-mono text-[12px] tabular-nums text-ink-muted">
          {scene.durationSec ? formatSeconds(scene.durationSec) : '—'}
        </span>
      </div>

      {scene.audioUrl ? (
        <audio
          ref={audioRef}
          src={scene.audioUrl}
          onEnded={onEnded}
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
          className="hidden"
        />
      ) : null}
    </div>
  )
}
