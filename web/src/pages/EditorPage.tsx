import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft, Check, ChevronDown, History, Mic2, Palette, Settings2, Sparkles, Wand2,
} from 'lucide-react'
import {
  api, subscribeProgress,
  type LessonDTO, type ProgressDTO, type SceneDTO,
} from '@/lib/api'
import { cn, Modal, SegmentedControl, Spinner, useDebouncedCallback, useToast } from '@/components/ui'
import { ProgressPanel } from '@/components/editor/ProgressPanel'
import { ResultPanel } from '@/components/editor/ResultPanel'
import { SceneList, SceneListSummary } from '@/components/editor/SceneList'
import { SceneInspector, type ScenePatch } from '@/components/editor/SceneInspector'
import { Timeline } from '@/components/editor/Timeline'
import { PreviewPlayer } from '@/components/editor/PreviewPlayer'

export function EditorPage() {
  const { id = '' } = useParams()
  const toast = useToast()

  const [lesson, setLesson] = useState<LessonDTO | null>(null)
  const [progress, setProgress] = useState<ProgressDTO | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [savingScene, setSavingScene] = useState(false)
  const [savingLesson, setSavingLesson] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState(false)
  const [playhead, setPlayhead] = useState<number | null>(null)
  const [stale, setStale] = useState<Record<string, { audio: boolean; slide: boolean }>>({})
  const [showSettings, setShowSettings] = useState(false)
  const [showVersions, setShowVersions] = useState(false)
  const [confirmNarration, setConfirmNarration] = useState(false)
  const [previewWidth, setPreviewWidth] = useState(720)
  const previewBox = useRef<HTMLDivElement>(null)

  const reload = useCallback(async () => {
    const { lesson: next } = await api.lessons.get(id)
    setLesson(next)
    setProgress(next.progress)
    setSelectedId((cur) => (cur && next.scenes.some((s) => s.id === cur) ? cur : next.scenes[0]?.id ?? null))
    return next
  }, [id])

  useEffect(() => { void reload().catch((e) => toast.error((e as Error).message)) }, [reload])

  // Live pipeline progress.
  useEffect(() => {
    if (!id) return
    return subscribeProgress(id, {
      onProgress: setProgress,
      onDone: (next) => {
        setLesson(next)
        setStale({})
        if (next.status === 'ready') toast.success('Aula pronta.')
      },
    })
  }, [id, toast])

  // Keep the preview stage as large as the column allows.
  useEffect(() => {
    const el = previewBox.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const available = entry.contentRect.width - 24
      setPreviewWidth(Math.max(280, Math.min(available, lesson?.aspect === '9:16' ? 380 : 1000)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [lesson?.aspect])

  const scene = useMemo(() => lesson?.scenes.find((s) => s.id === selectedId) ?? null, [lesson, selectedId])
  const running = Boolean(lesson?.isRunning) || ['queued', 'planning', 'generating_audio', 'generating_slides', 'creating_captions', 'rendering'].includes(progress?.stage ?? '')

  const saveLesson = useDebouncedCallback(async (patch: Record<string, unknown>) => {
    setSavingLesson(true)
    try {
      const { lesson: next, savedAt } = await api.lessons.update(id, patch)
      setLesson(next)
      setSavedAt(savedAt)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSavingLesson(false)
    }
  }, 600)

  const patchScene = async (patch: ScenePatch, immediate = false) => {
    if (!scene || !lesson) return
    // Optimistic so typing never lags behind the request.
    setLesson({
      ...lesson,
      scenes: lesson.scenes.map((s) => (s.id === scene.id ? ({ ...s, ...patch } as SceneDTO) : s)),
    })
    setSavingScene(true)
    try {
      const { scene: updated, stale: staleFlags } = await api.lessons.updateScene(id, scene.id, patch as never)
      setLesson((cur) =>
        cur ? { ...cur, scenes: cur.scenes.map((s) => (s.id === updated.id ? updated : s)) } : cur,
      )
      setStale((cur) => ({
        ...cur,
        [scene.id]: {
          audio: (cur[scene.id]?.audio ?? false) || staleFlags.audio,
          slide: (cur[scene.id]?.slide ?? false) || staleFlags.slide,
        },
      }))
    } catch (err) {
      toast.error((err as Error).message)
      void reload()
    } finally {
      setSavingScene(false)
    }
    void immediate
  }

  const guard = async (fn: () => Promise<unknown>, message?: string) => {
    setBusyAction(true)
    try {
      await fn()
      if (message) toast.info(message)
      await reload()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusyAction(false)
    }
  }

  if (!lesson) {
    return (
      <div className="mx-auto flex max-w-[1560px] items-center gap-2 px-5 py-24 text-ink-muted">
        <Spinner /> Carregando aula…
      </div>
    )
  }

  const hasScenes = lesson.scenes.length > 0
  const showResult = lesson.status === 'ready' && lesson.result?.videoUrl && !running

  return (
    <div className="mx-auto w-full max-w-[1560px] px-5 pb-10 pt-6">
      <header className="mb-5 flex flex-wrap items-start gap-4">
        <Link to="/" className="btn-ghost btn-sm mt-1">
          <ArrowLeft size={15} />
        </Link>

        <div className="min-w-0 flex-1">
          <input
            className="w-full truncate bg-transparent font-display text-[26px] font-extrabold tracking-tight outline-none focus:bg-paper-alt/60 rounded-lg px-1 -mx-1"
            value={lesson.title}
            onChange={(e) => {
              setLesson({ ...lesson, title: e.target.value })
              saveLesson.call({ title: e.target.value })
            }}
            aria-label="Título da aula"
          />
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[12.5px] text-ink-muted">
            <span>{lesson.stats.words.toLocaleString('pt-BR')} palavras</span>
            <span>·</span>
            <span>{lesson.scenes.length} cenas</span>
            {lesson.measured.durationLabel ? (
              <>
                <span>·</span>
                <span>
                  Duração real <strong className="text-ink">{lesson.measured.durationLabel}</strong>
                </span>
              </>
            ) : lesson.stats.estimatedLabel ? (
              <>
                <span>·</span>
                <span>Duração estimada ~{lesson.stats.estimatedLabel}</span>
              </>
            ) : null}
            <span className="ml-1 inline-flex items-center gap-1 text-ink-muted/70">
              {savingLesson || savingScene ? <Spinner size={11} /> : <Check size={12} />}
              {savingLesson || savingScene ? 'Salvando' : 'Salvo'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-outline btn-sm" onClick={() => setShowSettings(true)}>
            <Settings2 size={14} /> Ajustes
          </button>
          <button className="btn-outline btn-sm" onClick={() => setShowVersions(true)}>
            <History size={14} /> Versões
          </button>
          {hasScenes ? (
            <>
              <button
                className="btn-outline btn-sm"
                disabled={running || busyAction}
                onClick={() => guard(() => api.lessons.regenerateVisuals(id), 'Recriando o visual dos slides…')}
              >
                <Palette size={14} /> Recriar visual
              </button>
              <button
                className="btn-outline btn-sm"
                disabled={running || busyAction}
                onClick={() => setConfirmNarration(true)}
              >
                <Mic2 size={14} /> Regerar narração
              </button>
            </>
          ) : null}
          <button
            className="btn-accent"
            disabled={running || busyAction}
            onClick={() =>
              guard(
                () => api.lessons.generate(id, { replan: !hasScenes }),
                hasScenes ? 'Gerando o que falta…' : 'Planejando e gerando a aula…',
              )
            }
          >
            {busyAction ? <Spinner size={15} /> : <Wand2 size={15} />}
            {hasScenes ? 'Gerar vídeo' : 'Gerar aula'}
          </button>
        </div>
      </header>

      <div className="space-y-5">
        {running ? (
          <ProgressPanel
            progress={progress}
            lesson={lesson}
            cancelling={busyAction}
            onCancel={() => guard(() => api.lessons.cancel(id), 'Cancelando…')}
            onRetry={() => guard(() => api.lessons.generate(id, { replan: false }))}
          />
        ) : lesson.status === 'error' ? (
          <ProgressPanel
            progress={progress}
            lesson={lesson}
            cancelling={false}
            onCancel={() => {}}
            onRetry={() => guard(() => api.lessons.generate(id, { replan: false }))}
          />
        ) : null}

        {showResult ? <ResultPanel lesson={lesson} onEdit={() => setSelectedId(lesson.scenes[0]?.id ?? null)} /> : null}

        {!hasScenes && !running ? (
          <div className="surface flex flex-col items-center gap-4 px-6 py-16 text-center">
            <Sparkles size={30} className="text-ink-muted/50" />
            <div>
              <h2 className="font-display text-lg font-bold">Esta aula ainda não foi planejada</h2>
              <p className="mx-auto mt-1.5 max-w-md text-[13.5px] leading-relaxed text-ink-muted">
                O Studio vai ler o roteiro, separar em capítulos e criar as cenas com o layout adequado a cada trecho.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                className="btn-outline"
                disabled={busyAction}
                onClick={() => guard(() => api.lessons.plan(id), 'Planejamento concluído.')}
              >
                Apenas planejar
              </button>
              <button
                className="btn-accent"
                disabled={busyAction}
                onClick={() => guard(() => api.lessons.generate(id, { replan: true }), 'Gerando a aula…')}
              >
                <Wand2 size={15} /> Gerar aula completa
              </button>
            </div>
          </div>
        ) : null}

        {hasScenes ? (
          <div className="grid gap-4 xl:grid-cols-[268px_minmax(0,1fr)_330px]">
            <section className="surface flex max-h-[calc(100vh-190px)] flex-col overflow-hidden">
              <header className="flex items-center justify-between border-b border-line px-3 py-2.5">
                <h2 className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-ink-muted">Cenas</h2>
              </header>
              <div className="flex-1 overflow-y-auto p-1.5">
                <SceneList
                  scenes={lesson.scenes}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  disabled={running}
                  onReorder={(order) =>
                    guard(() => api.lessons.reorderScenes(id, order))
                  }
                />
              </div>
              <div className="border-t border-line py-2">
                <SceneListSummary scenes={lesson.scenes} />
              </div>
            </section>

            <section className="space-y-4">
              <div ref={previewBox} className="surface flex justify-center p-3">
                <PreviewPlayer
                  lesson={lesson}
                  activeSceneId={selectedId}
                  onSceneChange={setSelectedId}
                  onTime={setPlayhead}
                  width={previewWidth}
                />
              </div>
              <div className="surface p-3">
                <Timeline scenes={lesson.scenes} selectedId={selectedId} onSelect={setSelectedId} playhead={playhead} />
              </div>
            </section>

            <section className="surface flex max-h-[calc(100vh-190px)] flex-col overflow-hidden">
              {scene ? (
                <SceneInspector
                  scene={scene}
                  saving={savingScene}
                  busy={running}
                  staleAudio={stale[scene.id]?.audio ?? false}
                  staleSlide={stale[scene.id]?.slide ?? false}
                  onPatch={patchScene}
                  onRegenerate={({ audio, slide }) =>
                    guard(async () => {
                      await api.lessons.regenerateScene(id, scene.id, { audio, slide })
                      setStale((cur) => ({ ...cur, [scene.id]: { audio: false, slide: false } }))
                    }, 'Regenerando a cena…')
                  }
                  onDelete={() => guard(() => api.lessons.removeScene(id, scene.id), 'Cena removida.')}
                />
              ) : null}
            </section>
          </div>
        ) : null}
      </div>

      <LessonSettingsModal
        open={showSettings}
        lesson={lesson}
        onClose={() => setShowSettings(false)}
        onChange={(patch) => saveLesson.call(patch)}
      />

      <VersionsModal open={showVersions} lessonId={id} onClose={() => setShowVersions(false)} onRestored={reload} />

      <Modal
        open={confirmNarration}
        onClose={() => setConfirmNarration(false)}
        title="Regerar toda a narração"
        footer={
          <>
            <button className="btn-outline" onClick={() => setConfirmNarration(false)}>Cancelar</button>
            <button
              className="btn-accent"
              onClick={() => {
                setConfirmNarration(false)
                void guard(() => api.lessons.regenerateNarration(id), 'Regerando a narração…')
              }}
            >
              Regerar tudo
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-muted">
          Isso descarta o áudio das <strong className="text-ink">{lesson.scenes.length} cenas</strong> e gera tudo de
          novo no Fish Audio. Se você só mudou uma cena, prefira <em>Regenerar cena</em> no painel da direita — é muito
          mais barato e rápido.
        </p>
      </Modal>
    </div>
  )
}

/* --------------------------------------------------------------- settings */

function LessonSettingsModal({
  open,
  lesson,
  onClose,
  onChange,
}: {
  open: boolean
  lesson: LessonDTO
  onClose: () => void
  onChange: (patch: Record<string, unknown>) => void
}) {
  const [showScript, setShowScript] = useState(false)
  const [script, setScript] = useState(lesson.script)
  useEffect(() => setScript(lesson.script), [lesson.script])

  return (
    <Modal open={open} onClose={onClose} title="Ajustes da aula" width={620}>
      <div className="space-y-5">
        <div>
          <label className="label">Estilo visual</label>
          <select className="field" value={lesson.stylePreset} onChange={(e) => onChange({ stylePreset: e.target.value })}>
            {['educacional', 'minimalista', 'moderno', 'corporativo', 'dark', 'personalizado'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <p className="mt-1.5 text-[12px] text-ink-muted">
            Depois de trocar o estilo, use <strong>Recriar visual</strong> para regerar apenas os slides.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Formato</label>
            <SegmentedControl
              value={lesson.aspect}
              onChange={(v) => onChange({ aspect: v })}
              options={[{ value: '16:9' as const, label: '16:9' }, { value: '9:16' as const, label: '9:16' }]}
            />
          </div>
          <div>
            <label className="label">Velocidade da fala</label>
            <SegmentedControl
              value={lesson.speechRate}
              onChange={(v) => onChange({ speechRate: v })}
              options={[
                { value: 'lenta', label: 'Lenta' },
                { value: 'natural', label: 'Natural' },
                { value: 'rapida', label: 'Rápida' },
              ]}
            />
          </div>
        </div>

        <div>
          <label className="label">Legendas</label>
          <SegmentedControl
            value={lesson.captionsEnabled ? lesson.captionMode : 'none'}
            onChange={(v) =>
              v === 'none' ? onChange({ captionsEnabled: false }) : onChange({ captionsEnabled: true, captionMode: v })
            }
            options={[
              { value: 'none', label: 'Sem legenda' },
              { value: 'discreta', label: 'Discreta' },
              { value: 'dinamica', label: 'Dinâmica' },
            ]}
          />
        </div>

        <div className="hairline pt-4">
          <label className="label">Marca</label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className="mb-1 block text-[12px] text-ink-muted">Nome</span>
              <input
                className="field"
                defaultValue={lesson.branding.name ?? ''}
                onBlur={(e) => onChange({ branding: { name: e.target.value } })}
                placeholder="Sua marca"
              />
            </div>
            <div>
              <span className="mb-1 block text-[12px] text-ink-muted">Rodapé</span>
              <input
                className="field"
                defaultValue={lesson.branding.footer ?? ''}
                onBlur={(e) => onChange({ branding: { footer: e.target.value } })}
                placeholder="curso.com.br"
              />
            </div>
            <div>
              <span className="mb-1 block text-[12px] text-ink-muted">Cor principal</span>
              <input
                type="color"
                className="field h-10 p-1"
                defaultValue={lesson.branding.primary ?? '#3B5BFD'}
                onBlur={(e) => onChange({ branding: { primary: e.target.value } })}
              />
            </div>
            <div>
              <span className="mb-1 block text-[12px] text-ink-muted">Cor secundária</span>
              <input
                type="color"
                className="field h-10 p-1"
                defaultValue={lesson.branding.secondary ?? '#0E9A8D'}
                onBlur={(e) => onChange({ branding: { secondary: e.target.value } })}
              />
            </div>
          </div>
        </div>

        <div className="hairline pt-4">
          <button
            className="flex items-center gap-2 text-[13px] font-semibold text-ink-muted hover:text-ink"
            onClick={() => setShowScript((v) => !v)}
          >
            <ChevronDown size={15} className={cn('transition-transform', showScript && 'rotate-180')} />
            Roteiro completo
          </button>
          {showScript ? (
            <>
              <textarea
                className="field mt-3 min-h-[220px] resize-y text-[13px] leading-relaxed"
                value={script}
                onChange={(e) => setScript(e.target.value)}
                onBlur={() => script !== lesson.script && onChange({ script })}
              />
              <p className="mt-2 text-[12px] text-ink-muted">
                Alterar o roteiro aqui não refaz as cenas automaticamente. Use <strong>Gerar aula</strong> para
                replanejar — cenas cuja narração não mudou mantêm o áudio já gerado.
              </p>
            </>
          ) : null}
        </div>
      </div>
    </Modal>
  )
}

/* --------------------------------------------------------------- versions */

function VersionsModal({
  open,
  lessonId,
  onClose,
  onRestored,
}: {
  open: boolean
  lessonId: string
  onClose: () => void
  onRestored: () => Promise<unknown>
}) {
  const [versions, setVersions] = useState<Array<{ id: string; note: string | null; createdAt: string; sceneCount: number }>>([])
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  useEffect(() => {
    if (open) api.lessons.versions(lessonId).then((r) => setVersions(r.versions)).catch(() => {})
  }, [open, lessonId])

  return (
    <Modal open={open} onClose={onClose} title="Versões do planejamento" width={520}>
      {versions.length === 0 ? (
        <p className="text-sm text-ink-muted">Nenhuma versão salva ainda.</p>
      ) : (
        <ul className="space-y-2">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold">{v.note ?? 'Planejamento'}</div>
                <div className="text-[12px] text-ink-muted">
                  {new Date(v.createdAt).toLocaleString('pt-BR')} · {v.sceneCount} cenas
                </div>
              </div>
              <button
                className="btn-outline btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await api.lessons.restoreVersion(lessonId, v.id)
                    await onRestored()
                    toast.success('Versão restaurada.')
                    onClose()
                  } catch (err) {
                    toast.error((err as Error).message)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Restaurar
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[12px] leading-relaxed text-ink-muted">
        Restaurar um planejamento reaproveita o áudio das cenas cuja narração for idêntica — nada é regerado à toa.
      </p>
    </Modal>
  )
}
