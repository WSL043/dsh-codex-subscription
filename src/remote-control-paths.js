import { readdirSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'

/** A folder the phone named, only when it is an existing absolute folder on this machine. */
export function localFolder(value) {
  if (typeof value !== 'string' || value === '' || !isAbsolute(value)) return undefined
  if (process.platform === 'win32' && !/^[A-Za-z]:[\\/]/u.test(value)) return undefined
  try { return statSync(value).isDirectory() ? value : undefined } catch { return undefined }
}

/** Cheap key for list filters. Avoid synchronous realpath per conversation. */
export function folderKey(value, platform = process.platform) {
  if (typeof value !== 'string' || !value) return undefined
  if (platform !== 'win32') return value.replace(/(?<=.)\/+$/u, '')
  return value.replace(/\\/gu, '/').replace(/(?<=.)\/+$/u, '').toLowerCase()
}

/** Whether two local folders are the same one: real paths compared, separators unified, case ignored on Windows. */
export function samePath(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left === '' || right === '') return false
  const normal = value => {
    let resolved = value
    try { resolved = realpathSync.native(value) } catch {}
    resolved = resolved.replace(/\\/gu, '/').replace(/(?<=.)\/+$/u, '')
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved
  }
  return normal(left) === normal(right)
}

/** Facts about a real local file or folder the phone asks about, so its folder picker shows what is on this machine. */
export function realMetadata(value) {
  if (typeof value !== 'string' || !isAbsolute(value)) return undefined
  try {
    const stat = statSync(value)
    return { isDirectory: stat.isDirectory(), isFile: stat.isFile(), isSymlink: false, createdAtMs: Math.floor(stat.birthtimeMs), modifiedAtMs: Math.floor(stat.mtimeMs) }
  } catch { return undefined }
}

/** Names inside a real local folder (folders first, hidden ones left out, bounded); nothing for anything else. */
export function readFolder(value) {
  const folder = localFolder(value)
  if (!folder) return []
  try {
    return readdirSync(folder, { withFileTypes: true })
      .filter(entry => !entry.name.startsWith('.') && (entry.isDirectory() || entry.isFile()))
      .map(entry => ({ fileName: entry.name, isDirectory: entry.isDirectory(), isFile: entry.isFile() }))
      .sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.fileName.localeCompare(b.fileName))
      .slice(0, 500)
  } catch { return [] }
}

/** First place `term` appears in `text`: a short passage around it and the match's UTF-16 range inside that passage. */
export function occurrence(text, term, radius = 60) {
  const at = String(text).toLocaleLowerCase().indexOf(String(term).toLocaleLowerCase())
  if (at < 0) return undefined
  const start = Math.max(0, at - radius)
  const end = Math.min(text.length, at + term.length + radius)
  const snippet = `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/gu, ' ')}${end < text.length ? '…' : ''}`
  const from = (start > 0 ? 1 : 0) + text.slice(start, at).replace(/\s+/gu, ' ').length
  return { snippet, snippetMatchRange: { start: from, end: from + text.slice(at, at + term.length).replace(/\s+/gu, ' ').length } }
}

// Model ids travel as "provider/model" so one picker can hold every DSH provider.
export const modelKey = selection => `${encodeURIComponent(selection.provider)}/${encodeURIComponent(selection.model)}`

export function parseModelKey(value) {
  const at = typeof value === 'string' ? value.indexOf('/') : -1
  if (at <= 0) return undefined
  try { return { provider: decodeURIComponent(value.slice(0, at)), model: decodeURIComponent(value.slice(at + 1)) } } catch { return undefined }
}
