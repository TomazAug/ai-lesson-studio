import { createLogger } from '../../lib/logger.js'
import { extractJson, getLlmProvider, type LlmProvider } from '../llm/index.js'
import type { LessonPlan, PlanInput, PlannedScene, SceneType } from '../../types/lesson.js'
import { heuristicPlan } from './heuristic.js'
import { scriptDigitSet, sanitizeScene } from './guard.js'
import { buildEyebrow, inferDiscipline } from './cover.js'
import { buildOutlinePrompt, buildScenesPrompt, PLANNER_SYSTEM } from './prompt.js'
import { segmentSentences, type Sentence } from './segment.js'

const log = createLogger('planner')

/** Sentences per LLM call. Keeps prompts well inside context and output limits. */
const BATCH_SIZE = 80
const MIN_SCENE_WORDS = 12
const MAX_SCENE_WORDS = 95

export interface PlannerOptions {
  signal?: AbortSignal
  /** force the no-LLM path (used by tests and by the "sem IA" mode) */
  forceHeuristic?: boolean
  onProgress?: (message: string) => void
}

interface RawScene {
  fromSentence?: number
  toSentence?: number
  from?: number
  to?: number
  type?: string
  chapter?: string
  title?: string
  subtitle?: string
  bullets?: unknown
  highlight?: string
  visualDescription?: string
  imageSearchQuery?: string
  data?: Record<string, unknown>
}

interface RawChapter {
  title?: string
  fromSentence?: number
  toSentence?: number
}

/**
 * LessonPlanner — turns a raw script into an instructional scene sequence.
 *
 * Narration is never generated: the model only chooses sentence ranges, so
 * every scene's narration is rebuilt verbatim from the professor's script.
 */
export async function planLesson(input: PlanInput, opts: PlannerOptions = {}): Promise<LessonPlan> {
  const provider = opts.forceHeuristic ? null : getLlmProvider()
  const sentences = segmentSentences(input.script)

  if (!sentences.length) {
    throw new Error('O roteiro esta vazio.')
  }
  if (!provider) {
    log.info('nenhum provedor de LLM disponivel — usando planejamento heuristico')
    opts.onProgress?.('Planejando sem IA (nenhum LLM configurado)')
    return heuristicPlan(input)
  }

  try {
    return await llmPlan(provider, input, sentences, opts)
  } catch (err) {
    if (opts.signal?.aborted) throw err
    log.warn(`planejamento por LLM falhou, caindo para heuristica: ${(err as Error).message}`)
    const fallback = heuristicPlan(input)
    fallback.warnings = [
      ...(fallback.warnings ?? []),
      `O planejamento com IA falhou (${(err as Error).message}). A aula foi estruturada pelo modo sem IA.`,
    ]
    return fallback
  }
}

