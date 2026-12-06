import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { sanitizeLogText } from './diagnostic-log-format.js'

export { formatLogLine, sanitizeLogText } from './diagnostic-log-format.js'

// A support log: what happened, in order, with a level. Text is cleaned before it is kept:
// nothing that identifies the account or lets anyone act as it ever reaches the log.
const LEVELS = ['info', 'warn', 'error']
const MAX_ENTRIES = 1000
const FILE_LIMIT = 1024 * 1024
const ARCHIVE_COUNT = 3

function rotate(file) {
  for (let index = ARCHIVE_COUNT; index > 0; index--) {
    const previous = index === 1 ? file : `${file}.${index - 1}`
    try { renameSync(previous, `${file}.${index}`) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
}

export function createDiagnosticLog({ now = Date.now, limit = MAX_ENTRIES, fileLimit = FILE_LIMIT } = {}) {
  let entries = []
  let start = 0
  let dropped = 0
  let sequence = 0
  let file
  let fileSize = 0
  let lastWritten = ''
  const persist = entry => {
    if (file === undefined) return
    try {
      const line = `${JSON.stringify(entry)}\n`
      if (fileSize >= fileLimit) {
        rotate(file)
        fileSize = 0
      }
      appendFileSync(file, line)
      fileSize += Buffer.byteLength(line)
    } catch { /* the log must never break the plugin */ }
  }
  const log = (level, area, message, detail) => {
    try {
      if (!LEVELS.includes(level)) return
      const text = sanitizeLogText(message)
      if (text === '' && detail === undefined) return
      const entry = { sequence: ++sequence, time: now(), level, area: String(area).slice(0, 24), message: text }
      if (detail !== undefined) entry.detail = sanitizeLogText(detail)
      const signature = `${level}|${entry.area}|${text}|${entry.detail ?? ''}`
      const previous = entries.length > start ? entries[entries.length - 1] : undefined
      // The same line repeating (a reconnect loop, a poll) is counted, not repeated.
      if (previous !== undefined && signature === lastWritten) {
        previous.count = (previous.count ?? 1) + 1
        previous.lastTime = entry.time
        return
      }
      lastWritten = signature
      entries.push(entry)
      if (entries.length - start > limit) {
        start++
        dropped++
        if (start >= limit) {
          entries = entries.slice(start)
          start = 0
        }
      }
      persist(entry)
    } catch { /* the log must never break the plugin */ }
  }
  return {
    log,
    info: (area, message, detail) => log('info', area, message, detail),
    warn: (area, message, detail) => log('warn', area, message, detail),
    error: (area, message, detail) => log('error', area, message, detail),
    /** Keep a copy on disk, and start from what the last run left behind. */
    attach(path) {
      try {
        mkdirSync(dirname(path), { recursive: true })
        file = path
        try { fileSize = statSync(path).size } catch { fileSize = 0 }
        const earlierLimit = Math.floor(limit / 2)
        if (!earlierLimit) return
        let lines = []
        for (let index = 0; index <= ARCHIVE_COUNT && lines.length < earlierLimit; index++) {
          const source = index === 0 ? path : `${path}.${index}`
          try {
            const recent = readFileSync(source, 'utf8').trim().split('\n').filter(Boolean)
            lines = recent.slice(-(earlierLimit - lines.length)).concat(lines)
          } catch { /* archive may not exist yet */ }
        }
        const earlier = lines.flatMap(line => {
          try {
            const value = JSON.parse(line)
            return LEVELS.includes(value?.level) && Number.isSafeInteger(value?.time) && typeof value?.message === 'string'
              ? [{ ...value, sequence: ++sequence, area: String(value.area ?? '').slice(0, 24), message: sanitizeLogText(value.message), earlier: true }] : []
          } catch { return [] }
        })
        entries = [...earlier, ...entries.slice(start)]
        start = 0
      } catch { file = file ?? path }
    },
    snapshot: (max = 200) => {
      const from = Math.max(start, entries.length - max)
      return { dropped, entries: entries.slice(from).map(value => ({ ...value })) }
    },
    clear() { entries = []; start = 0; dropped = 0; lastWritten = '' },
  }
}

/** The log every part of the plugin writes to. */
export const diagnosticLog = createDiagnosticLog()
