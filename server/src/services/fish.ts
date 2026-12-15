import fsp from 'node:fs/promises'
import path from 'node:path'
import { config, isFreeFishModel, redact } from '../config.js'
import { createLogger } from '../lib/logger.js'
import type { NarrationStyle, SpeechRate } from '../types/lesson.js'

const log = createLogger('fish')

export class FishError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly code: 'no_key' | 'auth' | 'rate_limit' | 'model_unavailable' | 'payment' | 'server' | 'network' | 'bad_request' = 'server',
    readonly retryable = false,
  ) {
    super(message)
    this.name = 'FishError'
  }
}

export function fishConfigured(): boolean {
  return Boolean(config.fish.apiKey) || config.fish.mock
}

export function fishStatus() {
  const model = config.fish.model
  return {
    configured: fishConfigured(),
    mock: config.fish.mock,
    keyPreview: config.fish.apiKey ? redact(config.fish.apiKey) : null,
    model,
    isFreeModel: isFreeFishModel(model),
    freeModels: config.fish.freeModels,
    allowPaidModel: config.fish.allowPaidModel,
    baseUrl: config.fish.baseUrl,
  }
}

function requireKey(): string {
  if (!config.fish.apiKey) {
    throw new FishError(
      'FISH_API_KEY nao configurada. Adicione a chave no arquivo .env na raiz do projeto para gerar narracao.',
      null,
      'no_key',
    )
  }
  return config.fish.apiKey
}

/**
 * Guard against silently switching to a billed model. The default free model
 * is used unless the operator explicitly opts in.
 */
export function assertModelAllowed(model: string) {
  if (isFreeFishModel(model)) return
  if (config.fish.allowPaidModel) {
    log.warn(`usando modelo pago do Fish Audio (${model}) — FISH_ALLOW_PAID_MODEL esta ligado`)
    return
  }
  throw new FishError(
    `O modelo "${model}" nao esta na lista de modelos gratuitos (${config.fish.freeModels.join(', ')}). ` +
      'Para usar um modelo que gera cobranca, defina FISH_ALLOW_PAID_MODEL=true explicitamente.',
    null,
    'payment',
  )
}

function classify(status: number, body: string): FishError {
  const detail = body.slice(0, 400)
  if (status === 401 || status === 403) {
    return new FishError('Chave do Fish Audio invalida ou sem permissao.', status, 'auth')
  }
  if (status === 402) {
    return new FishError('Creditos insuficientes no Fish Audio.', status, 'payment')
  }
  if (status === 404) {
    return new FishError(`Recurso nao encontrado no Fish Audio. ${detail}`, status, 'model_unavailable')
  }
  if (status === 429) {
    return new FishError('Limite de requisicoes do Fish Audio atingido.', status, 'rate_limit', true)
  }
  if (status === 422 || status === 400) {
    return new FishError(`Requisicao rejeitada pelo Fish Audio: ${detail}`, status, 'bad_request')
  }
  if (status >= 500) {
    return new FishError(`Fish Audio indisponivel no momento (${status}).`, status, 'server', true)
  }
  return new FishError(`Falha no Fish Audio (${status}): ${detail}`, status, 'server')
}

interface FetchOptions {
  method?: string
  headers?: Record<string, string>
  body?: FormData | string | Uint8Array
  signal?: AbortSignal
  timeoutMs?: number
}

async function fishFetch(pathname: string, opts: FetchOptions = {}): Promise<Response> {
  const key = requireKey()
  const url = `${config.fish.baseUrl.replace(/\/$/, '')}${pathname}`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(new Error('timeout')), opts.timeoutMs ?? 180_000)
  const onOuterAbort = () => controller.abort(opts.signal?.reason)
  opts.signal?.addEventListener('abort', onOuterAbort, { once: true })
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: { Authorization: `Bearer ${key}`, ...opts.headers },
      body: opts.body,
      signal: controller.signal,
    })
    if (!res.ok) throw classify(res.status, await res.text().catch(() => ''))
    return res
  } catch (err) {
    if (err instanceof FishError) throw err
    if (opts.signal?.aborted) throw err
    const message = (err as Error)?.message ?? String(err)
    throw new FishError(`Nao foi possivel falar com o Fish Audio: ${message}`, null, 'network', true)
  } finally {
    clearTimeout(timeout)
    opts.signal?.removeEventListener('abort', onOuterAbort)
  }
}

async function withRetry<T>(fn: () => Promise<T>, attempts: number, signal?: AbortSignal): Promise<T> {
  let lastError: unknown
  for (let i = 0; i < attempts; i++) {
    signal?.throwIfAborted()
    try {
      return await fn()
    } catch (err) {
      lastError = err
      const retryable = err instanceof FishError && err.retryable
      if (!retryable || i === attempts - 1) throw err
      const wait = Math.min(15_000, 1200 * 2 ** i) + Math.random() * 400
      log.warn(`tentativa ${i + 1}/${attempts} falhou (${(err as Error).message}); nova tentativa em ${Math.round(wait)}ms`)
      await new Promise((r) => setTimeout(r, wait))
    }
  }
  throw lastError
}

/* -------------------------------------------------------- voice management */

export interface CreateVoiceInput {
  title: string
  audioPath: string
  audioMime: string
  audioFilename: string
  description?: string
  signal?: AbortSignal
}

/**
 * Create a persistent voice model. The returned id is stored once and reused
 * for every future narration — the sample is never re-uploaded per lesson.
 */
