import { Router } from 'express'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { config } from '../config.js'
import { jsonParse } from '../db/index.js'
import {
  chapters as chaptersRepo,
  chapterToDTO,
  planVersions,
  projects as projectsRepo,
  renders as rendersRepo,
  renderToDTO,
  scenes as scenesRepo,
  sceneToDTO,
  voices as voicesRepo,
  voiceToDTO,
  type ProjectRow,
} from '../db/repo.js'
import { slugify } from '../lib/slug.js'
import { ensureProjectDirs, fileExists, projectDir, removeIfExists, toPublicUrl } from '../lib/storage.js'
import { formatClock } from '../lib/ffmpeg.js'
import {
  ASPECTS,
  CAPTION_MODES,
  CONTENT_TYPES,
  NARRATION_STYLES,
  SCENE_TYPES,
  SPEECH_RATES,
  STYLE_PRESETS,
  type Branding,
  type LessonPlan,
  type ProgressState,
  type SceneData,
} from '../types/lesson.js'
import { jobs, planInputFor, applyPlan } from '../services/pipeline.js'
import { planLesson } from '../services/planner/index.js'
import { scriptStats } from '../services/planner/segment.js'
import { asyncHandler, HttpError } from './helpers.js'

const settingsSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  script: z.string().max(config.limits.scriptMaxChars).optional(),
  audience: z.string().max(400).nullable().optional(),
  contentType: z.enum(CONTENT_TYPES).optional(),
  stylePreset: z.enum(STYLE_PRESETS).optional(),
  aspect: z.enum(ASPECTS).optional(),
  language: z.string().max(12).optional(),
  voiceId: z.string().nullable().optional(),
  speechRate: z.enum(SPEECH_RATES).optional(),
  narrationStyle: z.enum(NARRATION_STYLES).optional(),
  captionMode: z.enum(CAPTION_MODES).optional(),
  captionsEnabled: z.boolean().optional(),
  branding: z
    .object({
      logoAssetId: z.string().nullable().optional(),
      logoUrl: z.string().nullable().optional(),
      primary: z.string().max(32).optional(),
      secondary: z.string().max(32).optional(),
      fontFamily: z.string().max(80).optional(),
      displayFontFamily: z.string().max(80).optional(),
      name: z.string().max(80).optional(),
      footer: z.string().max(120).optional(),
      showLogo: z.boolean().optional(),
    })
    .optional(),
})

const sceneSchema = z.object({
  type: z.enum(SCENE_TYPES).optional(),
  narration: z.string().max(8000).optional(),
  title: z.string().max(200).nullable().optional(),
  subtitle: z.string().max(300).nullable().optional(),
  bullets: z.array(z.string().max(200)).max(8).optional(),
  highlight: z.string().max(400).nullable().optional(),
  data: z.record(z.unknown()).optional(),
  chapterId: z.string().nullable().optional(),
  visualDescription: z.string().max(500).nullable().optional(),
  imageSearchQuery: z.string().max(200).nullable().optional(),
})

