import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { config } from '../config.js'
import { ensureDirSync, storagePath } from '../lib/storage.js'
import { MIGRATIONS } from './migrations.js'
import { createLogger } from '../lib/logger.js'

const log = createLogger('db')

let instance: DatabaseSync | null = null

export function db(): DatabaseSync {
  if (!instance) throw new Error('Banco de dados nao inicializado')
  return instance
}

export function initDb(file?: string): DatabaseSync {
  if (instance) return instance
  const target = file ?? path.join(ensureDirSync(storagePath('db')), 'lesson-studio.db')
  const database = new DatabaseSync(target)
  database.exec('PRAGMA journal_mode = WAL')
  database.exec('PRAGMA foreign_keys = ON')
  database.exec('PRAGMA busy_timeout = 5000')
  runMigrations(database)
  instance = database
  if (config.env !== 'test') log.info(`banco pronto (${target})`)
  return database
}

export function closeDb() {
  instance?.close()
  instance = null
}

function runMigrations(database: DatabaseSync) {
  database.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
  const applied = new Set(
    (database.prepare('SELECT name FROM schema_migrations').all() as Array<{ name: string }>).map((r) => r.name),
  )
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.name)) continue
    database.exec('BEGIN')
    try {
      database.exec(migration.sql)
      database
        .prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)')
        .run(migration.name, new Date().toISOString())
      database.exec('COMMIT')
      log.info(`migration aplicada: ${migration.name}`)
    } catch (err) {
      database.exec('ROLLBACK')
      throw err
    }
  }
}

/** node:sqlite returns null-prototype objects; normalise for safe spreading. */
export function rows<T>(result: unknown[]): T[] {
  return result.map((r) => ({ ...(r as object) })) as T[]
}

export function row<T>(result: unknown): T | null {
  return result ? ({ ...(result as object) } as T) : null
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function jsonParse<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback
  if (typeof value !== 'string') return fallback
  try {
    const parsed = JSON.parse(value)
    return (parsed ?? fallback) as T
  } catch {
    return fallback
  }
}

export function transaction<T>(fn: () => T): T {
  const database = db()
  database.exec('BEGIN')
  try {
    const result = fn()
    database.exec('COMMIT')
    return result
  } catch (err) {
    database.exec('ROLLBACK')
    throw err
  }
}
