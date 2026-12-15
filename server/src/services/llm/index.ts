import { config } from '../../config.js'
import { createLogger } from '../../lib/logger.js'

const log = createLogger('llm')

export interface CompleteOptions {
  system: string
  user: string
  maxTokens?: number
  temperature?: number
  /** ask for raw JSON back */
  json?: boolean
  signal?: AbortSignal
}

export interface LlmProvider {
  readonly name: string
  readonly model: string
  available(): boolean
  complete(opts: CompleteOptions): Promise<string>
}

class AnthropicProvider implements LlmProvider {
  readonly name = 'anthropic'
  get model() { return config.llm.anthropicModel }
  available() { return Boolean(config.llm.anthropicKey) }
  async complete(opts: CompleteOptions): Promise<string> {
    const { default: Anthropic } = await import('@anthropic-ai/sdk')
    const client = new Anthropic({ apiKey: config.llm.anthropicKey })
    const res = await client.messages.create(
      {
        model: this.model,
        max_tokens: opts.maxTokens ?? 8000,
        temperature: opts.temperature ?? 0.3,
        system: opts.system,
        messages: [{ role: 'user', content: opts.user }],
      },
      { signal: opts.signal },
    )
    return res.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
  }
}

class GeminiProvider implements LlmProvider {
  readonly name = 'gemini'
  get model() { return config.llm.geminiModel }
  available() { return Boolean(config.llm.geminiKey) }
  async complete(opts: CompleteOptions): Promise<string> {
    const { GoogleGenAI } = await import('@google/genai')
    const client = new GoogleGenAI({ apiKey: config.llm.geminiKey })
    const res = await client.models.generateContent({
      model: this.model,
      contents: opts.user,
      config: {
        systemInstruction: opts.system,
        temperature: opts.temperature ?? 0.3,
        maxOutputTokens: opts.maxTokens ?? 8000,
        ...(opts.json ? { responseMimeType: 'application/json' } : {}),
        abortSignal: opts.signal,
      },
    })
    return res.text ?? ''
  }
}

class OpenAiProvider implements LlmProvider {
  readonly name = 'openai'
  get model() { return config.llm.openaiModel }
  available() { return Boolean(config.llm.openaiKey) }
  async complete(opts: CompleteOptions): Promise<string> {
    const { default: OpenAI } = await import('openai')
    const client = new OpenAI({ apiKey: config.llm.openaiKey })
    const res = await client.chat.completions.create(
      {
        model: this.model,
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 8000,
        ...(opts.json ? { response_format: { type: 'json_object' as const } } : {}),
        messages: [
          { role: 'system', content: opts.system },
          { role: 'user', content: opts.user },
        ],
      },
      { signal: opts.signal },
    )
    return res.choices[0]?.message?.content ?? ''
  }
}

const PROVIDERS: Record<string, LlmProvider> = {
  gemini: new GeminiProvider(),
  anthropic: new AnthropicProvider(),
  openai: new OpenAiProvider(),
}

/** Preference order for `auto`: Gemini first, per the brief. */
const AUTO_ORDER = ['gemini', 'anthropic', 'openai']

export function getLlmProvider(): LlmProvider | null {
  const requested = config.llm.provider
  if (requested === 'heuristic') return null
  if (requested !== 'auto') {
    const p = PROVIDERS[requested]
    if (!p) {
      log.warn(`LESSON_LLM_PROVIDER desconhecido: ${requested}`)
      return null
    }
    return p.available() ? p : null
  }
  for (const name of AUTO_ORDER) {
    const p = PROVIDERS[name]
    if (p?.available()) return p
  }
  return null
}

export function llmStatus() {
  const active = getLlmProvider()
  return {
    configured: Boolean(active),
    provider: active?.name ?? 'heuristic',
    model: active?.model ?? null,
    available: Object.entries(PROVIDERS)
      .filter(([, p]) => p.available())
      .map(([name, p]) => ({ name, model: p.model })),
    mode: config.llm.provider,
  }
}

/**
 * Models sometimes wrap JSON in prose or fences. Pull out the first balanced
 * object/array rather than failing the whole plan.
 */
export function extractJson(text: string): unknown {
  const trimmed = text.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = fenced ? fenced[1].trim() : trimmed
  try {
    return JSON.parse(candidate)
  } catch { /* fall through to bracket scan */ }

  for (const [open, close] of [['{', '}'], ['[', ']']] as const) {
    const start = candidate.indexOf(open)
    if (start === -1) continue
    let depth = 0
    let inString = false
    let escape = false
    for (let i = start; i < candidate.length; i++) {
      const ch = candidate[i]
      if (escape) { escape = false; continue }
      if (ch === '\\') { escape = true; continue }
      if (ch === '"') { inString = !inString; continue }
      if (inString) continue
      if (ch === open) depth++
      else if (ch === close) {
        depth--
        if (depth === 0) {
          try {
            return JSON.parse(candidate.slice(start, i + 1))
          } catch {
            break
          }
        }
      }
    }
  }
  throw new Error('Resposta do modelo nao continha JSON valido')
}
