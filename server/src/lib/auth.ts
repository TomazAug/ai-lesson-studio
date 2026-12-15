import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { config } from '../config.js'
import { createLogger } from './logger.js'

const log = createLogger('auth')

export const SESSION_COOKIE = 'ls_session'
export const RENDER_COOKIE = 'ls_render'

/**
 * Token the headless renderer carries.
 *
 * The slide pages and the media they reference live behind the same auth as
 * everything else, so the render browser needs a credential. It is generated
 * fresh on every boot and never leaves the machine.
 */
export const RENDER_TOKEN = crypto.randomBytes(32).toString('hex')

/**
 * Session secret derived from the password, so sessions survive a restart
 * without another env var, and are invalidated when the password changes.
 */
function sessionSecret(): Buffer {
  return crypto.createHmac('sha256', 'ai-lesson-studio/session').update(config.auth.password).digest()
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url')
}

export function issueSession(): { value: string; maxAgeMs: number } {
  const maxAgeMs = config.auth.sessionDays * 24 * 60 * 60 * 1000
  const expiresAt = Date.now() + maxAgeMs
  const payload = String(expiresAt)
  return { value: `${payload}.${sign(payload)}`, maxAgeMs }
}

export function verifySession(value: string | undefined): boolean {
  if (!value) return false
  const dot = value.lastIndexOf('.')
  if (dot <= 0) return false
  const payload = value.slice(0, dot)
  const signature = value.slice(dot + 1)

  const expected = sign(payload)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false

  const expiresAt = Number(payload)
  return Number.isFinite(expiresAt) && expiresAt > Date.now()
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    const key = part.slice(0, eq).trim()
    const value = part.slice(eq + 1).trim()
    if (key) out[key] = decodeURIComponent(value)
  }
  return out
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function isAuthenticated(req: Request): boolean {
  if (!config.auth.enabled) return true
  const cookies = parseCookies(req.headers.cookie)
  if (verifySession(cookies[SESSION_COOKIE])) return true
  // The renderer authenticates with its boot token instead of a session.
  const renderToken = cookies[RENDER_COOKIE] ?? req.get('x-render-token') ?? ''
  return Boolean(renderToken) && constantTimeEquals(renderToken, RENDER_TOKEN)
}

/* --------------------------------------------------------- brute-force gate */

const attempts = new Map<string, { count: number; firstAt: number; blockedUntil: number }>()
const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 8
const BLOCK_MS = 15 * 60 * 1000

function clientKey(req: Request): string {
  return (req.ip ?? req.socket.remoteAddress ?? 'unknown').toString()
}

export function loginBlockedFor(req: Request): number {
  const entry = attempts.get(clientKey(req))
  if (!entry) return 0
  return entry.blockedUntil > Date.now() ? entry.blockedUntil - Date.now() : 0
}

function recordFailure(req: Request) {
  const key = clientKey(req)
  const now = Date.now()
  const entry = attempts.get(key)
  if (!entry || now - entry.firstAt > WINDOW_MS) {
    attempts.set(key, { count: 1, firstAt: now, blockedUntil: 0 })
    return
  }
  entry.count++
  if (entry.count >= MAX_ATTEMPTS) {
    entry.blockedUntil = now + BLOCK_MS
    entry.count = 0
    entry.firstAt = now
    log.warn(`muitas tentativas de login de ${key}; bloqueado por 15 minutos`)
  }
}

function clearFailures(req: Request) {
  attempts.delete(clientKey(req))
}

/* ------------------------------------------------------------------ routes */

export function cookieOptions(secure: boolean, maxAgeMs?: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    ...(maxAgeMs === undefined ? {} : { maxAge: maxAgeMs }),
  }
}

/** True when the request arrived over HTTPS (directly or via a proxy). */
export function isSecureRequest(req: Request): boolean {
  return req.secure || req.get('x-forwarded-proto') === 'https'
}

export function handleLogin(req: Request, res: Response) {
  if (!config.auth.enabled) return res.json({ ok: true, authRequired: false })

  const blockedMs = loginBlockedFor(req)
  if (blockedMs > 0) {
    return res.status(429).json({
      error: `Muitas tentativas. Tente novamente em ${Math.ceil(blockedMs / 60000)} minuto(s).`,
    })
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!password || !constantTimeEquals(password, config.auth.password)) {
    recordFailure(req)
    return res.status(401).json({ error: 'Senha incorreta.' })
  }

  clearFailures(req)
  const { value, maxAgeMs } = issueSession()
  res.cookie(SESSION_COOKIE, value, cookieOptions(isSecureRequest(req), maxAgeMs))
  res.json({ ok: true, authRequired: true })
}

export function handleLogout(req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions(isSecureRequest(req)))
  res.json({ ok: true })
}

export function handleSession(req: Request, res: Response) {
  res.json({ authRequired: config.auth.enabled, authenticated: isAuthenticated(req) })
}

/** Protects the API and the generated media. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (isAuthenticated(req)) return next()
  res.status(401).json({ error: 'Nao autenticado.' })
}
