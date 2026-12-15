/**
 * Discreet line-art motifs for the cover.
 *
 * These are deliberately abstract and very low contrast: they give the cover a
 * focal point and some depth without competing with the title, and without
 * pulling in a stock photo. Everything is `currentColor` so the theme drives
 * the colour.
 */
import type { ReactNode } from 'react'

export type MotifName =
  | 'window'
  | 'book'
  | 'letters'
  | 'shapes'
  | 'atom'
  | 'flask'
  | 'leaf'
  | 'globe'
  | 'chart'
  | 'code'
  | 'clock'
  | 'abstract'

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const MOTIFS: Record<MotifName, ReactNode> = {
  // A window with a sill — the everyday-life view a crônica is written from.
  window: (
    <g {...S}>
      <rect x="18" y="10" width="64" height="66" rx="3" />
      <path d="M50 10v66M18 43h64" />
      <path d="M10 76h80" strokeWidth="2" />
      <path d="M26 88h20M58 88h16" opacity="0.6" />
      <circle cx="66" cy="27" r="5" opacity="0.75" />
    </g>
  ),
  book: (
    <g {...S}>
      <path d="M50 24v58" />
      <path d="M50 24c-9-7-22-9-34-8v58c12-1 25 1 34 8" />
      <path d="M50 24c9-7 22-9 34-8v58c-12-1-25 1-34 8" />
      <path d="M26 34h14M26 46h14M60 34h14M60 46h14" opacity="0.55" />
    </g>
  ),
  letters: (
    <g {...S}>
      <path d="M18 74 40 22l22 52" />
      <path d="M26 58h28" />
      <path d="M70 74V30h8a12 12 0 0 1 0 24h-8" />
    </g>
  ),
  shapes: (
    <g {...S}>
      <circle cx="34" cy="36" r="20" />
      <rect x="44" y="46" width="38" height="38" rx="3" />
      <path d="M62 12 82 44H42z" opacity="0.6" />
    </g>
  ),
  atom: (
    <g {...S}>
      <circle cx="50" cy="48" r="7" />
      <ellipse cx="50" cy="48" rx="34" ry="14" />
      <ellipse cx="50" cy="48" rx="34" ry="14" transform="rotate(60 50 48)" />
      <ellipse cx="50" cy="48" rx="34" ry="14" transform="rotate(120 50 48)" />
    </g>
  ),
  flask: (
    <g {...S}>
      <path d="M42 14h16M46 14v24L26 74a6 6 0 0 0 5 9h38a6 6 0 0 0 5-9L54 38V14" />
      <path d="M34 62h32" opacity="0.6" />
      <circle cx="44" cy="70" r="3" opacity="0.7" />
      <circle cx="56" cy="74" r="2" opacity="0.7" />
    </g>
  ),
  leaf: (
    <g {...S}>
      <path d="M24 80C24 44 46 20 80 18c2 34-20 58-56 62Z" />
      <path d="M78 20 34 70" />
      <path d="M64 30 60 46M52 44 46 58" opacity="0.6" />
    </g>
  ),
  globe: (
    <g {...S}>
      <circle cx="50" cy="48" r="34" />
      <ellipse cx="50" cy="48" rx="14" ry="34" />
      <path d="M18 36h64M18 60h64" />
    </g>
  ),
  chart: (
    <g {...S}>
      <path d="M18 82h68" strokeWidth="2" />
      <rect x="26" y="54" width="13" height="28" rx="2" />
      <rect x="46" y="38" width="13" height="44" rx="2" />
      <rect x="66" y="22" width="13" height="60" rx="2" />
      <path d="M22 34 44 22l18 8 20-14" opacity="0.5" />
    </g>
  ),
  code: (
    <g {...S}>
      <path d="M34 30 14 50l20 20" />
      <path d="M66 30 86 50 66 70" />
      <path d="M56 20 44 80" opacity="0.6" />
    </g>
  ),
  clock: (
    <g {...S}>
      <circle cx="50" cy="48" r="32" />
      <path d="M50 28v20l14 9" />
      <path d="M50 12v6M50 78v6M14 48h6M80 48h6" opacity="0.6" />
    </g>
  ),
  // Neutral fallback: a quiet geometric composition.
  abstract: (
    <g {...S}>
      <circle cx="58" cy="40" r="28" />
      <path d="M14 74h58" strokeWidth="2" />
      <rect x="14" y="26" width="30" height="30" rx="2" opacity="0.7" />
      <path d="M72 62a20 20 0 0 1 20 20" opacity="0.5" />
    </g>
  ),
}