export function lessonsRouter(userId: () => string) {
  const router = Router()

  const own = (id: string): ProjectRow => {
    const project = projectsRepo.get(id)
    if (!project || project.user_id !== userId()) throw new HttpError(404, 'Aula nao encontrada.')
    return project
  }

  /* ------------------------------------------------------------- listagem */

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const list = projectsRepo.list(userId()).map((p) => {
        const sceneCount = scenesRepo.list(p.id).length
        const render = rendersRepo.latestComplete(p.id)
        return {
          id: p.id,
          title: p.title,
          status: p.status,
          contentType: p.content_type,
          stylePreset: p.style_preset,
          aspect: p.aspect,
          sceneCount,
          durationSec: p.duration_sec,
          durationLabel: p.duration_sec ? formatClock(p.duration_sec) : null,
          thumbUrl: toPublicUrl(p.thumbnail_path),
          videoUrl: toPublicUrl(render?.video_path ?? null),
          error: p.error,
          createdAt: p.created_at,
          updatedAt: p.updated_at,
        }
      })
      res.json({ lessons: list })
    }),
  )

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const parsed = settingsSchema.safeParse(req.body ?? {})
      if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Dados invalidos.')
      const body = parsed.data
      const title = body.title?.trim() || 'Nova aula'
      const defaultVoice = voicesRepo.getDefault(userId())

      const project = projectsRepo.create({
        user_id: userId(),
        title,
        script: body.script ?? '',
        audience: body.audience ?? null,
        content_type: body.contentType ?? 'aula',
        style_preset: body.stylePreset ?? 'educacional',
        aspect: body.aspect ?? '16:9',
        language: body.language ?? 'pt-BR',
        voice_id: body.voiceId ?? defaultVoice?.id ?? null,
        speech_rate: body.speechRate ?? 'natural',
        narration_style: body.narrationStyle ?? 'natural',
        caption_mode: body.captionMode ?? 'discreta',
        captions_enabled: body.captionsEnabled === false ? 0 : 1,
        branding_json: JSON.stringify(body.branding ?? {}),
      })
      ensureProjectDirs(project.id)
      res.status(201).json({ lesson: detail(project) })
    }),
  )

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      res.json({ lesson: detail(own(req.params.id)) })
    }),
  )

  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const parsed = settingsSchema.safeParse(req.body ?? {})
      if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Dados invalidos.')
      const b = parsed.data

      if (b.voiceId) {
        const voice = voicesRepo.get(b.voiceId)
        if (!voice || voice.user_id !== userId()) throw new HttpError(400, 'Voz invalida.')
      }

      const patch: Partial<ProjectRow> = {}
      if (b.title !== undefined) patch.title = b.title
      if (b.script !== undefined) patch.script = b.script
      if (b.audience !== undefined) patch.audience = b.audience
      if (b.contentType !== undefined) patch.content_type = b.contentType
      if (b.stylePreset !== undefined) patch.style_preset = b.stylePreset
      if (b.aspect !== undefined) patch.aspect = b.aspect
      if (b.language !== undefined) patch.language = b.language
      if (b.voiceId !== undefined) patch.voice_id = b.voiceId
      if (b.speechRate !== undefined) patch.speech_rate = b.speechRate
      if (b.narrationStyle !== undefined) patch.narration_style = b.narrationStyle
      if (b.captionMode !== undefined) patch.caption_mode = b.captionMode
      if (b.captionsEnabled !== undefined) patch.captions_enabled = b.captionsEnabled ? 1 : 0
      if (b.branding !== undefined) {
        const current = jsonParse<Branding>(project.branding_json, {})
        patch.branding_json = JSON.stringify({ ...current, ...b.branding })
      }

      const updated = projectsRepo.update(project.id, patch)!
      res.json({ lesson: detail(updated), savedAt: updated.updated_at })
    }),
  )

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      jobs.cancel(project.id)
      await removeIfExists(projectDir(project.id))
      projectsRepo.remove(project.id)
      res.json({ ok: true })
    }),
  )

  router.post(
    '/:id/duplicate',
    asyncHandler(async (req, res) => {
      const source = own(req.params.id)
      const copy = projectsRepo.create({
        user_id: userId(),
        title: `${source.title} (copia)`,
        script: source.script,
        audience: source.audience,
        content_type: source.content_type,
        style_preset: source.style_preset,
        aspect: source.aspect,
        language: source.language,
        voice_id: source.voice_id,
        speech_rate: source.speech_rate,
        narration_style: source.narration_style,
        caption_mode: source.caption_mode,
        captions_enabled: source.captions_enabled,
        branding_json: source.branding_json,
        course_id: source.course_id,
        module_id: source.module_id,
        status: 'draft',
      })
      ensureProjectDirs(copy.id)
      res.status(201).json({ lesson: detail(copy) })
    }),
  )

  /* ------------------------------------------------------------ pipeline */

  router.post(
    '/:id/plan',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      if (!project.script.trim()) throw new HttpError(400, 'Cole o roteiro antes de planejar a aula.')
      const plan: LessonPlan = await planLesson(planInputFor(project), {
        forceHeuristic: req.body?.withoutAi === true,
      })
      applyPlan(project, plan, req.body?.note ?? 'Planejamento manual')
      projectsRepo.update(project.id, { status: 'draft' })
      res.json({ lesson: detail(projectsRepo.get(project.id)!), plan: { warnings: plan.warnings, plannedBy: plan.plannedBy } })
    }),
  )

  router.post(
    '/:id/generate',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      if (!project.script.trim()) throw new HttpError(400, 'Cole o roteiro antes de gerar a aula.')
      const voice = project.voice_id ? voicesRepo.get(project.voice_id) : voicesRepo.getDefault(userId())
      if (!voice) throw new HttpError(400, 'Selecione uma voz antes de gerar a aula.')
      if (voice.status !== 'ready' || !voice.fish_reference_id) {
        throw new HttpError(400, `A voz "${voice.name}" ainda nao esta pronta. Verifique a area Minhas Vozes.`)
      }
      if (jobs.isRunning(project.id)) throw new HttpError(409, 'Esta aula ja esta sendo gerada.')

      const replan = req.body?.replan !== false && scenesRepo.list(project.id).length === 0 ? true : req.body?.replan === true
      const renderId = jobs.enqueue(project.id, {
        plan: replan,
        audio: req.body?.regenerateAudio === true ? 'all' : 'missing',
        slides: req.body?.regenerateSlides === true ? 'all' : 'missing',
        note: 'Gerar aula',
      })
      res.status(202).json({ renderId, lesson: detail(projectsRepo.get(project.id)!) })
    }),
  )

  router.post(
    '/:id/regenerate-visuals',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      if (jobs.isRunning(project.id)) throw new HttpError(409, 'Esta aula ja esta sendo processada.')
      if (!scenesRepo.list(project.id).length) throw new HttpError(400, 'Planeje a aula antes de recriar o visual.')
      const renderId = jobs.enqueue(project.id, { plan: false, audio: 'missing', slides: 'all', note: 'Recriar visual' })
      res.status(202).json({ renderId })
    }),
  )

  router.post(
    '/:id/regenerate-narration',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      if (jobs.isRunning(project.id)) throw new HttpError(409, 'Esta aula ja esta sendo processada.')
      const renderId = jobs.enqueue(project.id, { plan: false, audio: 'all', slides: 'missing', note: 'Regerar narracao' })
      res.status(202).json({ renderId })
    }),
  )

  router.post(
    '/:id/cancel',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const cancelled = jobs.cancel(project.id)
      res.json({ cancelled })
    }),
  )

  router.get('/:id/events', (req, res) => {
    const project = own(req.params.id)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }
    const current = jsonParse<ProgressState | null>(project.progress_json, null)
    if (current) send('progress', { ...current, projectId: project.id })
    send('hello', { projectId: project.id })

    const unsubscribe = jobs.subscribe((state) => {
      if (state.projectId !== project.id) return
      send('progress', state)
      if (['complete', 'error', 'cancelled'].includes(state.stage)) {
        send('done', { ...state, lesson: detail(projectsRepo.get(project.id)!) })
      }
    })
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 15_000)
    req.on('close', () => {
      clearInterval(keepAlive)
      unsubscribe()
      res.end()
    })
  })

  router.get(
    '/:id/renders',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const latest = rendersRepo.latest(project.id)
      res.json({ render: latest ? renderToDTO(latest) : null })
    }),
  )

  /* -------------------------------------------------------------- scenes */

  router.patch(
    '/:id/scenes/:sceneId',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const scene = scenesRepo.get(req.params.sceneId)
      if (!scene || scene.project_id !== project.id) throw new HttpError(404, 'Cena nao encontrada.')
      const parsed = sceneSchema.safeParse(req.body ?? {})
      if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Dados invalidos.')
      const b = parsed.data

      const patch: Record<string, unknown> = {}
      if (b.type !== undefined) patch.type = b.type
      if (b.title !== undefined) patch.title = b.title
      if (b.subtitle !== undefined) patch.subtitle = b.subtitle
      if (b.bullets !== undefined) patch.bullets_json = JSON.stringify(b.bullets)
      if (b.highlight !== undefined) patch.highlight = b.highlight
      if (b.data !== undefined) patch.data_json = JSON.stringify(b.data as SceneData)
      if (b.chapterId !== undefined) patch.chapter_id = b.chapterId
      if (b.visualDescription !== undefined) patch.visual_description = b.visualDescription
      if (b.imageSearchQuery !== undefined) patch.image_query = b.imageSearchQuery

      let narrationChanged = false
      if (b.narration !== undefined && b.narration.trim() !== scene.narration.trim()) {
        patch.narration = b.narration
        narrationChanged = true
      }

      const updated = scenesRepo.update(scene.id, patch)!
      // Only the changed half becomes stale; the other is kept as-is.
      const audioStale = narrationChanged
      const slideStale = Object.keys(patch).some((k) => k !== 'narration')

      res.json({
        scene: sceneToDTO(
          updated,
          chaptersRepo.list(project.id).find((c) => c.id === updated.chapter_id)?.title ?? null,
        ),
        stale: { audio: audioStale, slide: slideStale },
      })
    }),
  )

  router.post(
    '/:id/scenes/:sceneId/regenerate',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const scene = scenesRepo.get(req.params.sceneId)
      if (!scene || scene.project_id !== project.id) throw new HttpError(404, 'Cena nao encontrada.')
      if (jobs.isRunning(project.id)) throw new HttpError(409, 'Esta aula ja esta sendo processada.')

      const wantsAudio = req.body?.audio !== false
      const wantsSlide = req.body?.slide !== false

      if (wantsAudio) {
        // Drop the cached narration so the scene is re-synthesised.
        await removeIfExists(scene.audio_path)
        scenesRepo.update(scene.id, { audio_path: null, audio_hash: null, duration_sec: null, status: 'pending' })
      }
      if (wantsSlide) {
        scenesRepo.update(scene.id, { slide_hash: null })
      }

      const renderId = jobs.enqueue(project.id, {
        plan: false,
        audio: wantsAudio ? 'missing' : 'none',
        slides: wantsSlide ? 'missing' : 'none',
        sceneIds: [scene.id],
        note: `Regenerar cena ${scene.order_index + 1}`,
      })
      res.status(202).json({ renderId })
    }),
  )

  router.post(
    '/:id/scenes/reorder',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const ids = Array.isArray(req.body?.order) ? (req.body.order as string[]) : []
      const existing = scenesRepo.list(project.id)
      if (ids.length !== existing.length) throw new HttpError(400, 'A ordem enviada nao cobre todas as cenas.')
      scenesRepo.reorder(project.id, ids)
      res.json({ lesson: detail(projectsRepo.get(project.id)!) })
    }),
  )

  router.delete(
    '/:id/scenes/:sceneId',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const scene = scenesRepo.get(req.params.sceneId)
      if (!scene || scene.project_id !== project.id) throw new HttpError(404, 'Cena nao encontrada.')
      await removeIfExists(scene.audio_path)
      await removeIfExists(scene.slide_path)
      scenesRepo.remove(scene.id)
      scenesRepo.reorder(project.id, scenesRepo.list(project.id).map((s) => s.id))
      res.json({ lesson: detail(projectsRepo.get(project.id)!) })
    }),
  )

  /* ------------------------------------------------------------ versoes  */

  router.get(
    '/:id/versions',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      res.json({
        versions: planVersions.list(project.id).map((v) => ({
          id: v.id,
          note: v.note,
          createdAt: v.created_at,
          sceneCount: (jsonParse<LessonPlan>(v.plan_json, { scenes: [] } as never).scenes ?? []).length,
        })),
      })
    }),
  )

  router.post(
    '/:id/versions/:versionId/restore',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const version = planVersions.get(req.params.versionId)
      if (!version || version.project_id !== project.id) throw new HttpError(404, 'Versao nao encontrada.')
      const plan = jsonParse<LessonPlan | null>(version.plan_json, null)
      if (!plan) throw new HttpError(400, 'Versao corrompida.')
      applyPlan(project, plan, 'Restauracao de versao')
      res.json({ lesson: detail(projectsRepo.get(project.id)!) })
    }),
  )

  /* ----------------------------------------------------------- downloads */

  const DOWNLOADS: Record<string, { field: 'video_path' | 'audio_path' | 'srt_path' | 'thumb_path'; ext: string; type: string }> = {
    video: { field: 'video_path', ext: 'mp4', type: 'video/mp4' },
    audio: { field: 'audio_path', ext: 'mp3', type: 'audio/mpeg' },
    captions: { field: 'srt_path', ext: 'srt', type: 'application/x-subrip' },
    thumbnail: { field: 'thumb_path', ext: 'jpg', type: 'image/jpeg' },
  }

  router.get(
    '/:id/download/:kind',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const spec = DOWNLOADS[req.params.kind]
      if (!spec) throw new HttpError(404, 'Tipo de download desconhecido.')
      const render = rendersRepo.latestComplete(project.id)
      const source = render?.[spec.field]
      if (!source || !(await fileExists(source))) throw new HttpError(404, 'Arquivo ainda nao disponivel.')
      res.type(spec.type)
      res.download(source, `${slugify(project.title)}.${spec.ext}`)
    }),
  )

  /** Slides as a ZIP built on the fly (stored entries, no extra dependency). */
  router.get(
    '/:id/download/slides.zip',
    asyncHandler(async (req, res) => {
      const project = own(req.params.id)
      const list = scenesRepo.list(project.id).filter((s) => s.slide_path)
      if (!list.length) throw new HttpError(404, 'Nenhum slide renderizado ainda.')
      const files: Array<{ name: string; data: Buffer }> = []
      for (const scene of list) {
        if (!(await fileExists(scene.slide_path))) continue
        files.push({
          name: `slide-${String(scene.order_index + 1).padStart(3, '0')}.png`,
          data: await fsp.readFile(scene.slide_path!),
        })
      }
      const zip = buildStoredZip(files)
      res.setHeader('Content-Type', 'application/zip')
      res.setHeader('Content-Disposition', `attachment; filename="${slugify(project.title)}-slides.zip"`)
      res.send(zip)
    }),
  )

  return router

  function detail(project: ProjectRow) {
    const chapterRows = chaptersRepo.list(project.id)
    const titleById = new Map(chapterRows.map((c) => [c.id, c.title]))
    const sceneRows = scenesRepo.list(project.id)
    const render = rendersRepo.latest(project.id)
    const complete = rendersRepo.latestComplete(project.id)
    const voice = project.voice_id ? voicesRepo.get(project.voice_id) : null
    const stats = scriptStats(project.script, config.wpm)
    const readyScenes = sceneRows.filter((s) => s.duration_sec && s.duration_sec > 0)
    const measuredSec = readyScenes.reduce(
      (n, s) => n + (s.visual_duration_sec ?? (s.duration_sec ?? 0) + config.render.gapMs / 1000),
      0,
    )

    return {
      id: project.id,
      title: project.title,
      script: project.script,
      audience: project.audience,
      contentType: project.content_type,
      stylePreset: project.style_preset,
      aspect: project.aspect,
      language: project.language,
      voiceId: project.voice_id,
      voice: voice ? voiceToDTO(voice) : null,
      speechRate: project.speech_rate,
      narrationStyle: project.narration_style,
      captionMode: project.caption_mode,
      captionsEnabled: Boolean(project.captions_enabled),
      branding: jsonParse<Branding>(project.branding_json, {}),
      objectives: jsonParse<string[]>(project.objectives_json, []),
      status: project.status,
      plannedBy: project.planned_by,
      error: project.error,
      progress: jsonParse<ProgressState | null>(project.progress_json, null),
      createdAt: project.created_at,
      updatedAt: project.updated_at,
      stats: {
        ...stats,
        estimatedLabel: stats.estimatedSeconds ? formatClock(stats.estimatedSeconds) : null,
      },
      measured: {
        sceneCount: sceneRows.length,
        readyCount: readyScenes.length,
        durationSec: measuredSec || null,
        durationLabel: measuredSec ? formatClock(measuredSec) : null,
      },
      chapters: chapterRows.map(chapterToDTO),
      scenes: sceneRows.map((s) => sceneToDTO(s, s.chapter_id ? titleById.get(s.chapter_id) ?? null : null)),
      render: render ? renderToDTO(render) : null,
      result: complete
        ? {
            videoUrl: toPublicUrl(complete.video_path),
            audioUrl: toPublicUrl(complete.audio_path),
            srtUrl: toPublicUrl(complete.srt_path),
            vttUrl: toPublicUrl(complete.vtt_path),
            thumbUrl: toPublicUrl(complete.thumb_path),
            durationSec: complete.duration_sec,
            durationLabel: complete.duration_sec ? formatClock(complete.duration_sec) : null,
            chapters: jsonParse<Array<{ title: string; start: number }>>(complete.chapters_json, []),
            finishedAt: complete.finished_at,
          }
        : null,
      isRunning: jobs.isRunning(project.id),
    }
  }
}

