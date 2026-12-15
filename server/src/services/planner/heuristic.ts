import type { LessonPlan, PlanInput, PlannedScene, SceneType } from '../../types/lesson.js'
import { countWords, segmentSentences, type Sentence } from './segment.js'
import { buildEyebrow, inferDiscipline } from './cover.js'
import {
  capitalize,
  colonList,
  extractComparison,
  extractDefinition,
  extractNumbers,
  extractSteps,
  phrase,
  stripMarkers,
  stripPunctuation,
  words as splitWords,
} from './distill.js'

/** ~35 words is roughly 14s of narration at a natural pace. */
const TARGET_WORDS = 36
const MAX_WORDS = 62
const MIN_WORDS = 14

const PROCESS_CUES = /\b(primeiro|depois|em seguida|por fim|ent[aã]o|etapa|passo|fluxo|processo|come[çc]a|segundo passo|terceiro)\b/i
const COMPARISON_CUES = /\b(diferen[çc]a|versus|vs\.?|enquanto|por outro lado|ao contr[aá]rio|j[aá] as?|n[aã]o [eé] a mesma coisa|confundir)\b/i
const DEFINITION_CUES = /\b([eé]|s[aã]o) (basicamente |simplesmente |nada mais do que |o conjunto|um[a]? |os |as )/i
const EXAMPLE_CUES = /\b(por exemplo|imagine|suponha|digamos|na pr[aá]tica|um caso|vamos supor)\b/i
const RECAP_CUES = /\b(recapitulando|resumindo|at[eé] aqui|em resumo|vimos que|revisando)\b/i
const CLOSING_CUES = /\b(conclus[aã]o|para finalizar|por fim|espero que|至|obrigad|at[eé] a pr[oó]xima|no pr[oó]ximo)\b/i
const QUESTION_CUES = /\?\s*$/
const LIST_CUES = /\b(tr[eê]s|quatro|cinco|dois|seis|sete|principais|fatores|motivos|tipos|formas|etapas|passos|pontos|itens|raz[oõ]es|benef[ií]cios|vantagens)\b/i
const NUMBER_RE = /(?:R\$\s?)?\d[\d.,]*\s?(?:mil|milh[oõ]es|milh[aã]o|%|reais|km|kg|h|min|anos?|meses|dias?)?/gi

interface Group {
  sentences: Sentence[]
  chapter: string | null
}

function joinSentences(list: Sentence[]): string {
  return list
    .map((s) => s.text.trim())
    .filter(Boolean)
    .map((t) => (/[.!?…:;]$/.test(t) ? t : `${t}.`))
    .join(' ')
}

function groupSentences(sentences: Sentence[]): Group[] {
  const groups: Group[] = []
  let current: Sentence[] = []
  let chapter: string | null = null
  let pendingChapter: string | null = null

  const flush = () => {
    if (!current.length) return
    groups.push({ sentences: current, chapter })
    current = []
    if (pendingChapter) {
      chapter = pendingChapter
      pendingChapter = null
    }
  }

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i]
    if (s.isHeading) {
      flush()
      chapter = s.text
      continue
    }

    // Runs of list items become one scene.
    if (s.isListItem) {
      if (current.some((c) => !c.isListItem)) flush()
      current.push(s)
      const next = sentences[i + 1]
      if (!next || !next.isListItem || current.length >= 6) flush()
      continue
    }
    if (current.some((c) => c.isListItem)) flush()

    current.push(s)
    const words = current.reduce((n, c) => n + c.words, 0)
    const next = sentences[i + 1]
    const paragraphEnds = !next || next.paragraph !== s.paragraph
    const nextWords = next ? next.words : 0

    if (words >= MAX_WORDS) flush()
    else if (words >= TARGET_WORDS && (paragraphEnds || words + nextWords > MAX_WORDS)) flush()
    else if (paragraphEnds && words >= MIN_WORDS) flush()
  }
  flush()

  // Merge stragglers that are too short to stand alone.
  const merged: Group[] = []
  for (const g of groups) {
    const words = g.sentences.reduce((n, c) => n + c.words, 0)
    const prev = merged[merged.length - 1]
    const prevWords = prev ? prev.sentences.reduce((n, c) => n + c.words, 0) : 0
    if (
      prev &&
      words < MIN_WORDS &&
      prev.chapter === g.chapter &&
      prevWords + words <= MAX_WORDS + 10 &&
      !g.sentences[0]?.isListItem
    ) {
      prev.sentences.push(...g.sentences)
    } else {
      merged.push(g)
    }
  }
  return merged
}

