export interface VoiceDTO {
  id: string
  name: string
  status: 'pending' | 'processing' | 'ready' | 'error'
  provider: string
  referenceId: string | null
  visibility: string
  durationSec: number | null
  sizeBytes: number | null
  sourceName: string | null
  sourceUrl: string | null
  sampleUrl: string | null
  consentAt: string | null
  isDefault: boolean
  error: string | null
  createdAt: string
  updatedAt: string
}

export type SceneType =
  | 'opening' | 'section' | 'concept' | 'definition' | 'example' | 'comparison'
  | 'process' | 'timeline' | 'numbers' | 'list' | 'quote' | 'diagram'
  | 'image' | 'question' | 'recap' | 'closing'

export interface SceneDTO {
  id: string
  projectId: string
  order: number
  chapterId: string | null
  chapterTitle?: string | null
  type: SceneType
  narration: string
  title: string | null
  subtitle: string | null
  bullets: string[]
  highlight: string | null
  data: Record<string, any>
  visualDescription: string | null
  imageSearchQuery: string | null
  durationSec: number | null
  visualDurationSec: number | null
  startSec: number | null
  audioUrl: string | null
  slideUrl: string | null
  audioReady: boolean
  slideReady: boolean
  status: 'pending' | 'audio_ready' | 'ready' | 'error'
  error: string | null
  locked: boolean
}

export interface ProgressDTO {
  stage: string
  label: string
  percent: number
  audio: { done: number; total: number }
  slides: { done: number; total: number }
  message?: string
  updatedAt: string
}

export interface LessonDTO {
  id: string
  title: string
  script: string
  audience: string | null
  contentType: string
  stylePreset: string
  aspect: '16:9' | '9:16'
  language: string
  voiceId: string | null
  voice: VoiceDTO | null
  speechRate: string
  narrationStyle: string
  captionMode: string
  captionsEnabled: boolean
  branding: Record<string, any>
  objectives: string[]
  status: 'draft' | 'planning' | 'generating' | 'ready' | 'error'
  plannedBy: string | null
  error: string | null
  progress: ProgressDTO | null
  createdAt: string
  updatedAt: string
  stats: {
    characters: number
    words: number
    sentences: number
    paragraphs: number
    estimatedSeconds: number
    estimatedScenes: number
    estimatedLabel: string | null
  }
  measured: { sceneCount: number; readyCount: number; durationSec: number | null; durationLabel: string | null }
  chapters: Array<{ id: string; title: string; order: number; startSec: number | null }>
  scenes: SceneDTO[]
  render: RenderDTO | null
  result: {
    videoUrl: string | null
    audioUrl: string | null
    srtUrl: string | null
    vttUrl: string | null
    thumbUrl: string | null
    durationSec: number | null
    durationLabel: string | null
    chapters: Array<{ title: string; start: number }>
    finishedAt: string | null
  } | null
  isRunning: boolean
}

