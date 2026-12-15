import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Copy, Film, MoreHorizontal, Play, Plus, Trash2 } from 'lucide-react'
import { api, type LessonSummary } from '@/lib/api'
import { cn, EmptyState, Modal, Spinner, useToast } from '@/components/ui'

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  draft: { label: 'Rascunho', className: 'bg-paper-alt text-ink-muted' },
  planning: { label: 'Planejando', className: 'bg-brand-50 text-brand-700' },
  generating: { label: 'Gerando', className: 'bg-brand-50 text-brand-700' },
  ready: { label: 'Pronta', className: 'bg-emerald-50 text-emerald-700' },
  error: { label: 'Erro', className: 'bg-red-50 text-red-700' },
}

export function HomePage() {
  const [lessons, setLessons] = useState<LessonSummary[] | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<LessonSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()

  const load = () => api.lessons.list().then((r) => setLessons(r.lessons)).catch(() => setLessons([]))
  useEffect(() => { void load() }, [])

  const duplicate = async (lesson: LessonSummary) => {
    try {
      const { lesson: copy } = await api.lessons.duplicate(lesson.id)
      toast.success('Aula duplicada.')
      navigate(`/aulas/${copy.id}`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const remove = async () => {
    if (!confirmDelete) return
    setBusy(true)
    try {
      await api.lessons.remove(confirmDelete.id)
      setConfirmDelete(null)
      await load()
      toast.success('Aula excluída.')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1560px] px-5 pb-24">
      <section className="flex flex-col items-start gap-6 py-16 md:py-24">
        <span className="chip">Roteiro → aula em vídeo</span>
        <h1 className="max-w-3xl font-display text-[44px] font-extrabold leading-[1.06] tracking-[-0.03em] md:text-[58px]">
          Transforme um roteiro em uma aula pronta para assistir.
        </h1>
        <p className="max-w-xl text-[17px] leading-relaxed text-ink-muted">
          Cole o texto, escolha a sua voz e o Studio cuida do resto: divisão pedagógica, slides,
          narração clonada, sincronização e o MP4 final.
        </p>
        <Link to="/aulas/nova" className="btn-primary mt-2 px-5 py-3 text-[15px]">
          <Plus size={17} />
          Criar nova aula
        </Link>
      </section>

      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-display text-xl font-bold tracking-tight">Minhas aulas</h2>
          {lessons?.length ? <span className="text-[13px] text-ink-muted">{lessons.length} no total</span> : null}
        </div>

        {lessons === null ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="surface h-[248px] animate-pulse bg-paper-alt/60" />
            ))}
          </div>
        ) : lessons.length === 0 ? (
          <EmptyState
            icon={<Film size={34} />}
            title="Nenhuma aula ainda"
            description="Crie a sua primeira aula colando um roteiro. Você pode revisar cada cena antes de gerar o vídeo."
            action={
              <Link to="/aulas/nova" className="btn-accent">
                <Plus size={16} /> Criar nova aula
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {lessons.map((lesson) => (
              <LessonCard
                key={lesson.id}
                lesson={lesson}
                onDuplicate={() => duplicate(lesson)}
                onDelete={() => setConfirmDelete(lesson)}
              />
            ))}
          </div>
        )}
      </section>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Excluir aula"
        footer={
          <>
            <button className="btn-outline" onClick={() => setConfirmDelete(null)}>
              Cancelar
            </button>
            <button className="btn bg-red-600 text-white hover:bg-red-700" onClick={remove} disabled={busy}>
              {busy ? <Spinner /> : <Trash2 size={15} />}
              Excluir definitivamente
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-muted">
          Isso remove <strong className="text-ink">{confirmDelete?.title}</strong> junto com os áudios, slides e
          vídeos gerados. Esta ação não pode ser desfeita.
        </p>
      </Modal>
    </div>
  )
}

function LessonCard({
  lesson,
  onDuplicate,
  onDelete,
}: {
  lesson: LessonSummary
  onDuplicate: () => void
  onDelete: () => void
}) {
  const [menu, setMenu] = useState(false)
  const status = STATUS_LABEL[lesson.status] ?? STATUS_LABEL.draft

  return (
    <div className="surface group relative overflow-hidden transition-shadow hover:shadow-lift">
      <Link to={`/aulas/${lesson.id}`} className="block">
        <div className="relative aspect-video overflow-hidden bg-paper-alt">
          {lesson.thumbUrl ? (
            <img src={lesson.thumbUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full items-center justify-center text-ink-muted/35">
              <Film size={30} />
            </div>
          )}
          {lesson.videoUrl ? (
            <span className="absolute inset-0 grid place-items-center bg-ink/0 opacity-0 transition-all group-hover:bg-ink/25 group-hover:opacity-100">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-white/95 text-ink shadow-lift">
                <Play size={17} className="ml-0.5" fill="currentColor" />
              </span>
            </span>
          ) : null}
        </div>

        <div className="space-y-2 p-4">
          <div className="flex items-start gap-2">
            <h3 className="line-clamp-2 flex-1 font-display text-[15px] font-bold leading-snug">{lesson.title}</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
            <span className={cn('rounded-full px-2 py-0.5 font-semibold', status.className)}>{status.label}</span>
            {lesson.durationLabel ? <span>{lesson.durationLabel}</span> : null}
            {lesson.sceneCount ? <span>{lesson.sceneCount} cenas</span> : null}
            <span className="ml-auto">{new Date(lesson.updatedAt).toLocaleDateString('pt-BR')}</span>
          </div>
        </div>
      </Link>

      <button
        className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-lg bg-white/90 text-ink-muted opacity-0 shadow-card backdrop-blur transition-opacity hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
        onClick={(e) => {
          e.preventDefault()
          setMenu((v) => !v)
        }}
        aria-label="Mais opções"
      >
        <MoreHorizontal size={16} />
      </button>

      {menu ? (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
          <div className="surface absolute right-2 top-11 z-20 w-44 overflow-hidden p-1 shadow-lift">
            <button
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-paper-alt"
              onClick={() => { setMenu(false); onDuplicate() }}
            >
              <Copy size={14} /> Duplicar aula
            </button>
            <button
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-red-600 hover:bg-red-50"
              onClick={() => { setMenu(false); onDelete() }}
            >
              <Trash2 size={14} /> Excluir
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}
