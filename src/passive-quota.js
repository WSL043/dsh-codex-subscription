import { isAccessFailureMessage, SIGN_IN_RENEW } from './http-failure.js'

export const DEFAULT_PASSIVE_QUOTA_TTL_MS = 5 * 60_000
const MAX_FUTURE_SKEW_MS = 60_000

const readHeader = (headers, name) => {
  if (!headers) return undefined
  if (typeof headers.get === 'function') {
    const value = headers.get(name)
    return typeof value === 'string' ? value : undefined
  }
  const direct = headers[name] ?? headers[name.toLowerCase()]
  if (Array.isArray(direct)) return typeof direct[0] === 'string' ? direct[0] : undefined
  return typeof direct === 'string' ? direct : undefined
}

const parsePercent = raw => {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed || !/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(trimmed)) return undefined
  const value = Number(trimmed)
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined
}

const parsePositiveInt = raw => {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!/^\d+$/u.test(trimmed)) return undefined
  const value = Number(trimmed)
  return Number.isSafeInteger(value) && value > 0 ? value : undefined
}

const parseNonNegativeNumber = raw => {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed || !/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(trimmed)) return undefined
  const value = Number(trimmed)
  return Number.isFinite(value) && value >= 0 ? value : undefined
}

/**
 * Shared health evaluation for one ordinary Codex quota reading.
 * Only `rateLimits` with `id === 'codex'` constrain model requests.
 */
export function evaluateQuotaHealth({ error, usage } = {}, now = Date.now()) {
  if (error === SIGN_IN_RENEW || error === 'ChatGPT subscription is not signed in' || error === 'Account proxy is unreachable'
    || (error && isAccessFailureMessage(error))) return { blocked: true }
  if (!usage) return {}
  if (usage.spendControlReached || /^workspace_[a-z_]*usage_limit_reached$/u.test(usage.rateLimitReachedType)) return { blocked: true }
  let used
  let until
  for (const limit of usage.rateLimits ?? []) {
    if (limit?.id !== 'codex') continue
    for (const window of limit.windows ?? []) {
      const reset = Number.isFinite(window?.resetsAt) ? window.resetsAt * 1000 : undefined
      if (reset !== undefined && reset <= now) continue
      if (!Number.isFinite(window?.usedPercent) || window.usedPercent < 0 || window.usedPercent > 100) continue
      used = Math.max(used ?? 0, window.usedPercent)
      if (window.usedPercent >= 99.9 && reset !== undefined) until = Math.max(until ?? 0, reset)
    }
  }
  return { blocked: usage.ordinaryUsageAllowed === false || (used !== undefined && used >= 99.9), used, until }
}

/**
 * Extract passive Codex rate-limit headers already carried on inference
 * HTTP/SSE responses or WebSocket upgrade responses. Never throws.
 */
export function parseQuotaHeaders(headers, nowMs = Date.now()) {
  if (!headers || !Number.isFinite(nowMs)) return []
  const windows = []
  for (const slot of ['primary', 'secondary']) {
    const usedPercent = parsePercent(readHeader(headers, `x-codex-${slot}-used-percent`))
    if (usedPercent === undefined) continue
    const minutes = parsePositiveInt(readHeader(headers, `x-codex-${slot}-window-minutes`))
    const windowSeconds = minutes !== undefined ? minutes * 60 : undefined
    const resetAt = parsePositiveInt(readHeader(headers, `x-codex-${slot}-reset-at`))
    const resetAfter = resetAt === undefined ? parseNonNegativeNumber(readHeader(headers, `x-codex-${slot}-reset-after-seconds`)) : undefined
    const resetsAt = resetAt ?? (resetAfter !== undefined ? Math.floor(nowMs / 1000) + Math.round(resetAfter) : undefined)
    windows.push({
      slot,
      ...(windowSeconds === undefined ? {} : { windowSeconds }),
      usedPercent,
      ...(resetsAt === undefined ? {} : { resetsAt }),
      observedAt: nowMs,
    })
  }
  return windows
}

