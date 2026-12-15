/**
 * Shared HTTP helper for the check scripts.
 *
 * Logs in when the instance is password protected and carries the session
 * cookie on every later request, so the same script works against an open
 * local dev server and a locked-down deployment.
 */

export async function createClient(api) {
  let cookie = ''

  const session = await fetch(`${api}/api/session`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)

  if (session?.authRequired) {
    const password = process.env.APP_PASSWORD
    if (!password) {
      throw new Error(
        'Esta instancia exige senha. Rode com APP_PASSWORD=... (a mesma do .env do servidor).',
      )
    }
    const res = await fetch(`${api}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`Login falhou (${res.status}): ${body.slice(0, 120)}`)
    }
    cookie = (res.headers.get('set-cookie') ?? '').split(';')[0]
    if (!cookie) throw new Error('O servidor nao devolveu cookie de sessao.')
  }

  const headers = () => (cookie ? { cookie } : {})

  /** JSON/FormData request that throws on a non-2xx response. */
  async function call(pathname, init = {}) {
    const isForm = init.body instanceof FormData
    const res = await fetch(`${api}${pathname}`, {
      ...init,
      headers: {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...headers(),
        ...init.headers,
      },
    })
    const text = await res.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = { raw: text.slice(0, 400) } }
    if (!res.ok) {
      throw new Error(`${init.method ?? 'GET'} ${pathname} -> ${res.status}: ${data?.error ?? text.slice(0, 200)}`)
    }
    return data
  }

  /** Same, but returns the status instead of throwing (for negative tests). */
  async function raw(pathname, init = {}) {
    const res = await fetch(`${api}${pathname}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...headers(), ...init.headers },
    })
    const text = await res.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = null }
    return { status: res.status, data, headers: res.headers }
  }

  return { call, raw, headers, cookie: () => cookie, authRequired: Boolean(session?.authRequired) }
}
