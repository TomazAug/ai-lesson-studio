import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'
import { jsonParse, transaction } from '../db/index.js'
import {
  chapters as chaptersRepo,
  projects as projectsRepo,
  renders as rendersRepo,
  scenes as scenesRepo,
  planVersions,
  voices as voicesRepo,
  type ProjectRow,
  type SceneRow,
} from '../db/repo.js'
import { hashOf } from '../lib/ids.js'
import { createLogger } from '../lib/logger.js'
import { slugify } from '../lib/slug.js'
import { ensureProjectDirs, fileExists, projectDir, removeIfExists } from '../lib/storage.js'
import type {
  Branding,
  JobStage,
  LessonPlan,
  PlanInput,
  ProgressState,
  SceneData,
} from '../types/lesson.js'
import { STAGE_LABELS } from '../types/lesson.js'
import { buildCues, writeCaptions } from './captions.js'
import { planLesson } from './planner/index.js'
import { renderSlides, type SlidePayload } from './slides.js'
import { buildTimeline, type Timeline } from './timeline.js'
import { generateAllAudio, settingsFor, type TtsSettings } from './tts.js'
import { buildVideo } from './video.js'

const log = createLogger('pipeline')

/* --------------------------------------------------------------- plan apply */

export function planInputFor(project: ProjectRow): PlanInput {
  return {
    title: project.title,
    script: project.script,
    audience: project.audience,
    contentType: project.content_type as PlanInput['contentType'],
    stylePreset: project.style_preset as PlanInput['stylePreset'],
    aspect: project.aspect as PlanInput['aspect'],
    language: project.language,
  }
}

function narrationKey(narration: string): string {
  return hashOf(narration.replace(/\s+/g, ' ').trim().toLowerCase())
}

/**
 * Persist a plan as chapters + scenes, carrying over audio for any scene whose
 * narration is unchanged. Re-planning therefore never wastes TTS work.
 */
export function applyPlan(project: ProjectRow, plan: LessonPlan, note: string): void {
  const previous = scenesRepo.list(project.id)
  const reusable = new Map<string, SceneRow>()
  for (const s of previous) {
    if (s.audio_path && s.duration_sec) reusable.set(narrationKey(s.narration), s)
  }
  const claimed = new Set<string>()

  transaction(() => {
    planVersions.create(project.id, plan, note)
    scenesRepo.clear(project.id)
    chaptersRepo.clear(project.id)

    const chapterIds = new Map<string, string>()
    plan.chapters.forEach((c, i) => {
      const created = chaptersRepo.create(project.id, c.title, i)
      chapterIds.set(c.title, created.id)
    })

    plan.scenes.forEach((scene, index) => {
      let chapterId: string | null = null
      if (scene.chapter) {
        if (!chapterIds.has(scene.chapter)) {
          const created = chaptersRepo.create(project.id, scene.chapter, chapterIds.size)
          chapterIds.set(scene.chapter, created.id)
        }
        chapterId = chapterIds.get(scene.chapter) ?? null
      }

      const key = narrationKey(scene.narration)
      const carry = !claimed.has(key) ? reusable.get(key) : undefined
      if (carry) claimed.add(key)

      scenesRepo.create({
        project_id: project.id,
        chapter_id: chapterId,
        order_index: index,
        type: scene.type,
        narration: scene.narration,
        title: scene.title ?? null,
        subtitle: scene.subtitle ?? null,
        bullets_json: JSON.stringify(scene.bullets ?? []),
        highlight: scene.highlight ?? null,
        data_json: JSON.stringify(scene.data ?? {}),
        visual_description: scene.visualDescription ?? null,
        image_query: scene.imageSearchQuery ?? null,
        duration_sec: carry?.duration_sec ?? null,
        audio_path: carry?.audio_path ?? null,
        audio_hash: carry?.audio_hash ?? null,
        status: carry ? 'audio_ready' : 'pending',
      })
    })

    projectsRepo.update(project.id, {
      objectives_json: JSON.stringify(plan.objectives ?? []),
      quiz_json: JSON.stringify(plan.quiz ?? []),
      planned_by: plan.plannedBy,
    })
  })

  // Slides from the previous plan no longer describe these scenes.
  void removeIfExists(projectDir(project.id, 'slides')).then(() =>
    fsp.mkdir(projectDir(project.id, 'slides'), { recursive: true }).catch(() => {}),
  )
}

