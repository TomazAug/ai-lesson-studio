export interface Sentence {
  index: number
  text: string
  /** index of the paragraph this sentence came from */
  paragraph: number
  /** true when the source line looked like a bullet ("- x", "1. x", "* x") */
  isListItem: boolean
  /** true when the source line looked like a standalone heading */
  isHeading: boolean
  words: number
}

const ABBREVIATIONS = [
  'sr', 'sra', 'srs', 'dr', 'dra', 'prof', 'profa', 'eng', 'av', 'ex', 'etc', 'fig', 'no', 'num',
  'p', 'pag', 'ref', 'ltda', 'jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez',
  'vs', 'aprox', 'obs', 'cia', 'est', 'mr', 'mrs', 'ms', 'inc', 'ph', 'i.e', 'e.g',
]
const ABBR_SET = new Set(ABBREVIATIONS)

const BULLET_RE = /^\s*(?:[-*•–—●▪]|\d{1,2}[.)–-]|[a-hA-H][.)])\s+/
const HEADING_RE = /^\s*(?:#{1,6}\s+|\*\*(.+)\*\*\s*$)/

export function countWords(text: string): number {
  const m = text.trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)
  return m ? m.length : 0
}

function looksLikeHeading(line: string): boolean {
  const t = line.trim()
  if (!t) return false
  if (HEADING_RE.test(t)) return true
  if (t.length > 70) return false
  if (/[.!?:;,]$/.test(t)) return false
  if (countWords(t) > 9) return false
  // A short line with no terminal punctuation reads as a section title.
  return countWords(t) >= 1
}

/**
 * Split a narration script into sentences while keeping enough structure
 * (paragraph, list, heading) for the planner to reason about it.
 *
 * The concatenation of every sentence's `text` reproduces the meaningful
 * content of the script, so scene narration can be rebuilt verbatim.
 */
export function segmentSentences(script: string): Sentence[] {
  const normalized = script.replace(/\r\n?/g, '\n').replace(/ /g, ' ')
  const blocks = normalized.split(/\n{2,}/)
  const out: Sentence[] = []
  let paragraph = 0

  for (const block of blocks) {
    const lines = block.split('\n')
    let paragraphUsed = false
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line) continue
      const isListItem = BULLET_RE.test(rawLine)
      const isHeading = !isListItem && lines.length <= 2 && looksLikeHeading(line)
      const cleaned = line.replace(BULLET_RE, '').replace(/^#{1,6}\s+/, '').replace(/^\*\*(.*)\*\*$/, '$1').trim()
      if (!cleaned) continue
      paragraphUsed = true

      if (isHeading || isListItem) {
        out.push({
          index: out.length,
          text: cleaned,
          paragraph,
          isListItem,
          isHeading,
          words: countWords(cleaned),
        })
        continue
      }

      for (const sentence of splitIntoSentences(cleaned)) {
        out.push({
          index: out.length,
          text: sentence,
          paragraph,
          isListItem: false,
          isHeading: false,
          words: countWords(sentence),
        })
      }
    }
    if (paragraphUsed) paragraph++
  }

  return out
}

/** Sentence splitter tuned for pt-BR: keeps decimals, abbreviations, ellipses intact. */
export function splitIntoSentences(text: string): string[] {
  const result: string[] = []
  let start = 0
  const len = text.length

  for (let i = 0; i < len; i++) {
    const ch = text[i]
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…') continue

    // consume runs like "..." / "?!"
    let end = i
    while (end + 1 < len && '.!?…'.includes(text[end + 1])) end++

    // trailing quote/bracket belongs to this sentence
    let after = end + 1
    while (after < len && '"”’\')]'.includes(text[after])) after++

    const next = text[after]
    if (next !== undefined && next !== ' ' && next !== '\t') { i = end; continue }

    const chunk = text.slice(start, after)
    if (ch === '.') {
      // 1.500 / 3.14 -> not a boundary
      const prev = text[i - 1]
      const following = text[after + 1]
      if (/\d/.test(prev ?? '') && /\d/.test(text[i + 1] ?? '')) { i = end; continue }
      const lastWord = /([\p{L}.]+)\.$/u.exec(chunk.trim())
      if (lastWord && ABBR_SET.has(lastWord[1].replace(/\.$/, '').toLowerCase())) { i = end; continue }
      // single capital letter initial ("J. Silva")
      if (/(^|\s)\p{Lu}\.$/u.test(chunk.trim())) { i = end; continue }
      // next token continues in lowercase -> probably not a real boundary
      if (following && /\p{Ll}/u.test(following) && !/\d/.test(following)) { i = end; continue }
    }

    if (ch === '…') {
      // An ellipsis followed by a lowercase word is a pause, not a boundary.
      const following = text[after + 1]
      if (following && /\p{Ll}/u.test(following)) { i = end; continue }
    }

    const trimmed = chunk.trim()
    if (trimmed) result.push(trimmed)
    start = after
    i = end
  }

  const tail = text.slice(start).trim()
  if (tail) result.push(tail)
  return result.length ? result : [text.trim()].filter(Boolean)
}

export interface ScriptStats {
  characters: number
  words: number
  sentences: number
  paragraphs: number
  estimatedSeconds: number
  estimatedScenes: number
}

export function scriptStats(script: string, wpm: number): ScriptStats {
  const sentences = segmentSentences(script)
  const words = sentences.reduce((sum, s) => sum + s.words, 0)
  const paragraphs = sentences.length ? sentences[sentences.length - 1].paragraph + 1 : 0
  const estimatedSeconds = words > 0 ? (words / Math.max(60, wpm)) * 60 : 0
  // scenes land in the 10-20s band most of the time
  const estimatedScenes = words > 0 ? Math.max(3, Math.round(estimatedSeconds / 15) + 2) : 0
  return {
    characters: script.length,
    words,
    sentences: sentences.length,
    paragraphs,
    estimatedSeconds,
    estimatedScenes,
  }
}
