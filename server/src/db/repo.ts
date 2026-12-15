import { db, jsonParse, nowIso, row, rows } from './index.js'
import { newId } from '../lib/ids.js'
import { toPublicUrl } from '../lib/storage.js'
import type {
  Aspect,
  Branding,
  CaptionMode,
  ContentType,
  JobStage,
  LessonChapterDTO,
  LessonSceneDTO,
  NarrationStyle,
  ProgressState,
  ProjectStatus,
  SceneData,
  SceneType,
  SpeechRate,
  StylePreset,
} from '../types/lesson.js'

/* ------------------------------------------------------------------ voices */

export interface VoiceRow {
  id: string
  user_id: string
  name: string
  status: string
  provider: string
  fish_reference_id: string | null
  visibility: string
  source_path: string | null
  source_mime: string | null
  source_name: string | null
  duration_sec: number | null
  size_bytes: number | null
  sample_path: string | null
  consent_at: string | null
  consent_text: string | null
  is_default: number
  error: string | null
  created_at: string
  updated_at: string
}

export const voices = {
  list(userId: string): VoiceRow[] {
    return rows<VoiceRow>(
      db()
        .prepare('SELECT * FROM voice_profiles WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
        .all(userId),
    )
  },
  get(id: string): VoiceRow | null {
    return row<VoiceRow>(db().prepare('SELECT * FROM voice_profiles WHERE id = ?').get(id))
  },
  getDefault(userId: string): VoiceRow | null {
    return (
      row<VoiceRow>(
        db().prepare('SELECT * FROM voice_profiles WHERE user_id = ? AND is_default = 1').get(userId),
      ) ??
      row<VoiceRow>(
        db()
          .prepare("SELECT * FROM voice_profiles WHERE user_id = ? AND status = 'ready' ORDER BY created_at LIMIT 1")
          .get(userId),
      )
    )
  },
  create(input: Partial<VoiceRow> & { user_id: string; name: string }): VoiceRow {
    const id = input.id ?? newId('voice')
    const ts = nowIso()
    db()
      .prepare(
        `INSERT INTO voice_profiles
          (id,user_id,name,status,provider,fish_reference_id,visibility,source_path,source_mime,source_name,
           duration_sec,size_bytes,sample_path,consent_at,consent_text,is_default,error,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id,
        input.user_id,
        input.name,
        input.status ?? 'pending',
        input.provider ?? 'fish',
        input.fish_reference_id ?? null,
        input.visibility ?? 'private',
        input.source_path ?? null,
        input.source_mime ?? null,
        input.source_name ?? null,
        input.duration_sec ?? null,
        input.size_bytes ?? null,
        input.sample_path ?? null,
        input.consent_at ?? null,
        input.consent_text ?? null,
        input.is_default ?? 0,
        input.error ?? null,
        ts,
        ts,
      )
    return voices.get(id)!
  },
  update(id: string, patch: Partial<VoiceRow>): VoiceRow | null {
    const allowed: (keyof VoiceRow)[] = [
      'name', 'status', 'fish_reference_id', 'visibility', 'source_path', 'source_mime', 'source_name',
      'duration_sec', 'size_bytes', 'sample_path', 'consent_at', 'consent_text', 'is_default', 'error',
    ]
    const keys = allowed.filter((k) => patch[k] !== undefined)
    if (keys.length) {
      const sql = `UPDATE voice_profiles SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`
      db().prepare(sql).run(...keys.map((k) => patch[k] as any), nowIso(), id)
    }
    return voices.get(id)
  },
  setDefault(userId: string, id: string) {
    db().prepare('UPDATE voice_profiles SET is_default = 0 WHERE user_id = ?').run(userId)
    db().prepare('UPDATE voice_profiles SET is_default = 1, updated_at = ? WHERE id = ?').run(nowIso(), id)
  },
  remove(id: string) {
    db().prepare('DELETE FROM voice_profiles WHERE id = ?').run(id)
  },
}

export function voiceToDTO(v: VoiceRow) {
  return {
    id: v.id,
    name: v.name,
    status: v.status as 'pending' | 'processing' | 'ready' | 'error',
    provider: v.provider,
    referenceId: v.fish_reference_id,
    visibility: v.visibility,
    durationSec: v.duration_sec,
    sizeBytes: v.size_bytes,
    sourceName: v.source_name,
    sourceUrl: toPublicUrl(v.source_path),
    sampleUrl: toPublicUrl(v.sample_path),
    consentAt: v.consent_at,
    isDefault: Boolean(v.is_default),
    error: v.error,
    createdAt: v.created_at,
    updatedAt: v.updated_at,
  }
}

/* ---------------------------------------------------------------- projects */

export interface ProjectRow {
  id: string
  user_id: string
  course_id: string | null
  module_id: string | null
  order_index: number
  title: string
  script: string
  audience: string | null
  content_type: string
  style_preset: string
  aspect: string
  language: string
  voice_id: string | null
  speech_rate: string
  narration_style: string
  caption_mode: string
  captions_enabled: number
  branding_json: string
  objectives_json: string
  quiz_json: string
  status: string
  progress_json: string | null
  planned_by: string | null
  duration_sec: number | null
  thumbnail_path: string | null
  error: string | null
  created_at: string
  updated_at: string
}

export const projects = {
  list(userId: string): ProjectRow[] {
    return rows<ProjectRow>(
      db().prepare('SELECT * FROM lesson_projects WHERE user_id = ? ORDER BY updated_at DESC').all(userId),
    )
  },
  get(id: string): ProjectRow | null {
    return row<ProjectRow>(db().prepare('SELECT * FROM lesson_projects WHERE id = ?').get(id))
  },
  create(input: Partial<ProjectRow> & { user_id: string; title: string }): ProjectRow {
    const id = input.id ?? newId('lesson')
    const ts = nowIso()
    db()
      .prepare(
        `INSERT INTO lesson_projects
          (id,user_id,course_id,module_id,order_index,title,script,audience,content_type,style_preset,aspect,language,
           voice_id,speech_rate,narration_style,caption_mode,captions_enabled,branding_json,objectives_json,quiz_json,
           status,progress_json,planned_by,duration_sec,thumbnail_path,error,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id,
        input.user_id,
        input.course_id ?? null,
        input.module_id ?? null,
        input.order_index ?? 0,
        input.title,
        input.script ?? '',
        input.audience ?? null,
        input.content_type ?? 'aula',
        input.style_preset ?? 'educacional',
        input.aspect ?? '16:9',
        input.language ?? 'pt-BR',
        input.voice_id ?? null,
        input.speech_rate ?? 'natural',
        input.narration_style ?? 'natural',
        input.caption_mode ?? 'discreta',
        input.captions_enabled ?? 1,
        input.branding_json ?? '{}',
        input.objectives_json ?? '[]',
        input.quiz_json ?? '[]',
        input.status ?? 'draft',
        input.progress_json ?? null,
        input.planned_by ?? null,
        input.duration_sec ?? null,
        input.thumbnail_path ?? null,
        input.error ?? null,
        ts,
        ts,
      )
    return projects.get(id)!
  },
  update(id: string, patch: Partial<ProjectRow>): ProjectRow | null {
    const allowed: (keyof ProjectRow)[] = [
      'course_id', 'module_id', 'order_index', 'title', 'script', 'audience', 'content_type', 'style_preset',
      'aspect', 'language', 'voice_id', 'speech_rate', 'narration_style', 'caption_mode', 'captions_enabled',
      'branding_json', 'objectives_json', 'quiz_json', 'status', 'progress_json', 'planned_by', 'duration_sec',
      'thumbnail_path', 'error',
    ]
    const keys = allowed.filter((k) => patch[k] !== undefined)
    if (keys.length) {
      const sql = `UPDATE lesson_projects SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`
      db().prepare(sql).run(...keys.map((k) => patch[k] as any), nowIso(), id)
    }
    return projects.get(id)
  },
  remove(id: string) {
    db().prepare('DELETE FROM lesson_projects WHERE id = ?').run(id)
  },
  setProgress(id: string, progress: ProgressState) {
    db()
      .prepare('UPDATE lesson_projects SET progress_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(progress), nowIso(), id)
  },
}

/* ---------------------------------------------------------------- chapters */

export interface ChapterRow {
  id: string
  project_id: string
  title: string
  order_index: number
  start_sec: number | null
  created_at: string
}

export const chapters = {
  list(projectId: string): ChapterRow[] {
    return rows<ChapterRow>(
      db().prepare('SELECT * FROM lesson_chapters WHERE project_id = ? ORDER BY order_index').all(projectId),
    )
  },
  create(projectId: string, title: string, orderIndex: number): ChapterRow {
    const id = newId('chap')
    db()
      .prepare('INSERT INTO lesson_chapters (id,project_id,title,order_index,start_sec,created_at) VALUES (?,?,?,?,?,?)')
      .run(id, projectId, title, orderIndex, null, nowIso())
    return row<ChapterRow>(db().prepare('SELECT * FROM lesson_chapters WHERE id = ?').get(id))!
  },
  setStart(id: string, startSec: number) {
    db().prepare('UPDATE lesson_chapters SET start_sec = ? WHERE id = ?').run(startSec, id)
  },
  clear(projectId: string) {
    db().prepare('DELETE FROM lesson_chapters WHERE project_id = ?').run(projectId)
  },
}

/* ------------------------------------------------------------------ scenes */

export interface SceneRow {
  id: string
  project_id: string
  chapter_id: string | null
  order_index: number
  type: string
  narration: string
  title: string | null
  subtitle: string | null
  bullets_json: string
  highlight: string | null
  data_json: string
  visual_description: string | null
  image_query: string | null
  duration_sec: number | null
  visual_duration_sec: number | null
  start_sec: number | null
  audio_path: string | null
  audio_hash: string | null
  slide_path: string | null
  slide_hash: string | null
  status: string
  error: string | null
  locked: number
  created_at: string
  updated_at: string
}

export const scenes = {
  list(projectId: string): SceneRow[] {
    return rows<SceneRow>(
      db().prepare('SELECT * FROM lesson_scenes WHERE project_id = ? ORDER BY order_index').all(projectId),
    )
  },
  get(id: string): SceneRow | null {
    return row<SceneRow>(db().prepare('SELECT * FROM lesson_scenes WHERE id = ?').get(id))
  },
  create(input: Partial<SceneRow> & { project_id: string }): SceneRow {
    const id = input.id ?? newId('scene')
    const ts = nowIso()
    db()
      .prepare(
        `INSERT INTO lesson_scenes
          (id,project_id,chapter_id,order_index,type,narration,title,subtitle,bullets_json,highlight,data_json,
           visual_description,image_query,duration_sec,visual_duration_sec,start_sec,audio_path,audio_hash,
           slide_path,slide_hash,status,error,locked,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id,
        input.project_id,
        input.chapter_id ?? null,
        input.order_index ?? 0,
        input.type ?? 'concept',
        input.narration ?? '',
        input.title ?? null,
        input.subtitle ?? null,
        input.bullets_json ?? '[]',
        input.highlight ?? null,
        input.data_json ?? '{}',
        input.visual_description ?? null,
        input.image_query ?? null,
        input.duration_sec ?? null,
        input.visual_duration_sec ?? null,
        input.start_sec ?? null,
        input.audio_path ?? null,
        input.audio_hash ?? null,
        input.slide_path ?? null,
        input.slide_hash ?? null,
        input.status ?? 'pending',
        input.error ?? null,
        input.locked ?? 0,
        ts,
        ts,
      )
    return scenes.get(id)!
  },
  update(id: string, patch: Partial<SceneRow>): SceneRow | null {
    const allowed: (keyof SceneRow)[] = [
      'chapter_id', 'order_index', 'type', 'narration', 'title', 'subtitle', 'bullets_json', 'highlight',
      'data_json', 'visual_description', 'image_query', 'duration_sec', 'visual_duration_sec', 'start_sec',
      'audio_path', 'audio_hash', 'slide_path', 'slide_hash', 'status', 'error', 'locked',
    ]
    const keys = allowed.filter((k) => patch[k] !== undefined)
    if (keys.length) {
      const sql = `UPDATE lesson_scenes SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`
      db().prepare(sql).run(...keys.map((k) => patch[k] as any), nowIso(), id)
    }
    return scenes.get(id)
  },
  remove(id: string) {
    db().prepare('DELETE FROM lesson_scenes WHERE id = ?').run(id)
  },
  clear(projectId: string) {
    db().prepare('DELETE FROM lesson_scenes WHERE project_id = ?').run(projectId)
  },
  reorder(projectId: string, orderedIds: string[]) {
    const stmt = db().prepare('UPDATE lesson_scenes SET order_index = ?, updated_at = ? WHERE id = ? AND project_id = ?')
    const ts = nowIso()
    orderedIds.forEach((id, i) => stmt.run(i, ts, id, projectId))
  },
}

export function sceneToDTO(s: SceneRow, chapterTitle?: string | null): LessonSceneDTO {
  return {
    id: s.id,
    projectId: s.project_id,
    order: s.order_index,
    chapterId: s.chapter_id,
    chapterTitle: chapterTitle ?? null,
    type: s.type as SceneType,
    narration: s.narration,
    title: s.title,
    subtitle: s.subtitle,
    bullets: jsonParse<string[]>(s.bullets_json, []),
    highlight: s.highlight,
    data: jsonParse<SceneData>(s.data_json, {}),
    visualDescription: s.visual_description,
    imageSearchQuery: s.image_query,
    durationSec: s.duration_sec,
    visualDurationSec: s.visual_duration_sec,
    startSec: s.start_sec,
    audioUrl: toPublicUrl(s.audio_path),
    slideUrl: toPublicUrl(s.slide_path),
    audioReady: Boolean(s.audio_path),
    slideReady: Boolean(s.slide_path),
    status: s.status as LessonSceneDTO['status'],
    error: s.error,
    locked: Boolean(s.locked),
  }
}

export function chapterToDTO(c: ChapterRow): LessonChapterDTO {
  return { id: c.id, title: c.title, order: c.order_index, startSec: c.start_sec }
}

/* ------------------------------------------------------------------ assets */

export interface AssetRow {
  id: string
  user_id: string
  project_id: string | null
  kind: string
  name: string
  path: string
  mime: string | null
  width: number | null
  height: number | null
  size_bytes: number | null
  meta_json: string
  created_at: string
}

export const assets = {
  list(userId: string, projectId?: string | null): AssetRow[] {
    return projectId
      ? rows<AssetRow>(
          db()
            .prepare(
              'SELECT * FROM lesson_assets WHERE user_id = ? AND (project_id = ? OR project_id IS NULL) ORDER BY created_at DESC',
            )
            .all(userId, projectId),
        )
      : rows<AssetRow>(
          db().prepare('SELECT * FROM lesson_assets WHERE user_id = ? ORDER BY created_at DESC').all(userId),
        )
  },
  get(id: string): AssetRow | null {
    return row<AssetRow>(db().prepare('SELECT * FROM lesson_assets WHERE id = ?').get(id))
  },
  create(input: Omit<AssetRow, 'created_at'>): AssetRow {
    db()
      .prepare(
        `INSERT INTO lesson_assets (id,user_id,project_id,kind,name,path,mime,width,height,size_bytes,meta_json,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        input.id, input.user_id, input.project_id, input.kind, input.name, input.path,
        input.mime, input.width, input.height, input.size_bytes, input.meta_json, nowIso(),
      )
    return assets.get(input.id)!
  },
  remove(id: string) {
    db().prepare('DELETE FROM lesson_assets WHERE id = ?').run(id)
  },
}

export function assetToDTO(a: AssetRow) {
  return {
    id: a.id,
    kind: a.kind,
    name: a.name,
    url: toPublicUrl(a.path),
    mime: a.mime,
    width: a.width,
    height: a.height,
    sizeBytes: a.size_bytes,
    createdAt: a.created_at,
  }
}

/* ----------------------------------------------------------------- renders */

export interface RenderRow {
  id: string
  project_id: string
  status: string
  stage: string
  percent: number
  scope_json: string
  video_path: string | null
  audio_path: string | null
  srt_path: string | null
  vtt_path: string | null
  thumb_path: string | null
  chapters_json: string | null
  duration_sec: number | null
  error: string | null
  log_json: string
  created_at: string
  updated_at: string
  started_at: string | null
  finished_at: string | null
}

export const renders = {
  latest(projectId: string): RenderRow | null {
    return row<RenderRow>(
      db().prepare('SELECT * FROM lesson_renders WHERE project_id = ? ORDER BY created_at DESC LIMIT 1').get(projectId),
    )
  },
  latestComplete(projectId: string): RenderRow | null {
    return row<RenderRow>(
      db()
        .prepare(
          "SELECT * FROM lesson_renders WHERE project_id = ? AND status = 'complete' ORDER BY created_at DESC LIMIT 1",
        )
        .get(projectId),
    )
  },
  get(id: string): RenderRow | null {
    return row<RenderRow>(db().prepare('SELECT * FROM lesson_renders WHERE id = ?').get(id))
  },
  active(): RenderRow[] {
    return rows<RenderRow>(
      db().prepare("SELECT * FROM lesson_renders WHERE status IN ('queued','running') ORDER BY created_at").all(),
    )
  },
  create(projectId: string, scope: unknown): RenderRow {
    const id = newId('render')
    const ts = nowIso()
    db()
      .prepare(
        `INSERT INTO lesson_renders (id,project_id,status,stage,percent,scope_json,log_json,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .run(id, projectId, 'queued', 'queued', 0, JSON.stringify(scope ?? {}), '[]', ts, ts)
    return renders.get(id)!
  },
  update(id: string, patch: Partial<RenderRow>): RenderRow | null {
    const allowed: (keyof RenderRow)[] = [
      'status', 'stage', 'percent', 'video_path', 'audio_path', 'srt_path', 'vtt_path', 'thumb_path',
      'chapters_json', 'duration_sec', 'error', 'log_json', 'started_at', 'finished_at',
    ]
    const keys = allowed.filter((k) => patch[k] !== undefined)
    if (keys.length) {
      const sql = `UPDATE lesson_renders SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`
      db().prepare(sql).run(...keys.map((k) => patch[k] as any), nowIso(), id)
    }
    return renders.get(id)
  },
  appendLog(id: string, line: string) {
    const current = renders.get(id)
    if (!current) return
    const list = jsonParse<string[]>(current.log_json, [])
    list.push(`${new Date().toISOString()} ${line}`)
    db()
      .prepare('UPDATE lesson_renders SET log_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(list.slice(-400)), nowIso(), id)
  },
}

export function renderToDTO(r: RenderRow) {
  return {
    id: r.id,
    projectId: r.project_id,
    status: r.status,
    stage: r.stage as JobStage,
    percent: r.percent,
    videoUrl: toPublicUrl(r.video_path),
    audioUrl: toPublicUrl(r.audio_path),
    srtUrl: toPublicUrl(r.srt_path),
    vttUrl: toPublicUrl(r.vtt_path),
    thumbUrl: toPublicUrl(r.thumb_path),
    chapters: jsonParse<Array<{ title: string; start: number }>>(r.chapters_json, []),
    durationSec: r.duration_sec,
    error: r.error,
    log: jsonParse<string[]>(r.log_json, []),
    createdAt: r.created_at,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
  }
}

/* ---------------------------------------------------------- plan versions  */

export const planVersions = {
  list(projectId: string, limit = 10) {
    return rows<{ id: string; project_id: string; note: string | null; plan_json: string; created_at: string }>(
      db()
        .prepare('SELECT * FROM lesson_plan_versions WHERE project_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(projectId, limit),
    )
  },
  get(id: string) {
    return row<{ id: string; project_id: string; note: string | null; plan_json: string; created_at: string }>(
      db().prepare('SELECT * FROM lesson_plan_versions WHERE id = ?').get(id),
    )
  },
  create(projectId: string, plan: unknown, note: string) {
    const id = newId('planv')
    db()
      .prepare('INSERT INTO lesson_plan_versions (id,project_id,note,plan_json,created_at) VALUES (?,?,?,?,?)')
      .run(id, projectId, note, JSON.stringify(plan), nowIso())
    // keep only the 10 most recent snapshots per project
    db()
      .prepare(
        `DELETE FROM lesson_plan_versions WHERE project_id = ? AND id NOT IN
         (SELECT id FROM lesson_plan_versions WHERE project_id = ? ORDER BY created_at DESC LIMIT 10)`,
      )
      .run(projectId, projectId)
    return id
  },
}

/* -------------------------------------------------------------- typed view */

export interface ProjectSettings {
  contentType: ContentType
  stylePreset: StylePreset
  aspect: Aspect
  speechRate: SpeechRate
  narrationStyle: NarrationStyle
  captionMode: CaptionMode
  branding: Branding
}

export function projectSettings(p: ProjectRow): ProjectSettings {
  return {
    contentType: p.content_type as ContentType,
    stylePreset: p.style_preset as StylePreset,
    aspect: p.aspect as Aspect,
    speechRate: p.speech_rate as SpeechRate,
    narrationStyle: p.narration_style as NarrationStyle,
    captionMode: p.caption_mode as CaptionMode,
    branding: jsonParse<Branding>(p.branding_json, {}),
  }
}

export function projectStatus(p: ProjectRow): ProjectStatus {
  return p.status as ProjectStatus
}