async function llmPlan(
  provider: LlmProvider,
  input: PlanInput,
  sentences: Sentence[],
  opts: PlannerOptions,
): Promise<LessonPlan> {
  const warnings: string[] = []
  opts.onProgress?.('Lendo o roteiro e montando o esqueleto da aula')

  const outline = await getOutline(provider, input, sentences, opts).catch((err) => {
    warnings.push(`Nao foi possivel gerar o esqueleto de capitulos: ${(err as Error).message}`)
    return { title: input.title, objectives: [] as string[], chapters: [] as RawChapter[], discipline: undefined }
  })

  const chapters = normalizeChapters(outline.chapters, sentences.length)
  const batches = makeBatches(sentences, chapters)
  const rawScenes: RawScene[] = []
  const summaries: string[] = []

  for (let i = 0; i < batches.length; i++) {
    opts.signal?.throwIfAborted()
    const batch = batches[i]
    opts.onProgress?.(`Criando cenas ${i + 1}/${batches.length}`)
    const prompt = buildScenesPrompt(input, sentences, batch, chapters, summaries)
    const text = await provider.complete({
      system: PLANNER_SYSTEM,
      user: prompt,
      json: true,
      maxTokens: 8000,
      temperature: 0.35,
      signal: opts.signal,
    })
    const parsed = extractJson(text) as { scenes?: RawScene[] }
    const batchScenes = Array.isArray(parsed?.scenes) ? parsed.scenes : []
    if (!batchScenes.length) throw new Error(`O modelo nao retornou cenas para o trecho ${i + 1}`)
    rawScenes.push(...batchScenes)
    for (const s of batchScenes.slice(-4)) {
      summaries.push(`${s.type ?? 'concept'} — ${s.title ?? '(sem titulo)'}`)
    }
  }

  const ranges = repairRanges(rawScenes, sentences.length)
  if (ranges.repairs) warnings.push(`${ranges.repairs} ajuste(s) de cobertura aplicados ao plano do modelo.`)

  const digits = scriptDigitSet(input.script)
  const scenes: PlannedScene[] = []
  const chapterTitles: string[] = []

  ranges.items.forEach((item, position) => {
    const narration = joinRange(sentences, item.from, item.to)
    if (!narration.trim()) return
    const chapter = item.raw.chapter?.trim() || chapterForSentence(chapters, item.from)
    if (chapter && !chapterTitles.includes(chapter)) chapterTitles.push(chapter)

    const { scene, warnings: sceneWarnings } = sanitizeScene(
      {
        type: (item.raw.type as SceneType) ?? 'concept',
        narration,
        chapter: chapter ?? undefined,
        title: item.raw.title,
        subtitle: item.raw.subtitle,
        bullets: Array.isArray(item.raw.bullets) ? (item.raw.bullets as string[]) : undefined,
        highlight: item.raw.highlight,
        visualDescription: item.raw.visualDescription,
        imageSearchQuery: item.raw.imageSearchQuery,
        data: (item.raw.data ?? {}) as PlannedScene['data'],
      },
      digits,
      { audience: input.audience },
    )
    for (const w of sceneWarnings) warnings.push(`Cena ${position + 1}: ${w}`)
    scenes.push(scene)
  })

  const finalScenes = enforceSceneShape(scenes, input)

  // The cover carries a category label the app controls: the model may suggest
  // a discipline, but the eyebrow itself is assembled here so the audience note
  // can never end up in it.
  const opening = finalScenes[0]
  if (opening?.type === 'opening') {
    opening.data = {
      ...(opening.data ?? {}),
      kicker: buildEyebrow({
        discipline: outline.discipline ?? inferDiscipline(input.title, input.script),
        audience: input.audience,
        contentType: input.contentType,
      }),
    }
    // A cover subtitle is only kept when it is genuinely short; the slide
    // component derives one from the title otherwise.
    if (opening.subtitle && opening.subtitle.split(/\s+/).filter(Boolean).length > 8) {
      opening.subtitle = undefined
    }
  }

  return {
    title: (outline.title || input.title).trim(),
    objectives: (outline.objectives ?? []).map((o) => String(o).trim()).filter(Boolean).slice(0, 5),
    chapters: (chapters.length ? chapters.map((c) => ({ title: c.title })) : chapterTitles.map((title) => ({ title }))),
    scenes: finalScenes,
    plannedBy: `${provider.name}:${provider.model}`,
    warnings: Array.from(new Set(warnings)).slice(0, 30),
  }
}

async function getOutline(
  provider: LlmProvider,
  input: PlanInput,
  sentences: Sentence[],
  opts: PlannerOptions,
): Promise<{ title: string; objectives: string[]; chapters: RawChapter[]; discipline?: string }> {
  const text = await provider.complete({
    system: PLANNER_SYSTEM,
    user: buildOutlinePrompt(input, sentences),
    json: true,
    maxTokens: 2500,
    temperature: 0.3,
    signal: opts.signal,
  })
  const parsed = extractJson(text) as { title?: string; objectives?: string[]; chapters?: RawChapter[]; discipline?: string }
  return {
    title: parsed?.title ?? input.title,
    objectives: Array.isArray(parsed?.objectives) ? parsed.objectives : [],
    chapters: Array.isArray(parsed?.chapters) ? parsed.chapters : [],
    discipline: typeof parsed?.discipline === 'string' ? parsed.discipline.trim().slice(0, 40) : undefined,
  }
}

