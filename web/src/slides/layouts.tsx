import type { ReactNode } from 'react'
import type { SlideTheme } from './theme'
import type { SlideSceneData } from './types'
import { ArrowRight, CheckMark, ordinal, QuestionGlyph, Rule, Stack, titleSizeClass } from './parts'
import { buildCoverContent } from './title'
import { inferMotif, Motif } from './motifs'

export interface LayoutProps {
  scene: {
    order: number
    type: string
    title: string | null
    subtitle: string | null
    bullets: string[]
    highlight: string | null
    data: SlideSceneData
    chapterTitle?: string | null
  }
  theme: SlideTheme
  lessonTitle: string
  aspect: '16:9' | '9:16'
  chapterIndex: number
}

/* ------------------------------------------------------------------ opening */

/**
 * The cover.
 *
 * It carries the discipline, the lesson name, an optional very short subtitle
 * and a part marker — nothing else. Descriptions, objectives and the audience
 * note never reach this slide: `buildCoverContent` enforces a hard word budget
 * and drops anything that reads like a sentence.
 */
export function OpeningSlide({ scene, theme, lessonTitle, aspect }: LayoutProps) {
  const cover = buildCoverContent({
    title: scene.title,
    lessonTitle,
    subtitle: scene.subtitle,
    eyebrow: scene.data.kicker,
    part: scene.data.part,
    presenter: scene.data.presenter,
  })
  const motif = scene.data.motif ?? inferMotif(cover.title, cover.subtitle, cover.eyebrow, lessonTitle)
  // The cover has its own type scale: it should dominate the frame, so it is
  // sized on character count instead of the shared body-slide scale.
  const chars = cover.title.length
  const sizeStep = chars <= 12 ? 1 : chars <= 24 ? 2 : chars <= 40 ? 3 : chars <= 60 ? 4 : 5

  return (
    <div className="s-cover">
      <div className="s-cover__motif" aria-hidden>
        <Motif name={motif as never} size={aspect === '9:16' ? 460 : 560} />
      </div>

      <div className="s-cover__top">
        {cover.eyebrow ? <div className="s-cover__eyebrow">{cover.eyebrow}</div> : null}
      </div>

      <div className="s-cover__main">
        <h1 className={`s-cover__title s-cover__title--${sizeStep}`}>{cover.title}</h1>
        {cover.subtitle ? (
          <>
            <Rule theme={theme} width={96} />
            <p className="s-cover__subtitle">{cover.subtitle}</p>
          </>
        ) : null}
      </div>

      <div className="s-cover__bottom">
        {cover.presenter ? <span className="s-cover__presenter">{cover.presenter}</span> : <span />}
        {cover.part ? <span className="s-cover__part">{cover.part}</span> : null}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ section */

export function SectionSlide({ scene, theme, chapterIndex }: LayoutProps) {
  const number = scene.data.sectionNumber || ordinal(Math.max(1, chapterIndex))
  const title = scene.title || scene.chapterTitle || ''
  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%', gap: 30 }}>
      <div className="s-section__number">{number}</div>
      <h2 className={titleSizeClass(title, 'xl')} style={{ maxWidth: '18ch' }}>
        {title}
      </h2>
      {scene.subtitle ? (
        <p className="s-subtitle" style={{ maxWidth: '32ch' }}>
          {scene.subtitle}
        </p>
      ) : null}
      <Rule theme={theme} width={180} />
    </div>
  )
}

/* ------------------------------------------------------------------ concept */

export function ConceptSlide({ scene, theme, aspect }: LayoutProps) {
  const hasSide = aspect === '16:9' && Boolean(scene.highlight || scene.data.note)
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: hasSide ? '1.15fr 0.85fr' : '1fr',
        gap: 76,
        alignItems: 'center',
        height: '100%',
      }}
    >
      <Stack gap={30}>
        {scene.data.kicker ? <div className="s-eyebrow">{scene.data.kicker}</div> : null}
        <h2 className={titleSizeClass(scene.title, 'xl')} style={{ maxWidth: '15ch' }}>
          {scene.title}
        </h2>
        {scene.subtitle ? <p className="s-subtitle" style={{ maxWidth: '26ch' }}>{scene.subtitle}</p> : null}
        {!hasSide && scene.highlight ? (
          <>
            <Rule theme={theme} />
            <p className="s-lead" style={{ maxWidth: '24ch' }}>{scene.highlight}</p>
          </>
        ) : null}
      </Stack>
      {hasSide ? (
        <div
          className="s-card"
          style={{
            background: theme.primary,
            borderColor: 'transparent',
            padding: '58px 56px',
            gap: 22,
          }}
        >
          <div
            style={{
              fontSize: 21,
              fontWeight: 700,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: theme.onPrimary,
              opacity: 0.72,
            }}
          >
            {scene.data.note ? 'Na prática' : 'Ideia central'}
          </div>
          <div
            style={{
              fontFamily: theme.fontDisplay,
              fontSize: 46,
              fontWeight: 700,
              lineHeight: 1.2,
              color: theme.onPrimary,
              letterSpacing: '-0.018em',
            }}
          >
            {scene.highlight || scene.data.note}
          </div>
        </div>
      ) : null}
    </div>
  )
}

