import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'
import { ffmpeg, gainForTarget, measureLoudness, parseEncodeTime, probeDuration, probeMedia, writeConcatList } from '../lib/ffmpeg.js'
import { hashOf } from '../lib/ids.js'
import { fileExists } from '../lib/storage.js'
import { createLogger } from '../lib/logger.js'
import type { Aspect, CaptionMode } from '../types/lesson.js'
import { DIMENSIONS } from './slides.js'
import type { TimelineEntry } from './timeline.js'

const log = createLogger('video')

export interface SceneClipInput {
  order: number
  slidePath: string
  audioPath: string
  entry: TimelineEntry
}

export interface BuildVideoInput {
  projectId: string
  aspect: Aspect
  scenes: SceneClipInput[]
  workDir: string
  outDir: string
  baseName: string
  captionMode: CaptionMode
  srtPath?: string | null
  signal?: AbortSignal
  onProgress?: (done: number, total: number, label: string) => void
  /** 0..1 through the whole video build, updated continuously during encodes */
  onEncodeProgress?: (fraction: number, label: string) => void
}

export interface BuildVideoResult {
  videoPath: string
  audioPath: string
  thumbPath: string
  durationSec: number
}

const TARGET_MEAN_DB = -19

/**
 * Normalise one scene's narration to a common level using a static gain
 * (no compression, so the voice keeps its dynamics) and pad it with the
 * inter-scene pause so the clip length matches the timeline exactly.
 */
async function prepareSceneAudio(
  input: SceneClipInput,
  workDir: string,
  signal?: AbortSignal,
): Promise<string> {
  const out = path.join(workDir, `audio-${String(input.order).padStart(3, '0')}.wav`)
  const [loudness, media] = await Promise.all([
    measureLoudness(input.audioPath),
    probeMedia(input.audioPath).catch(() => null),
  ])
  const gain = gainForTarget(loudness, TARGET_MEAN_DB)

  // TTS output is mono. ffmpeg's default mono->stereo upmix attenuates each
  // channel by 3 dB to preserve total power, which would land the render 3 dB
  // under the target. Copy the channel at unity instead so the measured level
  // is the one we asked for.
  const toStereo =
    media?.channels === 1
      ? 'pan=stereo|c0=c0|c1=c0,aformat=sample_fmts=s16'
      : 'aformat=sample_fmts=s16:channel_layouts=stereo'

  const filters = [
    'aresample=48000:resampler=soxr',
    ...(gain !== 0 ? [`volume=${gain}dB`] : []),
    toStereo,
    // tiny ramps kill the clicks that appear when clips are butt-joined
    'afade=t=in:st=0:d=0.02',
    `apad=whole_dur=${input.entry.visualSec.toFixed(6)}`,
  ].join(',')

  await ffmpeg(
    ['-i', input.audioPath, '-af', filters, '-t', input.entry.visualSec.toFixed(6), '-c:a', 'pcm_s16le', out],
    { signal },
  )
  return out
}

/**
 * Bump whenever the clip filter chain changes, so cached clips produced by an
 * older build are rebuilt instead of silently kept.
 */
const CLIP_PIPELINE_VERSION = 2

function clipHash(input: SceneClipInput, prevSlide: string | null, aspect: Aspect): string {
  return hashOf({
    v: CLIP_PIPELINE_VERSION,
    slide: path.basename(input.slidePath),
    audio: path.basename(input.audioPath),
    prev: prevSlide ? path.basename(prevSlide) : null,
    dur: input.entry.visualSec,
    aspect,
    fps: config.render.fps,
    crf: config.render.crf,
    preset: config.render.preset,
    transition: config.render.transitionSec,
    audioBitrate: config.render.audioBitrate,
    targetDb: TARGET_MEAN_DB,
  })
}

/**
 * One scene clip. The cross-dissolve from the previous slide is baked into the
 * head of this clip, so clips can later be concatenated with a stream copy and
 * still show a real dissolve at every boundary.
 */
