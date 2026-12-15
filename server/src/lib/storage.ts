import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'

export const StorageAreas = ['audio', 'slides', 'assets', 'captions', 'renders', 'tmp'] as const
export type StorageArea = (typeof StorageAreas)[number]

export function ensureDirSync(dir: string) {
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function storagePath(...parts: string[]): string {
  const abs = path.resolve(config.storageDir, ...parts)
  // Path-traversal guard: everything must stay under storageDir.
  const root = path.resolve(config.storageDir)
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new Error('Caminho inválido (fora do diretório de armazenamento)')
  }
  return abs
}

export function projectDir(projectId: string, area?: StorageArea): string {
  return area ? storagePath('projects', projectId, area) : storagePath('projects', projectId)
}

export function ensureProjectDirs(projectId: string): string {
  const base = projectDir(projectId)
  ensureDirSync(base)
  for (const area of StorageAreas) ensureDirSync(path.join(base, area))
  return base
}

export function voicesDir(): string {
  return ensureDirSync(storagePath('voices'))
}

/** Convert an absolute storage path into the public `/files/...` URL. */
export function toPublicUrl(absPath: string | null | undefined): string | null {
  if (!absPath) return null
  const root = path.resolve(config.storageDir)
  const abs = path.resolve(absPath)
  if (abs !== root && !abs.startsWith(root + path.sep)) return null
  const rel = path.relative(root, abs).split(path.sep).map(encodeURIComponent).join('/')
  return `/files/${rel}`
}

export async function removeIfExists(p: string | null | undefined) {
  if (!p) return
  await fsp.rm(p, { force: true, recursive: true }).catch(() => {})
}

export async function fileExists(p: string | null | undefined): Promise<boolean> {
  if (!p) return false
  try {
    const st = await fsp.stat(p)
    return st.isFile() && st.size > 0
  } catch {
    return false
  }
}

export async function cleanupTmp(projectId: string) {
  await removeIfExists(projectDir(projectId, 'tmp'))
  ensureDirSync(projectDir(projectId, 'tmp'))
}

export function initStorage() {
  ensureDirSync(config.storageDir)
  ensureDirSync(storagePath('projects'))
  voicesDir()
  ensureDirSync(storagePath('db'))
}
