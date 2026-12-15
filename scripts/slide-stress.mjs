/**
 * Stress test do sistema de slides.
 *
 *   node scripts/slide-stress.mjs [--aspect 9:16] [--style dark] [--save]
 *
 * Renderiza cada layout com conteudo REALISTA e longo — o tipo de texto que o
 * planejador de verdade produz — e reporta qualquer elemento que:
 *   - passe da area util do slide (estouro / corte);
 *   - fique numa coluna estreita demais para o proprio tamanho de fonte.
 *
 * O preview normal usa conteudo curto e bem-comportado, entao nao pega essa
 * classe de defeito. Este pega.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const ASPECT = arg('aspect', '16:9')
const STYLE = arg('style', 'educacional')
const ORIGIN = arg('origin', process.env.WEB_ORIGIN || 'http://127.0.0.1:5273')
const SAVE = process.argv.includes('--save')
const OUT = path.resolve(ROOT, 'storage/stress')
const DIMS = ASPECT === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }

/** Modo --extremo: texto muito além do que o guard permite, para provar que
 *  a rede de segurança segura mesmo o pior caso vindo de uma edição manual. */
const EXTREME = process.argv.includes('--extremo')
const x = (normal, extremo) => (EXTREME ? extremo : normal)

const NOTE_BASE =
  'Imagine que um escritor observe uma dessas cenas com mais atenção e, a partir dela, produza um texto curto que revele algo sobre a vida de quem passa ali todos os dias.'
const TITLE_BASE = 'São situações comuns, não são?'
const HIGHLIGHT_BASE =
  'O que transforma uma cena banal em crônica não é o acontecimento em si, mas a atenção de quem observa.'
const DEF_BASE =
  'É o conjunto de regras, condições e restrições associadas a determinada categoria, incluindo prazos, penalidades e possibilidades de alteração.'

const LONG_NOTE = x(NOTE_BASE, NOTE_BASE + ' ' + NOTE_BASE)
const LONG_TITLE = x(TITLE_BASE, 'São situações absolutamente comuns do cotidiano de qualquer pessoa, não são mesmo?')
const LONG_HIGHLIGHT = x(HIGHLIGHT_BASE, HIGHLIGHT_BASE + ' ' + HIGHLIGHT_BASE)
const LONG_DEF = x(DEF_BASE, DEF_BASE + ' ' + DEF_BASE)

