import { useEffect, useRef, useState } from 'react'
import { AudioLines, CheckCircle2, Mic, Play, Plus, RefreshCw, Star, Trash2, Upload } from 'lucide-react'
import { api, type StatusDTO, type VoiceDTO } from '@/lib/api'
import { cn, EmptyState, Modal, Spinner, StatusDot, useToast } from '@/components/ui'

const DEFAULT_TEST_TEXT = 'Olá! Este é um teste da minha voz para as próximas aulas.'

const STATUS_META: Record<VoiceDTO['status'], { label: string; dot: 'ok' | 'warn' | 'error' | 'idle' }> = {
  ready: { label: 'Pronta', dot: 'ok' },
  processing: { label: 'Processando', dot: 'warn' },
  pending: { label: 'Aguardando chave', dot: 'warn' },
  error: { label: 'Erro', dot: 'error' },
}

export function VoicesPage() {
  const [voices, setVoices] = useState<VoiceDTO[] | null>(null)
  const [status, setStatus] = useState<StatusDTO | null>(null)
  const [adding, setAdding] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<VoiceDTO | null>(null)
  const toast = useToast()

  const load = () => api.voices.list().then((r) => setVoices(r.voices)).catch(() => setVoices([]))
  useEffect(() => {
    void load()
    api.status().then(setStatus).catch(() => {})
  }, [])

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 pb-24 pt-10">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Minhas vozes</h1>
          <p className="mt-1.5 max-w-xl text-[14.5px] leading-relaxed text-ink-muted">
            Cadastre a sua voz uma única vez. O clone fica salvo e é reutilizado em todas as aulas —
            o áudio modelo não é reenviado a cada geração.
          </p>
        </div>
        <button className="btn-accent" onClick={() => setAdding(true)}>
          <Plus size={16} /> Adicionar voz
        </button>
      </header>

      {status && !status.fish.configured ? (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13.5px] leading-relaxed text-amber-900">
          <strong className="font-semibold">FISH_API_KEY não configurada.</strong> Você pode enviar o áudio agora, mas o
          clone só será criado depois que a chave estiver disponível. Obtenha em{' '}
          <a href="https://fish.audio/go-api/" target="_blank" rel="noreferrer" className="underline">
            fish.audio/go-api
          </a>{' '}
          e coloque no arquivo <code className="font-mono">.env</code> da raiz do projeto.
        </div>
      ) : null}

      {voices === null ? (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="surface h-24 animate-pulse bg-paper-alt/60" />
          ))}
        </div>
      ) : voices.length === 0 ? (
        <EmptyState
          icon={<AudioLines size={34} />}
          title="Nenhuma voz cadastrada"
          description="Envie de 10 a 30 segundos de fala limpa — sem música, sem ruído e com apenas uma pessoa falando."
          action={
            <button className="btn-accent" onClick={() => setAdding(true)}>
              <Plus size={16} /> Adicionar voz
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {voices.map((voice) => (
            <VoiceRow
              key={voice.id}
              voice={voice}
              onChanged={load}
              onDelete={() => setConfirmDelete(voice)}
            />
          ))}
        </div>
      )}

      <AddVoiceModal
        open={adding}
        consentText={status?.consentText ?? 'Declaro que esta voz é minha ou que possuo autorização para utilizá-la.'}
        minSeconds={status?.limits?.voiceMinSec ?? 5}
        onClose={() => setAdding(false)}
        onCreated={async () => {
          setAdding(false)
          await load()
        }}
      />

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Excluir voz"
        footer={
          <>
            <button className="btn-outline" onClick={() => setConfirmDelete(null)}>Cancelar</button>
            <button
              className="btn bg-red-600 text-white hover:bg-red-700"
              onClick={async () => {
                if (!confirmDelete) return
                try {
                  await api.voices.remove(confirmDelete.id, true)
                  setConfirmDelete(null)
                  await load()
                  toast.success('Voz removida.')
                } catch (err) {
                  toast.error((err as Error).message)
                }
              }}
            >
              <Trash2 size={15} /> Excluir
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-muted">
          O clone <strong className="text-ink">{confirmDelete?.name}</strong> será removido do Fish Audio e o áudio
          original apagado. Aulas que usam esta voz precisarão de outra voz para regerar a narração.
        </p>
      </Modal>
    </div>
  )
}