interface NormalizedChapter {
  title: string
  fromSentence: number
  toSentence: number
}

function normalizeChapters(raw: RawChapter[], total: number): NormalizedChapter[] {
  const cleaned = raw
    .map((c) => ({
      title: String(c.title ?? '').trim(),
      fromSentence: Number(c.fromSentence),
      toSentence: Number(c.toSentence),
    }))
    .filter((c) => c.title && Number.isFinite(c.fromSentence))
    .sort((a, b) => a.fromSentence - b.fromSentence)

  const out: NormalizedChapter[] = []
  for (const c of cleaned) {
    const from = out.length === 0 ? 0 : Math.max(out[out.length - 1].toSentence + 1, 0)
    const to = Number.isFinite(c.toSentence) ? Math.min(Math.max(c.toSentence, from), total - 1) : total - 1
    if (from > total - 1) break
    if (out.length && out[out.length - 1].title === c.title) {
      out[out.length - 1].toSentence = to
      continue
    }
    out.push({ title: c.title, fromSentence: from, toSentence: to })
  }
  if (out.length) out[out.length - 1].toSentence = total - 1
  return out
}

function chapterForSentence(chapters: NormalizedChapter[], index: number): string | null {
  for (const c of chapters) if (index >= c.fromSentence && index <= c.toSentence) return c.title
  return null
}

/** Split into LLM-sized batches, preferring chapter boundaries as cut points. */
function makeBatches(sentences: Sentence[], chapters: NormalizedChapter[]): Sentence[][] {
  if (sentences.length <= BATCH_SIZE) return [sentences]
  const boundaries = new Set(chapters.map((c) => c.fromSentence))
  const batches: Sentence[][] = []
  let start = 0
  while (start < sentences.length) {
    let end = Math.min(start + BATCH_SIZE, sentences.length)
    if (end < sentences.length) {
      // pull the cut back to the nearest chapter start within the last 25 sentences
      for (let i = end; i > end - 25 && i > start + 20; i--) {
        if (boundaries.has(i)) { end = i; break }
      }
      // otherwise cut at a paragraph change
      if (!boundaries.has(end)) {
        for (let i = end; i > end - 12 && i > start + 20; i--) {
          if (sentences[i].paragraph !== sentences[i - 1].paragraph) { end = i; break }
        }
      }
    }
    batches.push(sentences.slice(start, end))
    start = end
  }
  return batches
}

interface RepairedRange {
  from: number
  to: number
  raw: RawScene
}

/**
 * The model occasionally overlaps, skips or reverses ranges. Force a strictly
 * contiguous cover of [0, total-1] so no narration is lost or duplicated.
 */
export function repairRanges(raw: RawScene[], total: number): { items: RepairedRange[]; repairs: number } {
  let repairs = 0
  const parsed = raw
    .map((r) => {
      const from = Number(r.fromSentence ?? r.from)
      const to = Number(r.toSentence ?? r.to)
      return {
        from: Number.isFinite(from) ? Math.max(0, Math.trunc(from)) : NaN,
        to: Number.isFinite(to) ? Math.max(0, Math.trunc(to)) : NaN,
        raw: r,
      }
    })
    .filter((r) => Number.isFinite(r.from))
    .sort((a, b) => a.from - b.from || a.to - b.to)

  const items: RepairedRange[] = []
  let cursor = 0
  for (const r of parsed) {
    if (cursor > total - 1) break
    let from = r.from
    let to = Number.isFinite(r.to) ? r.to : from
    if (from !== cursor) { repairs++; from = cursor }
    if (to < from) { repairs++; to = from }
    if (to > total - 1) { repairs++; to = total - 1 }
    items.push({ from, to, raw: r.raw })
    cursor = to + 1
  }

  if (!items.length) {
    return { items: [{ from: 0, to: total - 1, raw: {} }], repairs: repairs + 1 }
  }
  if (cursor <= total - 1) {
    repairs++
    items[items.length - 1].to = total - 1
  }
  return { items, repairs }
}

