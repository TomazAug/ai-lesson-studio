import { SCENE_TYPES, type PlannedScene, type SceneData, type SceneType, type ProcessStep, type StatItem, type TimelineItem } from '../../types/lesson.js'
import { countWords } from './segment.js'
import { leaksAudience } from './cover.js'

const MAX_TITLE_WORDS = 9
const MAX_SUBTITLE_WORDS = 14
const MAX_BULLET_WORDS = 8
const MAX_BULLETS = 5
const MAX_SLIDE_WORDS = 42

/** digits-only view of a token, so "50.000" and "50000" compare equal */
function digitsOf(token: string): string {
  return token.replace(/\D/g, '')
}

/**
 * Collect numeric tokens worth verifying. Single digits are skipped: scripts
 * routinely spell them out ("tres fatores") and the slide may legitimately
 * render "3", which is formatting rather than a claim.
 */
function significantNumbers(text: string): string[] {
  const out: string[] = []
  const re = /\d[\d.,]*\s?%?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const raw = m[0].trim()
    const digits = digitsOf(raw)
    if (digits.length >= 2) out.push(digits)
  }
  return out
}

function collectStrings(value: unknown, into: string[]) {
  if (typeof value === 'string') { into.push(value); return }
  if (Array.isArray(value)) { value.forEach((v) => collectStrings(v, into)); return }
  if (value && typeof value === 'object') {
    Object.values(value as Record<string, unknown>).forEach((v) => collectStrings(v, into))
  }
}

function trimWords(text: string, max: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= max) return text.trim()
  return words.slice(0, max).join(' ').replace(/[\s,;:.!-]+$/, '')
}

function cleanText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const t = value.replace(/\s+/g, ' ').trim()
  return t ? t : undefined
}

export interface GuardResult {
  scene: PlannedScene
  warnings: string[]
}

/**
 * Enforce the slide-text contract and strip any number the model introduced
 * that does not exist in the source script.
 */
export interface SanitizeOptions {
  /**
   * Planning context only. Any slide text that reuses it is dropped: the
   * audience note must never reach a rendered frame.
   */
  audience?: string | null
}

export function sanitizeScene(
  raw: PlannedScene,
  scriptDigits: Set<string>,
  options: SanitizeOptions = {},
): GuardResult {
  const warnings: string[] = []
  const type: SceneType = SCENE_TYPES.includes(raw.type) ? raw.type : 'concept'

  const audienceOk = (text: string | undefined): boolean => {
    if (!leaksAudience(text, options.audience)) return true
    warnings.push('texto que repetia o publico-alvo removido do slide')
    return false
  }

  const numbersOk = (text: string | undefined): boolean => {
    if (!text) return true
    const nums = significantNumbers(text)
    const invented = nums.filter((n) => !scriptDigits.has(n))
    if (invented.length) {
      warnings.push(`numero nao encontrado no roteiro removido: ${invented.join(', ')}`)
      return false
    }
    return true
  }

  let title = cleanText(raw.title)
  if (title && (!numbersOk(title) || !audienceOk(title))) title = undefined
  if (title) title = trimWords(title, MAX_TITLE_WORDS)

  let subtitle = cleanText(raw.subtitle)
  if (subtitle && (!numbersOk(subtitle) || !audienceOk(subtitle))) subtitle = undefined
  if (subtitle) subtitle = trimWords(subtitle, MAX_SUBTITLE_WORDS)

  let highlight = cleanText(raw.highlight)
  if (highlight && (!numbersOk(highlight) || !audienceOk(highlight))) highlight = undefined
  if (highlight) highlight = trimWords(highlight, 18)

  const bullets = (Array.isArray(raw.bullets) ? raw.bullets : [])
    .map((b) => cleanText(b))
    .filter((b): b is string => Boolean(b))
    .filter((b) => numbersOk(b) && audienceOk(b))
    .map((b) => trimWords(b.replace(/^[-•*\d.)\s]+/, ''), MAX_BULLET_WORDS))
    .filter(Boolean)
    .slice(0, MAX_BULLETS)

  const data = sanitizeData(raw.data ?? {}, (t) => numbersOk(t) && audienceOk(t))

  // Total on-slide word budget.
  const visible: string[] = [title ?? '', subtitle ?? '', highlight ?? '', ...bullets]
  collectStrings(data, visible)
  const totalWords = visible.reduce((n, t) => n + countWords(t), 0)
  if (totalWords > MAX_SLIDE_WORDS) {
    warnings.push(`slide com ${totalWords} palavras acima do limite; texto reduzido`)
    while (bullets.length > 3 && bullets.reduce((n, b) => n + countWords(b), 0) > 20) bullets.pop()
    if (subtitle && countWords(subtitle) > 8) subtitle = trimWords(subtitle, 8)
    if (highlight && countWords(highlight) > 12) highlight = trimWords(highlight, 12)
  }

  return {
    scene: {
      type,
      narration: raw.narration,
      chapter: cleanText(raw.chapter),
      title,
      subtitle,
      bullets: bullets.length ? bullets : undefined,
      highlight,
      visualDescription: cleanText(raw.visualDescription),
      imageSearchQuery: cleanText(raw.imageSearchQuery),
      data,
    },
    warnings,
  }
}

