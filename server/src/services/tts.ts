import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'
import { scenes as scenesRepo, type SceneRow, type VoiceRow } from '../db/repo.js'
import { probeMedia } from '../lib/ffmpeg.js'
import { hashOf } from '../lib/ids.js'
import { createLogger } from '../lib/logger.js'
import { fileExists, projectDir } from '../lib/storage.js'
import { FishError, synthesize } from './fish.js'
import type { NarrationStyle, SpeechRate } from '../types/lesson.js'

const log = createLogger('tts')

export interface TtsSettings {
  referenceId: string
  model: string
  speechRate: SpeechRate
  narrationStyle: NarrationStyle
}

/**
 * Identity of a rendered narration. Change any of these and the audio must be
 * regenerated; leave them alone and the existing file is reused verbatim.
 */
export function audioHashFor(narration: string, settings: TtsSettings): string {
  return hashOf({
    narration: narration.trim(),
    reference: settings.referenceId,
    model: settings.model,
    rate: settings.speechRate,
    style: settings.narrationStyle,
  })
}

export function settingsFor(voice: VoiceRow, speechRate: SpeechRate, narrationStyle: NarrationStyle): TtsSettings {
  if (!voice.fish_reference_id) {
    throw new Error(`A voz "${voice.name}" ainda nao tem um clone pronto no Fish Audio.`)
  }
  return {
    referenceId: voice.fish_reference_id,
    model: config.fish.model,
    speechRate,
    narrationStyle,
  }
}

export function sceneAudioPath(projectId: string, order: number): string {
  return path.join(projectDir(projectId, 'audio'), `scene-${String(order).padStart(3, '0')}.wav`)
}

export async function sceneNeedsAudio(scene: SceneRow, settings: TtsSettings): Promise<boolean> {
  if (!scene.narration.trim()) return false
  const expected = audioHashFor(scene.narration, settings)
  if (scene.audio_hash !== expected) return true
  if (!scene.duration_sec || scene.duration_sec <= 0) return true
  return !(await fileExists(scene.audio_path))
}

export interface GenerateSceneAudioResult {
  regenerated: boolean
  durationSec: number
  audioPath: string
}

/** Generate (or reuse) the narration for one scene and record its real duration. */
export async function generateSceneAudio(
  scene: SceneRow,
  settings: TtsSettings,
  signal?: AbortSignal,
): Promise<GenerateSceneAudioResult> {
  const expected = audioHashFor(scene.narration, settings)
  const target = sceneAudioPath(scene.project_id, scene.order_index)

  if (!(await sceneNeedsAudio(scene, settings))) {
    log.info(`[cena ${scene.order_index}] audio reaproveitado (${scene.duration_sec?.toFixed(2)}s)`)
    return { regenerated: false, durationSec: scene.duration_sec ?? 0, audioPath: scene.audio_path! }
  }

  log.info(`[cena ${scene.order_index}] TTS iniciado`)
  const started = Date.now()
  const { buffer } = await synthesize({
    text: scene.narration,
    referenceId: settings.referenceId,
    model: settings.model,
    format: 'wav',
    speechRate: settings.speechRate,
    narrationStyle: settings.narrationStyle,
    signal,
  })

  await fsp.mkdir(path.dirname(target), { recursive: true })
  // Write to a temp file first so a crash never leaves a half-written scene.
  const tmp = `${target}.part`
  await fsp.writeFile(tmp, buffer)
  await fsp.rename(tmp, target)

  const info = await probeMedia(target)
  if (!info.hasAudio || info.durationSec <= 0) {
    await fsp.rm(target, { force: true }).catch(() => {})
    throw new FishError('O audio gerado esta vazio ou corrompido.', null, 'server', true)
  }

  scenesRepo.update(scene.id, {
    audio_path: target,
    audio_hash: expected,
    duration_sec: info.durationSec,
    status: scene.slide_path ? 'ready' : 'audio_ready',
    error: null,
  })

  log.info(
    `[cena ${scene.order_index}] TTS concluido — ${info.durationSec.toFixed(2)}s (${((Date.now() - started) / 1000).toFixed(1)}s)`,
  )
  return { regenerated: true, durationSec: info.durationSec, audioPath: target }
}

export interface GenerateAllInput {
  scenes: SceneRow[]
  settings: TtsSettings
  signal?: AbortSignal
  onProgress?: (done: number, total: number, sceneOrder: number) => void
  /** called when a scene fails so the run can continue and report per-scene */
  onSceneError?: (scene: SceneRow, error: Error) => void
}

export interface GenerateAllResult {
  generated: number
  reused: number
  failed: Array<{ sceneId: string; order: number; message: string }>
}

/**
 * Scene-by-scene narration with bounded concurrency. A failure on one scene
 * never discards the scenes that already succeeded.
 */
export async function generateAllAudio(input: GenerateAllInput): Promise<GenerateAllResult> {
  const list = [...input.scenes].sort((a, b) => a.order_index - b.order_index)
  const result: GenerateAllResult = { generated: 0, reused: 0, failed: [] }
  let cursor = 0
  let done = 0

  const workerCount = Math.max(1, Math.min(config.render.ttsConcurrency, list.length))
  const workers = Array.from({ length: workerCount }, async () => {
    for (;;) {
      input.signal?.throwIfAborted()
      const index = cursor++
      if (index >= list.length) return
      const scene = list[index]
      try {
        const outcome = await generateSceneAudio(scene, input.settings, input.signal)
        if (outcome.regenerated) result.generated++
        else result.reused++
      } catch (err) {
        if (input.signal?.aborted) throw err
        const message = (err as Error).message
        log.error(`[cena ${scene.order_index}] falha no TTS: ${message}`)
        scenesRepo.update(scene.id, { status: 'error', error: message })
        result.failed.push({ sceneId: scene.id, order: scene.order_index, message })
        input.onSceneError?.(scene, err as Error)
      } finally {
        done++
        input.onProgress?.(done, list.length, scene.order_index)
      }
    }
  })

  await Promise.all(workers)
  return result
}
