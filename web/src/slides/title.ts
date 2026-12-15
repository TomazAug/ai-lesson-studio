/**
 * Cover title decomposition.
 *
 * A lesson title is usually written as one line by the professor:
 *
 *   "Crônica: os olhares do cotidiano — Parte 1"
 *
 * A cover should not render that line inside a narrow column. It should read as
 * a composed cover: a short name, a short subtitle, and a part marker.
 *
 *   title    "Crônica"
 *   subtitle "Os olhares do cotidiano"
 *   part     "PARTE 1"
 *
 * This lives with the slide components on purpose: the editor preview and the
 * headless render then decompose identically, with no server round-trip.
 */

export interface CoverParts {
  title: string
  subtitle?: string
  part?: string
}

/** "Parte 1", "Módulo II", "Aula 3", "Vol. 2", "Semana 4"… at the end of a title. */
const PART_AT_END =
  /[\s—–\-|·]+\(?\s*((?:parte|m[óo]dulo|aula|unidade|cap[íi]tulo|volume|vol|semana|dia|etapa|bloco|n[íi]vel)\s*\.?\s*(?:[0-9]{1,2}|[IVXLCDM]{1,5}))\s*\)?\s*$/i
/** Same marker, but wrapped in parentheses or brackets. */
const PART_BRACKETED =
  /[\s]*[([]\s*((?:parte|m[óo]dulo|aula|unidade|cap[íi]tulo|volume|vol|semana|dia|etapa|bloco|n[íi]vel)\s*\.?\s*(?:[0-9]{1,2}|[IVXLCDM]{1,5}))\s*[)\]]\s*$/i

/** Separators that introduce a subtitle when there is no colon. */
const DASH_SPLIT = /\s+[—–]\s+|\s+\|\s+|\s+·\s+/

export function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean)
}

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/^[\s:;,.\-—–|·]+|[\s:;,.\-—–|·]+$/g, '').trim()
}

function capitalizeFirst(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

/** Normalise "parte 1" / "Vol.2" into a compact uppercase badge. */
function normalisePart(raw: string): string {
  return tidy(raw)
    .replace(/\s*\.\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .toUpperCase()
}

export function parseLessonTitle(raw: string): CoverParts {
  const source = tidy(raw ?? '')
  if (!source) return { title: '' }

  // 1. Peel off a trailing part marker.
  let rest = source
  let part: string | undefined
  const bracketed = PART_BRACKETED.exec(rest)
  if (bracketed) {
    part = normalisePart(bracketed[1])
    rest = tidy(rest.slice(0, bracketed.index))
  } else {
    const trailing = PART_AT_END.exec(rest)
    if (trailing) {
      part = normalisePart(trailing[1])
      rest = tidy(rest.slice(0, trailing.index))
    }
  }
  if (!rest) return { title: source, part: undefined }

  // 2. A colon is the strongest signal of "name: elaboration".
  let title = rest
  let subtitle: string | undefined
  const colon = rest.indexOf(':')
  if (colon > 0) {
    const left = tidy(rest.slice(0, colon))
    const right = tidy(rest.slice(colon + 1))
    if (left && right) {
      title = left
      subtitle = right
    }
  } else {
    const parts = rest.split(DASH_SPLIT)
    if (parts.length >= 2) {
      const left = tidy(parts[0])
      const right = tidy(parts.slice(1).join(' — '))
      if (left && right) {
        title = left
        subtitle = right
      }
    }
  }

  return {
    title: tidy(title) || source,
    subtitle: subtitle ? capitalizeFirst(subtitle) : undefined,
    part,
  }
}

export interface CoverContent {
  eyebrow?: string
  title: string
  subtitle?: string
  part?: string
  presenter?: string
}

export interface CoverInput {
  /** explicit scene title; falls back to the lesson title */
  title?: string | null
  lessonTitle: string
  /** explicit subtitle set by the planner or by the user in the editor */
  subtitle?: string | null
  eyebrow?: string | null
  part?: string | null
  presenter?: string | null
}

/**
 * Everything the cover is allowed to show, within a hard budget.
 *
 * The rule: besides the title, the cover carries at most ~12 words of support
 * text. Anything longer is a description, an objective or an audience note —
 * none of which belong on a cover — so it gets trimmed or dropped rather than
 * rendered as a paragraph.
 */
export const COVER_AUX_WORD_BUDGET = 12
const MAX_SUBTITLE_WORDS = 8
const MAX_EYEBROW_WORDS = 6
const MAX_PRESENTER_WORDS = 4

export function buildCoverContent(input: CoverInput): CoverContent {
  const parsed = parseLessonTitle(input.title?.trim() || input.lessonTitle)

  const explicitSubtitle = tidy(input.subtitle ?? '')
  // An explicit subtitle wins, but only if it reads like a subtitle and not
  // like a sentence someone pasted in.
  const subtitleCandidate =
    explicitSubtitle && words(explicitSubtitle).length <= MAX_SUBTITLE_WORDS && !/[.!?]\s|\.$/.test(explicitSubtitle)
      ? explicitSubtitle
      : parsed.subtitle

  let eyebrow = tidy(input.eyebrow ?? '') || undefined
  let subtitle = subtitleCandidate ? tidy(subtitleCandidate) : undefined
  let part = tidy(input.part ?? '') || parsed.part
  let presenter = tidy(input.presenter ?? '') || undefined

  if (eyebrow && words(eyebrow).length > MAX_EYEBROW_WORDS) eyebrow = undefined
  if (presenter && words(presenter).length > MAX_PRESENTER_WORDS) presenter = undefined
  if (subtitle && words(subtitle).length > MAX_SUBTITLE_WORDS) {
    // Prefer the clause before the first comma over a hard cut.
    const clause = tidy(subtitle.split(',')[0])
    subtitle = clause && words(clause).length <= MAX_SUBTITLE_WORDS ? clause : undefined
  }

  // Budget: drop the least essential pieces first.
  const aux = () => words([eyebrow, subtitle, part, presenter].filter(Boolean).join(' ')).length
  if (aux() > COVER_AUX_WORD_BUDGET) presenter = undefined
  if (aux() > COVER_AUX_WORD_BUDGET) subtitle = undefined
  if (aux() > COVER_AUX_WORD_BUDGET) eyebrow = undefined

  return { eyebrow, title: parsed.title, subtitle, part, presenter }
}