function classify(text: string, group: Group, position: number, total: number): SceneType {
  if (group.sentences.every((s) => s.isListItem) && group.sentences.length >= 2) return 'list'
  if (position === 0) return 'opening'
  if (position === total - 1) return 'closing'
  if (RECAP_CUES.test(text)) return 'recap'
  if (QUESTION_CUES.test(text.trim()) && countWords(text) < 40) return 'question'
  if (COMPARISON_CUES.test(text)) return 'comparison'
  if (PROCESS_CUES.test(text)) return 'process'
  if (EXAMPLE_CUES.test(text)) return 'example'
  const numbers = text.match(NUMBER_RE)?.filter((n) => /\d/.test(n)) ?? []
  if (numbers.length >= 2) return 'numbers'
  if (LIST_CUES.test(text)) return 'list'
  if (DEFINITION_CUES.test(text)) return 'definition'
  return 'concept'
}

const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'ou', 'que', 'um', 'uma', 'uns', 'umas',
  'para', 'por', 'com', 'sem', 'em', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'se', 'como', 'mais',
  'muito', 'ser', 'sao', 'são', 'foi', 'era', 'isso', 'isto', 'esse', 'essa', 'este', 'esta', 'ele',
  'ela', 'voce', 'você', 'seu', 'sua', 'mas', 'quando', 'porque', 'entao', 'então', 'ja', 'já', 'sobre',
  'the', 'of', 'and', 'to', 'is', 'are', 'you', 'your',
])

/** Pick a short, title-ish phrase out of the narration (never the whole thing). */
function deriveTitle(text: string): string {
  const colon = colonList(text)
  if (colon?.lead) return colon.lead
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text
  return phrase(first, 7)
}

/** Rough "are these two phrases saying the same thing" check. */
function overlaps(a: string, b: string): boolean {
  const norm = (t: string) =>
    new Set(
      splitWords(t.toLowerCase())
        .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
        .filter((w) => w.length > 3),
    )
  const setA = norm(a)
  const setB = norm(b)
  if (!setA.size || !setB.size) return false
  let shared = 0
  for (const w of setA) if (setB.has(w)) shared++
  return shared / Math.min(setA.size, setB.size) >= 0.6
}

/**
 * The title must add something the layout is not already showing. A
 * comparison names the two sides; a numbers slide already shows the figures.
 */
function titleFor(
  type: SceneType,
  text: string,
  data: NonNullable<PlannedScene['data']>,
): string | undefined {
  if (type === 'comparison' && data.left && data.right) {
    return `${data.left.label} × ${data.right.label}`
  }

  if (type === 'numbers' && data.stats?.length) {
    // Drop the figures from the title so they are not read twice.
    const masked = text
      .split(/(?<=[.!?])\s/)[0]
      .replace(/(R\$\s?)?\d[\d.,]*\s?%?/g, '|')
      .split('|')[0]
    const candidate = phrase(masked, 6)
    if (candidate && splitWords(candidate).length >= 3) return candidate
  }

  const derived = deriveTitle(text)
  if (!derived) return undefined

  if (type === 'process' && data.steps?.length && overlaps(derived, data.steps[0].label)) return undefined
  if (type === 'list' && data.checklist?.length && overlaps(derived, data.checklist[0])) return undefined
  if (type === 'definition' && data.term && overlaps(derived, data.term)) return undefined

  return derived
}

/** Short, slide-safe phrases distilled from the sentences (never full paragraphs). */
function deriveBullets(group: Group, text: string, max = 4): string[] {
  if (group.sentences.every((s) => s.isListItem)) {
    return group.sentences.slice(0, 5).map((s) => phrase(s.text, 6)).filter(Boolean)
  }

  const colon = colonList(text)
  if (colon) return colon.items.slice(0, max)

  const parts = group.sentences
    .flatMap((s) => s.text.split(/[;:]|,s+(?=[a-zà-ú])/))
    .map((p) => stripPunctuation(p))
    .filter((p) => countWords(p) >= 2)
    .map((p) => phrase(p, 6))
    .filter(Boolean)

  const unique: string[] = []
  for (const p of parts) {
    if (!unique.some((u) => u.toLowerCase() === p.toLowerCase())) unique.push(p)
    if (unique.length >= max) break
  }
  return unique
}

