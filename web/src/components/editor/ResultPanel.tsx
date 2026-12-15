import { useRef, useState } from 'react'
import { Captions, Download, FileVideo, Images, Music, Pencil } from 'lucide-react'
import type { LessonDTO } from '@/lib/api'
import { api } from '@/lib/api'
import { formatSeconds } from '@/components/ui'

export function ResultPanel({ lesson, onEdit }: { lesson: LessonDTO; onEdit: () => void }) {
  const result = lesson.result
  const videoRef = useRef<HTMLVideoElement>(null)
  const [open, setOpen] = useState(false)
  if (!result?.videoUrl) return null

  const seek = (sec: number) => {
    if (!videoRef.current) return
    videoRef.current.currentTime = sec
    void videoRef.current.play()
  }

  return (
    <div className="surface overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="bg-ink">
          <video
            ref={videoRef}
            src={result.videoUrl}
            poster={result.thumbUrl ?? undefined}
            controls
            playsInline
            className="aspect-video w-full"
            preload="metadata"
          >
            {result.vttUrl ? <track kind="subtitles" srcLang="pt" label="Português" src={result.vttUrl} default /> : null}
          </video>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.14em] text-emerald-600">Aula pronta</p>
            <h2 className="mt-1.5 font-display text-[21px] font-extrabold leading-tight tracking-tight">{lesson.title}</h2>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-muted">
              <span>
                Duração <strong className="text-ink">{result.durationLabel ?? formatSeconds(result.durationSec)}</strong>
              </span>
              <span>
                Cenas <strong className="text-ink">{lesson.scenes.length}</strong>
              </span>
              {lesson.plannedBy ? <span className="truncate">Plano: {lesson.plannedBy}</span> : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a className="btn-primary" href={api.lessons.downloadUrl(lesson.id, 'video')} download>
              <FileVideo size={15} /> Baixar MP4
            </a>
            <a className="btn-outline" href={api.lessons.downloadUrl(lesson.id, 'audio')} download>
              <Music size={15} /> Baixar MP3
            </a>
            {result.srtUrl ? (
              <a className="btn-outline" href={api.lessons.downloadUrl(lesson.id, 'captions')} download>
                <Captions size={15} /> Legendas SRT
              </a>
            ) : null}
            <a className="btn-outline" href={api.lessons.slidesZipUrl(lesson.id)} download>
              <Images size={15} /> Slides (ZIP)
            </a>
          </div>

          <button className="btn-ghost w-full justify-start" onClick={onEdit}>
            <Pencil size={15} /> Editar aula
          </button>

          {result.chapters.length ? (
            <div className="hairline pt-4">
              <button
                className="mb-2 text-[12.5px] font-semibold text-ink-muted hover:text-ink"
                onClick={() => setOpen((v) => !v)}
              >
                Capítulos ({result.chapters.length})
              </button>
              {open ? (
                <ol className="space-y-1">
                  {result.chapters.map((chapter) => (
                    <li key={`${chapter.title}-${chapter.start}`}>
                      <button
                        className="flex w-full items-baseline gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-paper-alt"
                        onClick={() => seek(chapter.start)}
                      >
                        <span className="font-mono text-[12px] tabular-nums text-brand-600">
                          {formatSeconds(chapter.start)}
                        </span>
                        <span className="flex-1 truncate">{chapter.title}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          ) : null}

          <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-ink-muted">
            <Download size={13} className="mt-0.5 shrink-0" />
            H.264 / AAC, {lesson.aspect === '16:9' ? '1920×1080' : '1080×1920'} — compatível com YouTube, Drive,
            WhatsApp e players comuns.
          </p>
        </div>
      </div>
    </div>
  )
}