function sanitizeData(input: SceneData, numbersOk: (t: string | undefined) => boolean): SceneData {
  const raw = input as Record<string, any>
  const out: SceneData = {}
  const str = (v: unknown, max: number): string | undefined => {
    const t = cleanText(v)
    if (!t || !numbersOk(t)) return undefined
    return trimWords(t, max)
  }
  const list = (v: unknown, max: number, maxItems: number): string[] =>
    (Array.isArray(v) ? v : [])
      .map((x) => str(x, max))
      .filter((x): x is string => Boolean(x))
      .slice(0, maxItems)

  const side = (v: unknown) => {
    if (!v || typeof v !== 'object') return undefined
    const o = v as Record<string, unknown>
    const label = str(o.label, 4)
    const items = list(o.items, 6, 4)
    if (!label && !items.length) return undefined
    return { label: label ?? '', title: str(o.title, 6), items }
  }

  const left = side(raw.left)
  const right = side(raw.right)
  if (left && right) { out.left = left; out.right = right }

  if (Array.isArray(raw.steps)) {
    const steps: ProcessStep[] = raw.steps
      .flatMap((s: unknown) => {
        const o = (typeof s === 'string' ? { label: s } : s) as Record<string, unknown>
        const label = str(o?.label, 4)
        return label ? [{ label, detail: str(o?.detail, 6) }] : []
      })
      .slice(0, 6)
    if (steps.length >= 2) out.steps = steps
  }

  if (Array.isArray(raw.stats)) {
    const stats: StatItem[] = raw.stats
      .flatMap((s: unknown) => {
        const o = s as Record<string, unknown>
        const value = str(o?.value, 4)
        return value ? [{ value, label: str(o?.label, 5) ?? '', detail: str(o?.detail, 6) }] : []
      })
      .slice(0, 4)
    if (stats.length) out.stats = stats
  }

  if (Array.isArray(raw.timeline)) {
    const timeline: TimelineItem[] = raw.timeline
      .flatMap((t: unknown) => {
        const o = t as Record<string, unknown>
        const marker = str(o?.marker, 3)
        const title = str(o?.title, 6)
        return marker && title ? [{ marker, title, detail: str(o?.detail, 8) }] : []
      })
      .slice(0, 5)
    if (timeline.length >= 2) out.timeline = timeline
  }

  if (raw.chart && typeof raw.chart === 'object') {
    const c = raw.chart as SceneData['chart']
    const series = (c?.series ?? [])
      .map((s) => ({ label: cleanText(s?.label) ?? '', value: Number(s?.value) }))
      .filter((s) => s.label && Number.isFinite(s.value) && numbersOk(String(s.value)))
      .slice(0, 6)
    if (series.length >= 2 && c?.kind) {
      out.chart = { kind: c.kind, unit: cleanText(c.unit), series }
    }
  }

  const term = str(raw.term, 6)
  const definition = str(raw.definition, 30)
  if (term) out.term = term
  if (definition) out.definition = definition

  const quote = str(raw.quote, 30)
  if (quote) { out.quote = quote; out.attribution = str(raw.attribution, 6) }

  const question = str(raw.question, 24)
  if (question) out.question = question

  const checklist = list(raw.checklist, 8, 5)
  if (checklist.length) out.checklist = checklist

  const note = str(raw.note, 26)
  if (note) out.note = note

  const kicker = str(raw.kicker, 4)
  if (kicker) out.kicker = kicker

  const sectionNumber = cleanText(raw.sectionNumber)
  if (sectionNumber) out.sectionNumber = sectionNumber.slice(0, 4)

  const presenter = str(raw.presenter, 5)
  if (presenter) out.presenter = presenter

  if (typeof raw.imageAssetId === 'string') out.imageAssetId = raw.imageAssetId
  if (typeof raw.imageUrl === 'string') out.imageUrl = raw.imageUrl
  const caption = str(raw.imageCaption, 10)
  if (caption) out.imageCaption = caption

  return out
}

export function scriptDigitSet(script: string): Set<string> {
  return new Set(significantNumbers(script))
}