function buildSceneData(type: SceneType, text: string, group: Group): NonNullable<PlannedScene['data']> {
  switch (type) {
    case 'numbers': {
      const stats = extractNumbers(text)
      return stats.length ? { stats } : {}
    }
    case 'process': {
      const steps = extractSteps(text)
      return steps.length >= 2 ? { steps: steps.map((label) => ({ label })) } : {}
    }
    case 'comparison': {
      const sides = extractComparison(text)
      return sides ? { left: sides.left, right: sides.right } : {}
    }
    case 'definition': {
      const found = extractDefinition(text)
      return found ? { term: found.term, definition: found.definition } : {}
    }
    case 'question':
      return { question: phrase(text, 20, { keepMarkers: true }) }
    case 'recap':
      return { checklist: deriveBullets(group, text, 4) }
    case 'example':
      return { note: phrase(text.split(/(?<=[.!?])\s/).slice(1).join(' ') || text, 20) }
    default:
      return {}
  }
}

/**
 * No-LLM planner. Produces a genuinely usable lesson from punctuation,
 * paragraph structure and keyword cues alone.
 */
/**
 * The cover carries only structural metadata.
 *
 * No subtitle is invented here: the slide component decomposes the lesson
 * title ("Cronica: os olhares do cotidiano - Parte 1") into name, subtitle and
 * part. Anything derived from the narration would read as a paragraph, and the
 * audience note is planning context that must never be rendered.
 */
function openingData(input: PlanInput): NonNullable<PlannedScene['data']> {
  return {
    kicker: buildEyebrow({
      discipline: inferDiscipline(input.title, input.script),
      audience: input.audience,
      contentType: input.contentType,
    }),
  }
}

/** Highlight for a concept slide, avoiding an echo of the title. */
function conceptHighlight(narration: string, title: string): string | undefined {
  const sentences = narration.split(/(?<=[.!?])\s/).map((s) => stripMarkers(s)).filter(Boolean)
  for (const sentence of sentences) {
    const candidate = phrase(sentence, 12)
    if (candidate && candidate.toLowerCase() !== title.toLowerCase() && splitWords(candidate).length >= 4) {
      return candidate
    }
  }
  return undefined
}

export function heuristicPlan(input: PlanInput): LessonPlan {
  const sentences = segmentSentences(input.script)
  const groups = groupSentences(sentences)
  const scenes: PlannedScene[] = []
  const chapterTitles: string[] = []

  groups.forEach((group, i) => {
    const narration = joinSentences(group.sentences)
    if (!narration.trim()) return

    let type = classify(narration, group, i, groups.length)
    let data: NonNullable<PlannedScene['data']> = buildSceneData(type, narration, group) ?? {}

    // A rich layout with nothing to show is worse than a plain one: fall back
    // to a concept slide instead of rendering an empty diagram or fake "A vs B".
    const emptyRich =
      (type === 'comparison' && !data.left) ||
      (type === 'process' && !data.steps) ||
      (type === 'numbers' && !data.stats) ||
      (type === 'definition' && !data.term)
    if (emptyRich) {
      type = 'concept'
      data = {}
    }

    let bullets = ['list', 'recap'].includes(type) ? deriveBullets(group, narration, 5) : []
    if (type === 'list' && bullets.length < 2) {
      type = 'concept'
      bullets = []
    }

    const title = titleFor(type, narration, data)
    const chapter = group.chapter ?? undefined
    if (chapter && !chapterTitles.includes(chapter)) chapterTitles.push(chapter)

    scenes.push({
      type,
      narration,
      chapter,
      title: type === 'opening' ? input.title : title,
      subtitle: undefined,
      bullets: bullets.length ? bullets : undefined,
      highlight: type === 'concept' ? conceptHighlight(narration, title ?? '') : undefined,
      data: type === 'opening' ? openingData(input) : data,
      visualDescription: undefined,
    })
  })

  if (!scenes.length) {
    scenes.push({
      type: 'opening',
      narration: input.script.trim() || input.title,
      title: input.title,
    })
  }

  const objectives = scenes
    .filter((s) => s.type === 'concept' || s.type === 'definition')
    .slice(0, 3)
    .map((s) => s.title ?? '')
    .filter(Boolean)

  return {
    title: input.title,
    objectives,
    chapters: chapterTitles.map((title) => ({ title })),
    scenes,
    plannedBy: 'heuristic',
    warnings: ['Planejamento sem IA: nenhum provedor de LLM configurado.'],
  }
}