/* ------------------------------------------------------------- slide hashes */

export interface SlideContextInput {
  project: ProjectRow
  chapterTitles: string[]
  totalScenes: number
}

export function slidePayloadFor(scene: SceneRow, ctx: SlideContextInput, chapterTitle: string | null): SlidePayload {
  const branding = jsonParse<Branding>(ctx.project.branding_json, {})
  return {
    scene: {
      id: scene.id,
      order: scene.order_index,
      type: scene.type as SlidePayload['scene']['type'],
      title: scene.title,
      subtitle: scene.subtitle,
      bullets: jsonParse<string[]>(scene.bullets_json, []),
      highlight: scene.highlight,
      data: jsonParse<SceneData>(scene.data_json, {}),
      chapterTitle,
    },
    context: {
      aspect: ctx.project.aspect as SlidePayload['context']['aspect'],
      stylePreset: ctx.project.style_preset as SlidePayload['context']['stylePreset'],
      branding,
      lessonTitle: ctx.project.title,
      totalScenes: ctx.totalScenes,
      chapterTitles: ctx.chapterTitles,
    },
  }
}

export function slideHashFor(payload: SlidePayload): string {
  return hashOf(payload)
}

export function slidePath(projectId: string, order: number): string {
  return path.join(projectDir(projectId, 'slides'), `scene-${String(order).padStart(3, '0')}.png`)
}

/* ------------------------------------------------------------------- runner */

export type JobScope = {
  /** re-run the LessonPlanner before generating */
  plan?: boolean
  /** 'missing' reuses valid audio; 'all' regenerates every scene */
  audio?: 'missing' | 'all' | 'none'
  slides?: 'missing' | 'all' | 'none'
  /** restrict the run to specific scenes (used by "regenerar cena") */
  sceneIds?: string[]
  /** skip video assembly (used when only refreshing assets) */
  video?: boolean
  note?: string
}

export interface JobHandle {
  renderId: string
  projectId: string
  controller: AbortController
}

type Listener = (state: ProgressState & { renderId: string; projectId: string }) => void

class JobRunner {
  private queue: Array<{ renderId: string; projectId: string; scope: JobScope }> = []
  private running = new Map<string, JobHandle>()
  private listeners = new Set<Listener>()

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emit(projectId: string, renderId: string, state: ProgressState) {
    projectsRepo.setProgress(projectId, state)
    for (const fn of this.listeners) {
      try {
        fn({ ...state, renderId, projectId })
      } catch { /* a broken subscriber must not break the pipeline */ }
    }
  }

  isRunning(projectId: string): boolean {
    return [...this.running.values()].some((h) => h.projectId === projectId) ||
      this.queue.some((q) => q.projectId === projectId)
  }

  enqueue(projectId: string, scope: JobScope): string {
    const render = rendersRepo.create(projectId, scope)
    projectsRepo.update(projectId, { status: 'generating', error: null })
    this.emit(projectId, render.id, blankProgress('queued'))
    this.queue.push({ renderId: render.id, projectId, scope })
    queueMicrotask(() => this.pump())
    return render.id
  }

  cancel(projectId: string): boolean {
    let cancelled = false
    this.queue = this.queue.filter((q) => {
      if (q.projectId !== projectId) return true
      rendersRepo.update(q.renderId, { status: 'cancelled', stage: 'cancelled', finished_at: new Date().toISOString() })
      cancelled = true
      return false
    })
    for (const handle of this.running.values()) {
      if (handle.projectId === projectId) {
        handle.controller.abort(new Error('cancelado pelo usuario'))
        cancelled = true
      }
    }
    if (cancelled) projectsRepo.update(projectId, { status: 'draft' })
    return cancelled
  }

  private pump() {
    while (this.running.size < config.render.concurrency && this.queue.length) {
      const job = this.queue.shift()!
      const controller = new AbortController()
      const handle: JobHandle = { ...job, controller }
      this.running.set(job.renderId, handle)
      void this.execute(job.renderId, job.projectId, job.scope, controller.signal)
        .catch(() => {})
        .finally(() => {
          this.running.delete(job.renderId)
          this.pump()
        })
    }
  }

