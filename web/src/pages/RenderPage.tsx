import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Slide } from '@/slides/Slide'
import type { SlidePayload } from '@/slides/types'

declare global {
  interface Window {
    __renderSlide?: (payload: SlidePayload) => Promise<void>
    __slideReady?: boolean
  }
}

const BLANK: SlidePayload = {
  scene: {
    id: 'blank',
    order: 0,
    type: 'concept',
    title: null,
    subtitle: null,
    bullets: [],
    highlight: null,
    data: {},
  },
  context: {
    aspect: '16:9',
    stylePreset: 'educacional',
    branding: {},
    lessonTitle: '',
    totalScenes: 1,
    chapterTitles: [],
  },
}

/**
 * Headless render target. The server parks a Chromium page here once and then
 * pushes each scene in via `window.__renderSlide`, which resolves only after
 * fonts, images and layout have settled — so the screenshot is never partial.
 */
export function RenderPage() {
  const [payload, setPayload] = useState<SlidePayload | null>(null)

  useEffect(() => {
    document.documentElement.style.background = 'transparent'
    document.body.style.margin = '0'
    document.body.style.background = 'transparent'
    document.body.style.overflow = 'hidden'

    window.__renderSlide = (next: SlidePayload) =>
      new Promise<void>((resolve) => {
        setPayload(next)
        // Two rAFs → React has committed and the browser has laid out.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            void settle().then(resolve)
          })
        })
      })
    window.__slideReady = true

    return () => {
      delete window.__renderSlide
    }
  }, [])

  if (!payload) return <div style={{ width: 1, height: 1 }} />
  return <Slide payload={payload} />
}

async function settle() {
  try {
    await document.fonts.ready
  } catch { /* fonts API unavailable */ }
  const images = Array.from(document.images)
  await Promise.all(
    images.map((img) =>
      img.complete
        ? img.decode().catch(() => undefined)
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          }),
    ),
  )
  await new Promise((r) => requestAnimationFrame(() => r(null)))
}

/** Used by the standalone render entry so the shell has zero app chrome. */
export function mountRenderPage(el: HTMLElement) {
  createRoot(el).render(<RenderPage />)
}
