export interface TimelineSceneInput {
  id: string
  order: number
  durationSec: number | null
  chapterId?: string | null
  chapterTitle?: string | null
  narration?: string
}

export interface TimelineEntry {
  id: string
  order: number
  /** measured narration length */
  audioSec: number
  /** narration + trailing pause; how long the slide is on screen */
  visualSec: number
  startSec: number
  endSec: number
  chapterId?: string | null
  chapterTitle?: string | null
}

export interface Timeline {
  entries: TimelineEntry[]
  totalSec: number
  chapters: Array<{ id: string | null; title: string; start: number }>
}

/**
 * The timeline is derived purely from measured audio durations — the single
 * source of truth for the render. Nothing here estimates.
 *
 * `fps` quantises every scene to a whole number of frames so that clips
 * concatenate without A/V drift accumulating over a long lesson.
 */
export function buildTimeline(scenes: TimelineSceneInput[], gapSec: number, fps?: number): Timeline {
  const ordered = [...scenes].sort((a, b) => a.order - b.order)
  const entries: TimelineEntry[] = []
  const chapters: Timeline['chapters'] = []
  const framed = Boolean(fps && fps > 0)
  const quantize = (sec: number) => (framed ? Math.round(sec * fps!) / fps! : sec)
  // With fps set, values are already exact frame multiples - rounding them to
  // milliseconds would reintroduce the drift the quantisation just removed.
  const round = framed ? (n: number) => n : round3
  let cursor = 0

  for (const scene of ordered) {
    const audioSec = Math.max(0, Number(scene.durationSec ?? 0))
    // A scene with no audio still needs to be on screen long enough to read.
    const visualSec = audioSec > 0 ? quantize(audioSec + gapSec) : 0
    const startSec = round(cursor)
    const endSec = round(cursor + visualSec)

    if (scene.chapterTitle) {
      const last = chapters[chapters.length - 1]
      if (!last || last.title !== scene.chapterTitle) {
        chapters.push({ id: scene.chapterId ?? null, title: scene.chapterTitle, start: startSec })
      }
    }

    entries.push({
      id: scene.id,
      order: scene.order,
      audioSec: round(audioSec),
      visualSec: round(visualSec),
      startSec,
      endSec,
      chapterId: scene.chapterId ?? null,
      chapterTitle: scene.chapterTitle ?? null,
    })
    cursor += visualSec
  }

  return { entries, totalSec: round(cursor), chapters }
}

function round3(n: number): number {
  return Math.round(n * 1e6) / 1e6
}

export function timelineComplete(timeline: Timeline): boolean {
  return timeline.entries.length > 0 && timeline.entries.every((e) => e.audioSec > 0)
}
