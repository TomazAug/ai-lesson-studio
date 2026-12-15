import type { ReactNode } from 'react'
import type { SlideTheme } from './theme'

export function ArrowRight({ size = 46 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 12h15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M13.5 6.5 19 12l-5.5 5.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function CheckMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function QuestionGlyph({ size = 96, color }: { size?: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <circle cx="24" cy="24" r="21" stroke={color} strokeWidth="2.4" opacity="0.32" />
      <path
        d="M18.5 18.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5c0 3.4-4.2 3.8-5.2 6.6a4 4 0 0 0-.2 1.4"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="24" cy="34" r="2.4" fill={color} />
    </svg>
  )
}

/** Two-digit ordinals ("01", "02") used by list and section layouts. */
export function ordinal(n: number): string {
  return String(n).padStart(2, '0')
}

export function Stack({
  gap,
  children,
  align,
  className,
}: {
  gap: number
  children: ReactNode
  align?: 'start' | 'center' | 'end'
  className?: string
}) {
  return (
    <div
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap,
        alignItems: align === 'center' ? 'center' : align === 'end' ? 'flex-end' : 'flex-start',
        minWidth: 0,
      }}
    >
      {children}
    </div>
  )
}

/**
 * Picks a type size that keeps a headline on 2-3 lines regardless of length,
 * so long and short titles both look deliberate.
 */
export function titleSizeClass(text: string | null | undefined, base: 'xxl' | 'xl' | 'lg' | 'md' = 'xl'): string {
  const len = (text ?? '').length
  const order: Array<'xxl' | 'xl' | 'lg' | 'md' | 'sm'> = ['xxl', 'xl', 'lg', 'md', 'sm']
  let index = order.indexOf(base)
  if (len > 26) index++
  if (len > 44) index++
  if (len > 66) index++
  return `s-title s-title--${order[Math.min(index, order.length - 1)]}`
}

export function Rule({ theme, width = 108 }: { theme: SlideTheme; width?: number }) {
  return <div className="s-rule" style={{ width, background: theme.primary }} />
}
