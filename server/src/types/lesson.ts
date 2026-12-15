export const SCENE_TYPES = [
  'opening',
  'section',
  'concept',
  'definition',
  'example',
  'comparison',
  'process',
  'timeline',
  'numbers',
  'list',
  'quote',
  'diagram',
  'image',
  'question',
  'recap',
  'closing',
] as const
export type SceneType = (typeof SCENE_TYPES)[number]

export const CONTENT_TYPES = ['aula', 'tutorial', 'treinamento', 'explicacao', 'apresentacao', 'resumo'] as const
export type ContentType = (typeof CONTENT_TYPES)[number]

export const STYLE_PRESETS = ['educacional', 'minimalista', 'moderno', 'corporativo', 'dark', 'personalizado'] as const
export type StylePreset = (typeof STYLE_PRESETS)[number]

export const ASPECTS = ['16:9', '9:16'] as const
export type Aspect = (typeof ASPECTS)[number]

export const SPEECH_RATES = ['lenta', 'natural', 'rapida'] as const
export type SpeechRate = (typeof SPEECH_RATES)[number]

export const NARRATION_STYLES = ['natural', 'didatico', 'energico', 'calmo'] as const
export type NarrationStyle = (typeof NARRATION_STYLES)[number]

export const CAPTION_MODES = ['none', 'discreta', 'dinamica'] as const
export type CaptionMode = (typeof CAPTION_MODES)[number]

export const PROJECT_STATUSES = ['draft', 'planning', 'generating', 'ready', 'error'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const JOB_STAGES = [
  'queued',
  'planning',
  'generating_audio',
  'generating_slides',
  'creating_captions',
  'rendering',
  'complete',
  'error',
  'cancelled',
] as const
export type JobStage = (typeof JOB_STAGES)[number]

/** Human labels used by the progress UI (matches the 10 states in the brief). */
export const STAGE_LABELS: Record<JobStage, string> = {
  queued: 'Na fila',
  planning: 'Analisando roteiro e estruturando a aula',
  generating_audio: 'Gerando narracao',
  generating_slides: 'Renderizando slides',
  creating_captions: 'Gerando legendas',
  rendering: 'Renderizando video',
  complete: 'Finalizado',
  error: 'Erro',
  cancelled: 'Cancelado',
}

export interface ComparisonSide {
  label: string
  title?: string
  items: string[]
}

export interface ProcessStep {
  label: string
  detail?: string
}

export interface StatItem {
  value: string
  label: string
  detail?: string
}

export interface TimelineItem {
  marker: string
  title: string
  detail?: string
}

export interface ChartSpec {
  kind: 'bar' | 'line' | 'donut' | 'progress'
  unit?: string
  series: Array<{ label: string; value: number }>
}

/** Layout-specific payload. The planner picks the layout; the app owns the design. */
export interface SceneData {
  left?: ComparisonSide
  right?: ComparisonSide
  steps?: ProcessStep[]
  stats?: StatItem[]
  timeline?: TimelineItem[]
  chart?: ChartSpec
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

export interface LessonSceneDTO {
  id: string
  projectId: string
  order: number
  chapterId: string | null
  chapterTitle?: string | null
  type: SceneType
  narration: string
  title: string | null
  subtitle: string | null
  bullets: string[]
  highlight: string | null
  data: SceneData
  visualDescription: string | null
  imageSearchQuery: string | null
  durationSec: number | null
  /** narration + gap; the slide stays on screen for this long */
  visualDurationSec: number | null
  startSec: number | null
  audioUrl: string | null
  slideUrl: string | null
  audioReady: boolean
  slideReady: boolean
  status: 'pending' | 'audio_ready' | 'ready' | 'error'
  error: string | null
  locked: boolean
}

export interface LessonChapterDTO {
  id: string
  title: string
  order: number
  startSec: number | null
}

export interface Branding {
  logoAssetId?: string | null
  logoUrl?: string | null
  primary?: string
  secondary?: string
  fontFamily?: string
  displayFontFamily?: string
  name?: string
  footer?: string
  showLogo?: boolean
}

export interface ProgressState {
  stage: JobStage
  label: string
  percent: number
  audio: { done: number; total: number }
  slides: { done: number; total: number }
  message?: string
  updatedAt: string
}

/** What the LessonPlanner is asked to produce. */
export interface PlanInput {
  title: string
  script: string
  audience: string | null
  contentType: ContentType
  stylePreset: StylePreset
  aspect: Aspect
  language: string
}

export interface PlannedScene {
  type: SceneType
  narration: string
  chapter?: string
  title?: string
  subtitle?: string
  bullets?: string[]
  highlight?: string
  visualDescription?: string
  imageSearchQuery?: string
  data?: SceneData
}

export interface LessonPlan {
  title: string
  objectives: string[]
  chapters: Array<{ title: string }>
  scenes: PlannedScene[]
  /** future: quizzes generated from the same plan pass */
  quiz?: Array<{ question: string; options: string[]; answerIndex: number; explanation?: string }>
  plannedBy: string
  warnings?: string[]
}
