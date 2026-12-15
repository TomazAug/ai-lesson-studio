/**
 * Text distillation for the no-LLM planner.
 *
 * The goal here is not cleverness — it is never producing garbage. A fallback
 * slide may be plain, but it must never end mid-preposition, duplicate the
 * narration, or invent a comparison that is not in the text.
 */

/** Words that must never be the last word of a slide phrase. */
const TRAILING_STOP = new Set([
  'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'à', 'às',
  'para', 'por', 'pelo', 'pela', 'pelos', 'pelas', 'com', 'sem', 'sob', 'sobre', 'entre', 'ate', 'até',
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'e', 'ou', 'que', 'se', 'mas', 'como',
  'seu', 'sua', 'seus', 'suas', 'meu', 'minha', 'este', 'esta', 'esse', 'essa', 'aquele', 'aquela',
  'mais', 'menos', 'muito', 'tao', 'tão', 'ja', 'já', 'nao', 'não', 'quando', 'onde', 'porque',
  'do', 'the', 'of', 'and', 'to', 'in', 'for', 'with',
])

/** Discourse openers that add nothing to a slide. */
const MARKER_WORDS = [
  'e', 'mas', 'entao', 'então', 'assim', 'portanto', 'primeiro', 'segundo', 'terceiro',
  'depois', 'em seguida', 'por fim', 'por isso', 'na pratica', 'na prática',
  'alem disso', 'além disso', 'ou seja', 'de fato', 'basicamente', 'existem basicamente',
  'existe', 'existem', 'vale lembrar que', 'lembre-se de que', 'lembre-se',
  'note que', 'veja que', 'repare que', 'uma das', 'um dos',
  'a partir dai', 'a partir daí', 'para finalizar', 'para concluir', 'no final',
]
// A marker may be followed by a comma ("Na prática, ...") — strip that too.
const LEADING_MARKERS = new RegExp(`^(?:(?:${MARKER_WORDS.join('|')}),?\\s+)+`, 'i')

export function stripPunctuation(s: string): string {
  return s.replace(/^[\s,;:.!—–-]+/, '').replace(/[\s,;:.!—–-]+$/, '').trim()
}

export function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

export function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean)
}

/** Drop trailing words that leave a phrase hanging ("...para um" -> "..."). */
export function trimDangling(text: string): string {
  let list = words(stripPunctuation(text))
  while (list.length > 1) {
    const last = list[list.length - 1].replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
    if (TRAILING_STOP.has(last)) list.pop()
    else break
  }
  return stripPunctuation(list.join(' '))
}

export function stripMarkers(text: string): string {
  let out = stripPunctuation(text)
  for (let i = 0; i < 3; i++) {
    const next = out.replace(LEADING_MARKERS, '')
    if (next === out) break
    out = stripPunctuation(next)
  }
  return out || stripPunctuation(text)
}

/**
 * Cut a phrase to at most `maxWords`, preferring a natural boundary
 * (comma / clause) over a hard word cut, and never leaving a dangling word.
 */
export function phrase(text: string, maxWords: number, options: { keepMarkers?: boolean } = {}): string {
  const source = options.keepMarkers ? stripPunctuation(text) : stripMarkers(text)
  if (!source) return ''
  const list = words(source)
  if (list.length <= maxWords) return capitalize(trimDangling(source))

  // Prefer cutting at a comma that lands inside the budget.
  const upTo = list.slice(0, maxWords).join(' ')
  const commaCut = upTo.lastIndexOf(',')
  const candidate = commaCut > upTo.length * 0.45 ? upTo.slice(0, commaCut) : upTo
  return capitalize(trimDangling(candidate))
}

/* -------------------------------------------------------------------- lists */

/**
 * "…três fatores: demanda, antecedência e disponibilidade."
 * -> title "Três fatores" + items ["Demanda", "Antecedência", "Disponibilidade"]
 *
 * This is the pattern the brief's golden rule is built around, so it is worth
 * detecting explicitly rather than falling back to generic splitting.
 */
export function colonList(text: string): { lead: string; items: string[] } | null {
  const match = /^(.{8,180}?):\s*(.+)$/s.exec(text.trim())
  if (!match) return null
  const [, lead, rest] = match
  const tail = rest.split(/(?<=[.!?])\s/)[0] ?? rest
  const items = tail
    .split(/\s*(?:,|;|\be\b|\bou\b)\s+/i)
    .map((p) => phrase(p, 5))
    .filter((p) => p && words(p).length >= 1)
  if (items.length < 2) return null
  return { lead: phrase(lead, 7), items: items.slice(0, 5) }
}

/* -------------------------------------------------------------- comparison */

const CONTRAST_PATTERNS: RegExp[] = [
  /diferen[çc]a entre\s+([\p{L}\s]{2,28}?)\s+e\s+([\p{L}\s]{2,28}?)[\s.,]/iu,
  /confundir\s+([\p{L}]{3,20})\s+com\s+([\p{L}]{3,20})/iu,
  /([\p{L}]{3,20})\s+e\s+([\p{L}]{3,20})\s+(?:s[aã]o|n[aã]o s[aã]o)\b/iu,
  /([\p{L}]{3,20})\s+(?:versus|vs\.?)\s+([\p{L}]{3,20})/iu,
]

export interface ComparisonSides {
  left: { label: string; items: string[] }
  right: { label: string; items: string[] }
}

