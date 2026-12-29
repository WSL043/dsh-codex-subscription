const MAX_TRACKED_FORKS = 1024
const SAFE_HEADER_SESSION_RE = /^[\x20-\x7e]+$/u

export function isValidCacheSessionId(value) {
  return typeof value === 'string' && value.length > 0 && value.trim() === value && SAFE_HEADER_SESSION_RE.test(value)
}

/**
 * The Codex backend finds a cached prefix through the `session-id` header. A
 * forked subagent replays its parent's history under a new session ID, so it
 * would start uncached. Name the conversation it was forked from instead.
 * Only that header follows the parent: transport reuse, account choice and
 * reasoning state stay keyed by the child's own session ID.
 */
export function createForkCacheSessions({ resolveSession }) {
  const ancestors = new Map()
  const remember = (id, ancestor) => {
    if (ancestors.has(id)) ancestors.delete(id)
    else if (ancestors.size >= MAX_TRACKED_FORKS) ancestors.delete(ancestors.keys().next().value)
    ancestors.set(id, ancestor)
  }
  const ancestorOf = id => {
    const seen = new Set()
    let current = id
    while (true) {
      if (seen.has(current)) return undefined
      if (ancestors.has(current)) return ancestors.get(current)
      seen.add(current)
      let header
      try { header = resolveSession(current)?.header } catch { return undefined }
      if (header?.origin !== 'subagent' || header.isSeeded !== true || typeof header.parentSession !== 'string' || !header.parentSession) return current
      current = header.parentSession
    }
  }
  return {
    // Remember the answer while the ancestors are loaded, so it cannot change mid-conversation.
    created(session) {
      if (typeof session?.id !== 'string' || !session.id) return
      const ancestor = ancestorOf(session.id)
      if (ancestor !== undefined && ancestor !== session.id) remember(session.id, ancestor)
    },
    disposed(session) {
      if (typeof session?.id === 'string') ancestors.delete(session.id)
    },
    /** The full parent conversation ID whose cache a fork can reuse, or undefined for every other session. */
    resolve(id) {
      if (typeof id !== 'string' || !id) return undefined
      const ancestor = ancestorOf(id)
      if (ancestor === undefined || ancestor === id || !isValidCacheSessionId(ancestor)) return undefined
      return ancestor
    },
  }
}