/** Minimal stored (uncompressed) ZIP writer — avoids pulling in a dependency. */
export function buildStoredZip(files: Array<{ name: string; data: Buffer }>): Buffer {
  const chunks: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8')
    const crc = crc32(file.data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8) // stored
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(file.data.length, 18)
    local.writeUInt32LE(file.data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, nameBuf, file.data)

    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(20, 4)
    dir.writeUInt16LE(20, 6)
    dir.writeUInt16LE(0, 8)
    dir.writeUInt16LE(0, 10)
    dir.writeUInt16LE(0, 12)
    dir.writeUInt16LE(0, 14)
    dir.writeUInt32LE(crc, 16)
    dir.writeUInt32LE(file.data.length, 20)
    dir.writeUInt32LE(file.data.length, 24)
    dir.writeUInt16LE(nameBuf.length, 28)
    dir.writeUInt16LE(0, 30)
    dir.writeUInt16LE(0, 32)
    dir.writeUInt16LE(0, 34)
    dir.writeUInt16LE(0, 36)
    dir.writeUInt32LE(0, 38)
    dir.writeUInt32LE(offset, 42)
    central.push(dir, nameBuf)

    offset += local.length + nameBuf.length + file.data.length
  }

  const centralBuf = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)

  return Buffer.concat([...chunks, centralBuf, end])
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
