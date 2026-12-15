/**
 * Verifies the auth gate: the API and the generated media are closed without a
 * session, and open with one.
 *
 *   node scripts/auth-check.mjs
 *
 * Expects the server to be running WITH APP_PASSWORD set.
 */
const API = process.env.E2E_API ?? 'http://127.0.0.1:8797'
const PASSWORD = process.env.APP_PASSWORD ?? ''

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}

async function raw(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  return { status: res.status, data, headers: res.headers }
}

async function main() {
  console.log('=== Portao de autenticacao ===\n')

  if (!PASSWORD) {
    console.error('Defina APP_PASSWORD no ambiente deste script para testar.')
    process.exitCode = 1
    return
  }

  const session = await raw('/api/session')
  check('a autenticacao esta ligada', session.data?.authRequired === true)
  check('comeca deslogado', session.data?.authenticated === false)

  console.log('\n[1] Sem sessao, tudo fechado')
  for (const path of ['/api/status', '/api/lessons', '/api/voices', '/files/']) {
    const res = await raw(path)
    check(`${path} bloqueado`, res.status === 401, `HTTP ${res.status}`)
  }
  const health = await raw('/api/health')
  check('/api/health continua aberto (healthcheck)', health.status === 200)

  console.log('\n[2] Senha errada')
  const bad = await raw('/api/login', { method: 'POST', body: JSON.stringify({ password: 'senha-errada' }) })
  check('senha errada rejeitada', bad.status === 401, bad.data?.error ?? '')
  check('nao entrega cookie de sessao', !String(bad.headers.get('set-cookie') ?? '').includes('ls_session='))

  console.log('\n[3] Senha correta')
  const good = await raw('/api/login', { method: 'POST', body: JSON.stringify({ password: PASSWORD }) })
  check('login aceito', good.status === 200, `HTTP ${good.status}`)
  const setCookie = String(good.headers.get('set-cookie') ?? '')
  check('cookie de sessao emitido', setCookie.includes('ls_session='))
  check('cookie httpOnly', /httponly/i.test(setCookie))
  check('cookie sameSite=Lax', /samesite=lax/i.test(setCookie))

  const cookie = setCookie.split(';')[0]

  console.log('\n[4] Com sessao, tudo abre')
  for (const path of ['/api/status', '/api/lessons', '/api/voices']) {
    const res = await raw(path, { headers: { cookie } })
    check(`${path} liberado`, res.status === 200, `HTTP ${res.status}`)
  }

  console.log('\n[5] Cookie adulterado')
  const tampered = cookie.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'))
  const forged = await raw('/api/status', { headers: { cookie: tampered } })
  check('assinatura invalida rejeitada', forged.status === 401, `HTTP ${forged.status}`)

  console.log('\n[6] Logout')
  const out = await raw('/api/logout', { method: 'POST', headers: { cookie }, body: JSON.stringify({}) })
  check('logout responde', out.status === 200)
  check('cookie limpo', /ls_session=;|ls_session=""/.test(String(out.headers.get('set-cookie') ?? '')))

  console.log(
    failures === 0 ? '\nO portao de autenticacao esta correto.' : `\n${failures} verificacao(oes) FALHARAM.`,
  )
  process.exitCode = failures === 0 ? 0 : 1
}

main().catch((err) => {
  console.error(`ERRO: ${err.message}`)
  process.exitCode = 1
})