/** Cada caso é o pior cenário plausível para aquele layout. */
const CASES = [
  ['opening', { title: 'Crônica: os olhares do cotidiano — Parte 1', data: { kicker: 'Língua Portuguesa · 3ª série' } }],
  ['section', { title: 'Como o cronista transforma o comum em texto', data: { sectionNumber: '03' } }],
  ['concept', { title: LONG_TITLE, highlight: LONG_HIGHLIGHT, data: { kicker: 'Conceito' } }],
  ['concept', { title: LONG_TITLE, data: { note: LONG_NOTE } }],
  ['definition', { data: { term: 'Classe tarifária ampliada', definition: LONG_DEF } }],
  // Este é exatamente o slide que apareceu quebrado.
  ['example', { title: LONG_TITLE, data: { note: LONG_NOTE }, bullets: ['Observação atenta do cotidiano', 'Texto curto e simples'] }],
  ['example', { title: 'Um exemplo', data: { note: LONG_NOTE } }],
  ['comparison', { title: 'Alcance × Engajamento na prática do dia a dia', data: {
    left: { label: 'Alcance', title: 'Quantas pessoas viram o conteúdo', items: ['Mede exposição bruta', 'Cresce com investimento pago', 'Fácil de inflar artificialmente'] },
    right: { label: 'Engajamento', title: 'Quantas realmente reagiram', items: ['Mede interesse verdadeiro', 'Depende da qualidade', 'Difícil de fingir'] },
  } }],
  ['process', { title: 'Do visitante desconhecido até o cliente fiel', data: { steps: [
    { label: 'Visita ao site', detail: 'Primeiro contato' }, { label: 'Cadastro na lista', detail: 'Deixa o e-mail' },
    { label: 'Nutrição por e-mail', detail: 'Sequência automática' }, { label: 'Proposta comercial', detail: 'Oferta direta' },
    { label: 'Cliente ativo', detail: 'Compra concluída' }, { label: 'Recompra', detail: 'Fidelização' },
  ] }, highlight: 'Cada etapa tem uma métrica própria e um conteúdo próprio.' }],
  ['timeline', { title: 'A evolução do canal ao longo do primeiro ano', data: { timeline: [
    { marker: 'Mês 1', title: 'Definir o público e a persona', detail: 'Uma persona só, bem específica' },
    { marker: 'Mês 2', title: 'Publicar com constância', detail: 'Duas vezes por semana' },
    { marker: 'Mês 3', title: 'Medir e ajustar a rota', detail: 'Uma métrica principal' },
    { marker: 'Mês 6', title: 'Abrir o segundo canal', detail: 'Só depois de dominar o primeiro' },
    { marker: 'Ano 1', title: 'Escalar o que funcionou', detail: 'Investimento pago' },
  ] } }],
  ['numbers', { title: 'O resultado consolidado do último trimestre', data: { stats: [
    { value: '50.000', label: 'Pessoas alcançadas', detail: 'no período todo' },
    { value: 'R$ 87', label: 'Custo por dia', detail: 'média do trimestre' },
    { value: '12%', label: 'Taxa de conversão', detail: 'acima da meta' },
  ] }, highlight: 'Números sozinhos não dizem nada sem o contexto da decisão.' }],
  ['list', { title: 'O que realmente define o resultado de uma campanha', bullets: [
    'Público bem definido', 'Mensagem clara e específica', 'Canal adequado ao momento',
    'Orçamento compatível', 'Medição desde o primeiro dia',
  ] }],
  ['list', { title: 'Três marcas da crônica', bullets: ['Linguagem simples', 'Tema cotidiano', 'Tamanho curto'] }],
  ['quote', { data: { quote: 'Não é o acontecimento que faz a crônica, é o olhar de quem observa a cena.', attribution: 'Regra número um' } }],
  ['diagram', { title: 'Como o conteúdo circula entre os canais', data: { steps: [
    { label: 'Artigo no blog' }, { label: 'Post na rede' }, { label: 'E-mail semanal' }, { label: 'Venda' },
  ] } }],
  ['question', { data: { question: 'Você mediria seguidores ou clientes efetivamente conquistados no fim do mês?', prompt: 'Pense em qual desses números muda a sua próxima decisão.' } }],
  ['recap', { title: 'Até aqui você aprendeu', data: { checklist: [
    'O que é cada canal e para que serve', 'Como funciona o funil de vendas',
    'Quais métricas realmente importam', 'Como escolher uma métrica principal',
  ] } }],
  ['closing', { title: 'Comece pequeno e meça sempre', highlight: 'No próximo módulo vamos montar o calendário editorial completo.', bullets: ['Um canal por vez', 'Noventa dias de constância', 'Uma métrica principal'] }],
]