export interface RenderDTO {
  id: string
  projectId: string
  status: string
  stage: string
  percent: number
  videoUrl: string | null
  audioUrl: string | null
  srtUrl: string | null
  vttUrl: string | null
  thumbUrl: string | null
  chapters: Array<{ title: string; start: number }>
  durationSec: number | null
  error: string | null
  log: string[]
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export interface LessonSummary {
  id: string
  title: string
  status: string
  contentType: string
  stylePreset: string
  aspect: string
  sceneCount: number
  durationSec: number | null
  durationLabel: string | null
  thumbUrl: string | null
  videoUrl: string | null
  error: string | null
  createdAt: string
  updatedAt: string
}

export interface StatusDTO {
  ffmpeg: { ffmpeg: { path: string | null; version: string | null }; ffprobe: { path: string | null; version: string | null } }
  slides: { available: boolean; executablePath: string | null; origin: string; error?: string }
  fish: {
    configured: boolean
    keyPreview: string | null
    model: string
    isFreeModel: boolean
    freeModels: string[]
    allowPaidModel: boolean
    baseUrl: string
  }
  llm: { configured: boolean; provider: string; model: string | null; available: Array<{ name: string; model: string }>; mode: string }
  render: Record<string, number | string>
  limits: Record<string, number>
  consentText: string
  options: {
    contentTypes: string[]
    stylePresets: string[]
    aspects: string[]
    speechRates: string[]
    narrationStyles: string[]
    captionModes: string[]
  }
  ready: { ffmpeg: boolean; renderer: boolean; voice: boolean; planner: boolean }
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly details?: unknown) {
    super(message)
    this.name = 'ApiError'
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: init.body instanceof FormData ? init.headers : { 'Content-Type': 'application/json', ...init.headers },
  })
  const text = await res.text()
  const data = text ? safeJson(text) : null
  if (!res.ok) {
    // A session that expired mid-use should send the app back to the gate
    // instead of surfacing a confusing error on every panel.
    if (res.status === 401 && !path.startsWith('/login') && !path.startsWith('/session')) {
      window.dispatchEvent(new CustomEvent('lesson-studio:unauthorized'))
    }
    const message = (data as { error?: string } | null)?.error ?? `Erro ${res.status}`
    throw new ApiError(message, res.status, (data as { details?: unknown } | null)?.details)
  }
  return data as T
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return { error: text.slice(0, 300) }
  }
}

const json = (body: unknown) => JSON.stringify(body)