  private async execute(renderId: string, projectId: string, scope: JobScope, signal: AbortSignal) {
    const started = new Date().toISOString()
    rendersRepo.update(renderId, { status: 'running', started_at: started })
    const logLine = (line: string) => {
      log.info(`[aula ${projectId}] ${line}`)
      rendersRepo.appendLog(renderId, line)
    }

    const state: ProgressState = blankProgress('queued')
    const setStage = (stage: JobStage, message?: string, percent?: number) => {
      state.stage = stage
      state.label = STAGE_LABELS[stage]
      if (message !== undefined) state.message = message
      if (percent !== undefined) state.percent = Math.max(state.percent, Math.min(100, percent))
      state.updatedAt = new Date().toISOString()
      rendersRepo.update(renderId, { stage, percent: state.percent })
      this.emit(projectId, renderId, { ...state })
    }
    const bump = (percent: number, message?: string) => {
      state.percent = Math.max(state.percent, Math.min(100, percent))
      if (message !== undefined) state.message = message
      state.updatedAt = new Date().toISOString()
      rendersRepo.update(renderId, { percent: state.percent })
      this.emit(projectId, renderId, { ...state })
    }

    try {
      let project = projectsRepo.get(projectId)
      if (!project) throw new Error('Aula nao encontrada.')
      ensureProjectDirs(projectId)

      /* ---------------------------------------------------------- planning */
      if (scope.plan !== false && (scope.plan || !scenesRepo.list(projectId).length)) {
        setStage('planning', 'Analisando roteiro', 2)
        const plan = await planLesson(planInputFor(project), {
          signal,
          onProgress: (m) => bump(state.percent + 1, m),
        })
        applyPlan(project, plan, scope.note ?? 'Planejamento automatico')
        logLine(`Planejamento concluido — ${plan.scenes.length} cenas, ${plan.chapters.length} capitulos (${plan.plannedBy})`)
        for (const w of plan.warnings ?? []) logLine(`Aviso do planejamento: ${w}`)
        project = projectsRepo.get(projectId)!
      }

      let sceneRows = scenesRepo.list(projectId)
      if (scope.sceneIds?.length) {
        const allow = new Set(scope.sceneIds)
        sceneRows = sceneRows.filter((s) => allow.has(s.id))
      }
      if (!sceneRows.length) throw new Error('Nenhuma cena para processar.')

      const chapterRows = chaptersRepo.list(projectId)
      const chapterTitleById = new Map(chapterRows.map((c) => [c.id, c.title]))
      const ctx: SlideContextInput = {
        project,
        chapterTitles: chapterRows.map((c) => c.title),
        totalScenes: scenesRepo.list(projectId).length,
      }

      /* ------------------------------------------------------------- audio */
      if (scope.audio !== 'none') {
        const voice = project.voice_id ? voicesRepo.get(project.voice_id) : voicesRepo.getDefault(project.user_id)
        if (!voice) throw new Error('Nenhuma voz selecionada para esta aula.')
        if (voice.status !== 'ready' || !voice.fish_reference_id) {
          throw new Error(`A voz "${voice.name}" ainda nao esta pronta para uso.`)
        }
        const settings: TtsSettings = settingsFor(
          voice,
          project.speech_rate as TtsSettings['speechRate'],
          project.narration_style as TtsSettings['narrationStyle'],
        )

        if (scope.audio === 'all') {
          for (const s of sceneRows) {
            await removeIfExists(s.audio_path)
            scenesRepo.update(s.id, { audio_path: null, audio_hash: null, duration_sec: null })
          }
          sceneRows = scenesRepo.list(projectId).filter((s) => sceneRows.some((x) => x.id === s.id))
        }

        state.audio = { done: 0, total: sceneRows.length }
        setStage('generating_audio', `Gerando narracao (0/${sceneRows.length})`, 10)
        const audioResult = await generateAllAudio({
          scenes: sceneRows,
          settings,
          signal,
          onProgress: (done, total, order) => {
            state.audio = { done, total }
            bump(10 + (done / total) * 35, `Narracao ${done}/${total} (cena ${order + 1})`)
          },
        })
        logLine(`Narracao: ${audioResult.generated} gerada(s), ${audioResult.reused} reaproveitada(s)`)
        if (audioResult.failed.length) {
          const detail = audioResult.failed.map((f) => `cena ${f.order + 1}`).join(', ')
          throw new Error(
            `Erro ao gerar narracao (${detail}). As demais cenas foram preservadas — use "Tentar novamente". ` +
              `Detalhe: ${audioResult.failed[0].message}`,
          )
        }
      }

      /* ------------------------------------------------------------ slides */
      sceneRows = scenesRepo.list(projectId)
      const scopedIds = scope.sceneIds?.length ? new Set(scope.sceneIds) : null
      const slideJobs: Array<{ payload: SlidePayload; outFile: string; sceneId: string; hash: string }> = []

      if (scope.slides !== 'none') {
        setStage('generating_slides', 'Preparando elementos visuais', 46)
        for (const scene of sceneRows) {
          const chapterTitle = scene.chapter_id ? chapterTitleById.get(scene.chapter_id) ?? null : null
          const payload = slidePayloadFor(scene, ctx, chapterTitle)
          const hash = slideHashFor(payload)
          const target = slidePath(projectId, scene.order_index)
          const inScope = !scopedIds || scopedIds.has(scene.id)
          const upToDate =
            scope.slides !== 'all' && scene.slide_hash === hash && (await fileExists(scene.slide_path))
          if (inScope && !upToDate) {
            slideJobs.push({ payload, outFile: target, sceneId: scene.id, hash })
          } else if (upToDate && scene.slide_path !== target) {
            scenesRepo.update(scene.id, { slide_path: target })
          }
        }

        state.slides = { done: 0, total: slideJobs.length }
        if (slideJobs.length) {
          await renderSlides({
            scenes: slideJobs.map((j) => ({ payload: j.payload, outFile: j.outFile })),
            aspect: project.aspect as SlidePayload['context']['aspect'],
            signal,
            onProgress: (done, total, sceneId) => {
              const job = slideJobs.find((j) => j.sceneId === sceneId)
              if (job) {
                scenesRepo.update(job.sceneId, { slide_path: job.outFile, slide_hash: job.hash })
              }
              state.slides = { done, total }
              bump(46 + (done / total) * 24, `Slide ${done}/${total}`)
            },
          })
          logLine(`Slides renderizados: ${slideJobs.length}`)
        } else {
          logLine('Slides: todos ja estavam atualizados')
        }
        for (const job of slideJobs) {
          scenesRepo.update(job.sceneId, { slide_path: job.outFile, slide_hash: job.hash })
        }
      }

      // Mark scenes complete once both halves exist.
      for (const scene of scenesRepo.list(projectId)) {
        const ready = Boolean(scene.audio_path && scene.slide_path && scene.duration_sec)
        scenesRepo.update(scene.id, { status: ready ? 'ready' : scene.audio_path ? 'audio_ready' : 'pending' })
      }

      if (scope.video === false) {
        setStage('complete', 'Recursos atualizados', 100)
        rendersRepo.update(renderId, { status: 'complete', finished_at: new Date().toISOString() })
        projectsRepo.update(projectId, { status: 'ready', error: null })
        return
      }

      /* ---------------------------------------------------------- timeline */
      const allScenes = scenesRepo.list(projectId)
      const timeline = buildTimeline(
        allScenes.map((s) => ({
          id: s.id,
          order: s.order_index,
          durationSec: s.duration_sec,
          chapterId: s.chapter_id,
          chapterTitle: s.chapter_id ? chapterTitleById.get(s.chapter_id) ?? null : null,
        })),
        config.render.gapMs / 1000,
        config.render.fps,
      )
      persistTimeline(timeline)
      logLine(`Timeline: ${timeline.entries.length} cenas, ${timeline.totalSec.toFixed(2)}s`)

      const renderable = allScenes.filter((s) => s.audio_path && s.slide_path && (s.duration_sec ?? 0) > 0)
      if (renderable.length !== allScenes.length) {
        const missing = allScenes.filter((s) => !renderable.includes(s)).map((s) => s.order_index + 1)
        throw new Error(`Cenas sem audio ou slide: ${missing.join(', ')}. Gere-as antes de renderizar o video.`)
      }

      /* ---------------------------------------------------------- captions */
      const baseName = slugify(project.title)
      const captionsDir = projectDir(projectId, 'captions')
      const srtPath = path.join(captionsDir, `${baseName}.srt`)
      const vttPath = path.join(captionsDir, `${baseName}.vtt`)
      let srtForBurn: string | null = null

      if (project.captions_enabled) {
        setStage('creating_captions', 'Gerando legendas', 72)
        const entryById = new Map(timeline.entries.map((e) => [e.id, e]))
        const cues = buildCues(
          renderable.map((s) => ({ narration: s.narration, entry: entryById.get(s.id)! })),
        )
        await writeCaptions(cues, srtPath, vttPath)
        srtForBurn = srtPath
        logLine(`Legendas: ${cues.length} blocos`)
      } else {
        await Promise.all([removeIfExists(srtPath), removeIfExists(vttPath)])
      }

      /* ----------------------------------------------------------- render  */
      setStage('rendering', 'Renderizando video', 76)
      const entryById = new Map(timeline.entries.map((e) => [e.id, e]))
      const result = await buildVideo({
        projectId,
        aspect: project.aspect as SlidePayload['context']['aspect'],
        workDir: projectDir(projectId, 'tmp'),
        outDir: projectDir(projectId, 'renders'),
        baseName,
        captionMode: project.captions_enabled
          ? (project.caption_mode as 'discreta' | 'dinamica')
          : 'none',
        srtPath: srtForBurn,
        signal,
        scenes: renderable.map((s) => ({
          order: s.order_index,
          slidePath: s.slide_path!,
          audioPath: s.audio_path!,
          entry: entryById.get(s.id)!,
        })),
        // Step ticks only move the label; the percentage follows the encoder.
        onProgress: (_done, _total, label) => bump(state.percent, label),
        onEncodeProgress: (fraction, label) => bump(76 + fraction * 22, label),
      })

      rendersRepo.update(renderId, {
        status: 'complete',
        stage: 'complete',
        percent: 100,
        video_path: result.videoPath,
        audio_path: result.audioPath,
        srt_path: project.captions_enabled ? srtPath : null,
        vtt_path: project.captions_enabled ? vttPath : null,
        thumb_path: result.thumbPath,
        chapters_json: JSON.stringify(timeline.chapters.map((c) => ({ title: c.title, start: c.start }))),
        duration_sec: result.durationSec,
        finished_at: new Date().toISOString(),
        error: null,
      })
      projectsRepo.update(projectId, {
        status: 'ready',
        duration_sec: result.durationSec,
        thumbnail_path: result.thumbPath,
        error: null,
      })
      for (const chapter of timeline.chapters) {
        if (chapter.id) chaptersRepo.setStart(chapter.id, chapter.start)
      }
      logLine(`Render final concluido — ${result.durationSec.toFixed(2)}s`)
      setStage('complete', 'Aula pronta', 100)
    } catch (err) {
      const aborted = signal.aborted
      const message = aborted ? 'Geracao cancelada.' : (err as Error).message
      log.error(`[aula ${projectId}] ${message}`)
      rendersRepo.update(renderId, {
        status: aborted ? 'cancelled' : 'error',
        stage: aborted ? 'cancelled' : 'error',
        error: message,
        finished_at: new Date().toISOString(),
      })
      rendersRepo.appendLog(renderId, `ERRO: ${message}`)
      projectsRepo.update(projectId, { status: aborted ? 'draft' : 'error', error: aborted ? null : message })
      setStage(aborted ? 'cancelled' : 'error', message)
      throw err
    } finally {
      // Keep clips (they are the render cache) but drop the loose work files.
      await cleanWorkFiles(projectId).catch(() => {})
    }
  }
}

function persistTimeline(timeline: Timeline) {
  for (const entry of timeline.entries) {
    scenesRepo.update(entry.id, {
      start_sec: entry.startSec,
      visual_duration_sec: entry.visualSec,
    })
  }
}

async function cleanWorkFiles(projectId: string) {
  const tmp = projectDir(projectId, 'tmp')
  const files = await fsp.readdir(tmp).catch(() => [] as string[])
  await Promise.all(
    files
      .filter((f) => f !== 'clips')
      .map((f) => fsp.rm(path.join(tmp, f), { force: true, recursive: true }).catch(() => {})),
  )
}

function blankProgress(stage: JobStage): ProgressState {
  return {
    stage,
    label: STAGE_LABELS[stage],
    percent: 0,
    audio: { done: 0, total: 0 },
    slides: { done: 0, total: 0 },
    updatedAt: new Date().toISOString(),
  }
}

export const jobs = new JobRunner()
