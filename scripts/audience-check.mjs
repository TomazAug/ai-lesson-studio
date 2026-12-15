/**
 * Verifies that the audience note stays out of every rendered slide.
 *
 *   node scripts/audience-check.mjs
 *
 * Plans a real lesson through the API with an audience set, then inspects
 * every scene's visible text and renders the cover to confirm what is painted.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
import { createClient } from './lib/client.mjs'

const API = process.env.E2E_API ?? 'http://127.0.0.1:8797'
const WEB = process.env.WEB_ORIGIN ?? 'http://127.0.0.1:5273'
const OUT = path.resolve(ROOT, 'storage/covers')

const TITLE = 'Crônica: os olhares do cotidiano — Parte 1'
const AUDIENCE = 'Alunos da 3ª série do ensino médio de escolas públicas'
const SCRIPT = `Crônica: os olhares do cotidiano

A crônica é um gênero que nasce do dia a dia. O cronista olha para uma cena banal, uma fila de banco, uma conversa no ônibus, e encontra ali algo que merece ser contado. Não é o acontecimento que faz a crônica, é o olhar.

O olhar do cronista

Primeiro o cronista observa uma cena comum. Depois ele escolhe um detalhe que a maioria das pessoas ignorou. A partir daí ele transforma esse detalhe em texto, com humor ou com melancolia.

Existem basicamente três marcas da crônica: a linguagem simples, o tema cotidiano e o tamanho curto.

Para finalizar, lembre-se de que a crônica vive do olhar, não do acontecimento. Treine olhar para o comum como quem vê pela primeira vez.`

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}

let client
async function call(pathname, init = {}) {
  return client.call(pathname, init)
}

const normalise = (t) =>
  (t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function reusesAudience(text) {
  const hay = normalise(text)
  const words = normalise(AUDIENCE).split(' ')
  for (let i = 0; i + 3 <= words.length; i++) {
    if (hay.includes(words.slice(i, i + 3).join(' '))) return words.slice(i, i + 3).join(' ')
  }
  return null
}

async function main() {
  client = await createClient(API)
  console.log('=== O publico-alvo nunca aparece em um slide ===\n')
  console.log(`titulo:  ${TITLE}`)
  console.log(`publico: ${AUDIENCE}\n`)

  const { lesson } = await call('/api/lessons', {
    method: 'POST',
    body: JSON.stringify({ title: TITLE, script: SCRIPT, audience: AUDIENCE, contentType: 'aula' }),
  })
  const planned = await call(`/api/lessons/${lesson.id}/plan`, { method: 'POST', body: JSON.stringify({}) })
  const scenes = planned.lesson.scenes
  console.log(`plano: ${scenes.length} cenas (${planned.plan.plannedBy})\n`)

  // 1. No scene may reuse the audience note anywhere it can be seen.
  let leaked = null
  for (const scene of scenes) {
    const visible = [
      scene.title,
      scene.subtitle,
      scene.highlight,
      ...(scene.bullets ?? []),
      ...Object.values(scene.data ?? {}).flatMap((v) =>
        typeof v === 'string' ? [v] : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : [],
      ),
    ]
      .filter(Boolean)
      .join(' ')
    const hit = reusesAudience(visible)
    if (hit) leaked = `cena ${scene.order + 1}: "${hit}"`
  }
  check('nenhuma cena repete o publico-alvo', !leaked, leaked ?? '')

  // 2. The cover, specifically.
  const cover = scenes[0]
  check('a primeira cena e a capa', cover.type === 'opening')
  check('a capa nao tem subtitulo de narracao', !cover.subtitle || cover.subtitle.split(/\s+/).length <= 8,
    JSON.stringify(cover.subtitle))
  check('a capa tem eyebrow de disciplina', Boolean(cover.data?.kicker), cover.data?.kicker ?? '(nenhum)')

  // 3. What is actually painted.
  const browser = await chromium.launch({ headless: true, args: ['--font-render-hinting=none'] })
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  await page.goto(`${WEB}/render`, { waitUntil: 'load', timeout: 30_000 })
  await page.waitForFunction('typeof window.__renderSlide === "function"', undefined, { timeout: 30_000 })

  await page.evaluate(
    (p) => window.__renderSlide(p),
    {
      scene: {
        id: cover.id,
        order: 0,
        type: 'opening',
        title: cover.title,
        subtitle: cover.subtitle,
        bullets: cover.bullets ?? [],
        highlight: cover.highlight,
        data: cover.data ?? {},
        chapterTitle: null,
      },
      context: {
        aspect: '16:9',
        stylePreset: 'educacional',
        branding: {},
        lessonTitle: planned.lesson.title,
        totalScenes: scenes.length,
        chapterTitles: [],
      },
    },
  )

  const painted = await page.evaluate(() => ({
    all: document.querySelector('.slide-stage')?.innerText ?? '',
    eyebrow: document.querySelector('.s-cover__eyebrow')?.textContent?.trim() ?? null,
    title: document.querySelector('.s-cover__title')?.textContent?.trim() ?? null,
    subtitle: document.querySelector('.s-cover__subtitle')?.textContent?.trim() ?? null,
    part: document.querySelector('.s-cover__part')?.textContent?.trim() ?? null,
  }))

  fs.mkdirSync(OUT, { recursive: true })
  const file = path.join(OUT, 'exemplo-cronica.png')
  await page.screenshot({ path: file, type: 'png', animations: 'disabled' })
  await browser.close()

  console.log('\nO que a capa realmente pinta:')
  console.log(`  eyebrow  ${JSON.stringify(painted.eyebrow)}`)
  console.log(`  titulo   ${JSON.stringify(painted.title)}`)
  console.log(`  subtitulo ${JSON.stringify(painted.subtitle)}`)
  console.log(`  parte    ${JSON.stringify(painted.part)}\n`)

  check('a capa nao pinta o publico-alvo', !reusesAudience(painted.all), reusesAudience(painted.all) ?? '')
  check('titulo decomposto', painted.title === 'Crônica', painted.title ?? '')
  check('subtitulo vindo do titulo', painted.subtitle === 'Os olhares do cotidiano', painted.subtitle ?? '')
  check('parte extraida do titulo', painted.part === 'PARTE 1', painted.part ?? '')
  check('capa sem paragrafo', !/[.!?]\s/.test(painted.all), '')

  const aux = [painted.eyebrow, painted.subtitle, painted.part].filter(Boolean).join(' ').split(/\s+/).filter(Boolean).length
  check('texto auxiliar dentro do orcamento (8-12)', aux <= 12, `${aux} palavras`)

  await call(`/api/lessons/${lesson.id}`, { method: 'DELETE' })

  console.log(`\ncapa salva em ${file}`)
  console.log(failures === 0 ? '\nTODAS as verificacoes passaram.' : `\n${failures} verificacao(oes) FALHARAM.`)
  process.exitCode = failures === 0 ? 0 : 1
}

main().catch((err) => {
  console.error(`ERRO: ${err.message}`)
  process.exitCode = 1
})