/* --------------------------------------------------------------- definition */

export function DefinitionSlide({ scene, theme }: LayoutProps) {
  const term = scene.data.term || scene.title || ''
  const definition = scene.data.definition || scene.highlight || scene.subtitle || ''
  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%' }}>
      <div className="s-definition" style={{ borderLeftColor: theme.primary }}>
        <div className="s-eyebrow">Definição</div>
        <h2 className={titleSizeClass(term, 'xl')} style={{ maxWidth: '16ch' }}>
          {term}
        </h2>
        <p className="s-lead" style={{ maxWidth: '34ch', fontSize: 44 }}>
          {definition}
        </p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ example */

/**
 * Exemplo: rótulo, título e o cenário resumido.
 *
 * Em 16:9 o cenário vai para uma coluna própria ao lado do título, em vez de
 * empilhar tudo — empilhado, título + cartão + bullets não cabem na altura.
 * As larguras são em px: `ch` num container mede o tamanho de fonte DELE
 * (16px herdado), não o do parágrafo dentro, e produzia uma coluna de ~250px.
 */
export function ExampleSlide({ scene, theme, aspect }: LayoutProps) {
  const body = scene.data.note || scene.highlight || scene.subtitle || ''
  const bullets = scene.bullets.slice(0, 3)
  const sideBySide = aspect === '16:9' && Boolean(body)

  const scenario = body ? (
    <div
      className="s-card"
      style={{
        background: theme.secondarySoft,
        borderColor: 'transparent',
        boxShadow: 'none',
        padding: '44px 48px',
      }}
    >
      <p className="s-example__text">{body}</p>
    </div>
  ) : null

  const heading = (
    <Stack gap={26}>
      <div className="s-badge s-badge--secondary">Exemplo</div>
      <h2 className={titleSizeClass(scene.title, sideBySide ? 'lg' : 'md')} style={{ maxWidth: '14ch' }}>
        {scene.title}
      </h2>
      {bullets.length ? (
        <Stack gap={12}>
          {bullets.map((b, i) => (
            <div key={i} className="s-example__bullet">
              <span className="s-example__num">{ordinal(i + 1)}</span>
              <span>{b}</span>
            </div>
          ))}
        </Stack>
      ) : null}
    </Stack>
  )

  if (!sideBySide) {
    return (
      <Stack gap={34} className="s-example">
        {heading}
        {scenario}
      </Stack>
    )
  }

  return (
    <div
      className="s-example"
      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 72, alignItems: 'center', height: '100%' }}
    >
      {heading}
      {scenario}
    </div>
  )
}

/* --------------------------------------------------------------- comparison */

