/**
 * Render one sample slide per layout so the design system can be reviewed
 * without generating a whole lesson.
 *
 *   node scripts/slide-preview.mjs [--aspect 9:16] [--style dark] [--out dir]
 *
 * Requires the web dev server (or a production build) to be reachable.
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
const OUT = path.resolve(ROOT, arg('out', 'storage/preview'))
const DIMS = ASPECT === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }

const SAMPLES = [
  ['opening', { title: 'Introdução ao Marketing Digital', subtitle: 'Para quem está começando do zero', data: { kicker: 'Aula' } }],
  ['section', { title: 'Como medir resultados', data: { sectionNumber: '03' } }],
  ['concept', { title: 'Conteúdo é o combustível', highlight: 'Um bom artigo alimenta todos os outros canais.', data: { kicker: 'Conceito' } }],
  ['definition', { data: { term: 'Taxa de conversão', definition: 'A proporção de visitantes que realizam a ação que você espera deles.' } }],
  ['example', { title: 'Uma loja de material esportivo', data: { note: 'Ela publica um vídeo sobre como escolher o tênis certo.' }, bullets: ['Topo do funil', 'Conteúdo gratuito'] }],
  ['comparison', { title: 'Alcance × Engajamento', data: {
    left: { label: 'Alcance', title: 'Quantas pessoas viram', items: ['Mede exposição', 'Cresce com investimento', 'Fácil de inflar'] },
    right: { label: 'Engajamento', title: 'Quantas reagiram', items: ['Mede interesse', 'Depende do conteúdo', 'Difícil de fingir'] },
  } }],
  ['process', { title: 'Do visitante ao cliente', data: { steps: [
    { label: 'Visita' }, { label: 'Cadastro' }, { label: 'Nutrição' }, { label: 'Proposta' }, { label: 'Cliente' },
  ] } }],
  ['timeline', { title: 'A evolução do canal', data: { timeline: [
    { marker: 'Mês 1', title: 'Definir o público', detail: 'Uma persona só' },
    { marker: 'Mês 2', title: 'Publicar com constância' },
    { marker: 'Mês 3', title: 'Medir e ajustar' },
  ] } }],
  ['numbers', { title: 'O resultado do trimestre', data: { stats: [
    { value: '50.000', label: 'Pessoas' }, { value: 'R$ 87', label: 'Por dia' },
  ] } }],
  ['list', { title: 'O que define o resultado?', bullets: ['Público', 'Mensagem', 'Canal'] }],
  ['quote', { data: { quote: 'Marketing digital não é um truque. É um sistema.', attribution: 'Regra número um' } }],
  ['diagram', { title: 'Como o conteúdo circula', data: { steps: [
    { label: 'Artigo' }, { label: 'Post' }, { label: 'E-mail' }, { label: 'Venda' },
  ] } }],
  ['question', { data: { question: 'Você mediria seguidores ou clientes conquistados?' } }],
  ['recap', { title: 'Até aqui você aprendeu', data: { checklist: ['O que é cada canal', 'Como funciona o funil', 'O que medir'] } }],
  ['closing', { title: 'Comece pequeno', highlight: 'No próximo módulo: montando o calendário editorial.', bullets: ['Um canal por vez', 'Meça sempre'] }],
]

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: true, args: ['--font-render-hinting=none', '--force-color-profile=srgb'] })
  const context = await browser.newContext({ viewport: DIMS, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const page = await context.newPage()

  const url = `${ORIGIN.replace(/\/$/, '')}/render`
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 })
  await page.waitForFunction('typeof window.__renderSlide === "function"', undefined, { timeout: 30_000 })

  for (const [i, [type, scene]] of SAMPLES.entries()) {
    const payload = {
      scene: {
        id: type,
        order: i,
        type,
        title: scene.title ?? null,
        subtitle: scene.subtitle ?? null,
        bullets: scene.bullets ?? [],
        highlight: scene.highlight ?? null,
        data: scene.data ?? {},
        chapterTitle: type === 'opening' || type === 'section' ? null : 'Os principais canais',
      },
      context: {
        aspect: ASPECT,
        stylePreset: STYLE,
        branding: { name: 'Lesson Studio', footer: 'exemplo.com.br' },
        lessonTitle: 'Introdução ao Marketing Digital',
        totalScenes: SAMPLES.length,
        chapterTitles: ['Introdução', 'Os principais canais', 'Como medir resultados'],
      },
    }
    await page.evaluate((p) => window.__renderSlide(p), payload)

    // Fail loudly if a layout paints outside the safe stage.
    const overflow = await page.evaluate(() => {
      const stage = document.querySelector('.slide-stage')
      if (!stage) return 'sem stage'
      const box = stage.getBoundingClientRect()
      for (const el of stage.querySelectorAll('*')) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        if (r.right > box.right + 1 || r.bottom > box.bottom + 1 || r.left < box.left - 1 || r.top < box.top - 1) {
          return `${el.className || el.tagName} sai do slide`
        }
      }
      return null
    })

    const file = path.join(OUT, `${String(i).padStart(2, '0')}-${type}-${ASPECT.replace(':', 'x')}-${STYLE}.png`)
    await page.screenshot({ path: file, type: 'png', animations: 'disabled' })
    console.log(`${overflow ? 'AVISO ' : '  ok  '} ${type.padEnd(11)} ${path.basename(file)}${overflow ? `  <- ${overflow}` : ''}`)
  }

  await browser.close()
  console.log(`\n${SAMPLES.length} slides em ${OUT}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
