import { createHash, randomUUID } from 'node:crypto'
import { closeSync, constants, copyFileSync, fsyncSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { dirname, join } from 'node:path'
import { normalizeReasoningSummary, effectiveCodexSpeedMode, normalizeOutputVerbosity, normalizeSpeedMode, normalizeSessionSpeedMode, resolveSessionSpeedMode } from './settings-contract.js'

const standard = Object.freeze({ speedMode: 'standard', outputVerbosity: 'default' })
const choices = (value, allowOverride = false) => Object.freeze({
  ...(allowOverride && value?.reasoningSummary !== undefined ? {reasoningSummary:normalizeReasoningSummary(value.reasoningSummary)} : {}),
  speedMode: normalizeSessionSpeedMode(value?.speedMode),
  outputVerbosity: normalizeOutputVerbosity(value?.outputVerbosity),
})
const headerOf = session => session.header ?? session.meta

function read(file) {
  if (!file) return undefined
  let text
  try { text = readFileSync(file, 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error }
  const value = JSON.parse(text)
  const normalized = choices(value,true)
  if (value?.version !== 1 || normalized.reasoningSummary !== value.reasoningSummary || normalized.speedMode !== value.speedMode || normalized.outputVerbosity !== value.outputVerbosity) {
    throw new Error('Invalid Codex session preferences on disk')
  }
  return normalized
}

// New records must not replace another opener's snapshot. Updates publish the
// full pair atomically; read/modify/write does not yield within the Host.
export function stage(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = file + '.' + randomUUID() + '.tmp'
  const fd = openSync(temporary, 'wx', 0o600)
  try {
    try { writeFileSync(fd, JSON.stringify({ version: 1, ...value }) + '\n'); fsyncSync(fd) }
    finally { closeSync(fd) }
  } catch (error) {
    rmSync(temporary, { force:true })
    throw error
  }
  return temporary
}

function publish(file, value) {
  if (!file) return value
  const temporary = stage(file, value)
  try {
    // On Windows, removing the staging hard link can prevent replacement of
    // the remaining name. Exclusive copy preserves first-writer ownership.
    if (process.platform === 'win32') copyFileSync(temporary, file, constants.COPYFILE_EXCL)
    else linkSync(temporary, file)
  }
  catch (error) { if (error.code !== 'EEXIST') throw error; return read(file) }
  finally { rmSync(temporary, { force:true }) }
  return value
}

// This independent file never enters model-accessible response preferences.
export function accountChoices(directory) {
  return sessionValues(directory, 'account', '', value => typeof value === 'string')
}

export function sessionValues(directory, field, fallback, valid) {
  const path = session => {
    if (!directory) return undefined
    const key = session && createHash('sha256').update(JSON.stringify([session.id, headerOf(session)?.createdAt])).digest('hex')
    return join(directory, key ? key + '.json' : 'children.json')
  }
  const get = session => {
    const file = path(session)
    if (!file) return fallback
    let text
    try { text = readFileSync(file, 'utf8') }
    catch (error) { if (error.code === 'ENOENT') return fallback; throw error }
    const row = JSON.parse(text)
    if (row?.version !== 1 || !valid(row[field])) throw new Error('Invalid session preference')
    return row[field]
  }
  function set(session, value, initial = false) {
    const file = path(session)
    if (!file) throw new Error('Account preferences unavailable')
    const temp = stage(file, { [field]: value })
    try {
      if (!initial) renameSync(temp, file)
      else copyFileSync(temp, file, constants.COPYFILE_EXCL)
    } catch (error) { if (!initial || error.code !== 'EEXIST') throw error }
    finally { rmSync(temp, { force: true }) }
  }
  return { get, set }
}

/**
 * Profile-local sidecars work across Session log versions and don't alter the
 * conversation on downgrade. Only Session publication samples the live defaults.
 */
export function createSessionPreferences({ directory, defaults, parentSpeed = () => undefined, now = Date.now }) {
  const startedAt = now()
  const startup = choices(defaults())
  const legacyFile = directory && join(directory, 'legacy-defaults.json')
  const live = new Map()
  const overrides = new Map()
  const writes = new Map()
  let legacy
  const legacyDefaults = () => legacy ??= read(legacyFile) ?? publish(legacyFile, startup)
  const fileOf = session => directory && join(directory, 'sessions',
    createHash('sha256').update(JSON.stringify([session.id, headerOf(session)?.createdAt])).digest('hex') + '.json')
  const load = session => read(fileOf(session)) ?? legacyDefaults()
  const current = session => live.get(session.id)?.value ?? load(session)

  return Object.freeze({
    writable: Boolean(directory),
    initialize: legacyDefaults,
    created(session) {
      const file = fileOf(session)
      const header = headerOf(session)
      let value = read(file)
      if (value === undefined) {
        // Publication also happens on restore. A pre-upgrade session without a
        // sidecar keeps the one-time migration defaults, even if first opened later.
        const fresh = (header?.createdAt ?? startedAt) >= startedAt
        value = fresh ? choices(defaults()) : legacyDefaults()
        if (fresh && header?.origin === 'subagent') {
          const inherited = parentSpeed(header.parentSession)
          if (inherited !== undefined) value = choices({ ...value, speedMode: inherited })
        }
        if (fresh) value = publish(file, value)
      }
      live.set(session.id, { value })
    },
    disposed(session) { live.delete(session.id); overrides.delete(session.id) },
    current,
    forRequest(session) {
      const value = current(session)
      const override = overrides.get(session.id)
      return { ...value, speedMode: override?.mode ?? resolveSessionSpeedMode(value.speedMode, defaults()?.speedMode) }
    },
    async update(session, patch, signal) {
      if (!directory) throw new Error('Codex session preference storage is unavailable')
      const file = fileOf(session)
      const previous = writes.get(file)
      const write = async () => {
        // Do not block other sessions or the event loop while a Windows scanner
        // holds the destination. A later edit must not overtake this rename.
        if (previous) await previous.catch(() => {})
        signal?.throwIfAborted()
        const value = choices({ ...current(session), ...patch },true)
        const temporary = stage(file, value)
        try {
          for (let attempt = 0; ; attempt++) {
            signal?.throwIfAborted()
            try { renameSync(temporary, file); break }
            catch (error) {
              if (process.platform !== 'win32' || !['EPERM','EBUSY','EACCES'].includes(error.code) || attempt >= 10) throw error
              await delay(Math.min(250, 4 * 2 ** attempt), undefined, { signal })
            }
          }
        } finally { rmSync(temporary, { force:true }) }
        if (live.has(session.id)) live.set(session.id, { value })
        return value
      }
      const pending = write()
      writes.set(file, pending)
      try { return await pending }
      finally { if (writes.get(file) === pending) writes.delete(file) }
    },
    temporary(mode, session) {
      const id = session.id
      const entry = { mode: normalizeSpeedMode(mode) }
      overrides.set(id, entry)
      return () => { if (overrides.get(id) === entry) overrides.delete(id) }
    },
  })
}

/** Only inherit the tier the parent model could actually use (not its unqualified setting). */
export function inheritedCodexSpeed(parent, preference, metadata) {
  const route = parent?.session?.requestHeader?.()?.config ?? parent?.options
  if (route?.provider !== 'openai-codex' || !route.model || !parent?.session) return undefined
  return effectiveCodexSpeedMode(preference(parent.session).speedMode, route.model, metadata(route.model))
}

export const safeSessionPreferences = standard
