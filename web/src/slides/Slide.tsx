import { LAYOUTS, type LayoutProps } from './layouts'
import { useFitContent } from './useFitContent'
import { metricsFor, resolveTheme, themeCssVars } from './theme'
import type { SlidePayload } from './types'
import './slides.css'

/**
 * The single renderer used by both the editor preview and the headless
 * screenshot pass, so a preview is pixel-identical to the exported frame.
 */
export function Slide({ payload }: { payload: SlidePayload }) {
  const { scene, context } = payload
  const theme = resolveTheme(context.stylePreset, context.branding)
  const metrics = metricsFor(context.aspect)
  const vars = themeCssVars(theme, metrics)

  const Layout = LAYOUTS[scene.type] ?? LAYOUTS.concept
  const chapterIndex = scene.chapterTitle ? context.chapterTitles.indexOf(scene.chapterTitle) + 1 : 0
  const showChrome = scene.type !== 'opening' && scene.type !== 'section'
  const progress = context.totalScenes > 1 ? (scene.order + 1) / context.totalScenes : 1
  const brandName = context.branding.name
  const footer = context.branding.footer
  const logo = context.branding.showLogo === false ? null : context.branding.logoUrl

  // Reajusta sempre que o conteúdo ou o formato muda.
  const { containerRef, innerRef } = useFitContent(`${scene.id}|${scene.type}|${context.aspect}|${context.stylePreset}|${JSON.stringify(scene.data)}|${scene.title}|${scene.subtitle}|${scene.highlight}|${scene.bullets.join('|')}`)

  const layoutProps: LayoutProps = {
    scene,
    theme,
    lessonTitle: context.lessonTitle,
    aspect: context.aspect,
    chapterIndex: Math.max(chapterIndex, 1),
  }

  return (
    <div
      className="slide-stage"
      data-aspect={context.aspect}
      data-type={scene.type}
      style={{ ...(vars as React.CSSProperties), width: metrics.width, height: metrics.height }}
    >
      <div className={`slide-decor slide-decor--${theme.decor}`} />
      <div className="slide-body">
        <div className="slide-topbar">
          {showChrome && scene.chapterTitle ? (
            <div className="slide-kicker">
              <span className="slide-kicker__dot" />
              {scene.chapterTitle}
            </div>
          ) : (
            <span />
          )}
          {showChrome && context.totalScenes > 1 ? (
            <div className="slide-progress">
              <div className="slide-progress__track">
                <div className="slide-progress__fill" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            </div>
          ) : (
            <span />
          )}
        </div>

        <div className="slide-content" ref={containerRef}>
          <div className="slide-fit" ref={innerRef}>
            <Layout {...layoutProps} />
          </div>
        </div>

        <div className="slide-footbar">
          <div className="slide-brand">
            {logo ? <img className="slide-brand__logo" src={logo} alt="" /> : null}
            {brandName ? <span>{brandName}</span> : null}
          </div>
          <div style={{ display: 'flex', gap: 28, alignItems: 'center' }}>
            {footer ? <span>{footer}</span> : null}
            {showChrome ? (
              <span style={{ fontVariantNumeric: 'tabular-nums', opacity: 0.72 }}>
                {String(scene.order + 1).padStart(2, '0')}
                <span style={{ opacity: 0.5 }}> / {String(context.totalScenes).padStart(2, '0')}</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Scaled preview wrapper — keeps the 1920px stage but fits it in a box. */
export function SlidePreview({
  payload,
  width,
  className,
}: {
  payload: SlidePayload
  width: number
  className?: string
}) {
  const metrics = metricsFor(payload.context.aspect)
  const scale = width / metrics.width
  return (
    <div
      className={className}
      style={{
        width,
        height: metrics.height * scale,
        overflow: 'hidden',
        position: 'relative',
        borderRadius: 12,
      }}
    >
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', top: 0, left: 0 }}>
        <Slide payload={payload} />
      </div>
    </div>
  )
}
