import { CHANNEL, unwrap } from './rpc-contract.js'

export const nativeTime = ms => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function nativeUsageText(row, t) {
  return [['tokens','Total'], ['inputTokens','Input'], ['outputTokens','Output'], ['cachedInputTokens','Cached'],
    ['lastInput','Last'], ['modelWindow','Window']]
    .filter(([key]) => Number.isSafeInteger(row[key]) && row[key] >= 0)
    .map(([key, label]) => t('native' + label) + ' ' + row[key].toLocaleString() + (key === 'tokens' ? ' tokens' : ''))
    .join(' · ')
}

export function nativePhase(value, t) {
  return (value || '').split(' · ').map(part => /^(?:native|task_)/.test(part) ? t(part) : part).join(' · ')
}

export async function nativeAction(rpc, sessionId, id, stop) {
  const endpoint = stop ? 'activity/native-stop' : 'activity/native-result'
  return unwrap(await rpc.call(CHANNEL, endpoint, { sessionId, id }, AbortSignal.timeout(10000)))
}

// A refresh during a request queues one follow-up. A null delay parks the poller.
function createPoller(load, timeoutMs) {
  let timer, pending, queued = false
  function schedule(delay = 0) {
    clearTimeout(timer)
    if (document.hidden) return
    if (pending) queued = true
    else timer = setTimeout(poll, delay)
  }
  const wake = () => schedule()
  async function poll() {
    if (document.hidden) return
    const controller = pending = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const delay = await load(controller.signal, () => pending === controller)
      if (pending !== controller) return
      pending = undefined
      if (queued || delay != null) schedule(queued ? 0 : delay)
      queued = false
    } finally {
      clearTimeout(timeout)
    }
  }
  return {
    schedule, wake,
    start() { document.addEventListener('visibilitychange', wake) },
    stop() {
      document.removeEventListener('visibilitychange', wake)
      clearTimeout(timer)
      pending?.abort()
      pending = undefined
      queued = false
    },
  }
}

const initial = { rows: [], loading: true }

// Resolve the shared feed at subscription time so simultaneous mounts share a request.
export function createNativeActivity(rpc) {
  const feeds = new Map()
  function createFeed(sessionId) {
    const listeners = new Set()
    const feed = { snapshot: initial, listeners }
    feed.poller = createPoller(async (signal, current) => {
      try {
        const rows = unwrap(await rpc.call(CHANNEL, 'activity/native', { sessionId, id: undefined }, signal))
        if (!current()) return
        if (!Array.isArray(rows)) throw new TypeError('Invalid activity list')
        feed.snapshot = { rows, time: Date.now() }
      } catch {
        if (!current()) return
        feed.snapshot = { ...feed.snapshot, loading: false, error: true }
      }
      for (const notify of listeners) notify()
      if (feed.snapshot.error) return 10000
      return feed.snapshot.rows.some(row => !row.end) ? 1500 : 5000
    }, 10000)
    return feed
  }
  return {
    read: id => feeds.get(id)?.snapshot ?? initial,
    refresh: id => feeds.get(id)?.poller.wake(),
    subscribe(id, notify) {
      if (!feeds.has(id)) {
        const feed = createFeed(id)
        feeds.set(id, feed)
        feed.poller.start()
        feed.poller.wake()
      }
      const feed = feeds.get(id)
      feed.listeners.add(notify)
      return () => {
        feed.listeners.delete(notify)
        if (!feed.listeners.size) {
          feed.poller.stop()
          feeds.delete(id)
        }
      }
    },
  }
}

// Both sidebar views share batches, even when no composer is mounted.
export function createNativeBadgeStore(rpc) {
  const clients = new Map(), cache = new Map()
  let closed = false
  function update(id, row) {
    if (!clients.has(id)) return
    if (row) cache.set(id, row)
    else if (!cache.delete(id)) return
    for (const notify of clients.get(id)) notify()
  }
  const unfinished = id => !cache.get(id)?.end
  const poller = createPoller(async (signal, current) => {
    const ids = [...clients.keys()].filter(unfinished)
    if (!ids.length) return null
    let delay = 5000
    try {
      for (let i = 0; i < ids.length; i += 128) {
        const batch = ids.slice(i, i + 128)
        const rows = unwrap(await rpc.call(CHANNEL, 'activity/native-badges', { ids: batch }, signal))
        if (!current()) return
        const found = new Map(rows.map(row => [row.child, row]))
        for (const id of batch) {
          const row = found.get(id)
          if (row && !row.end) delay = 1500
          update(id, row)
        }
      }
    } catch {
      if (!current()) return
      for (const id of ids) {
        const row = cache.get(id)
        if (row && !row.end && !row.offline) update(id, { ...row, offline: true })
      }
    }
    return [...clients.keys()].some(unfinished) ? delay : null
  }, 7500)
  return {
    read: id => cache.get(id),
    subscribe(id, notify) {
      if (closed || !id) return () => {}
      if (!clients.size) poller.start()
      if (!clients.has(id)) clients.set(id, new Set())
      const group = clients.get(id)
      group.add(notify)
      poller.schedule(50)
      return () => {
        group.delete(notify)
        if (!group.size) {
          clients.delete(id)
          cache.delete(id)
        }
        if (!clients.size) poller.stop()
      }
    },
    dispose() {
      closed = true
      poller.stop()
      clients.clear()
      cache.clear()
    },
  }
}

export function nativeBadgeView(row, t) {
  if (!row) return null
  const elapsed = nativeTime(row.elapsed)
  const quiet = !row.end && row.silent >= 60000
  const color = row.offline || quiet ? '#bd7917' : row.status === 'task_failed' ? '#d04e44'
    : row.status === 'task_cancelled' ? 'inherit' : row.end ? '#168363' : '#3279d6'
  const status = row.offline ? 'nativeOffline' : row.status || (row.stopping ? 'nativeStopping' :
    quiet ? 'nativeQuiet' : row.phase || 'task_running')
  const label = nativePhase(status,t)
  const title = [
    ['Codex', label, elapsed].join(' · '), nativePhase(row.issue,t),
    [row.model, row.effort].filter(Boolean).join(' · '),
    t('nativeCalls') + ' ' + row.calls, nativeUsageText(row,t),
  ].filter(Boolean).join('\n')
  return { title, color, text: '● ' + label + ' ' + elapsed }
}
