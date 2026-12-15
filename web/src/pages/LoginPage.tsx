import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Lock, Sparkles } from 'lucide-react'
import { api } from '@/lib/api'
import { Spinner } from '@/components/ui'

/**
 * Gate around the whole app.
 *
 * The studio holds a cloned voice and spends a TTS quota, so a public
 * deployment must not be reachable without a password. When no password is
 * configured (local development) the server reports `authRequired: false` and
 * this renders nothing at all.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking')

  const refresh = () =>
    api.session
      .get()
      .then((s) => setState(!s.authRequired || s.authenticated ? 'open' : 'locked'))
      .catch(() => setState('locked'))

  useEffect(() => {
    void refresh()
    // A 401 from any request means the session expired mid-use.
    const onUnauthorized = () => setState('locked')
    window.addEventListener('lesson-studio:unauthorized', onUnauthorized)
    return () => window.removeEventListener('lesson-studio:unauthorized', onUnauthorized)
  }, [])

  if (state === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center text-ink-muted">
        <Spinner size={20} />
      </div>
    )
  }
  if (state === 'locked') return <LoginPage onSuccess={() => setState('open')} />
  return <>{children}</>
}

function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => inputRef.current?.focus(), [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.session.login(password)
      onSuccess()
    } catch (err) {
      setError((err as Error).message)
      setPassword('')
      inputRef.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-5">
      <div className="w-full max-w-[380px]">
        <div className="mb-7 flex flex-col items-center gap-3 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-white">
            <Sparkles size={20} />
          </span>
          <div>
            <h1 className="font-display text-[22px] font-extrabold tracking-tight">Lesson Studio</h1>
            <p className="mt-1 text-[13.5px] text-ink-muted">Esta instância é privada.</p>
          </div>
        </div>

        <form onSubmit={submit} className="surface space-y-4 p-5">
          <div>
            <label className="label" htmlFor="password">Senha de acesso</label>
            <div className="relative">
              <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted/60" />
              <input
                ref={inputRef}
                id="password"
                type="password"
                className="field pl-9"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="••••••••"
              />
            </div>
          </div>

          {error ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn-accent w-full py-2.5" disabled={busy || !password}>
            {busy ? <Spinner size={15} /> : null}
            Entrar
          </button>
        </form>

        <p className="mt-4 text-center text-[12px] leading-relaxed text-ink-muted">
          A senha é definida em <code className="font-mono">APP_PASSWORD</code>, no arquivo{' '}
          <code className="font-mono">.env</code> do servidor.
        </p>
      </div>
    </div>
  )
}