export const api = {
  session: {
    get: () => request<{ authRequired: boolean; authenticated: boolean }>('/session'),
    login: (password: string) =>
      request<{ ok: true }>('/login', { method: 'POST', body: json({ password }) }),
    logout: () => request<{ ok: true }>('/logout', { method: 'POST', body: json({}) }),
  },
  status: () => request<StatusDTO>('/status'),
  health: () => request<{ ok: boolean }>('/health'),
  scriptStats: (body: { script: string; title?: string; audience?: string | null; contentType?: string }) =>
    request<LessonDTO['stats'] & { cover?: { eyebrow: string } }>('/script/stats', {
      method: 'POST',
      body: json(body),
    }),

  voices: {
    list: () => request<{ voices: VoiceDTO[]; fishConfigured: boolean }>('/voices'),
    create: (form: FormData) => request<{ voice: VoiceDTO }>('/voices', { method: 'POST', body: form }),
    clone: (id: string) => request<{ voice: VoiceDTO }>(`/voices/${id}/clone`, { method: 'POST', body: json({}) }),
    test: (id: string, text?: string) =>
      request<{ voice: VoiceDTO; text: string }>(`/voices/${id}/test`, { method: 'POST', body: json({ text }) }),
    rename: (id: string, name: string) =>
      request<{ voice: VoiceDTO }>(`/voices/${id}`, { method: 'PATCH', body: json({ name }) }),
    setDefault: (id: string) =>
      request<{ voices: VoiceDTO[] }>(`/voices/${id}/default`, { method: 'POST', body: json({}) }),
    remove: (id: string, force = false) =>
      request<{ ok: true }>(`/voices/${id}${force ? '?force=true' : ''}`, { method: 'DELETE' }),
  },

  lessons: {
    list: () => request<{ lessons: LessonSummary[] }>('/lessons'),
    get: (id: string) => request<{ lesson: LessonDTO }>(`/lessons/${id}`),
    create: (body: Record<string, unknown>) => request<{ lesson: LessonDTO }>('/lessons', { method: 'POST', body: json(body) }),
    update: (id: string, body: Record<string, unknown>) =>
      request<{ lesson: LessonDTO; savedAt: string }>(`/lessons/${id}`, { method: 'PATCH', body: json(body) }),
    remove: (id: string) => request<{ ok: true }>(`/lessons/${id}`, { method: 'DELETE' }),
    duplicate: (id: string) => request<{ lesson: LessonDTO }>(`/lessons/${id}/duplicate`, { method: 'POST', body: json({}) }),
    plan: (id: string, body: Record<string, unknown> = {}) =>
      request<{ lesson: LessonDTO; plan: { warnings?: string[]; plannedBy: string } }>(`/lessons/${id}/plan`, {
        method: 'POST',
        body: json(body),
      }),
    generate: (id: string, body: Record<string, unknown> = {}) =>
      request<{ renderId: string; lesson: LessonDTO }>(`/lessons/${id}/generate`, { method: 'POST', body: json(body) }),
    cancel: (id: string) => request<{ cancelled: boolean }>(`/lessons/${id}/cancel`, { method: 'POST', body: json({}) }),
    regenerateVisuals: (id: string) =>
      request<{ renderId: string }>(`/lessons/${id}/regenerate-visuals`, { method: 'POST', body: json({}) }),
    regenerateNarration: (id: string) =>
      request<{ renderId: string }>(`/lessons/${id}/regenerate-narration`, { method: 'POST', body: json({}) }),
    render: (id: string) => request<{ render: RenderDTO | null }>(`/lessons/${id}/renders`),
    updateScene: (id: string, sceneId: string, body: Record<string, unknown>) =>
      request<{ scene: SceneDTO; stale: { audio: boolean; slide: boolean } }>(`/lessons/${id}/scenes/${sceneId}`, {
        method: 'PATCH',
        body: json(body),
      }),
    regenerateScene: (id: string, sceneId: string, body: { audio?: boolean; slide?: boolean } = {}) =>
      request<{ renderId: string }>(`/lessons/${id}/scenes/${sceneId}/regenerate`, { method: 'POST', body: json(body) }),
    reorderScenes: (id: string, order: string[]) =>
      request<{ lesson: LessonDTO }>(`/lessons/${id}/scenes/reorder`, { method: 'POST', body: json({ order }) }),
    removeScene: (id: string, sceneId: string) =>
      request<{ lesson: LessonDTO }>(`/lessons/${id}/scenes/${sceneId}`, { method: 'DELETE' }),
    versions: (id: string) =>
      request<{ versions: Array<{ id: string; note: string | null; createdAt: string; sceneCount: number }> }>(
        `/lessons/${id}/versions`,
      ),
    restoreVersion: (id: string, versionId: string) =>
      request<{ lesson: LessonDTO }>(`/lessons/${id}/versions/${versionId}/restore`, { method: 'POST', body: json({}) }),
    downloadUrl: (id: string, kind: 'video' | 'audio' | 'captions' | 'thumbnail') => `/api/lessons/${id}/download/${kind}`,
    slidesZipUrl: (id: string) => `/api/lessons/${id}/download/slides.zip`,
  },

  assets: {
    list: (lessonId?: string) =>
      request<{ assets: Array<{ id: string; kind: string; name: string; url: string | null }> }>(
        `/assets${lessonId ? `?lessonId=${lessonId}` : ''}`,
      ),
    upload: (form: FormData) =>
      request<{ asset: { id: string; kind: string; name: string; url: string | null } }>('/assets', {
        method: 'POST',
        body: form,
      }),
    remove: (id: string) => request<{ ok: true }>(`/assets/${id}`, { method: 'DELETE' }),
  },
}

/** Subscribe to a lesson's pipeline progress over SSE. */
export function subscribeProgress(
  lessonId: string,
  handlers: { onProgress?: (p: ProgressDTO) => void; onDone?: (lesson: LessonDTO) => void; onError?: () => void },
): () => void {
  const source = new EventSource(`/api/lessons/${lessonId}/events`)
  source.addEventListener('progress', (e) => {
    try {
      handlers.onProgress?.(JSON.parse((e as MessageEvent).data))
    } catch { /* malformed frame */ }
  })
  source.addEventListener('done', (e) => {
    try {
      handlers.onDone?.(JSON.parse((e as MessageEvent).data).lesson)
    } catch { /* malformed frame */ }
  })
  source.onerror = () => handlers.onError?.()
  return () => source.close()
}
