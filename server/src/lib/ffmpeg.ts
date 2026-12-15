import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'
import { createLogger } from './logger.js'

const log = createLogger('ffmpeg')

export class FfmpegError extends Error {
  constructor(message: string, readonly code: number | null, readonly stderr: string) {
    super(message)
    this.name = 'FfmpegError'
  }
}

let resolved: { ffmpeg: string | null; ffprobe: string | null } | null = null

function fromPathEnv(bin: string): string | null {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : ['']
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue
    for (const ext of exts) {
      const candidate = path.join(dir, bin + ext)
      try {
        if (fs.statSync(candidate).isFile()) return candidate
      } catch { /* keep looking */ }
    }
  }
  return null
}

async function fromStaticPackage(which: 'ffmpeg' | 'ffprobe'): Promise<string | null> {
  try {
    const mod: any = await import(which === 'ffmpeg' ? 'ffmpeg-static' : 'ffprobe-static')
    const value = mod?.default ?? mod
    const p: string | undefined = typeof value === 'string' ? value : value?.path
    if (p && fs.existsSync(p)) return p
  } catch { /* optional dependency not installed */ }
  return null
}

/** Locate ffmpeg/ffprobe: explicit env -> PATH -> bundled static packages. */
export async function resolveBinaries(force = false) {
  if (resolved && !force) return resolved
  const ffmpeg =
    (config.ffmpegPath && fs.existsSync(config.ffmpegPath) ? config.ffmpegPath : null) ??
    (config.ffmpegPath ? fromPathEnv(config.ffmpegPath) : null) ??
    fromPathEnv('ffmpeg') ??
    (await fromStaticPackage('ffmpeg'))
  const ffprobe =
    (config.ffprobePath && fs.existsSync(config.ffprobePath) ? config.ffprobePath : null) ??
    (config.ffprobePath ? fromPathEnv(config.ffprobePath) : null) ??
    fromPathEnv('ffprobe') ??
    (await fromStaticPackage('ffprobe'))
  resolved = { ffmpeg, ffprobe }
  return resolved
}

export async function ffmpegStatus() {
  const bins = await resolveBinaries(true)
  const version = async (bin: string | null) => {
    if (!bin) return null
    try {
      const out = await run(bin, ['-version'])
      return out.stdout.split('\n')[0]?.trim() ?? null
    } catch {
      return null
    }
  }
  return {
    ffmpeg: { path: bins.ffmpeg, version: await version(bins.ffmpeg) },
    ffprobe: { path: bins.ffprobe, version: await version(bins.ffprobe) },
  }
}

export interface RunOptions {
  signal?: AbortSignal
  onStderr?: (chunk: string) => void
  cwd?: string
}

export function run(bin: string, args: string[], opts: RunOptions = {}) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(bin, args, { cwd: opts.cwd, windowsHide: true })
    let stdout = ''
    let stderr = ''
    const tailLimit = 16_000

    child.stdout.on('data', (d) => { stdout += d.toString() })
    child.stderr.on('data', (d) => {
      const s = d.toString()
      stderr += s
      if (stderr.length > tailLimit) stderr = stderr.slice(-tailLimit)
      opts.onStderr?.(s)
    })

    const onAbort = () => {
      // Kill the whole tree so no orphan encoder survives a cancel.
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
        } else {
          child.kill('SIGKILL')
        }
      } catch { /* already gone */ }
    }
    opts.signal?.addEventListener('abort', onAbort, { once: true })

    child.on('error', (err) => {
      opts.signal?.removeEventListener('abort', onAbort)
      reject(err)
    })
    child.on('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort)
      if (opts.signal?.aborted) return reject(new FfmpegError('Processo cancelado', code, stderr))
      if (code === 0) return resolve({ stdout, stderr })
      reject(new FfmpegError(path.basename(bin) + ' saiu com codigo ' + code, code, stderr))
    })
  })
}

export async function ffmpeg(args: string[], opts: RunOptions = {}) {
  const { ffmpeg: bin } = await resolveBinaries()
  if (!bin) throw new Error('FFmpeg nao encontrado. Instale o FFmpeg ou defina FFMPEG_PATH.')
  return run(bin, ['-hide_banner', '-nostdin', '-y', ...args], opts)
}

export async function ffprobe(args: string[], opts: RunOptions = {}) {
  const { ffprobe: bin } = await resolveBinaries()
  if (!bin) throw new Error('FFprobe nao encontrado. Instale o FFmpeg ou defina FFPROBE_PATH.')
  return run(bin, ['-hide_banner', ...args], opts)
}

