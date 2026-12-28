// pi-ai clamps the session-id header to this length.
const MAX_SESSION_ID_LENGTH = 64

/**
 * The Codex backend finds a cached prefix through the `session-id` header. A
 * forked subagent replays its parent's history under a new session ID, so it
 * would start uncached. Name the conversation it was forked from instead.
 * Only that header follows the parent: transport reuse, account choice and
 * reasoning state stay keyed by the child's own session ID.
 */
export function createForkCacheSessions({ resolveSession }) {
  const ancestors = new Map()
  const ancestorOf = id => {
    const seen = new Set()
    let current = id
    while (!seen.has(current)) {
      if (ancestors.has(current)) return ancestors.get(current)
      seen.add(current)
      const header = resolveSession(current)?.header
      if (header?.origin !== 'subagent' || header.isSeeded !== true || typeof header.parentSession !== 'string' || !header.parentSession) break
      current = header.parentSession
    }
    return current
  }
  return {
    // Remember the answer while the ancestors are loaded, so it cannot change mid-conversation.
    created(session) {
      const ancestor = ancestorOf(session.id)
      if (ancestor !== session.id) ancestors.set(session.id, ancestor)
    },
    disposed(session) { ancestors.delete(session.id) },
    /** The conversation whose cache a fork can reuse, or undefined for every other session. */
    resolve(id) {
      if (typeof id !== 'string') return undefined
      const ancestor = ancestorOf(id)
      return ancestor === id ? undefined : Array.from(ancestor).slice(0, MAX_SESSION_ID_LENGTH).join('')
    },
  }
}
