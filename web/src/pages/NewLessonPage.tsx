import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, Play, Sparkles, Wand2 } from 'lucide-react'
import { api, type StatusDTO, type VoiceDTO } from '@/lib/api'
import { cn, formatSeconds, OptionCard, SegmentedControl, Spinner, useDebouncedCallback, useToast } from '@/components/ui'
import { SlidePreview } from '@/slides/Slide'
import type { StylePreset } from '@/slides/theme'

const CONTENT_TYPES = [
  { value: 'aula', label: 'Aula', description: 'Conceito, exemplo e recapitulação.' },
  { value: 'tutorial', label: 'Tutorial', description: 'Passo a passo com etapas claras.' },
  { value: 'treinamento', label: 'Treinamento', description: 'Regras, checklists e prática.' },
  { value: 'explicacao', label: 'Explicação', description: 'Definições e comparações.' },
  { value: 'apresentacao', label: 'Apresentação', description: 'Institucional, sóbrio e direto.' },
  { value: 'resumo', label: 'Resumo', description: 'Cenas curtas e densas.' },
]

const STYLES: Array<{ value: StylePreset; label: string; description: string }> = [
  { value: 'educacional', label: 'Educacional Moderno', description: 'Claro, didático e limpo.' },
  { value: 'minimalista', label: 'Minimalista', description: 'Tipografia forte, quase nada mais.' },
  { value: 'moderno', label: 'Moderno', description: 'Cards, grids e formas.' },
  { value: 'corporativo', label: 'Corporativo', description: 'Sóbrio e profissional.' },
  { value: 'dark', label: 'Dark', description: 'Fundo escuro, alto contraste.' },
]

const STEPS = ['Conteúdo', 'Voz', 'Estilo', 'Gerar']

const PLACEHOLDER = 'Cole aqui todo o texto que deverá ser narrado…'