export async function createVoiceModel(input: CreateVoiceInput): Promise<{ referenceId: string; raw: unknown }> {
  if (config.fish.mock) {
    log.warn('FISH_MOCK ligado: nenhuma voz real foi clonada (modo de desenvolvimento)')
    return { referenceId: 'mock-' + Buffer.from(input.title).toString('hex').slice(0, 16), raw: { mock: true } }
  }
  const buffer = await fsp.readFile(input.audioPath)
  const form = new FormData()
  form.append('visibility', 'private')
  form.append('type', 'tts')
  form.append('title', input.title.slice(0, 120))
  form.append('train_mode', 'fast')
  form.append('enhance_audio_quality', 'true')
  if (input.description) form.append('description', input.description.slice(0, 500))
  form.append(
    'voices',
    new Blob([new Uint8Array(buffer)], { type: input.audioMime || 'application/octet-stream' }),
    path.basename(input.audioFilename),
  )

  const res = await withRetry(
    () => fishFetch('/model', { method: 'POST', body: form, signal: input.signal, timeoutMs: 300_000 }),
    3,
    input.signal,
  )
  const json = (await res.json()) as Record<string, unknown>
  const referenceId = String(json._id ?? json.id ?? '')
  if (!referenceId) throw new FishError('O Fish Audio nao devolveu o id do modelo de voz.', null, 'server')
  log.info(`modelo de voz criado (${referenceId})`)
  return { referenceId, raw: json }
}

export async function deleteVoiceModel(referenceId: string): Promise<void> {
  try {
    await fishFetch(`/model/${encodeURIComponent(referenceId)}`, { method: 'DELETE', timeoutMs: 30_000 })
  } catch (err) {
    // A remote delete failure must not block removing the local profile.
    log.warn(`nao foi possivel remover o modelo remoto ${referenceId}: ${(err as Error).message}`)
  }
}

export async function getVoiceModel(referenceId: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fishFetch(`/model/${encodeURIComponent(referenceId)}`, { timeoutMs: 30_000 })
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function getCredit(): Promise<number | null> {
  try {
    const res = await fishFetch('/wallet/self/api-credit', { timeoutMs: 20_000 })
    const json = (await res.json()) as { credit?: number | string }
    const value = Number(json?.credit)
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}

/* ------------------------------------------------------------------ speech */

export const SPEED_MAP: Record<SpeechRate, number> = {
  lenta: 0.88,
  natural: 1.0,
  rapida: 1.12,
}

/**
 * Narration styles are expressed as gentle prosody nudges. Fish does not expose
 * a first-class "style" knob for every model, so this stays deliberately subtle
 * and never overrides voice fidelity.
 */
const STYLE_PROSODY: Record<NarrationStyle, { speed: number; volume: number }> = {
  natural: { speed: 1.0, volume: 0 },
  didatico: { speed: 0.96, volume: 0 },
  energico: { speed: 1.06, volume: 1 },
  calmo: { speed: 0.93, volume: -1 },
}

export interface SynthesizeInput {
  text: string
  referenceId: string
  format?: 'wav' | 'mp3' | 'pcm'
  model?: string
  speechRate?: SpeechRate
  narrationStyle?: NarrationStyle
  mp3Bitrate?: 64 | 128 | 192
  signal?: AbortSignal
  attempts?: number
}

export interface SynthesizeResult {
  buffer: Buffer
  contentType: string
  model: string
}

export async function synthesize(input: SynthesizeInput): Promise<SynthesizeResult> {
  if (config.fish.mock) {
    const { synthesizeLocal } = await import('./localTts.js')
    const buffer = await synthesizeLocal(input.text, input.speechRate ?? 'natural')
    return { buffer, contentType: 'audio/wav', model: 'mock-local' }
  }
  const model = input.model ?? config.fish.model
  assertModelAllowed(model)

  const text = input.text.trim()
  if (!text) throw new FishError('Texto vazio para sintese.', null, 'bad_request')

  const style = STYLE_PROSODY[input.narrationStyle ?? 'natural']
  const rate = SPEED_MAP[input.speechRate ?? 'natural']
  const speed = Math.round(rate * style.speed * 1000) / 1000
  const format = input.format ?? 'wav'

  const payload = {
    text,
    reference_id: input.referenceId,
    format,
    mp3_bitrate: input.mp3Bitrate ?? 192,
    normalize: true,
    latency: 'normal',
    chunk_length: 200,
    prosody: { speed, volume: style.volume },
  }

  return withRetry(
    async () => {
      const res = await fishFetch('/v1/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', model },
        body: JSON.stringify(payload),
        signal: input.signal,
        timeoutMs: 240_000,
      })
      const contentType = res.headers.get('content-type') ?? `audio/${format}`
      if (contentType.includes('application/json')) {
        const body = await res.text()
        throw new FishError(`O Fish Audio devolveu um erro: ${body.slice(0, 300)}`, res.status, 'server', true)
      }
      const buffer = Buffer.from(await res.arrayBuffer())
      if (buffer.length < 512) {
        throw new FishError('O Fish Audio devolveu um audio vazio.', res.status, 'server', true)
      }
      return { buffer, contentType, model }
    },
    input.attempts ?? 3,
    input.signal,
  )
}

export const DEFAULT_TEST_TEXT = 'Ola! Este e um teste da minha voz para as proximas aulas.'