async function main() {
  if (SAVE) fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: true, args: ['--font-render-hinting=none', '--force-color-profile=srgb'] })
  const context = await browser.newContext({ viewport: DIMS, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const page = await context.newPage()

  await page.goto(`${ORIGIN.replace(/\/$/, '')}/render`, { waitUntil: 'load', timeout: 30_000 })
  await page.waitForFunction('typeof window.__renderSlide === "function"', undefined, { timeout: 30_000 })

  let problems = 0

  for (const [i, [type, scene]] of CASES.entries()) {
    const payload = {
      scene: {
        id: `${type}-${i}`,
        order: i,
        type,
        title: scene.title ?? null,
        subtitle: scene.subtitle ?? null,
        bullets: scene.bullets ?? [],
        highlight: scene.highlight ?? null,
        data: scene.data ?? {},
        chapterTitle: type === 'opening' || type === 'section' ? null : 'O olhar do cronista',
      },
      context: {
        aspect: ASPECT,
        stylePreset: STYLE,
        branding: {},
        lessonTitle: 'Crônica: os olhares do cotidiano — Parte 1',
        totalScenes: CASES.length,
        chapterTitles: ['Introdução', 'O olhar do cronista', 'Na prática'],
      },
    }
    await page.evaluate((p) => window.__renderSlide(p), payload)

    const report = await page.evaluate(() => {
      const stage = document.querySelector('.slide-stage')
      const body = document.querySelector('.slide-body')
      if (!stage || !body) return { fatal: 'sem stage' }
      const stageBox = stage.getBoundingClientRect()
      const issues = []

      // 1. Algo pintado fora da area do slide (corte visivel).
      for (const el of stage.querySelectorAll('*')) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const cls = (typeof el.className === 'string' ? el.className : '') || el.tagName
        if (r.top < stageBox.top - 1) issues.push(`CORTE-TOPO ${cls.trim().split(/\s+/)[0]}`)
        else if (r.bottom > stageBox.bottom + 1) issues.push(`CORTE-BASE ${cls.trim().split(/\s+/)[0]}`)
        else if (r.left < stageBox.left - 1 || r.right > stageBox.right + 1) issues.push(`CORTE-LADO ${cls.trim().split(/\s+/)[0]}`)
      }

      // 2. Quanto a rede de seguranca precisou encolher. Nao e falha por si so,
      //    mas encolher muito indica layout ou texto mal dimensionado.
      const fitEl = document.querySelector('.slide-fit')
      const fit = fitEl ? parseFloat(getComputedStyle(fitEl).getPropertyValue('--s-fit')) || 1 : 1
      if (fit < 0.75) issues.push(`ENCOLHEU-DEMAIS ${fit.toFixed(2)}`)

      // 3. Coluna estreita demais para a fonte usada: menos de ~12 caracteres
      //    por linha e ilegivel e denuncia largura calculada em unidade errada.
      for (const el of stage.querySelectorAll('p, .s-card__title, .s-list__text, .s-versus__item, .s-flow__label')) {
        const text = (el.textContent ?? '').trim()
        if (text.length < 40) continue
        const fs = parseFloat(getComputedStyle(el).fontSize) || 16
        const w = el.getBoundingClientRect().width
        const charsPerLine = w / (fs * 0.5) // ~0.5em por caractere
        if (charsPerLine < 12) {
          const cls = (typeof el.className === 'string' ? el.className : '') || el.tagName
          issues.push(`COLUNA-ESTREITA ${cls.trim().split(/\s+/)[0]} ${Math.round(charsPerLine)}ch @${Math.round(fs)}px`)
        }
      }

      return { issues: [...new Set(issues)], fit }
    })

    const bad = report.fatal ? [report.fatal] : report.issues
    const fitNote = report.fit && report.fit < 0.999 ? `  (ajuste ${report.fit.toFixed(2)}x)` : ''
    if (bad.length) problems++
    console.log(
      `${bad.length ? 'FALHA' : '  ok '} ${type.padEnd(11)} ${(scene.title ?? scene.data?.term ?? scene.data?.question ?? '').slice(0, 34).padEnd(34)}` +
        (bad.length ? `  <- ${bad.slice(0, 3).join(' | ')}` : fitNote),
    )

    if (SAVE) {
      await page.screenshot({
        path: path.join(OUT, `${String(i).padStart(2, '0')}-${type}-${ASPECT.replace(':', 'x')}-${STYLE}${bad.length ? '-FALHA' : ''}.png`),
        type: 'png',
        animations: 'disabled',
      })
    }
  }

  await browser.close()
  console.log(`\n${problems === 0 ? 'Nenhum problema de layout.' : `${problems} de ${CASES.length} casos com problema.`}`)
  process.exitCode = problems === 0 ? 0 : 1
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