/**
 * Topic keywords are matched with a leading word boundary: without it,
 * "Revolução" would match an "evolução" stem and pick a biology motif for a
 * history lesson.
 */
const TOPIC_KEYWORDS: Array<[MotifName, RegExp]> = [
  ['window', /\b(cr[ôo]nic|cotidian|olhar|janela|rua|[ôo]nibus|dia a dia)/i],
  ['letters', /\b(gram[áa]tic|sintax|morfolog|ortograf|reda[çc][ãa]o|classe de palavr|figura de linguagem)/i],
  ['book', /\b(literatur|conto|romance|poem|poesi|livro|leitura|narrativ|interpreta[çc][ãa]o de texto)/i],
  ['flask', /\b(qu[íi]mic|[áa]tomo|mol[ée]cul|rea[çc][ãa]o qu[íi]mic|tabela peri[óo]dic)/i],
  ['atom', /\b(f[íi]sic|cinem[áa]tic|termodin[âa]mic|eletromagnet|[óo]ptic)/i],
  ['leaf', /\b(biolog|c[ée]lul|ecossistem|gen[ée]tic|fotossintes|ecolog|meio ambiente)/i],
  ['shapes', /\b(matem[áa]tic|geometri|[áa]lgebr|equa[çc][ãa]o|fun[çc][ãa]o|fra[çc][ãa]o|trigonometri|segundo grau)/i],
  ['code', /\b(programa[çc][ãa]o|c[óo]digo|software|algoritm|computa[çc][ãa]o|intelig[êe]ncia artificial)/i],
  ['chart', /\b(marketing|campanh|m[ée]tric|convers[ãa]o|funil|invest|financ|econom|vendas)/i],
  ['globe', /\b(geografi|clima|urbaniza[çc][ãa]o|globaliza[çc][ãa]o|cartografi|planeta|popula[çc][ãa]o)/i],
  ['clock', /\b(hist[óo]ri|linha do tempo|s[ée]culo|revolu[çc][ãa]o|imp[ée]rio|idade m[ée]dia|rotina|produtivid)/i],
]

/** The eyebrow already names the discipline; use it when the title is generic. */
const DISCIPLINE_MOTIF: Array<[MotifName, RegExp]> = [
  ['letters', /^l[íi]ngua portuguesa|^portugu[êe]s|^ingl[êe]s/i],
  ['shapes', /^matem[áa]tic/i],
  ['atom', /^f[íi]sic/i],
  ['flask', /^qu[íi]mic/i],
  ['leaf', /^biolog/i],
  ['clock', /^hist[óo]ri/i],
  ['globe', /^geografi/i],
  ['book', /^filosofi|^sociolog|^artes/i],
  ['chart', /^marketing|^neg[óo]cios|^direito/i],
  ['code', /^tecnologi/i],
]

/**
 * Pick a motif: a precise topical cue wins over the discipline, because
 * "Crônica" should get a window rather than the generic letters mark.
 */
export function inferMotif(...text: Array<string | null | undefined>): MotifName {
  const [title, subtitle, eyebrow, lessonTitle] = text
  const topical = [title, subtitle, lessonTitle].filter(Boolean).join(' ')
  if (topical.trim()) {
    for (const [name, pattern] of TOPIC_KEYWORDS) {
      if (pattern.test(topical)) return name
    }
  }
  if (eyebrow) {
    for (const [name, pattern] of DISCIPLINE_MOTIF) {
      if (pattern.test(eyebrow.trim())) return name
    }
  }
  const everything = text.filter(Boolean).join(' ')
  for (const [name, pattern] of TOPIC_KEYWORDS) {
    if (pattern.test(everything)) return name
  }
  return 'abstract'
}

export function Motif({ name, size = 520 }: { name: MotifName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden focusable="false">
      {MOTIFS[name] ?? MOTIFS.abstract}
    </svg>
  )
}
