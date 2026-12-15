import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
/** repo root (works from src/ in dev and dist/ in prod) */
export const ROOT = path.resolve(__dirname, '../..')

function str(name: string, fallback: string): string {
  const v = process.env[name]
  return v === undefined || v === '' ? fallback : v
}
function num(name: string, fallback: number): number {
  const v = Number(process.env[name])
  return Number.isFinite(v) ? v : fallback
}
function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name]
  if (v === undefined || v === '') return fallback
  return /^(1|true|yes|on)$/i.test(v)
}

const storageRoot = path.resolve(ROOT, str('STORAGE_DIR', 'storage'))

export const config = {
  env: str('NODE_ENV', 'development'),
  port: num('PORT', 8797),
  host: str('HOST', '127.0.0.1'),

  /** Origin the headless browser hits to render slides. */
  webOrigin: str('WEB_ORIGIN', ''), // resolved at runtime, see resolveWebOrigin()
  webDevPort: num('WEB_PORT', 5273),

  storageDir: storageRoot,
  webDistDir: path.resolve(ROOT, 'web/dist'),

  ffmpegPath: str('FFMPEG_PATH', ''),
  ffprobePath: str('FFPROBE_PATH', ''),

  fish: {
    apiKey: str('FISH_API_KEY', ''),
    baseUrl: str('FISH_API_BASE', 'https://api.fish.audio'),
    model: str('FISH_TTS_MODEL', 's2.1-pro-free'),
    /** models we consider free; anything else needs explicit opt-in */
    freeModels: str('FISH_FREE_MODELS', 's2.1-pro-free,speech-1.5-free').split(',').map(s => s.trim()).filter(Boolean),
    allowPaidModel: bool('FISH_ALLOW_PAID_MODEL', false),
    /** dev/test only: synthesize with the OS speech engine instead of Fish */
    mock: bool('FISH_MOCK', false),
  },

  llm: {
    provider: str('LESSON_LLM_PROVIDER', 'auto'), // auto | anthropic | gemini | openai | heuristic
    anthropicKey: str('ANTHROPIC_API_KEY', ''),
    anthropicModel: str('ANTHROPIC_MODEL', 'claude-sonnet-4-5'),
    geminiKey: str('GEMINI_API_KEY', '') || str('GOOGLE_API_KEY', ''),
    geminiModel: str('GEMINI_MODEL', 'gemini-2.5-flash'),
    openaiKey: str('OPENAI_API_KEY', ''),
    openaiModel: str('OPENAI_MODEL', 'gpt-4.1-mini'),
  },

  render: {
    concurrency: Math.max(1, num('LESSON_RENDER_CONCURRENCY', 1)),
    fps: num('LESSON_VIDEO_FPS', 30),
    crf: num('LESSON_VIDEO_CRF', 20),
    preset: str('LESSON_VIDEO_PRESET', 'medium'),
    audioBitrate: str('LESSON_AUDIO_BITRATE', '192k'),
    transitionSec: num('LESSON_TRANSITION_SEC', 0.45),
    gapMs: num('LESSON_SCENE_GAP_MS', 180),
    slideConcurrency: Math.max(1, num('LESSON_SLIDE_CONCURRENCY', 2)),
    ttsConcurrency: Math.max(1, num('LESSON_TTS_CONCURRENCY', 2)),
  },

  limits: {
    voiceUploadBytes: num('VOICE_UPLOAD_MAX_BYTES', 30 * 1024 * 1024),
    voiceMinSec: num('VOICE_MIN_SECONDS', 5),
    voiceMaxSec: num('VOICE_MAX_SECONDS', 600),
    scriptMaxChars: num('SCRIPT_MAX_CHARS', 200_000),
    assetUploadBytes: num('ASSET_UPLOAD_MAX_BYTES', 20 * 1024 * 1024),
  },

  /** words per minute used for pre-generation estimates */
  wpm: num('LESSON_ESTIMATE_WPM', 150),

  singleUserId: str('LESSON_USER_ID', 'local-user'),

  auth: {
    /** Single shared password. Empty disables auth (refused in production). */
    password: str('APP_PASSWORD', ''),
    get enabled() {
      return Boolean(str('APP_PASSWORD', ''))
    },
    sessionDays: num('APP_SESSION_DAYS', 30),
    /** behind Caddy/nginx the client IP arrives in X-Forwarded-For */
    trustProxy: bool('TRUST_PROXY', false),
  },
} as const

export function resolveWebOrigin(): string {
  if (config.webOrigin) return config.webOrigin.replace(/\/$/, '')
  if (config.env === 'production' && fs.existsSync(path.join(config.webDistDir, 'index.html'))) {
    return `http://127.0.0.1:${config.port}`
  }
  return `http://127.0.0.1:${config.webDevPort}`
}

export function isFreeFishModel(model: string): boolean {
  return config.fish.freeModels.includes(model)
}

export function redact(value: string): string {
  if (!value) return ''
  if (value.length <= 8) return '••••'
  return `${value.slice(0, 4)}••••${value.slice(-4)}`
}
