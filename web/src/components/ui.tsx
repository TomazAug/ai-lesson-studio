import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...parts: Array<string | false | null | undefined>) {
  return twMerge(clsx(parts))
}

/* -------------------------------------------------------------------- toast */

type ToastKind = 'success' | 'error' | 'info'
interface Toast {
  id: number
  kind: ToastKind
  message: string
}

const ToastCtx = createContext<{ push: (kind: ToastKind, message: string) => void }>({ push: () => {} })

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((kind: ToastKind, message: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, kind, message }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 8000 : 4200)
  }, [])
  const value = useMemo(() => ({ push }), [push])

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex w-[min(420px,calc(100vw-2.5rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              'surface flex items-start gap-3 p-3.5 text-sm animate-fade-up',
              t.kind === 'error' && 'border-red-200 bg-red-50',
              t.kind === 'success' && 'border-emerald-200 bg-emerald-50',
            )}
          >
            {t.kind === 'error' ? (
              <AlertTriangle size={17} className="mt-0.5 shrink-0 text-red-600" />
            ) : t.kind === 'success' ? (
              <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" />
            ) : (
              <Info size={17} className="mt-0.5 shrink-0 text-brand-500" />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              className="text-ink-muted/60 hover:text-ink"
              onClick={() => setToasts((list) => list.filter((x) => x.id !== t.id))}
              aria-label="Fechar"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  const { push } = useContext(ToastCtx)
  return useMemo(
    () => ({
      success: (m: string) => push('success', m),
      error: (m: string) => push('error', m),
      info: (m: string) => push('info', m),
    }),
    [push],
  )
}

/* ------------------------------------------------------------------ spinner */

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn('animate-spin', className)} />
}

/* -------------------------------------------------------------------- modal */

export function Modal({
  open,
  onClose,
  title,
  children,
  width = 520,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  width?: number
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="surface relative z-10 max-h-[88vh] w-full overflow-auto shadow-lift animate-fade-up"
        style={{ maxWidth: width }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <h2 className="font-display text-[17px] font-bold">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-line px-5 py-4">{footer}</div> : null}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ segment */

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: Array<{ value: T; label: string; hint?: string }>
  className?: string
}) {
  return (
    <div className={cn('inline-flex rounded-xl border border-line bg-paper-alt p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-all',
            value === o.value ? 'bg-paper-card text-ink shadow-card' : 'text-ink-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* -------------------------------------------------------------------- cards */

export function OptionCard({
  selected,
  onClick,
  title,
  description,
  swatch,
  disabled,
}: {
  selected: boolean
  onClick: () => void
  title: string
  description?: string
  swatch?: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'group relative flex w-full flex-col gap-2 rounded-2xl border p-3.5 text-left transition-all',
        selected
          ? 'border-brand-500 bg-brand-50/50 ring-4 ring-brand-500/10'
          : 'border-line bg-paper-card hover:border-ink/20 hover:shadow-card',
        disabled && 'opacity-50 pointer-events-none',
      )}
    >
      {swatch}
      <div>
        <div className="text-[14px] font-semibold leading-tight">{title}</div>
        {description ? <div className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{description}</div> : null}
      </div>
    </button>
  )
}

export function StatusDot({ status }: { status: 'ok' | 'warn' | 'error' | 'idle' }) {
  const color =
    status === 'ok' ? 'bg-emerald-500' : status === 'warn' ? 'bg-amber-500' : status === 'error' ? 'bg-red-500' : 'bg-ink-muted/40'
  return <span className={cn('inline-block h-2 w-2 shrink-0 rounded-full', color)} />
}

/* ------------------------------------------------------------- empty state */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-line px-6 py-16 text-center">
      {icon ? <div className="text-ink-muted/50">{icon}</div> : null}
      <div className="font-display text-lg font-bold">{title}</div>
      {description ? <p className="max-w-md text-sm leading-relaxed text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

/* --------------------------------------------------------------- debounce  */

export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, delay: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(fn)
  latest.current = fn

  const call = useCallback(
    (...args: A) => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => latest.current(...args), delay)
    },
    [delay],
  )
  const flush = useCallback((...args: A) => {
    if (timer.current) clearTimeout(timer.current)
    latest.current(...args)
  }, [])

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  return { call, flush }
}

export function formatSeconds(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec)) return '0:00'
  const total = Math.round(sec)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

export function formatPreciseSeconds(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec)) return '00:00.00'
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`
}
