import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AudioLines, GraduationCap, LogOut, Settings2, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type StatusDTO } from './lib/api'
import { cn, StatusDot } from './components/ui'

const NAV = [
  { to: '/', label: 'Aulas', icon: GraduationCap, end: true },
  { to: '/vozes', label: 'Minhas vozes', icon: AudioLines, end: false },
  { to: '/configuracoes', label: 'Configurações', icon: Settings2, end: false },
]

export function AppShell() {
  const [status, setStatus] = useState<StatusDTO | null>(null)
  const [authRequired, setAuthRequired] = useState(false)
  const location = useLocation()

  useEffect(() => {
    api.session.get().then((s) => setAuthRequired(s.authRequired)).catch(() => {})
  }, [])

  useEffect(() => {
    api.status().then(setStatus).catch(() => setStatus(null))
  }, [location.pathname])

  const blocking = status && (!status.ready.ffmpeg || !status.ready.renderer)

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-[1560px] items-center gap-6 px-5">
          <NavLink to="/" className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-white">
              <Sparkles size={15} />
            </span>
            <span className="font-display text-[15px] font-extrabold tracking-tight">Lesson Studio</span>
          </NavLink>

          <nav className="flex items-center gap-1">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-lg px-3 py-1.5 text-[13.5px] font-semibold transition-colors',
                    isActive ? 'bg-paper-alt text-ink' : 'text-ink-muted hover:text-ink',
                  )
                }
              >
                <item.icon size={15} />
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-4 text-[12.5px] text-ink-muted">
            {status ? (
              <>
                <span className="hidden items-center gap-1.5 sm:flex" title={status.fish.model}>
                  <StatusDot status={status.fish.configured ? 'ok' : 'warn'} />
                  Fish Audio
                </span>
                <span className="hidden items-center gap-1.5 md:flex" title={status.llm.model ?? 'modo heurístico'}>
                  <StatusDot status={status.llm.configured ? 'ok' : 'warn'} />
                  {status.llm.configured ? status.llm.provider : 'sem IA'}
                </span>
                <span className="hidden items-center gap-1.5 lg:flex">
                  <StatusDot status={status.ready.ffmpeg && status.ready.renderer ? 'ok' : 'error'} />
                  render
                </span>
              </>
            ) : null}
            {authRequired ? (
              <button
                className="btn-ghost btn-sm"
                title="Sair"
                onClick={async () => {
                  await api.session.logout().catch(() => {})
                  window.location.reload()
                }}
              >
                <LogOut size={14} />
              </button>
            ) : null}
          </div>
        </div>

        {blocking ? (
          <div className="border-t border-amber-200 bg-amber-50 px-5 py-2 text-[13px] text-amber-900">
            <div className="mx-auto max-w-[1560px]">
              {!status?.ready.ffmpeg
                ? 'FFmpeg ou FFprobe não foram encontrados — a geração de vídeo não vai funcionar. '
                : 'O Chromium do Playwright não foi encontrado — os slides não podem ser renderizados. '}
              <NavLink to="/configuracoes" className="font-semibold underline">
                Ver diagnóstico
              </NavLink>
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}
