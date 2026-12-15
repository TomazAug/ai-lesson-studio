import fsp from 'node:fs/promises'
import path from 'node:path'
import type { Browser, Page } from 'playwright-core'
import { config, resolveWebOrigin } from '../config.js'
import { RENDER_COOKIE, RENDER_TOKEN } from '../lib/auth.js'
import { createLogger } from '../lib/logger.js'
import type { Aspect, Branding, LessonSceneDTO, StylePreset } from '../types/lesson.js'

const log = createLogger('slides')

export const DIMENSIONS: Record<Aspect, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
}

export interface SlideContext {
  aspect: Aspect
  stylePreset: StylePreset
  branding: Branding
  lessonTitle: string
  totalScenes: number
  chapterTitles: string[]
}

export interface SlidePayload {
  scene: Pick<
    LessonSceneDTO,
    'id' | 'order' | 'type' | 'title' | 'subtitle' | 'bullets' | 'highlight' | 'data' | 'chapterTitle'
  >
  context: SlideContext
}

let browserPromise: Promise<Browser> | null = null

async function loadPlaywright() {
  try {
    return await import('playwright')
  } catch {
    return await import('playwright-core')
  }
}

export async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = (async () => {
      const pw: any = await loadPlaywright()
      const chromium = pw.chromium
      log.info('iniciando Chromium para renderizar slides')
      return chromium.launch({
        headless: true,
        args: [
          '--font-render-hinting=none',
          '--disable-lcd-text',
          '--force-color-profile=srgb',
          '--hide-scrollbars',
          '--disable-dev-shm-usage',
        ],
      })
    })().catch((err) => {
      browserPromise = null
      throw new Error(
        `Nao foi possivel iniciar o Chromium: ${(err as Error).message}. ` +
          'Rode "npx playwright install chromium".',
      )
    })
  }
  return browserPromise
}

export async function closeBrowser() {
  if (!browserPromise) return
  const b = await browserPromise.catch(() => null)
  browserPromise = null
  await b?.close().catch(() => {})
}

export async function slidesRendererStatus() {
  try {
    const pw: any = await loadPlaywright()
    const exe = pw.chromium.executablePath?.()
    return { available: Boolean(exe), executablePath: exe ?? null, origin: resolveWebOrigin() }
  } catch (err) {
    return { available: false, executablePath: null, origin: resolveWebOrigin(), error: (err as Error).message }
  }
}

/**
 * A page parked on the render shell. Slides are pushed into it via
 * `window.__renderSlide`, which avoids a navigation (and a font reflow) per scene.
 */
class SlidePage {
  constructor(readonly page: Page, readonly aspect: Aspect) {}

  static async create(aspect: Aspect): Promise<SlidePage> {
    const browser = await getBrowser()
    const dims = DIMENSIONS[aspect]
    const context = await browser.newContext({
      viewport: dims,
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      colorScheme: 'light',
    })
    // The renderer authenticates with the boot token so it can load the
    // render page and any media the slides reference.
    const origin = new URL(resolveWebOrigin())
    await context.addCookies([
      {
        name: RENDER_COOKIE,
        value: RENDER_TOKEN,
        domain: origin.hostname,
        path: '/',
        httpOnly: true,
        secure: origin.protocol === 'https:',
        sameSite: 'Lax',
      },
    ])

    const page = await context.newPage()
    page.on('console', (msg) => {
      if (msg.type() === 'error') log.warn(`console do slide: ${msg.text()}`)
    })
    const url = `${origin.origin}/render`
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 30_000 })
    } catch (err) {
      await context.close().catch(() => {})
      throw new Error(
        `Nao consegui abrir a pagina de render em ${url} (${(err as Error).message}). ` +
          'Verifique se o frontend esta rodando ou defina WEB_ORIGIN.',
      )
    }
    await page.waitForFunction('typeof window.__renderSlide === "function"', undefined, { timeout: 30_000 })
    return new SlidePage(page, aspect)
  }

  async shoot(payload: SlidePayload, outFile: string): Promise<string> {
    await this.page.evaluate((p) => (globalThis as any).__renderSlide(p), payload as unknown as Record<string, unknown>)
    await fsp.mkdir(path.dirname(outFile), { recursive: true })
    await this.page.screenshot({ path: outFile, type: 'png', animations: 'disabled', caret: 'hide' })
    return outFile
  }

  async close() {
    await this.page.context().close().catch(() => {})
  }
}

export interface RenderSlidesInput {
  scenes: Array<{ payload: SlidePayload; outFile: string }>
  aspect: Aspect
  signal?: AbortSignal
  onProgress?: (done: number, total: number, sceneId: string) => void
}

/** Render a batch of slides using a small pool of parked pages. */
export async function renderSlides(input: RenderSlidesInput): Promise<void> {
  if (!input.scenes.length) return
  const poolSize = Math.max(1, Math.min(config.render.slideConcurrency, input.scenes.length))
  const pool: SlidePage[] = []
  try {
    for (let i = 0; i < poolSize; i++) pool.push(await SlidePage.create(input.aspect))

    let cursor = 0
    let done = 0
    const workers = pool.map(async (slidePage) => {
      for (;;) {
        input.signal?.throwIfAborted()
        const index = cursor++
        if (index >= input.scenes.length) return
        const job = input.scenes[index]
        await slidePage.shoot(job.payload, job.outFile)
        done++
        input.onProgress?.(done, input.scenes.length, job.payload.scene.id)
      }
    })
    await Promise.all(workers)
  } finally {
    await Promise.all(pool.map((p) => p.close()))
  }
}

export async function renderSingleSlide(payload: SlidePayload, outFile: string, aspect: Aspect): Promise<string> {
  await renderSlides({ scenes: [{ payload, outFile }], aspect })
  return outFile
}
