export type StylePreset = 'educacional' | 'minimalista' | 'moderno' | 'corporativo' | 'dark' | 'personalizado'
export type Aspect = '16:9' | '9:16'

export interface Branding {
  logoAssetId?: string | null
  logoUrl?: string | null
  primary?: string
  secondary?: string
  fontFamily?: string
  displayFontFamily?: string
  name?: string
  footer?: string
  showLogo?: boolean
}

/** Design tokens consumed by every slide layout. */
export interface SlideTheme {
  name: string
  /** page background */
  bg: string
  /** secondary background used for bands and half-splits */
  bgAlt: string
  /** cards */
  surface: string
  surfaceAlt: string
  text: string
  textStrong: string
  muted: string
  border: string
  primary: string
  primarySoft: string
  onPrimary: string
  secondary: string
  secondarySoft: string
  success: string
  shadow: string
  fontBody: string
  fontDisplay: string
  radius: number
  /** how heavy the decorative background treatment is */
  decor: 'soft' | 'grid' | 'shapes' | 'none' | 'glow'
  isDark: boolean
}

const INTER = "'Inter Variable', Inter, 'Segoe UI', system-ui, sans-serif"
const JAKARTA = "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter Variable', system-ui, sans-serif"

const PRESETS: Record<Exclude<StylePreset, 'personalizado'>, SlideTheme> = {
  educacional: {
    name: 'Educacional Moderno',
    bg: '#F6F5F2',
    bgAlt: '#ECEAE4',
    surface: '#FFFFFF',
    surfaceAlt: '#FBFAF8',
    text: '#2A2F37',
    textStrong: '#101418',
    muted: '#767E8A',
    border: 'rgba(16,20,24,0.09)',
    primary: '#3B5BFD',
    primarySoft: 'rgba(59,91,253,0.10)',
    onPrimary: '#FFFFFF',
    secondary: '#0E9A8D',
    secondarySoft: 'rgba(14,154,141,0.12)',
    success: '#12905F',
    shadow: '0 24px 60px -30px rgba(16,20,24,0.35)',
    fontBody: INTER,
    fontDisplay: JAKARTA,
    radius: 28,
    decor: 'soft',
    isDark: false,
  },
  minimalista: {
    name: 'Minimalista',
    bg: '#FFFFFF',
    bgAlt: '#F4F4F4',
    surface: '#FFFFFF',
    surfaceAlt: '#FAFAFA',
    text: '#2B2B2B',
    textStrong: '#000000',
    muted: '#8C8C8C',
    border: 'rgba(0,0,0,0.10)',
    primary: '#111111',
    primarySoft: 'rgba(0,0,0,0.06)',
    onPrimary: '#FFFFFF',
    secondary: '#E8543A',
    secondarySoft: 'rgba(232,84,58,0.10)',
    success: '#1F7A4D',
    shadow: 'none',
    fontBody: INTER,
    fontDisplay: INTER,
    radius: 4,
    decor: 'none',
    isDark: false,
  },
  moderno: {
    name: 'Moderno',
    bg: '#F1F3F9',
    bgAlt: '#E4E8F5',
    surface: '#FFFFFF',
    surfaceAlt: '#F7F8FD',
    text: '#333A4D',
    textStrong: '#141A2B',
    muted: '#727C96',
    border: 'rgba(20,26,43,0.08)',
    primary: '#6D3BF5',
    primarySoft: 'rgba(109,59,245,0.10)',
    onPrimary: '#FFFFFF',
    secondary: '#E8437F',
    secondarySoft: 'rgba(232,67,127,0.10)',
    success: '#12905F',
    shadow: '0 30px 70px -34px rgba(20,26,43,0.42)',
    fontBody: INTER,
    fontDisplay: JAKARTA,
    radius: 32,
    decor: 'shapes',
    isDark: false,
  },
  corporativo: {
    name: 'Corporativo',
    bg: '#FFFFFF',
    bgAlt: '#F1F5F9',
    surface: '#FFFFFF',
    surfaceAlt: '#F8FAFC',
    text: '#334155',
    textStrong: '#0F2233',
    muted: '#64748B',
    border: 'rgba(15,34,51,0.12)',
    primary: '#12466E',
    primarySoft: 'rgba(18,70,110,0.08)',
    onPrimary: '#FFFFFF',
    secondary: '#B98A3C',
    secondarySoft: 'rgba(185,138,60,0.12)',
    success: '#15803D',
    shadow: '0 18px 44px -26px rgba(15,34,51,0.35)',
    fontBody: INTER,
    fontDisplay: INTER,
    radius: 10,
    decor: 'grid',
    isDark: false,
  },
  dark: {
    name: 'Dark',
    bg: '#0A0C10',
    bgAlt: '#11151C',
    surface: '#151A22',
    surfaceAlt: '#1B222C',
    text: '#C9D1DC',
    textStrong: '#F4F7FB',
    muted: '#8A95A5',
    border: 'rgba(255,255,255,0.10)',
    primary: '#5B8CFF',
    primarySoft: 'rgba(91,140,255,0.16)',
    onPrimary: '#06080C',
    secondary: '#33D69F',
    secondarySoft: 'rgba(51,214,159,0.16)',
    success: '#33D69F',
    shadow: '0 40px 90px -40px rgba(0,0,0,0.85)',
    fontBody: INTER,
    fontDisplay: JAKARTA,
    radius: 26,
    decor: 'glow',
    isDark: true,
  },
}

