import fsp from 'node:fs/promises'
import path from 'node:path'
import { formatTimecode } from '../lib/ffmpeg.js'
import type { TimelineEntry } from './timeline.js'

export interface Cue {
  index: number
  start: number
  end: number
  lines: string[]
}

const MAX_CHARS_PER_LINE = 42
const MAX_LINES = 2
const MAX_CUE_SECONDS = 6
const MIN_CUE_SECONDS = 0.9

/**
 * Split one scene's narration into readable cues and distribute the measured
 * scene duration across them proportionally to character count.
 *
 * This is scene-level timing. The shape (cue list with independent start/end)
 * is exactly what a future word-level pass would emit, so upgrading to
 * whisper-style alignment later means replacing this function only.
 */
export function cuesForScene(narration: string, entry: TimelineEntry, startIndex: number): Cue[] {
  const text = narration.replace(/\s+/g, ' ').trim()
  if (!text || entry.audioSec <= 0) return []

  const chunks = chunkNarration(text)
  if (!chunks.length) return []

  const totalChars = chunks.reduce((n, c) => n + c.length, 0) || 1
  const cues: Cue[] = []
  // Cues cover the spoken part only; the trailing pause stays uncaptioned.
  let cursor = entry.startSec
  const spoken = entry.audioSec

  chunks.forEach((chunk, i) => {
    const share = (chunk.length / totalChars) * spoken
    const isLast = i === chunks.length - 1
    let end = isLast ? entry.startSec + spoken : cursor + share
    if (end - cursor > MAX_CUE_SECONDS && !isLast) end = cursor + MAX_CUE_SECONDS
    if (end - cursor < MIN_CUE_SECONDS) end = Math.min(cursor + MIN_CUE_SECONDS, entry.startSec + spoken)
    cues.push({
      index: startIndex + i,
      start: round(cursor),
      end: round(Math.max(end, cursor + 0.4)),
      lines: wrapLines(chunk),
    })
    cursor = end
  })

  return cues
}

/** Break at sentence boundaries first, then at clause boundaries, then by width. */
export function chunkNarration(text: string): string[] {
  const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean)
  const limit = MAX_CHARS_PER_LINE * MAX_LINES
  const out: string[] = []

  for (const sentence of sentences) {
    if (sentence.length <= limit) {
      out.push(sentence)
      continue
    }
    const parts = sentence.split(/(?<=[,;:])\s+/)
    let buffer = ''
    for (const part of parts) {
      const candidate = buffer ? `${buffer} ${part}` : part
      if (candidate.length <= limit) {
        buffer = candidate
      } else {
        if (buffer) out.push(buffer)
        if (part.length <= limit) {
          buffer = part
        } else {
          for (const piece of hardWrap(part, limit)) out.push(piece)
          buffer = ''
        }
      }
    }
    if (buffer) out.push(buffer)
  }

  return out.map((s) => s.trim()).filter(Boolean)
}

function hardWrap(text: string, limit: number): string[] {
  const words = text.split(/\s+/)
  const out: string[] = []
  let line = ''
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w
    if (candidate.length > limit && line) {
      out.push(line)
      line = w
    } else {
      line = candidate
    }
  }
  if (line) out.push(line)
  return out
}

function wrapLines(text: string): string[] {
  if (text.length <= MAX_CHARS_PER_LINE) return [text]
  const words = text.split(' ')

  // Balance the two lines instead of filling the first one greedily: a
  // 40/8 split reads much worse on screen than 24/24.
  let best: string[] | null = null
  let bestScore = Infinity
  for (let split = 1; split < words.length; split++) {
    const first = words.slice(0, split).join(' ')
    const second = words.slice(split).join(' ')
    if (first.length > MAX_CHARS_PER_LINE || second.length > MAX_CHARS_PER_LINE) continue
    const score = Math.abs(first.length - second.length)
    if (score < bestScore) {
      bestScore = score
      best = [first, second]
    }
  }
  if (best) return best

  // Too long for two balanced lines: fall back to greedy fill, then merge the
  // overflow into the last allowed line rather than dropping words.
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w
    if (candidate.length > MAX_CHARS_PER_LINE && line) {
      lines.push(line)
      line = w
    } else {
      line = candidate
    }
  }
  if (line) lines.push(line)
  if (lines.length <= MAX_LINES) return lines
  const kept = lines.slice(0, MAX_LINES - 1)
  kept.push(lines.slice(MAX_LINES - 1).join(' '))
  return kept
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

export function buildCues(
  scenes: Array<{ narration: string; entry: TimelineEntry }>,
): Cue[] {
  const all: Cue[] = []
  for (const s of scenes) {
    const cues = cuesForScene(s.narration, s.entry, all.length + 1)
    all.push(...cues)
  }
  return all.map((c, i) => ({ ...c, index: i + 1 }))
}

export function toSrt(cues: Cue[]): string {
  return (
    cues
      .map(
        (c) =>
          `${c.index}\n${formatTimecode(c.start, true)} --> ${formatTimecode(c.end, true)}\n${c.lines.join('\n')}`,
      )
      .join('\n\n') + '\n'
  )
}

export function toVtt(cues: Cue[]): string {
  return (
    'WEBVTT\n\n' +
    cues
      .map((c) => `${c.index}\n${formatTimecode(c.start)} --> ${formatTimecode(c.end)}\n${c.lines.join('\n')}`)
      .join('\n\n') +
    '\n'
  )
}

export async function writeCaptions(cues: Cue[], srtPath: string, vttPath: string) {
  await fsp.mkdir(path.dirname(srtPath), { recursive: true })
  await fsp.writeFile(srtPath, toSrt(cues), 'utf8')
  await fsp.writeFile(vttPath, toVtt(cues), 'utf8')
}