const windowKey = ({ windowSeconds, slot }) => Number.isSafeInteger(windowSeconds) && windowSeconds > 0
  ? `s:${windowSeconds}`
  : `slot:${slot}`

/**
 * Pure in-memory store of passively observed per-account Codex quota snapshots.
 * Survives ordinary active-account switches; cleared only on logout, account
 * removal, or credential replacement. Zero network requests or timers.
 */
export function createPassiveQuotaStore({ now = Date.now, ttlMs = DEFAULT_PASSIVE_QUOTA_TTL_MS } = {}) {
  const entries = new Map()

  const ensure = accountId => {
    let record = entries.get(accountId)
    if (record === undefined) {
      record = {
        windows: new Map(),
        expectedKeys: undefined,
        blocked: false,
        blockedObservedAt: -Infinity,
        completeObservedAt: -Infinity,
      }
      entries.set(accountId, record)
    }
    return record
  }

  const isFresh = (observedAt, referenceNow) => Number.isFinite(observedAt)
    && observedAt <= referenceNow + MAX_FUTURE_SKEW_MS
    && referenceNow - observedAt <= ttlMs

  const isExpiredWindow = (entry, referenceNow) => Number.isFinite(entry.resetsAt) && entry.resetsAt * 1000 <= referenceNow

  return Object.freeze({
    observeUsage(accountId, usage) {
      if (typeof accountId !== 'string' || accountId.length === 0 || !usage || typeof usage !== 'object') return
      const observedAt = Number.isFinite(usage.fetchedAt) ? usage.fetchedAt : now()
      const record = ensure(accountId)
      if (observedAt < record.completeObservedAt) return
      const health = evaluateQuotaHealth({ usage }, observedAt)
      record.completeObservedAt = observedAt
      if (observedAt >= record.blockedObservedAt) {
        record.blocked = health.blocked === true
        record.blockedObservedAt = observedAt
      }
      const nextKeys = new Set(record.expectedKeys ?? [])
      const codexWindows = (usage.rateLimits ?? [])
        .filter(limit => limit?.id === 'codex')
        .flatMap(limit => limit.windows ?? [])
      for (let index = 0; index < codexWindows.length; index++) {
        const win = codexWindows[index]
        if (!Number.isFinite(win?.usedPercent) || win.usedPercent < 0 || win.usedPercent > 100) continue
        const slot = index === 0 ? 'primary' : index === 1 ? 'secondary' : String(index)
        const key = windowKey({ windowSeconds: win.windowSeconds, slot })
        nextKeys.add(key)
        const existing = record.windows.get(key)
        if (existing && observedAt < existing.observedAt) continue
        if (win.windowSeconds !== undefined) {
          const slotAlias = `slot:${slot}`
          const oldAlias = record.windows.get(slotAlias)
          if (oldAlias && observedAt >= oldAlias.observedAt) {
            record.windows.delete(slotAlias)
            nextKeys.delete(slotAlias)
          }
        }
        record.windows.set(key, {
          windowSeconds: win.windowSeconds,
          slot,
          usedPercent: win.usedPercent,
          ...(Number.isFinite(win.resetsAt) ? { resetsAt: win.resetsAt } : {}),
          observedAt,
        })
      }
      // Drop only expired windows that are absent from the new reading; preserve
      // fresh unexpired windows so a partial snapshot can never erase a higher window.
      for (const [key, existing] of record.windows) {
        if (isExpiredWindow(existing, observedAt) && observedAt >= existing.observedAt) {
          record.windows.delete(key)
        }
      }
      record.expectedKeys = nextKeys
    },

    observeError(accountId, errorMessage, observedAt = now()) {
      if (typeof accountId !== 'string' || accountId.length === 0 || !errorMessage || !Number.isFinite(observedAt)) return
      const health = evaluateQuotaHealth({ error: errorMessage }, observedAt)
      if (!health.blocked) return
      const record = ensure(accountId)
      if (observedAt < record.blockedObservedAt) return
      record.blocked = true
      record.blockedObservedAt = observedAt
    },

    observeHeaders(accountId, headers, observedAt = now()) {
      if (typeof accountId !== 'string' || accountId.length === 0 || !Number.isFinite(observedAt)) return
      const parsed = parseQuotaHeaders(headers, observedAt)
      if (parsed.length === 0) return
      const record = ensure(accountId)
      for (const win of parsed) {
        let key = windowKey(win)
        // Reconcile aliases bidirectionally: if a durationless header matches an
        // existing duration-keyed entry for the same slot, update it in place.
        if (win.windowSeconds === undefined) {
          for (const [existingKey, existingWin] of record.windows) {
            if (existingWin.slot === win.slot) { key = existingKey; break }
          }
        } else {
          const slotAlias = `slot:${win.slot}`
          const oldAlias = record.windows.get(slotAlias)
          if (oldAlias && observedAt >= oldAlias.observedAt) {
            record.windows.delete(slotAlias)
            record.expectedKeys?.delete(slotAlias)
          }
        }
        const existing = record.windows.get(key)
        if (existing && observedAt < existing.observedAt) continue
        record.windows.set(key, {
          ...(win.windowSeconds !== undefined ? { windowSeconds: win.windowSeconds } : existing?.windowSeconds !== undefined ? { windowSeconds: existing.windowSeconds } : {}),
          slot: win.slot,
          usedPercent: win.usedPercent,
          ...(win.resetsAt === undefined ? {} : { resetsAt: win.resetsAt }),
          observedAt,
        })
      }
    },

    health(accountId, referenceNow = now()) {
      const record = entries.get(accountId)
      if (record === undefined) return {}
      const blockedFresh = isFresh(record.blockedObservedAt, referenceNow) && record.blocked
      let used
      let until
      let latestObservedAt = -Infinity
      const freshSlots = new Set()
      for (const [, win] of record.windows) {
        if (isExpiredWindow(win, referenceNow)) continue
        if (!isFresh(win.observedAt, referenceNow)) continue
        if (win.slot) freshSlots.add(win.slot)
        if (win.observedAt > latestObservedAt) latestObservedAt = win.observedAt
        used = Math.max(used ?? 0, win.usedPercent)
        if (win.usedPercent >= 99.9 && Number.isFinite(win.resetsAt)) {
          until = Math.max(until ?? 0, win.resetsAt * 1000)
        }
      }
      const blocked = blockedFresh || (used !== undefined && used >= 99.9)
      // Complete coverage for selecting a proactive target requires either:
      // 1. Fresh observations covering all unexpired expected plan windows, or
      // 2. For unknown plan shapes, distinct fresh primary AND secondary slots.
      let complete = false
      if (record.expectedKeys !== undefined) {
        if (record.expectedKeys.size > 0) {
          let anyUnexpired = false
          let allUnexpiredFresh = true
          for (const key of record.expectedKeys) {
            const win = record.windows.get(key)
            if (!win) { allUnexpiredFresh = false; break }
            if (isExpiredWindow(win, referenceNow)) continue
            anyUnexpired = true
            if (!isFresh(win.observedAt, referenceNow)) { allUnexpiredFresh = false; break }
          }
          complete = anyUnexpired && allUnexpiredFresh
        }
      } else if (freshSlots.has('primary') && freshSlots.has('secondary')) {
        complete = true
      }
      if (!blocked && used === undefined) return {}
      return {
        blocked,
        complete,
        ...(used === undefined ? {} : { used }),
        ...(until === undefined ? {} : { until }),
        ...(Number.isFinite(latestObservedAt) ? { observedAt: latestObservedAt } : {}),
      }
    },

    remove(accountId) {
      if (typeof accountId === 'string') entries.delete(accountId)
    },

    clear() {
      entries.clear()
    },
  })
}