function isColor(value: string | undefined): value is string {
  return typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim())
}

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

export function withAlpha(hex: string, alpha: number): string {
  if (!isColor(hex)) return hex
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Relative luminance, used to keep text legible on a custom brand colour. */
export function contrastOn(hex: string): string {
  if (!isColor(hex)) return '#FFFFFF'
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.45 ? '#0C0F14' : '#FFFFFF'
}

export function resolveTheme(preset: StylePreset, branding: Branding = {}): SlideTheme {
  const base = PRESETS[(preset === 'personalizado' ? 'educacional' : preset) as keyof typeof PRESETS] ?? PRESETS.educacional
  const theme: SlideTheme = { ...base }

  if (isColor(branding.primary)) {
    theme.primary = branding.primary
    theme.primarySoft = withAlpha(branding.primary, theme.isDark ? 0.18 : 0.1)
    theme.onPrimary = contrastOn(branding.primary)
  }
  if (isColor(branding.secondary)) {
    theme.secondary = branding.secondary
    theme.secondarySoft = withAlpha(branding.secondary, theme.isDark ? 0.18 : 0.12)
  }
  if (branding.fontFamily) theme.fontBody = `${cssFont(branding.fontFamily)}, ${base.fontBody}`
  if (branding.displayFontFamily) theme.fontDisplay = `${cssFont(branding.displayFontFamily)}, ${base.fontDisplay}`
  return theme
}

function cssFont(name: string): string {
  const clean = name.replace(/["';{}]/g, '').trim()
  return /\s/.test(clean) ? `'${clean}'` : clean
}

export interface SlideMetrics {
  width: number
  height: number
  /** safe margin on every edge */
  padX: number
  padY: number
  /** base scale multiplier for type */
  scale: number
}

export function metricsFor(aspect: Aspect): SlideMetrics {
  return aspect === '9:16'
    ? { width: 1080, height: 1920, padX: 88, padY: 150, scale: 0.82 }
    : { width: 1920, height: 1080, padX: 130, padY: 96, scale: 1 }
}

export function themeCssVars(theme: SlideTheme, metrics: SlideMetrics): Record<string, string> {
  return {
    '--s-bg': theme.bg,
    '--s-bg-alt': theme.bgAlt,
    '--s-surface': theme.surface,
    '--s-surface-alt': theme.surfaceAlt,
    '--s-text': theme.text,
    '--s-text-strong': theme.textStrong,
    '--s-muted': theme.muted,
    '--s-border': theme.border,
    '--s-primary': theme.primary,
    '--s-primary-soft': theme.primarySoft,
    '--s-on-primary': theme.onPrimary,
    '--s-secondary': theme.secondary,
    '--s-secondary-soft': theme.secondarySoft,
    '--s-success': theme.success,
    '--s-shadow': theme.shadow,
    '--s-font-body': theme.fontBody,
    '--s-font-display': theme.fontDisplay,
    '--s-radius': `${theme.radius}px`,
    '--s-pad-x': `${metrics.padX}px`,
    '--s-pad-y': `${metrics.padY}px`,
    '--s-scale': String(metrics.scale),
  }
}
