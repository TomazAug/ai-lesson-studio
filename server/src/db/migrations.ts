export interface Migration {
  name: string
  sql: string
}

export const MIGRATIONS: Migration[] = [
  {
    name: '001_initial',
    sql: `
CREATE TABLE voice_profiles (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL,
  name              TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending',
  provider          TEXT NOT NULL DEFAULT 'fish',
  fish_reference_id TEXT,
  visibility        TEXT NOT NULL DEFAULT 'private',
  source_path       TEXT,
  source_mime       TEXT,
  source_name       TEXT,
  duration_sec      REAL,
  size_bytes        INTEGER,
  sample_path       TEXT,
  consent_at        TEXT,
  consent_text      TEXT,
  is_default        INTEGER NOT NULL DEFAULT 0,
  error             TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX idx_voice_profiles_user ON voice_profiles(user_id);

CREATE TABLE courses (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  title      TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE course_modules (
  id          TEXT PRIMARY KEY,
  course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE lesson_projects (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL,
  course_id        TEXT REFERENCES courses(id) ON DELETE SET NULL,
  module_id        TEXT REFERENCES course_modules(id) ON DELETE SET NULL,
  order_index      INTEGER NOT NULL DEFAULT 0,
  title            TEXT NOT NULL,
  script           TEXT NOT NULL DEFAULT '',
  audience         TEXT,
  content_type     TEXT NOT NULL DEFAULT 'aula',
  style_preset     TEXT NOT NULL DEFAULT 'educacional',
  aspect           TEXT NOT NULL DEFAULT '16:9',
  language         TEXT NOT NULL DEFAULT 'pt-BR',
  voice_id         TEXT REFERENCES voice_profiles(id) ON DELETE SET NULL,
  speech_rate      TEXT NOT NULL DEFAULT 'natural',
  narration_style  TEXT NOT NULL DEFAULT 'natural',
  caption_mode     TEXT NOT NULL DEFAULT 'discreta',
  captions_enabled INTEGER NOT NULL DEFAULT 1,
  branding_json    TEXT NOT NULL DEFAULT '{}',
  objectives_json  TEXT NOT NULL DEFAULT '[]',
  quiz_json        TEXT NOT NULL DEFAULT '[]',
  status           TEXT NOT NULL DEFAULT 'draft',
  progress_json    TEXT,
  planned_by       TEXT,
  duration_sec     REAL,
  thumbnail_path   TEXT,
  error            TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX idx_projects_user ON lesson_projects(user_id, updated_at DESC);

CREATE TABLE lesson_chapters (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES lesson_projects(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  start_sec   REAL,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_chapters_project ON lesson_chapters(project_id, order_index);

CREATE TABLE lesson_scenes (
  id                 TEXT PRIMARY KEY,
  project_id         TEXT NOT NULL REFERENCES lesson_projects(id) ON DELETE CASCADE,
  chapter_id         TEXT REFERENCES lesson_chapters(id) ON DELETE SET NULL,
  order_index        INTEGER NOT NULL DEFAULT 0,
  type               TEXT NOT NULL DEFAULT 'concept',
  narration          TEXT NOT NULL DEFAULT '',
  title              TEXT,
  subtitle           TEXT,
  bullets_json       TEXT NOT NULL DEFAULT '[]',
  highlight          TEXT,
  data_json          TEXT NOT NULL DEFAULT '{}',
  visual_description TEXT,
  image_query        TEXT,
  duration_sec       REAL,
  visual_duration_sec REAL,
  start_sec          REAL,
  audio_path         TEXT,
  audio_hash         TEXT,
  slide_path         TEXT,
  slide_hash         TEXT,
  status             TEXT NOT NULL DEFAULT 'pending',
  error              TEXT,
  locked             INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
CREATE INDEX idx_scenes_project ON lesson_scenes(project_id, order_index);

CREATE TABLE lesson_assets (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  project_id TEXT REFERENCES lesson_projects(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'image',
  name       TEXT NOT NULL,
  path       TEXT NOT NULL,
  mime       TEXT,
  width      INTEGER,
  height     INTEGER,
  size_bytes INTEGER,
  meta_json  TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_assets_project ON lesson_assets(project_id);

CREATE TABLE lesson_renders (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES lesson_projects(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'queued',
  stage        TEXT NOT NULL DEFAULT 'queued',
  percent      REAL NOT NULL DEFAULT 0,
  scope_json   TEXT NOT NULL DEFAULT '{}',
  video_path   TEXT,
  audio_path   TEXT,
  srt_path     TEXT,
  vtt_path     TEXT,
  thumb_path   TEXT,
  chapters_json TEXT,
  duration_sec REAL,
  error        TEXT,
  log_json     TEXT NOT NULL DEFAULT '[]',
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  started_at   TEXT,
  finished_at  TEXT
);
CREATE INDEX idx_renders_project ON lesson_renders(project_id, created_at DESC);

CREATE TABLE lesson_plan_versions (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES lesson_projects(id) ON DELETE CASCADE,
  note       TEXT,
  plan_json  TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_plan_versions_project ON lesson_plan_versions(project_id, created_at DESC);

CREATE TABLE app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`,
  },
]