function VoiceRow({ voice, onChanged, onDelete }: { voice: VoiceDTO; onChanged: () => void; onDelete: () => void }) {
  const [testing, setTesting] = useState(false)
  const [cloning, setCloning] = useState(false)
  const [sample, setSample] = useState<string | null>(voice.sampleUrl)
  const [testText, setTestText] = useState(DEFAULT_TEST_TEXT)
  const [open, setOpen] = useState(false)
  const toast = useToast()
  const meta = STATUS_META[voice.status]

  const test = async () => {
    setTesting(true)
    try {
      const { voice: updated } = await api.voices.test(voice.id, testText)
      setSample(updated.sampleUrl ? `${updated.sampleUrl}?t=${Date.now()}` : null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setTesting(false)
    }
  }

  const clone = async () => {
    setCloning(true)
    try {
      await api.voices.clone(voice.id)
      toast.success('Clone criado.')
      onChanged()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setCloning(false)
    }
  }

  return (
    <div className="surface overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 p-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-paper-alt text-ink-muted">
          <Mic size={19} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-display text-[15.5px] font-bold">{voice.name}</h3>
            {voice.isDefault ? (
              <span className="chip border-brand-200 bg-brand-50 text-brand-700">
                <Star size={11} fill="currentColor" /> padrão
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <StatusDot status={meta.dot} /> {meta.label}
            </span>
            {voice.durationSec ? <span>{Math.round(voice.durationSec)}s de amostra</span> : null}
            {voice.consentAt ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 size={12} /> consentimento registrado
              </span>
            ) : null}
            <span>privada</span>
          </div>
          {voice.error ? <p className="mt-1.5 text-[12.5px] text-red-600">{voice.error}</p> : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {voice.status === 'ready' ? (
            <button className="btn-outline btn-sm" onClick={() => setOpen((v) => !v)}>
              <Play size={14} /> Testar
            </button>
          ) : (
            <button className="btn-outline btn-sm" onClick={clone} disabled={cloning}>
              {cloning ? <Spinner size={14} /> : <RefreshCw size={14} />} Criar clone
            </button>
          )}
          {!voice.isDefault && voice.status === 'ready' ? (
            <button
              className="btn-ghost btn-sm"
              onClick={async () => {
                await api.voices.setDefault(voice.id)
                onChanged()
              }}
            >
              <Star size={14} /> Definir padrão
            </button>
          ) : null}
          <button className="btn-danger btn-sm" onClick={onDelete} aria-label="Excluir voz">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {open ? (
        <div className="space-y-3 border-t border-line bg-paper-alt/50 p-4 animate-fade-up">
          <div>
            <label className="label">Texto para teste</label>
            <input className="field" value={testText} onChange={(e) => setTestText(e.target.value)} maxLength={300} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary btn-sm" onClick={test} disabled={testing}>
              {testing ? <Spinner size={14} /> : <Play size={14} />} Gerar teste
            </button>
            {sample ? <audio src={sample} controls className="h-9 flex-1 min-w-[240px]" /> : null}
          </div>
          {voice.sourceUrl ? (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-[12.5px] font-semibold text-ink-muted">Áudio original</span>
              <audio src={voice.sourceUrl} controls className="h-9 flex-1 min-w-[240px]" />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function AddVoiceModal({
  open,
  onClose,
  onCreated,
  consentText,
  minSeconds,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
  consentText: string
  minSeconds: number
}) {
  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  useEffect(() => {
    if (open) { setName(''); setFile(null); setConsent(false) }
  }, [open])

  const submit = async () => {
    if (!file || !name.trim() || !consent) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('name', name.trim())
      form.append('consent', 'true')
      form.append('audio', file)
      const { voice } = await api.voices.create(form)
      if (voice.status === 'error') toast.error(voice.error ?? 'O clone falhou.')
      else if (voice.status === 'ready') toast.success('Voz pronta para uso.')
      else toast.info('Áudio salvo. O clone será criado quando a chave do Fish estiver configurada.')
      onCreated()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adicionar voz"
      width={560}
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn-accent" onClick={submit} disabled={busy || !file || !name.trim() || !consent}>
            {busy ? <Spinner size={15} /> : <Upload size={15} />} Criar clone
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="voice-name">Nome</label>
          <input
            id="voice-name"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Minha voz — Principal"
            maxLength={80}
          />
        </div>

        <div>
          <label className="label">Áudio</label>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              const dropped = e.dataTransfer.files?.[0]
              if (dropped) setFile(dropped)
            }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors',
              dragging ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-ink/25 hover:bg-paper-alt',
            )}
          >
            <Upload size={22} className="text-ink-muted" />
            {file ? (
              <>
                <span className="text-[14px] font-semibold">{file.name}</span>
                <span className="text-[12.5px] text-ink-muted">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
              </>
            ) : (
              <>
                <span className="text-[14px] font-semibold">Arraste o arquivo ou clique para escolher</span>
                <span className="text-[12.5px] text-ink-muted">MP3, WAV ou M4A</span>
              </>
            )}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="rounded-xl bg-paper-alt p-3.5 text-[12.5px] leading-relaxed text-ink-muted">
          Para melhores resultados, envie uma gravação limpa, sem música ou ruídos e com apenas uma pessoa falando.
          O ideal são <strong className="text-ink">10 a 30 segundos</strong> (mínimo de {minSeconds}s).
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line p-3.5">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-brand-500"
          />
          <span className="text-[13px] leading-relaxed">{consentText}</span>
        </label>
      </div>
    </Modal>
  )
}