export interface MediaInfo {
  durationSec: number
  hasAudio: boolean
  hasVideo: boolean
  sampleRate: number | null
  channels: number | null
  codec: string | null
  formatName: string | null
  sizeBytes: number
}

/** Ground truth for scene length - never estimate once the file exists. */
export async function probeMedia(file: string): Promise<MediaInfo> {
  const { stdout } = await ffprobe([
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    file,
  ])
  const data = JSON.parse(stdout) as {
    format?: { duration?: string; size?: string; format_name?: string }
    streams?: Array<{ codec_type?: string; duration?: string; sample_rate?: string; channels?: number; codec_name?: string }>
  }
  const streams = data.streams ?? []
  const audio = streams.find((s) => s.codec_type === 'audio')
  const video = streams.find((s) => s.codec_type === 'video')
  const durations = [data.format?.duration, audio?.duration, video?.duration]
    .map((d) => Number(d))
    .filter((d) => Number.isFinite(d) && d > 0)
  return {
    durationSec: durations.length ? Math.max(...durations) : 0,
    hasAudio: Boolean(audio),
    hasVideo: Boolean(video),
    sampleRate: audio?.sample_rate ? Number(audio.sample_rate) : null,
    channels: audio?.channels ?? null,
    codec: audio?.codec_name ?? video?.codec_name ?? null,
    formatName: data.format?.format_name ?? null,
    sizeBytes: Number(data.format?.size ?? 0),
  }
}

export async function probeDuration(file: string): Promise<number> {
  return (await probeMedia(file)).durationSec
}

export interface LoudnessInfo {
  meanDb: number | null
  maxDb: number | null
}

/** Cheap single-pass level measurement (no dynamics processing involved). */
export async function measureLoudness(file: string): Promise<LoudnessInfo> {
  try {
    const { stderr } = await ffmpeg(['-i', file, '-af', 'volumedetect', '-f', 'null', '-'])
    const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(stderr)
    const max = /max_volume:\s*(-?[\d.]+) dB/.exec(stderr)
    return {
      meanDb: mean ? Number(mean[1]) : null,
      maxDb: max ? Number(max[1]) : null,
    }
  } catch {
    return { meanDb: null, maxDb: null }
  }
}

/**
 * Static gain that brings a clip to a target mean level without compressing it.
 * Clamped so nothing clips and so a near-silent clip is not blown up.
 */
export function gainForTarget(info: LoudnessInfo, targetMeanDb = -19, ceilingDb = -1.5): number {
  if (info.meanDb === null || !Number.isFinite(info.meanDb) || info.meanDb < -70) return 0
  let gain = targetMeanDb - info.meanDb
  gain = Math.max(-12, Math.min(12, gain))
  if (info.maxDb !== null && Number.isFinite(info.maxDb)) {
    gain = Math.min(gain, ceilingDb - info.maxDb)
  }
  return Math.round(gain * 100) / 100
}

/** concat-demuxer list file. ffmpeg wants forward slashes and escaped quotes. */
export async function writeConcatList(files: string[], listPath: string) {
  const q = String.fromCharCode(39)
  const body = files
    .map((f) => 'file ' + q + path.resolve(f).replace(/\\/g, '/').split(q).join(q + '\\' + q + q) + q)
    .join('\n')
  await fsp.mkdir(path.dirname(listPath), { recursive: true })
  await fsp.writeFile(listPath, body + '\n', 'utf8')
  return listPath
}

export async function makeSilence(outFile: string, seconds: number, sampleRate = 48000) {
  await ffmpeg([
    '-f', 'lavfi',
    '-i', `anullsrc=channel_layout=mono:sample_rate=${sampleRate}`,
    '-t', seconds.toFixed(3),
    '-c:a', 'pcm_s16le',
    outFile,
  ])
  return outFile
}

/**
 * Pull the encoder position out of ffmpeg's stderr ("time=00:01:23.45"),
 * so a long final pass can report real progress instead of stalling at 97%.
 */
export function parseEncodeTime(chunk: string): number | null {
  let seconds: number | null = null
  const re = /time=(\d+):(\d{2}):(\d{2})\.(\d{1,3})/g
  let m: RegExpExecArray | null
  while ((m = re.exec(chunk))) {
    seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000
  }
  return seconds
}

export function formatTimecode(seconds: number, comma = false): string {
  const total = Math.max(0, seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = Math.floor(total % 60)
  const ms = Math.round((total - Math.floor(total)) * 1000)
  const sep = comma ? ',' : '.'
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(ms).padStart(3, '0')}`
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

export { log as ffmpegLog }