export function NewLessonPage() {
  const navigate = useNavigate()
  const toast = useToast()

  const [step, setStep] = useState(0)
  const [title, setTitle] = useState('')
  const [script, setScript] = useState('')
  const [audience, setAudience] = useState('')
  const [contentType, setContentType] = useState('aula')
  const [stylePreset, setStylePreset] = useState<StylePreset>('educacional')
  const [aspect, setAspect] = useState<'16:9' | '9:16'>('16:9')
  const [voiceId, setVoiceId] = useState<string | null>(null)
  const [speechRate, setSpeechRate] = useState('natural')
  const [narrationStyle, setNarrationStyle] = useState('natural')
  const [captionsEnabled, setCaptionsEnabled] = useState(true)
  const [captionMode, setCaptionMode] = useState('discreta')
  const [advanced, setAdvanced] = useState(false)

  const [voices, setVoices] = useState<VoiceDTO[]>([])
  const [status, setStatus] = useState<StatusDTO | null>(null)
  const [stats, setStats] = useState<
    { words: number; characters: number; estimatedSeconds: number; estimatedScenes: number; cover?: { eyebrow: string } } | null
  >(null)
  const [testing, setTesting] = useState(false)
  const [sample, setSample] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    api.voices.list().then((r) => {
      setVoices(r.voices)
      setVoiceId(r.voices.find((v) => v.isDefault && v.status === 'ready')?.id ?? r.voices.find((v) => v.status === 'ready')?.id ?? null)
    })
    api.status().then(setStatus).catch(() => {})
  }, [])

  const refreshStats = useDebouncedCallback((value: { script: string; title: string; audience: string; contentType: string }) => {
    if (!value.script.trim()) return setStats(null)
    api
      .scriptStats({
        script: value.script,
        title: value.title,
        audience: value.audience || null,
        contentType: value.contentType,
      })
      .then(setStats)
      .catch(() => {})
  }, 350)

  useEffect(() => {
    refreshStats.call({ script, title, audience, contentType })
  }, [script, title, audience, contentType, refreshStats])

  const readyVoices = voices.filter((v) => v.status === 'ready')
  const selectedVoice = voices.find((v) => v.id === voiceId) ?? null

  const canAdvance = useMemo(() => {
    if (step === 0) return title.trim().length > 0 && script.trim().length > 40
    if (step === 1) return Boolean(selectedVoice)
    return true
  }, [step, title, script, selectedVoice])

  const previewPayload = useMemo(
    () => ({
      scene: {
        id: 'preview',
        order: 0,
        type: 'opening',
        title: title || 'Título da sua aula',
        // The cover never shows the audience note: the slide component derives
        // name / subtitle / part straight from the title.
        subtitle: null,
        bullets: [],
        highlight: null,
        data: {
          kicker: stats?.cover?.eyebrow ?? CONTENT_TYPES.find((c) => c.value === contentType)?.label ?? 'Aula',
        },
      },
      context: {
        aspect,
        stylePreset,
        branding: {},
        lessonTitle: title || 'Título da sua aula',
        totalScenes: Math.max(stats?.estimatedScenes ?? 8, 3),
        chapterTitles: [],
      },
    }),
    [title, contentType, aspect, stylePreset, stats?.estimatedScenes, stats?.cover?.eyebrow],
  )

  const testVoice = async () => {
    if (!selectedVoice) return
    setTesting(true)
    try {
      const { voice } = await api.voices.test(selectedVoice.id)
      setSample(voice.sampleUrl)
      toast.success('Teste gerado.')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setTesting(false)
    }
  }

  const submit = async () => {
    setSubmitting(true)
    try {
      const { lesson } = await api.lessons.create({
        title: title.trim(),
        script,
        audience: audience.trim() || null,
        contentType,
        stylePreset,
        aspect,
        voiceId,
        speechRate,
        narrationStyle,
        captionsEnabled,
        captionMode,
      })
      await api.lessons.generate(lesson.id, { replan: true })
      navigate(`/aulas/${lesson.id}`)
    } catch (err) {
      toast.error((err as Error).message)
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1560px] px-5 pb-24 pt-8">
      <div className="mb-6 flex items-center gap-4">
        <Link to="/" className="btn-ghost btn-sm">
          <ArrowLeft size={15} /> Voltar
        </Link>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">Nova aula</h1>
      </div>

      <ol className="mb-8 flex flex-wrap items-center gap-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <button
              onClick={() => i < step && setStep(i)}
              disabled={i > step}
              className={cn(
                'flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors',
                i === step ? 'bg-ink text-white' : i < step ? 'bg-paper-alt text-ink hover:bg-brand-50' : 'text-ink-muted/60',
              )}
            >
              <span className={cn('grid h-5 w-5 place-items-center rounded-full text-[11px]', i === step ? 'bg-white/20' : 'bg-ink/10')}>
                {i + 1}
              </span>
              {label}
            </button>
            {i < STEPS.length - 1 ? <span className="h-px w-6 bg-line" /> : null}
          </li>
        ))}
      </ol>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          {step === 0 ? (
            <div className="surface space-y-5 p-6 animate-fade-up">
              <div>
                <label className="label" htmlFor="title">Título da aula</label>
                <input
                  id="title"
                  className="field text-[17px] font-semibold"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Introdução ao Marketing Digital"
                  autoFocus
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <label className="label mb-0" htmlFor="script">Roteiro</label>
                  {stats ? (
                    <span className="text-[12px] tabular-nums text-ink-muted">
                      {stats.words.toLocaleString('pt-BR')} palavras · {stats.characters.toLocaleString('pt-BR')} caracteres
                    </span>
                  ) : null}
                </div>
                <textarea
                  id="script"
                  className="field min-h-[420px] resize-y font-normal leading-relaxed"
                  value={script}
                  onChange={(e) => setScript(e.target.value)}
                  placeholder={PLACEHOLDER}
                  spellCheck
                />
                {stats ? (
                  <div className="mt-3 flex flex-wrap gap-4 text-[13px] text-ink-muted">
                    <span>
                      Duração estimada <strong className="text-ink">~{formatSeconds(stats.estimatedSeconds)}</strong>
                    </span>
                    <span>
                      Cenas estimadas <strong className="text-ink">~{stats.estimatedScenes}</strong>
                    </span>
                  </div>
                ) : (
                  <p className="mt-3 text-[13px] text-ink-muted">
                    Cole o texto exatamente como ele deve ser narrado. O Studio não reescreve o seu roteiro.
                  </p>
                )}
              </div>

              <div>
                <label className="label" htmlFor="audience">Para quem é este conteúdo? <span className="font-normal">(opcional)</span></label>
                <input
                  id="audience"
                  className="field"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  placeholder="Alunos iniciantes, sem conhecimento técnico"
                />
                <p className="mt-1.5 text-[12.5px] text-ink-muted">
                  Contexto interno do planejamento: calibra vocabulário, exemplos e densidade dos slides.
                  Este texto nunca aparece escrito na aula.
                </p>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="surface space-y-5 p-6 animate-fade-up">
              <div>
                <h2 className="font-display text-lg font-bold">Voz</h2>
                <p className="mt-1 text-[13.5px] text-ink-muted">
                  A narração usa a sua voz clonada, cena por cena.
                </p>
              </div>

              {readyVoices.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line p-6 text-center">
                  <p className="text-sm text-ink-muted">
                    Você ainda não tem uma voz pronta.{' '}
                    <Link to="/vozes" className="font-semibold text-brand-600 underline">
                      Cadastrar minha voz
                    </Link>
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {readyVoices.map((voice) => (
                    <OptionCard
                      key={voice.id}
                      selected={voiceId === voice.id}
                      onClick={() => { setVoiceId(voice.id); setSample(null) }}
                      title={voice.name}
                      description={`Pronta${voice.isDefault ? ' · padrão' : ''}${voice.durationSec ? ` · amostra de ${Math.round(voice.durationSec)}s` : ''}`}
                    />
                  ))}
                </div>
              )}

              {selectedVoice ? (
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-paper-alt p-3">
                  <button className="btn-outline btn-sm" onClick={testVoice} disabled={testing}>
                    {testing ? <Spinner size={14} /> : <Play size={14} />}
                    Ouvir teste
                  </button>
                  {sample ? <audio src={sample} controls className="h-9 flex-1 min-w-[220px]" /> : null}
                </div>
              ) : null}

              <div className="hairline pt-5">
                <label className="label">Velocidade da fala</label>
                <SegmentedControl
                  value={speechRate}
                  onChange={setSpeechRate}
                  options={[
                    { value: 'lenta', label: 'Lenta' },
                    { value: 'natural', label: 'Natural' },
                    { value: 'rapida', label: 'Rápida' },
                  ]}
                />
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="surface space-y-6 p-6 animate-fade-up">
              <div>
                <label className="label">Tipo de conteúdo</label>
                <div className="grid gap-3 sm:grid-cols-3">
                  {CONTENT_TYPES.map((option) => (
                    <OptionCard
                      key={option.value}
                      selected={contentType === option.value}
                      onClick={() => setContentType(option.value)}
                      title={option.label}
                      description={option.description}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="label">Estilo visual</label>
                <div className="grid gap-3 sm:grid-cols-3">
                  {STYLES.map((option) => (
                    <OptionCard
                      key={option.value}
                      selected={stylePreset === option.value}
                      onClick={() => setStylePreset(option.value)}
                      title={option.label}
                      description={option.description}
                      swatch={<StyleSwatch preset={option.value} />}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="label">Formato</label>
                <SegmentedControl
                  value={aspect}
                  onChange={setAspect}
                  options={[
                    { value: '16:9', label: 'Aula / YouTube · 16:9' },
                    { value: '9:16', label: 'Reels / Shorts · 9:16' },
                  ]}
                />
              </div>

              <div className="hairline pt-5">
                <button
                  className="flex items-center gap-2 text-[13.5px] font-semibold text-ink-muted hover:text-ink"
                  onClick={() => setAdvanced((v) => !v)}
                >
                  <ChevronDown size={15} className={cn('transition-transform', advanced && 'rotate-180')} />
                  Configurações avançadas
                </button>
                {advanced ? (
                  <div className="mt-4 space-y-4 animate-fade-up">
                    <div>
                      <label className="label">Estilo de narração</label>
                      <SegmentedControl
                        value={narrationStyle}
                        onChange={setNarrationStyle}
                        options={[
                          { value: 'natural', label: 'Natural' },
                          { value: 'didatico', label: 'Didático' },
                          { value: 'energico', label: 'Enérgico' },
                          { value: 'calmo', label: 'Calmo' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="label">Legendas</label>
                      <SegmentedControl
                        value={captionsEnabled ? captionMode : 'none'}
                        onChange={(v) => {
                          if (v === 'none') setCaptionsEnabled(false)
                          else { setCaptionsEnabled(true); setCaptionMode(v) }
                        }}
                        options={[
                          { value: 'none', label: 'Sem legenda' },
                          { value: 'discreta', label: 'Discreta' },
                          { value: 'dinamica', label: 'Dinâmica' },
                        ]}
                      />
                      <p className="mt-2 text-[12.5px] text-ink-muted">
                        As legendas são gravadas no vídeo e também exportadas em .srt.
                      </p>
                    </div>
                    {status ? (
                      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl bg-paper-alt p-4 text-[12.5px]">
                        <dt className="text-ink-muted">Resolução</dt>
                        <dd className="text-right font-medium">{aspect === '16:9' ? '1920×1080' : '1080×1920'}</dd>
                        <dt className="text-ink-muted">FPS</dt>
                        <dd className="text-right font-medium">{status.render.fps}</dd>
                        <dt className="text-ink-muted">Qualidade (CRF)</dt>
                        <dd className="text-right font-medium">{status.render.crf}</dd>
                        <dt className="text-ink-muted">Áudio</dt>
                        <dd className="text-right font-medium">AAC {status.render.audioBitrate}</dd>
                      </dl>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="surface space-y-5 p-6 animate-fade-up">
              <h2 className="font-display text-lg font-bold">Tudo pronto</h2>
              <dl className="grid gap-x-6 gap-y-3 text-[14px] sm:grid-cols-2">
                <Row label="Título" value={title} />
                <Row label="Voz" value={selectedVoice?.name ?? '—'} />
                <Row label="Tipo" value={CONTENT_TYPES.find((c) => c.value === contentType)?.label ?? contentType} />
                <Row label="Estilo" value={STYLES.find((s) => s.value === stylePreset)?.label ?? stylePreset} />
                <Row label="Formato" value={aspect} />
                <Row label="Público" value={audience || 'Não informado'} />
                <Row label="Roteiro" value={`${stats?.words.toLocaleString('pt-BR') ?? 0} palavras`} />
                <Row label="Duração estimada" value={`~${formatSeconds(stats?.estimatedSeconds ?? 0)}`} />
              </dl>

              {status && !status.fish.configured ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
                  A <code className="font-mono">FISH_API_KEY</code> não está configurada, então a narração não pode ser
                  gerada. Configure a chave e tente novamente.
                </div>
              ) : null}

              <button className="btn-accent w-full py-3.5 text-[15px]" onClick={submit} disabled={submitting || !selectedVoice}>
                {submitting ? <Spinner size={17} /> : <Wand2 size={17} />}
                Gerar aula
              </button>
              <p className="text-center text-[12.5px] text-ink-muted">
                Você poderá revisar e editar cada cena depois — regenerar uma cena não refaz a aula inteira.
              </p>
            </div>
          ) : null}

          <div className="flex items-center justify-between">
            <button className="btn-ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
              <ArrowLeft size={15} /> Anterior
            </button>
            {step < STEPS.length - 1 ? (
              <button className="btn-primary" onClick={() => setStep((s) => s + 1)} disabled={!canAdvance}>
                Continuar <ArrowRight size={15} />
              </button>
            ) : null}
          </div>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="surface overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-[13px] font-semibold text-ink-muted">
              <Sparkles size={14} /> Prévia do estilo
            </div>
            <div className="flex justify-center bg-paper-alt p-4">
              <SlidePreview payload={previewPayload as never} width={aspect === '16:9' ? 344 : 200} />
            </div>
            <p className="px-4 py-3 text-[12.5px] leading-relaxed text-ink-muted">
              Os slides são gerados a partir do sentido do roteiro — títulos curtos, listas, comparações e diagramas.
              O texto narrado nunca é copiado inteiro para o slide.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="max-w-[60%] truncate text-right font-medium">{value || '—'}</dd>
    </div>
  )
}

function StyleSwatch({ preset }: { preset: StylePreset }) {
  const palettes: Record<string, [string, string, string]> = {
    educacional: ['#F6F5F2', '#3B5BFD', '#0E9A8D'],
    minimalista: ['#FFFFFF', '#111111', '#E8543A'],
    moderno: ['#F1F3F9', '#6D3BF5', '#E8437F'],
    corporativo: ['#FFFFFF', '#12466E', '#B98A3C'],
    dark: ['#0A0C10', '#5B8CFF', '#33D69F'],
  }
  const [bg, primary, secondary] = palettes[preset] ?? palettes.educacional
  return (
    <div className="flex h-12 items-end gap-1.5 overflow-hidden rounded-lg border border-line p-2" style={{ background: bg }}>
      <span className="h-2 w-10 rounded-full" style={{ background: primary }} />
      <span className="h-2 w-5 rounded-full" style={{ background: secondary }} />
      <span className="h-2 w-3 rounded-full opacity-40" style={{ background: primary }} />
    </div>
  )
}
