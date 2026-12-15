import type { Aspect, Branding, StylePreset } from './theme'

export interface SlideSceneData {
  left?: { label: string; title?: string; items: string[] }
  right?: { label: string; title?: string; items: string[] }
  steps?: Array<{ label: string; detail?: string }>
  stats?: Array<{ value: string; label: string; detail?: string }>
  timeline?: Array<{ marker: string; title: string; detail?: string }>
  chart?: { kind: 'bar' | 'line' | 'donut' | 'progress'; unit?: string; series: Array<{ label: string; value: number }> }
  term?: string
  definition?: string
  quote?: string
  attribution?: string
  question?: string
  prompt?: string
  checklist?: string[]
  sectionNumber?: string
  /** cover eyebrow: discipline / category, never the audience text */
  kicker?: string
  /** cover part marker, e.g. "PARTE 1" */
  part?: string
  /** cover line-art motif; inferred from the text when absent */
  motif?: string
  presenter?: string
  imageAssetId?: string | null
  imageUrl?: string | null
  imageCaption?: string | null
  note?: string
}

export interface SlideScene {
  id: string
  order: number
  type: string
  title: string | null
  subtitle: string | null
  bullets: string[]
  highlight: string | null
  data: SlideSceneData
  chapterTitle?: string | null
}

export interface SlideContext {
  aspect: Aspect
  stylePreset: StylePreset
  branding: Branding
  lessonTitle: string
  totalScenes: number
  chapterTitles: string[]
}

export interface SlidePayload {
  scene: SlideScene
  context: SlideContext
}