async function buildSceneClip(
  input: SceneClipInput,
  prevSlide: string | null,
  audioFile: string,
  aspect: Aspect,
  outFile: string,
  signal?: AbortSignal,
  onTime?: (seconds: number) => void,
): Promise<string> {
  const { width, height } = DIMENSIONS[aspect]
  const fps = config.render.fps
  const duration = input.entry.visualSec
  const transition = Math.min(config.render.transitionSec, Math.max(0.2, duration / 3))

  const base = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps},format=yuv420p`
  const args: string[] = []
  let filter: string

  if (prevSlide) {
    args.push('-loop', '1', '-t', transition.toFixed(6), '-i', prevSlide)
    args.push('-loop', '1', '-t', duration.toFixed(6), '-i', input.slidePath)
    args.push('-i', audioFile)
    filter =
      `[0:v]${base}[prev];[1:v]${base}[cur];` +
      `[prev][cur]xfade=transition=fade:duration=${transition.toFixed(6)}:offset=0,format=yuv420p[v]`
  } else {
    args.push('-loop', '1', '-t', duration.toFixed(6), '-i', input.slidePath)
    args.push('-i', audioFile)
    filter = `[0:v]${base},fade=t=in:st=0:d=${Math.min(0.7, duration / 2).toFixed(3)}[v]`
  }

  const audioIndex = prevSlide ? 2 : 1
  await ffmpeg(
    [
      ...args,
      '-filter_complex', filter,
      '-map', '[v]',
      '-map', `${audioIndex}:a`,
      '-t', duration.toFixed(6),
      '-c:v', 'libx264',
      '-preset', config.render.preset,
      '-crf', String(config.render.crf),
      '-pix_fmt', 'yuv420p',
      '-r', String(fps),
      '-g', String(fps * 2),
      '-c:a', 'aac',
      '-b:a', config.render.audioBitrate,
      '-ar', '48000',
      '-ac', '2',
      '-movflags', '+faststart',
      outFile,
    ],
    {
      signal,
      onStderr: onTime
        ? (chunk) => {
            const t = parseEncodeTime(chunk)
            if (t !== null) onTime(t)
          }
        : undefined,
    },
  )
  return outFile
}

/** ffmpeg's subtitles filter needs a colon-escaped, forward-slash path. */
function escapeFilterPath(p: string): string {
  return path
    .resolve(p)
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
}

function subtitleStyle(mode: CaptionMode, aspect: Aspect): string {
  const scale = aspect === '9:16' ? 1.35 : 1
  if (mode === 'dinamica') {
    return [
      `FontName=Arial`,
      `Fontsize=${Math.round(30 * scale)}`,
      'PrimaryColour=&H00FFFFFF',
      'OutlineColour=&H00000000',
      'BackColour=&HB0000000',
      'BorderStyle=1',
      'Outline=3',
      'Shadow=1',
      'Bold=1',
      'Alignment=2',
      `MarginV=${Math.round(70 * scale)}`,
    ].join(',')
  }
  return [
    `FontName=Arial`,
    `Fontsize=${Math.round(22 * scale)}`,
    'PrimaryColour=&H00F2F2F2',
    'OutlineColour=&H90000000',
    'BorderStyle=1',
    'Outline=2',
    'Shadow=0',
    'Alignment=2',
    `MarginV=${Math.round(46 * scale)}`,
  ].join(',')
}

export async function buildVideo(input: BuildVideoInput): Promise<BuildVideoResult> {
  const { scenes, workDir, outDir, aspect } = input
  if (!scenes.length) throw new Error('Nenhuma cena com audio e slide para renderizar.')

  await fsp.mkdir(workDir, { recursive: true })
  await fsp.mkdir(outDir, { recursive: true })
  const clipDir = path.join(workDir, 'clips')
  await fsp.mkdir(clipDir, { recursive: true })

  const total = scenes.length + 2
  let done = 0
  const tick = (label: string) => input.onProgress?.(++done, total, label)

  // Progress is measured in encoded seconds, not in steps: the final pass is
  // as long as all the clips put together, so a step counter would stall on it.
  const timelineSec = scenes.reduce((n, s) => n + s.entry.visualSec, 0) || 1
  const totalWork = timelineSec * (input.captionMode !== 'none' && input.srtPath ? 2 : 1)
  let encodedSec = 0
  const report = (current: number, label: string) =>
    input.onEncodeProgress?.(Math.min(0.999, (encodedSec + current) / totalWork), label)

  // 1. Per-scene audio normalisation + clip encode (clips are cached by hash).
  const normalizedAudio: string[] = []
  const clips: string[] = []
  for (let i = 0; i < scenes.length; i++) {
    input.signal?.throwIfAborted()
    const scene = scenes[i]
    const audioFile = await prepareSceneAudio(scene, workDir, input.signal)
    normalizedAudio.push(audioFile)

    const prevSlide = i > 0 ? scenes[i - 1].slidePath : null
    const clipFile = path.join(clipDir, `clip-${String(scene.order).padStart(3, '0')}-${clipHash(scene, prevSlide, aspect)}.mp4`)
    if (await fileExists(clipFile)) {
      log.info(`cena ${scene.order}: clipe reaproveitado do cache`)
    } else {
      await buildSceneClip(scene, prevSlide, audioFile, aspect, clipFile, input.signal, (t) =>
        report(t, `Renderizando cena ${i + 1}/${scenes.length}`),
      )
    }
    encodedSec += scene.entry.visualSec
    clips.push(clipFile)
    tick(`Cena ${i + 1}/${scenes.length} renderizada`)
  }

  await pruneStaleClips(clipDir, clips)

  // 2. Full narration track (same gaps and levels as the video).
  const audioListPath = await writeConcatList(normalizedAudio, path.join(workDir, 'audio.txt'))
  const audioOut = path.join(outDir, `${input.baseName}.mp3`)
  await ffmpeg(
    [
      '-f', 'concat', '-safe', '0', '-i', audioListPath,
      '-c:a', 'libmp3lame', '-b:a', config.render.audioBitrate, '-ar', '44100', '-ac', '2',
      audioOut,
    ],
    { signal: input.signal },
  )
  tick('Audio completo gerado')

  // 3. Concatenate clips. Stream copy unless captions have to be burned in.
  input.signal?.throwIfAborted()
  const videoListPath = await writeConcatList(clips, path.join(workDir, 'video.txt'))
  const videoOut = path.join(outDir, `${input.baseName}.mp4`)
  const burn = input.captionMode !== 'none' && input.srtPath && (await fileExists(input.srtPath))

  if (burn) {
    const style = subtitleStyle(input.captionMode, aspect)
    await ffmpeg(
      [
        '-f', 'concat', '-safe', '0', '-i', videoListPath,
        '-vf', `subtitles='${escapeFilterPath(input.srtPath!)}':force_style='${style}'`,
        '-c:v', 'libx264',
        '-preset', config.render.preset,
        '-crf', String(config.render.crf),
        '-pix_fmt', 'yuv420p',
        '-r', String(config.render.fps),
        '-c:a', 'aac', '-b:a', config.render.audioBitrate, '-ar', '48000', '-ac', '2',
        '-movflags', '+faststart',
        videoOut,
      ],
      {
        signal: input.signal,
        onStderr: (chunk) => {
          const t = parseEncodeTime(chunk)
          if (t !== null) report(t, 'Gravando legendas e finalizando o video')
        },
      },
    )
  } else {
    await ffmpeg(
      [
        '-f', 'concat', '-safe', '0', '-i', videoListPath,
        '-c', 'copy', '-movflags', '+faststart',
        videoOut,
      ],
      { signal: input.signal },
    )
  }
  tick('Video finalizado')

  const thumbPath = path.join(outDir, `${input.baseName}-thumb.jpg`)
  await makeThumbnail(scenes[0].slidePath, thumbPath, aspect, input.signal)

  return {
    videoPath: videoOut,
    audioPath: audioOut,
    thumbPath,
    durationSec: await probeDuration(videoOut),
  }
}

export async function makeThumbnail(slidePath: string, outFile: string, aspect: Aspect, signal?: AbortSignal) {
  const size = aspect === '9:16' ? '720:1280' : '1280:720'
  await ffmpeg(['-i', slidePath, '-vf', `scale=${size}`, '-q:v', '3', outFile], { signal })
  return outFile
}

/** Drop cached clips that no longer belong to the current plan. */
async function pruneStaleClips(clipDir: string, keep: string[]) {
  const keepSet = new Set(keep.map((f) => path.basename(f)))
  const files = await fsp.readdir(clipDir).catch(() => [] as string[])
  await Promise.all(
    files
      .filter((f) => f.endsWith('.mp4') && !keepSet.has(f))
      .map((f) => fsp.rm(path.join(clipDir, f), { force: true }).catch(() => {})),
  )
}
