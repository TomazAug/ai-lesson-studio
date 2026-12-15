type Level = 'debug' | 'info' | 'warn' | 'error'

const SECRET_KEYS = /(api[_-]?key|authorization|token|secret|password|bearer)/i

/** Best-effort scrub so credentials never reach the log stream. */
export function scrub(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/(sk-[A-Za-z0-9_-]{8,})/g, 'sk-••••')
      .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1••••')
  }
  if (Array.isArray(value)) return value.map(scrub)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEYS.test(k) ? '••••' : scrub(v)
    }
    return out
  }
  return value
}

function emit(level: Level, scope: string, msg: string, extra?: unknown) {
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} [${scope}] ${msg}`
  const args = extra === undefined ? [line] : [line, scrub(extra)]
  if (level === 'error') console.error(...args)
  else if (level === 'warn') console.warn(...args)
  else console.log(...args)
}

export function createLogger(scope: string) {
  return {
    debug: (m: string, e?: unknown) => emit('debug', scope, m, e),
    info: (m: string, e?: unknown) => emit('info', scope, m, e),
    warn: (m: string, e?: unknown) => emit('warn', scope, m, e),
    error: (m: string, e?: unknown) => emit('error', scope, m, e),
    child: (sub: string) => createLogger(`${scope}/${sub}`),
  }
}

export type Logger = ReturnType<typeof createLogger>
export const log = createLogger('app')