/**
 * Only returns a comparison when two contrasted terms are genuinely named AND
 * each one has something said about it. Otherwise the caller must pick another
 * layout — a fake "A vs B" slide is worse than a plain one.
 */
export function extractComparison(text: string): ComparisonSides | null {
  let terms: [string, string] | null = null
  let afterContrast = ''
  for (const pattern of CONTRAST_PATTERNS) {
    const m = pattern.exec(text)
    if (m) {
      terms = [stripPunctuation(m[1]).toLowerCase(), stripPunctuation(m[2]).toLowerCase()]
      // Describe each side using only what comes AFTER the contrast statement,
      // so the sentence that merely names the pair never becomes a bullet.
      afterContrast = text.slice(m.index + m[0].length)
      break
    }
  }
  if (!terms) return null
  const [a, b] = terms
  if (!a || !b || a === b) return null

  const clauses = afterContrast
    .split(/(?<=[.!?])\s+|\s*[;:]\s*|\s+e\s+(?=[\p{L}]+\s+(?:fica|ficam|existe|existem|est[aá]|est[aã]o|s[aã]o))/iu)
    .map((c) => stripPunctuation(c))
    .filter(Boolean)

  const describe = (term: string, other: string): string[] => {
    const found = clauses
      .filter((c) => {
        const lower = c.toLowerCase()
        return lower.includes(term) && !lower.includes(`${term} e ${other}`) && !lower.includes('mesma coisa')
      })
      // Drop the term itself so the card is not "Pontos: pontos são…"
      .map((c) => phrase(c.replace(new RegExp(`\\b${escapeRe(term)}\\b`, 'gi'), '').replace(/\s{2,}/g, ' '), 6))
      .filter((c) => c && words(c).length >= 2)
    return Array.from(new Set(found)).slice(0, 3)
  }

  const leftItems = describe(a, b)
  const rightItems = describe(b, a)
  if (!leftItems.length || !rightItems.length) return null

  return {
    left: { label: capitalize(a), items: leftItems },
    right: { label: capitalize(b), items: rightItems },
  }
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/* ------------------------------------------------------------------ numbers */

export interface Stat {
  value: string
  label: string
}

const UNIT_WORDS =
  /^(mil|milh[oõ]es|milh[aã]o|reais|d[oó]lares|pontos?|por cento|porcento|anos?|meses|m[eê]s|semanas?|dias?|horas?|minutos?|segundos?|km|kg|metros?|vezes|clientes?|pessoas?|usu[aá]rios?|alunos?|inscritos?|visitas?|acessos?|itens?|unidades?)$/i

/**
 * Pull "50.000 pessoas" and "R$ 87 por dia" out of a sentence without
 * slicing through the number or its unit.
 */
export function extractNumbers(text: string, max = 3): Stat[] {
  const out: Stat[] = []
  const re = /(R\$\s?\d[\d.,]*|\d[\d.,]*\s?%|\d[\d.,]*)/g
  let m: RegExpExecArray | null

  while ((m = re.exec(text)) && out.length < max) {
    let value = stripPunctuation(m[1])
    const after = text.slice(m.index + m[0].length)
    const nextWords = words(after.replace(/^[\s,;:.]+/, '')).slice(0, 4)

    // A unit word right after the digits belongs to the value, not the label.
    let labelStart = 0
    if (nextWords[0] && UNIT_WORDS.test(nextWords[0].replace(/[^\p{L}]/gu, ''))) {
      const unit = nextWords[0].replace(/[^\p{L}]/gu, '')
      // "50.000 pessoas" -> value stays the number, unit becomes the label
      out.push({ value, label: capitalize(unit) })
      continue
    }

    const label = phrase(nextWords.slice(labelStart).join(' '), 3, { keepMarkers: true })
    out.push({ value, label: label && words(label).length <= 3 ? label : '' })
  }

  // Two identical values add nothing.
  const seen = new Set<string>()
  return out.filter((s) => {
    const key = s.value.replace(/\D/g, '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/* -------------------------------------------------------------------- steps */

const STEP_MARKER =
  /^(primeiro|depois|em seguida|por fim|ent[aã]o|a partir da[íi]|logo depois|na sequ[eê]ncia|finalmente)[,\s]*/i

export function extractSteps(text: string, max = 5): string[] {
  const arrowed = text.split(/\s*(?:→|->|=>)\s*/).filter((p) => p.trim())
  if (arrowed.length >= 3) {
    return arrowed.map((p) => phrase(p, 4)).filter(Boolean).slice(0, max)
  }

  const clauses = text
    .split(/(?<=[.!?])\s+|\s*;\s*/)
    .map((c) => stripPunctuation(c))
    .filter(Boolean)

  const steps = clauses
    .map((c) => phrase(c.replace(STEP_MARKER, ''), 5))
    .filter((c) => c && words(c).length >= 2)

  return Array.from(new Set(steps)).slice(0, max)
}

/* --------------------------------------------------------------- definition */

export function extractDefinition(text: string): { term: string; definition: string } | null {
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text
  const m = /^(.{3,50}?)\s+(?:é|e|s[aã]o)\s+(.{15,220})$/iu.exec(stripPunctuation(stripMarkers(first)))
  if (!m) return null
  const term = phrase(m[1], 5)
  const definition = phrase(m[2], 24, { keepMarkers: true })
  if (!term || words(definition).length < 4) return null
  return { term, definition }
}
