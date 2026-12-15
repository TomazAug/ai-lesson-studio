import { Router } from 'express'
import { config } from '../config.js'
import { formatClock } from '../lib/ffmpeg.js'
import { ffmpegStatus } from '../lib/ffmpeg.js'
import { fishStatus, getCredit } from '../services/fish.js'
import { llmStatus } from '../services/llm/index.js'
import { slidesRendererStatus } from '../services/slides.js'
import { scriptStats } from '../services/planner/segment.js'
import { buildEyebrow, inferDiscipline } from '../services/planner/cover.js'
import {
  ASPECTS,
  CAPTION_MODES,
  CONTENT_TYPES,
  NARRATION_STYLES,
  SPEECH_RATES,
  STYLE_PRESETS,
} from '../types/lesson.js'
import { asyncHandler } from './helpers.js'
import { CONSENT_TEXT } from './voices.js'

export function systemRouter() {
  const router = Router()

  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const ff = await ffmpegStatus()
      res.json({
        ok: Boolean(ff.ffmpeg.path && ff.ffprobe.path),
        version: '0.1.0',
        env: config.env,
      })
    }),
  )

  /** Everything the Settings screen needs. No secret is ever returned in full. */
  router.get(
    '/status',
    asyncHandler(async (_req, res) => {
      const [ff, slides] = await Promise.all([ffmpegStatus(), slidesRendererStatus()])
      const fish = fishStatus()
      res.json({
        ffmpeg: ff,
        slides,
        fish,
        llm: llmStatus(),
        render: {
          concurrency: config.render.concurrency,
          fps: config.render.fps,
          crf: config.render.crf,
          preset: config.render.preset,
          audioBitrate: config.render.audioBitrate,
          transitionSec: config.render.transitionSec,
          gapMs: config.render.gapMs,
        },
        limits: config.limits,
        consentText: CONSENT_TEXT,
        options: {
          contentTypes: CONTENT_TYPES,
          stylePresets: STYLE_PRESETS,
          aspects: ASPECTS,
          speechRates: SPEECH_RATES,
          narrationStyles: NARRATION_STYLES,
          captionModes: CAPTION_MODES,
        },
        ready: {
          ffmpeg: Boolean(ff.ffmpeg.path && ff.ffprobe.path),
          renderer: slides.available,
          voice: fish.configured,
          planner: true,
        },
      })
    }),
  )

  router.get(
    '/fish/credit',
    asyncHandler(async (_req, res) => {
      res.json({ credit: await getCredit() })
    }),
  )

  router.post(
    '/script/stats',
    asyncHandler(async (req, res) => {
      const script = String(req.body?.script ?? '')
      const title = String(req.body?.title ?? '')
      const audience = req.body?.audience ? String(req.body.audience) : null
      const contentType = String(req.body?.contentType ?? 'aula')
      const stats = scriptStats(script, config.wpm)
      res.json({
        ...stats,
        estimatedLabel: stats.estimatedSeconds ? formatClock(stats.estimatedSeconds) : null,
        // Cover metadata so the wizard preview matches the rendered cover.
        // Only the category label is derived here; the audience note itself
        // is never returned for display.
        cover: {
          eyebrow: buildEyebrow({
            discipline: inferDiscipline(title, script),
            audience,
            contentType,
          }),
        },
      })
    }),
  )

  return router
}
