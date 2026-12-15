/** Filesystem-safe, human friendly slug used for download filenames. */
export function slugify(input: string, fallback = 'aula'): string {
  const base = (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 80)
  return base || fallback
}

/** Strip anything that could escape a directory or confuse the OS. */
export function safeFilename(input: string, fallback = 'file'): string {
  const base = (input || '').split(/[\/]/).pop() || ''
  const cleaned = base.replace(/[\u0000-\u001f<>:"|?*]/g, '').replace(/^\.+/, '').trim()
  return cleaned || fallback
}
