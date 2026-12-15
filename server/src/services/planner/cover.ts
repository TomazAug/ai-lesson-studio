/**
 * Cover metadata and the audience firewall.
 *
 * `audience` is planning context only. It shapes vocabulary, complexity,
 * example choice and how much fits on a slide — it must never be rendered.
 * Everything here exists to derive a *category label* for the cover while
 * making it structurally impossible for the audience sentence to leak onto
 * a slide.
 */

export function normalise(text: string): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // combining accents
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/* ------------------------------------------------------------- disciplines */

const DISCIPLINES: Array<[string, RegExp]> = [
  ['Língua Portuguesa', /\b(cronica|conto|romance|poem|poesi|literatur|gramatic|sintax|morfolog|ortograf|redacao|texto|narrativ|interpretacao de texto|classe de palavr|oracao|verbo|substantiv|adjetiv|figuras de linguagem)\b/],
  ['Matemática', /\b(matematic|equacao|equacoes|algebr|geometri|trigonometri|fracao|fracoes|funcao afim|funcao quadratica|segundo grau|primeiro grau|logaritm|probabilidade|estatistic|porcentagem)\b/],
  ['Física', /\b(fisica|cinematic|dinamic|termodinamic|eletromagnet|optic|ondas|energia cinetica|leis de newton|movimento uniforme)\b/],
  ['Química', /\b(quimic|atomo|atomic|molecul|ligacao ionica|ligacao covalente|reacao quimica|tabela periodica|estequiometri|acido|base)\b/],
  ['Biologia', /\b(biolog|celul|citolog|ecossistem|genetic|dna|evolucao das especies|fotossintes|sistema nervoso|ecolog)\b/],
  ['História', /\b(historia|revolucao francesa|revolucao industrial|imperio|feudalism|idade media|guerra mundial|ditadura|colonizacao|republica)\b/],
  ['Geografia', /\b(geografi|relevo|clima|urbanizacao|globalizacao|cartografi|biom|hidrografi|demografi)\b/],
  ['Filosofia', /\b(filosofi|etica|metafisic|epistemolog|socrates|plata|aristotel|existencialism)\b/],
  ['Sociologia', /\b(sociolog|estratificacao social|movimentos sociais|cidadania|cultura e sociedade|durkheim|weber)\b/],
  ['Inglês', /\b(ingles|english|present perfect|simple past|phrasal verb)\b/],
  ['Educação Física', /\b(educacao fisica|esporte|atletism|alongament|condicionamento)\b/],
  ['Artes', /\b(artes|pintura|escultura|renascenca|modernism|musica|teatro)\b/],
  ['Marketing', /\b(marketing|campanha|funil de vendas|seo|midia paga|engajament|conversao|persona|branding)\b/],
  ['Negócios', /\b(negoci|gestao|empreendedor|financ|vendas|lideranca|produtividade|processo comercial)\b/],
  ['Tecnologia', /\b(programacao|codigo|software|algoritm|banco de dados|tecnologia|computacao|inteligencia artificial|api)\b/],
  ['Saúde', /\b(saude|anatomi|enfermagem|nutricao|primeiros socorros|medicament)\b/],
  ['Direito', /\b(direito|juridic|constituicao|codigo civil|processo penal|contrato)\b/],
]

/**
 * Best-effort discipline from the title first (most reliable), then the script.
 * Returns null rather than guessing wildly — an absent eyebrow is fine.
 */
export function inferDiscipline(title: string, script: string): string | null {
  const fromTitle = normalise(title)
  for (const [name, pattern] of DISCIPLINES) {
    if (pattern.test(fromTitle)) return name
  }
  // Only the opening stretch of the script: later chapters drift off-topic.
  const fromScript = normalise(script).slice(0, 2500)
  const hits = new Map<string, number>()
  for (const [name, pattern] of DISCIPLINES) {
    const matches = fromScript.match(new RegExp(pattern.source, 'g'))
    if (matches?.length) hits.set(name, matches.length)
  }
  if (!hits.size) return null
  const [best] = [...hits.entries()].sort((a, b) => b[1] - a[1])
  return best[1] >= 2 ? best[0] : null
}

/* ------------------------------------------------------------ level tokens */

/**
 * A compact, controlled level token pulled out of the audience note.
 *
 * This is the *only* thing the audience field may contribute to a slide, and
 * it is a normalised category token ("3ª SÉRIE"), never the professor's
 * sentence. Anything that does not match one of these shapes yields null.
 */
const LEVEL_PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/\b(\d)\s*[ªa]?\s*s[ée]rie\b/i, (m) => `${m[1]}ª série`],
  [/\b(\d)\s*[ºo]?\s*ano\b/i, (m) => `${m[1]}º ano`],
  [/\bensino\s+m[ée]dio\b/i, () => 'ensino médio'],
  [/\bensino\s+fundamental\b/i, () => 'ensino fundamental'],
  [/\b(gradua[çc][ãa]o|universit[áa]ri[oa]s?)\b/i, () => 'graduação'],
  [/\b(p[óo]s[-\s]gradua[çc][ãa]o|mestrado|doutorado)\b/i, () => 'pós-graduação'],
  [/\biniciant(e|es)\b/i, () => 'iniciantes'],
  [/\bintermedi[áa]ri[oa]s?\b/i, () => 'intermediário'],
  [/\bavan[çc]ad[oa]s?\b/i, () => 'avançado'],
]

export function inferLevelToken(audience: string | null | undefined): string | null {
  if (!audience) return null
  for (const [pattern, format] of LEVEL_PATTERNS) {
    const m = audience.match(pattern)
    if (m) return format(m)
  }
  return null
}

const CONTENT_TYPE_LABEL: Record<string, string> = {
  aula: 'Aula',
  tutorial: 'Tutorial',
  treinamento: 'Treinamento',
  explicacao: 'Explicação',
  apresentacao: 'Apresentação',
  resumo: 'Resumo',
}

/**
 * The cover eyebrow: "LÍNGUA PORTUGUESA · 3ª SÉRIE".
 * Falls back to the content type so the cover always has a category line.
 */
export function buildEyebrow(options: {
  discipline?: string | null
  audience?: string | null
  contentType?: string
}): string {
  const level = inferLevelToken(options.audience)
  const discipline = options.discipline?.trim() || null
  const parts = [discipline ?? CONTENT_TYPE_LABEL[options.contentType ?? 'aula'] ?? 'Aula']
  if (level) parts.push(level)
  return parts.join(' · ')
}

/* -------------------------------------------------------- audience firewall */

/**
 * True when `text` reuses a recognisable chunk of the audience note.
 *
 * Uses 3-word shingles: long enough that a controlled two-word level token
 * ("3ª série") still passes, short enough to catch "para alunos da 3ª série
 * do ensino médio" in any of its rephrasings.
 */
export function leaksAudience(text: string | null | undefined, audience: string | null | undefined): boolean {
  if (!text || !audience) return false
  const haystack = normalise(text)
  const needle = normalise(audience)
  if (!haystack || !needle) return false

  const audienceWords = needle.split(' ').filter((w) => w.length > 1)
  if (audienceWords.length < 2) return false

  // Whole audience reproduced (or the text is a fragment of it).
  if (haystack.includes(needle)) return true
  if (needle.includes(haystack) && haystack.split(' ').length >= 3) return true

  if (audienceWords.length < 3) return false
  for (let i = 0; i + 3 <= audienceWords.length; i++) {
    if (haystack.includes(audienceWords.slice(i, i + 3).join(' '))) return true
  }
  return false
}
