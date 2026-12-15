/**
 * Render cover variations so the composition can be judged directly.
 *
 *   node scripts/cover-preview.mjs [--aspect 9:16] [--style dark]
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
const OUT = path.resolve(ROOT, arg('out', 'storage/covers'))
const DIMS = ASPECT === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }

/** [file label, lesson title, eyebrow, explicit subtitle (usually none)] */
const CASES = [
  ['cronica', 'Crônica: os olhares do cotidiano — Parte 1', 'Língua Portuguesa · 3ª série', null],
  ['cronica-sem-parte', 'Crônica: os olhares do cotidiano', 'Língua Portuguesa · 3ª série', null],
  ['titulo-simples', 'Introdução ao Marketing Digital', 'Marketing · iniciantes', null],
  ['funcoes', 'Funções do segundo grau — Módulo II', 'Matemática · 9º ano', null],
  ['titulo-longo', 'Como a Revolução Industrial mudou o trabalho no século XIX', 'História · ensino médio', null],
  // These two must NOT render the long text: the budget drops it.
  ['publico-vazando', 'Crônica: os olhares do cotidiano — Parte 1', 'Língua Portuguesa · 3ª série',
    'Para alunos da 3ª série do ensino médio de escolas públicas'],
  ['paragrafo-vazando', 'Crônica: os olhares do cotidiano', 'Língua Portuguesa · 3ª série',
    'Nesta aula vamos entender como o cronista observa o cotidiano e transforma isso em texto literário.'],
]

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: true, args: ['--font-render-hinting=none', '--force-color-profile=srgb'] })
  const context = await browser.newContext({ viewport: DIMS, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const page = await context.newPage()

  await page.goto(`${ORIGIN.replace(/\/$/, '')}/render`, { waitUntil: 'load', timeout: 30_000 })
  await page.waitForFunction('typeof window.__renderSlide === "function"', undefined, { timeout: 30_000 })

  for (const [label, title, eyebrow, subtitle] of CASES) {
    const payload = {
      scene: {
        id: label,
        order: 0,
        type: 'opening',
        title,
        subtitle,
        bullets: [],
        highlight: null,
        data: { kicker: eyebrow },
        chapterTitle: null,
      },
      context: {
        aspect: ASPECT,
        stylePreset: STYLE,
        branding: {},
        lessonTitle: title,
        totalScenes: 12,
        chapterTitles: [],
      },
    }
    await page.evaluate((p) => window.__renderSlide(p), payload)

    // What actually made it onto the cover?
    const rendered = await page.evaluate(() => {
      const pick = (sel) => document.querySelector(sel)?.textContent?.trim() ?? null
      const overflow = (() => {
        const stage = document.querySelector('.slide-stage')
        if (!stage) return 'sem stage'
        const box = stage.getBoundingClientRect()
        for (const el of stage.querySelectorAll('*')) {
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          if (r.right > box.right + 1 || r.bottom > box.bottom + 1) return el.className || el.tagName
        }
        return null
      })()
      return {
        eyebrow: pick('.s-cover__eyebrow'),
        title: pick('.s-cover__title'),
        subtitle: pick('.s-cover__subtitle'),
        part: pick('.s-cover__part'),
        overflow,
      }
    })

    const file = path.join(OUT, `${label}-${ASPECT.replace(':', 'x')}-${STYLE}.png`)
    await page.screenshot({ path: file, type: 'png', animations: 'disabled' })

    const aux = [rendered.eyebrow, rendered.subtitle, rendered.part]
      .filter(Boolean)
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length
    const flags = []
    if (rendered.overflow) flags.push(`ESTOURO(${rendered.overflow})`)
    if (aux > 12) flags.push(`AUX=${aux}`)

    console.log(
      `${flags.length ? 'AVISO ' : '  ok  '} ${label.padEnd(18)} ` +
        `eyebrow=${JSON.stringify(rendered.eyebrow)} title=${JSON.stringify(rendered.title)} ` +
        `sub=${JSON.stringify(rendered.subtitle)} part=${JSON.stringify(rendered.part)} aux=${aux}` +
        (flags.length ? `  <- ${flags.join(' ')}` : ''),
    )
  }

  await browser.close()
  console.log(`\n${CASES.length} capas em ${OUT}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