function joinRange(sentences: Sentence[], from: number, to: number): string {
  return sentences
    .slice(from, to + 1)
    .map((s) => s.text.trim())
    .filter(Boolean)
    .map((t) => (/[.!?…:;]$/.test(t) ? t : `${t}.`))
    .join(' ')
}

function words(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

/**
 * Post-pass over the model's scene list: merge slivers, split monsters, and
 * make sure opening/closing exist exactly once.
 */
export function enforceSceneShape(scenes: PlannedScene[], input: PlanInput): PlannedScene[] {
  const out: PlannedScene[] = []

  for (const scene of scenes) {
    const prev = out[out.length - 1]
    if (
      prev &&
      words(scene.narration) < MIN_SCENE_WORDS &&
      prev.chapter === scene.chapter &&
      words(prev.narration) + words(scene.narration) <= MAX_SCENE_WORDS
    ) {
      prev.narration = `${prev.narration} ${scene.narration}`.trim()
      continue
    }
    if (words(scene.narration) > MAX_SCENE_WORDS) {
      out.push(...splitLongScene(scene))
      continue
    }
    out.push(scene)
  }

  // opening / closing hygiene
  out.forEach((s, i) => {
    if (s.type === 'opening' && i !== 0) s.type = 'concept'
    if (s.type === 'closing' && i !== out.length - 1) s.type = 'recap'
  })
  if (out.length && out[0].type !== 'opening') {
    out[0].type = 'opening'
    out[0].title = out[0].title || input.title
  }
  if (out.length > 1 && out[out.length - 1].type !== 'closing') {
    out[out.length - 1].type = 'closing'
  }

  // Avoid long runs of the same layout — the brief calls this out explicitly.
  const ROTATION: SceneType[] = ['concept', 'list', 'definition', 'example']
  let run = 0
  for (let i = 1; i < out.length; i++) {
    if (out[i].type === out[i - 1].type && ['concept', 'list'].includes(out[i].type)) {
      run++
      if (run >= 2) {
        const alt = ROTATION.find((t) => t !== out[i].type && t !== out[i - 1].type)
        if (alt && !out[i].bullets?.length) out[i].type = alt
        run = 0
      }
    } else {
      run = 0
    }
  }

  return out
}

function splitLongScene(scene: PlannedScene): PlannedScene[] {
  const parts = scene.narration.split(/(?<=[.!?…])\s+/).filter(Boolean)
  if (parts.length < 2) return [scene]
  const target = Math.ceil(words(scene.narration) / Math.ceil(words(scene.narration) / 55))
  const chunks: string[][] = [[]]
  let count = 0
  for (const p of parts) {
    if (count >= target && chunks[chunks.length - 1].length) {
      chunks.push([])
      count = 0
    }
    chunks[chunks.length - 1].push(p)
    count += words(p)
  }
  return chunks
    .filter((c) => c.length)
    .map((c, i) => ({
      ...scene,
      narration: c.join(' '),
      // only the first fragment keeps the rich layout; the rest continue as concepts
      type: i === 0 ? scene.type : 'concept',
      title: i === 0 ? scene.title : scene.title ? `${scene.title}` : undefined,
      bullets: i === 0 ? scene.bullets : undefined,
      data: i === 0 ? scene.data : {},
    }))
}

export { heuristicPlan }
export * from './segment.js'