export function ComparisonSlide({ scene, theme }: LayoutProps) {
  const left = scene.data.left
  const right = scene.data.right
  if (!left || !right) return <ConceptSlide {...({ scene, theme } as LayoutProps)} aspect="16:9" lessonTitle="" chapterIndex={1} />

  const panel = (side: NonNullable<SlideSceneData['left']>, accent: boolean) => (
    <div className={`s-versus__panel${accent ? ' s-versus__panel--accent' : ''}`}>
      {side.label ? <div className="s-versus__label">{side.label}</div> : null}
      {side.title ? <div className="s-versus__title">{side.title}</div> : null}
      <div className="s-versus__items">
        {side.items.slice(0, 4).map((item, i) => (
          <div key={i} className="s-versus__item">
            {item}
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <Stack gap={48} className="s-comparison">
      {scene.title ? (
        <h2 className={titleSizeClass(scene.title, 'lg')} style={{ maxWidth: '20ch' }}>
          {scene.title}
        </h2>
      ) : null}
      <div className="s-versus" style={{ flex: 1 }}>
        {panel(left, false)}
        <div className="s-versus__mark">vs</div>
        {panel(right, true)}
      </div>
    </Stack>
  )
}

/* ------------------------------------------------------------------ process */

export function ProcessSlide({ scene, theme, aspect }: LayoutProps) {
  // A vertical column of cards does not fit a 1080px-tall stage, so the flow
  // only stacks in 9:16. In 16:9 extra steps make the cards narrower instead.
  const vertical = aspect === '9:16'
  const steps = (scene.data.steps ?? []).slice(0, vertical ? 5 : 6)
  const dense = steps.length >= 5
  return (
    <Stack gap={vertical ? 34 : 54}>
      {scene.title ? (
        <h2 className={titleSizeClass(scene.title, dense ? 'md' : 'lg')} style={{ maxWidth: '20ch' }}>
          {scene.title}
        </h2>
      ) : null}
      <div className={`s-flow${vertical ? ' s-flow--vertical' : ''}${dense ? ' s-flow--dense' : ''}`}>
        {steps.map((step, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <div className="s-flow__node">
              <div className="s-flow__step">Etapa {ordinal(i + 1)}</div>
              <div className="s-flow__label">{step.label}</div>
              {step.detail ? <div className="s-flow__detail">{step.detail}</div> : null}
            </div>
            {i < steps.length - 1 ? (
              <div className="s-flow__arrow">
                <ArrowRight size={vertical ? 36 : dense ? 34 : 48} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {scene.highlight && !dense ? (
        <p style={{ fontSize: 30, color: theme.muted, textAlign: 'center', width: '100%' }}>{scene.highlight}</p>
      ) : null}
    </Stack>
  )
}

/* ----------------------------------------------------------------- timeline */

export function TimelineSlide({ scene }: LayoutProps) {
  const items = scene.data.timeline ?? []
  return (
    <Stack gap={50}>
      {scene.title ? (
        <h2 className={titleSizeClass(scene.title, 'lg')} style={{ maxWidth: '20ch' }}>
          {scene.title}
        </h2>
      ) : null}
      <div className="s-timeline" style={{ width: '100%' }}>
        {items.map((item, i) => (
          <div key={i} className="s-timeline__row">
            <div className="s-timeline__marker">{item.marker}</div>
            <div className="s-timeline__rail">
              <div className="s-timeline__dot" />
            </div>
            <div>
              <div className="s-timeline__title">{item.title}</div>
              {item.detail ? <div className="s-timeline__detail">{item.detail}</div> : null}
            </div>
          </div>
        ))}
      </div>
    </Stack>
  )
}

/* ------------------------------------------------------------------ numbers */

export function StatsSlide({ scene, theme }: LayoutProps) {
  const stats = scene.data.stats ?? []
  const small = stats.length > 2 || stats.some((s) => s.value.length > 6)
  return (
    <Stack gap={56}>
      {scene.title ? (
        <h2 className={titleSizeClass(scene.title, 'md')} style={{ maxWidth: '22ch' }}>
          {scene.title}
        </h2>
      ) : null}
      <div className="s-stats" style={{ width: '100%' }}>
        {stats.map((stat, i) => (
          <div
            key={i}
            className="s-stat"
            style={i === 0 ? { background: theme.primarySoft, borderColor: 'transparent', boxShadow: 'none' } : undefined}
          >
            <div className={`s-stat__value${small ? ' s-stat__value--sm' : ''}`}>{stat.value}</div>
            {stat.label ? <div className="s-stat__label">{stat.label}</div> : null}
            {stat.detail ? <div className="s-stat__detail">{stat.detail}</div> : null}
          </div>
        ))}
      </div>
      {scene.highlight ? (
        <p style={{ fontSize: 30, color: theme.muted, maxWidth: '40ch' }}>{scene.highlight}</p>
      ) : null}
    </Stack>
  )
}

/* --------------------------------------------------------------------- list */

export function ListSlide({ scene, aspect }: LayoutProps) {
  const bullets = scene.bullets.slice(0, 5)
  const asCards = bullets.length <= 3 && aspect === '16:9' && bullets.every((b) => b.length <= 30)

  return (
    <Stack gap={52}>
      {scene.title ? (
        <h2 className={titleSizeClass(scene.title, 'lg')} style={{ maxWidth: '20ch' }}>
          {scene.title}
        </h2>
      ) : null}
      {asCards ? (
        <div className="s-grid" style={{ gridTemplateColumns: `repeat(${bullets.length}, 1fr)`, width: '100%' }}>
          {bullets.map((b, i) => (
            <div key={i} className="s-card">
              <div className="s-card__index">{ordinal(i + 1)}</div>
              <div className="s-card__title">{b}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="s-list" style={{ width: '100%' }}>
          {bullets.map((b, i) => (
            <div key={i} className="s-list__item">
              <span className="s-list__num">{ordinal(i + 1)}</span>
              <span className="s-list__text">{b}</span>
            </div>
          ))}
        </div>
      )}
    </Stack>
  )
}

/* -------------------------------------------------------------------- quote */

export function QuoteSlide({ scene, theme }: LayoutProps) {
  const quote = scene.data.quote || scene.highlight || scene.title || ''
  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%', gap: 30 }}>
      <div className="s-quote__mark">&ldquo;</div>
      <p className="s-quote" style={{ maxWidth: '20ch' }}>
        {quote}
      </p>
      {scene.data.attribution ? (
        <p style={{ fontSize: 28, color: theme.muted, fontWeight: 560, letterSpacing: '0.04em' }}>
          — {scene.data.attribution}
        </p>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ diagram */

export function DiagramSlide(props: LayoutProps) {
  const steps = props.scene.data.steps ?? []
  if (!steps.length) return <ConceptSlide {...props} />
  return <ProcessSlide {...props} />
}

/* -------------------------------------------------------------------- chart */

export function ChartSlide({ scene, theme }: LayoutProps) {
  const chart = scene.data.chart
  if (!chart) return <StatsSlide {...({ scene, theme } as LayoutProps)} aspect="16:9" lessonTitle="" chapterIndex={1} />
  const max = Math.max(...chart.series.map((s) => s.value), 1)
  return (
    <Stack gap={48}>
      {scene.title ? (
        <h2 className={titleSizeClass(scene.title, 'md')} style={{ maxWidth: '22ch' }}>
          {scene.title}
        </h2>
      ) : null}
      <div className="s-chart" style={{ width: '100%', height: 420 }}>
        {chart.series.map((point, i) => (
          <div key={i} className="s-chart__col">
            <div className="s-chart__value">
              {point.value}
              {chart.unit ?? ''}
            </div>
            <div
              className="s-chart__bar"
              style={{
                height: `${Math.max(6, (point.value / max) * 100)}%`,
                background: i === 0 ? theme.primary : theme.primarySoft,
              }}
            />
            <div className="s-chart__label">{point.label}</div>
          </div>
        ))}
      </div>
    </Stack>
  )
}

/* -------------------------------------------------------------------- image */

export function ImageSlide({ scene, theme, aspect }: LayoutProps) {
  const url = scene.data.imageUrl
  if (!url) return <ConceptSlide {...({ scene, theme, aspect } as LayoutProps)} lessonTitle="" chapterIndex={1} />
  const stacked = aspect === '9:16'
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: stacked ? '1fr' : '0.95fr 1.05fr',
        gridTemplateRows: stacked ? 'auto 1fr' : '1fr',
        gap: 60,
        alignItems: 'center',
        height: '100%',
      }}
    >
      <Stack gap={28}>
        {scene.data.kicker ? <div className="s-eyebrow">{scene.data.kicker}</div> : null}
        <h2 className={titleSizeClass(scene.title, 'lg')} style={{ maxWidth: '14ch' }}>
          {scene.title}
        </h2>
        {scene.highlight ? <p className="s-subtitle">{scene.highlight}</p> : null}
      </Stack>
      <div className="s-figure" style={{ height: stacked ? 700 : '82%' }}>
        <img src={url} alt="" />
        {scene.data.imageCaption ? <div className="s-figure__caption">{scene.data.imageCaption}</div> : null}
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- question */

export function QuestionSlide({ scene, theme }: LayoutProps) {
  const question = scene.data.question || scene.title || ''
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100%',
        gap: 40,
        textAlign: 'center',
      }}
    >
      <QuestionGlyph color={theme.primary} />
      <div className="s-eyebrow">Pense nisso</div>
      <h2 className={titleSizeClass(question, 'lg')} style={{ maxWidth: '18ch', textAlign: 'center' }}>
        {question}
      </h2>
      {scene.data.prompt ? (
        <p className="s-subtitle" style={{ maxWidth: '30ch', textAlign: 'center' }}>
          {scene.data.prompt}
        </p>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------- recap */

export function RecapSlide({ scene, theme }: LayoutProps) {
  const items = scene.data.checklist?.length ? scene.data.checklist : scene.bullets
  return (
    <Stack gap={52}>
      <div className="s-badge">Recapitulando</div>
      <h2 className={titleSizeClass(scene.title || 'Até aqui você aprendeu', 'md')} style={{ maxWidth: '20ch' }}>
        {scene.title || 'Até aqui você aprendeu'}
      </h2>
      <Stack gap={30}>
        {items.slice(0, 4).map((item, i) => (
          <div key={i} className="s-check">
            <span className="s-check__icon">
              <CheckMark />
            </span>
            <span>{item}</span>
          </div>
        ))}
      </Stack>
    </Stack>
  )
}

/* ------------------------------------------------------------------ closing */

export function ClosingSlide({ scene, theme, lessonTitle }: LayoutProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%', gap: 40 }}>
      {scene.data.kicker ? <div className="s-badge">{scene.data.kicker}</div> : null}
      <h2 className={titleSizeClass(scene.title || lessonTitle, 'xl')} style={{ maxWidth: '18ch' }}>
        {scene.title || lessonTitle}
      </h2>
      <Rule theme={theme} width={140} />
      {scene.highlight ? (
        <p className="s-lead" style={{ maxWidth: '30ch' }}>
          {scene.highlight}
        </p>
      ) : null}
      {scene.bullets.length ? (
        <Stack gap={20}>
          {scene.bullets.slice(0, 3).map((b, i) => (
            <div key={i} className="s-check" style={{ fontSize: 34 }}>
              <span className="s-check__icon" style={{ width: 46, height: 46 }}>
                <CheckMark size={24} />
              </span>
              <span>{b}</span>
            </div>
          ))}
        </Stack>
      ) : null}
    </div>
  )
}

export const LAYOUTS: Record<string, (props: LayoutProps) => ReactNode> = {
  opening: OpeningSlide,
  section: SectionSlide,
  concept: ConceptSlide,
  definition: DefinitionSlide,
  example: ExampleSlide,
  comparison: ComparisonSlide,
  process: ProcessSlide,
  timeline: TimelineSlide,
  numbers: StatsSlide,
  list: ListSlide,
  quote: QuoteSlide,
  diagram: DiagramSlide,
  image: ImageSlide,
  question: QuestionSlide,
  recap: RecapSlide,
  closing: ClosingSlide,
}
