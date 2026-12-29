import { createHash, randomUUID } from 'node:crypto'
import { closeOpenAICodexWebSocketSessions, resetOpenAICodexWebSocketDebugStats, getOpenAICodexWebSocketDebugStats } from '@earendil-works/pi-ai/api/openai-codex-responses'
import { CODEX_WEBSOCKET_MESSAGE_TOO_LARGE, resolveCodexOAuthProxy } from './oauth-network.js'

/**
 * Who a bearer token belongs to, stable across refreshes: the ChatGPT account id inside the token, so a
 * refreshed token keeps the same prompt-cache key and socket. A token without one falls back to itself.
 */
export function tokenScope(apiKey) {
  try {
    const payload = JSON.parse(Buffer.from(String(apiKey).split('.')[1], 'base64url').toString('utf8'))
    const account = payload?.['https://api.openai.com/auth']?.chatgpt_account_id
    if (typeof account === 'string' && account.length > 0 && account.length <= 128) return `account:${account}`
  } catch { /* not a readable token */ }
  return `token:${apiKey}`
}

const COUNTERS = ['requests', 'connectionsCreated', 'connectionsReused', 'deltaRequests', 'websocketFailures', 'sseFallbacks']
const defaultSdk = { close: closeOpenAICodexWebSocketSessions, reset: resetOpenAICodexWebSocketDebugStats, stats: getOpenAICodexWebSocketDebugStats }
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 56)
const zero = () => Object.fromEntries(COUNTERS.map(key => [key, 0]))

/** Policy owns only recovery timing. SDK owns sockets, fallback and continuation. */
export function createSubscriptionConnection({ resolveMode = () => 'sse', resolveProxy = resolveCodexOAuthProxy,
  isPinned = () => false,
  sdk = defaultSdk, now = () => performance.now(), random = Math.random,
  cooldownMs = 30000, maxCooldownMs = 300000, maxSessions = 256, idleMs = 30 * 60000,
} = {}) {
  let namespace = randomUUID(), epoch = 0
  const sessions = new Map(), retired = new Set(), groups = new Map()
  const totals = zero()
  const recovery = { recoveryAttempts: 0, recoverySuccesses: 0, recoveryDeferrals: 0, cooldownRequests: 0 }
  const delay = streak => Math.min(maxCooldownMs, cooldownMs * 2 ** Math.min(10, Math.max(0, streak - 1)) * (0.8 + 0.4 * random()))
  const observe = entry => {
    const stats = sdk.stats(entry.key) ?? {}
    const failures = Math.max(0, (stats.websocketFailures ?? 0) - entry.seen.websocketFailures)
    for (const key of COUNTERS) {
      const count = Number.isSafeInteger(stats[key]) && stats[key] >= 0 ? stats[key] : 0
      totals[key] = Math.min(Number.MAX_SAFE_INTEGER, totals[key] + Math.max(0, count - entry.seen[key]))
      entry.seen[key] = count
    }
    if (!entry.retired && stats.websocketFallbackActive === true
      && stats.lastWebSocketError !== CODEX_WEBSOCKET_MESSAGE_TOO_LARGE && (!entry.needsReset || failures > 0)) {
      entry.needsReset = true
      const circuit = entry.circuit
      circuit.streak = Math.min(20, circuit.streak + Math.max(1, failures))
      circuit.retryAt = now() + delay(circuit.streak)
    }
    return stats
  }
  const clear = entry => {
    observe(entry)
    sdk.close(entry.key)
    sdk.reset(entry.key) // public API also clears sticky fallback; preserve totals first
    entry.seen = zero()
    entry.needsReset = false
  }
  const evict = entry => {
    clear(entry)
    sessions.delete(entry.key)
    if (--entry.circuit.sessions === 0) groups.delete(entry.group)
  }
  const sse = (options, preference, selectionReason) => ({ options: { ...options, transport: 'sse' }, diagnostic: { preference, selectionReason } })
  return {
    snapshot() {
      for (const entry of [...sessions.values(), ...retired]) observe(entry)
      return { ...totals, ...recovery }
    },
    recoverySnapshot() {
      const time = now()
      return { scope: 'plugin-process', capacity: maxSessions, sessions: [...sessions.values()].map(entry => {
        observe(entry)
        return { scope: entry.key, state: entry.circuit.probing ? 'probing' : entry.circuit.streak ? 'cooldown' : 'preferred',
          active: entry.active, cooldownMs: Math.max(0, Math.ceil(entry.circuit.retryAt - time)) }
      }) }
    },
    async prepare(options = {}, { model, allowWebSocket = true, cacheSession } = {}) {
      const preference = resolveMode() === 'websocket' ? 'websocket' : 'sse'
      if (preference === 'sse') return sse(options, preference, 'configured-sse')
      if (!allowWebSocket && !cacheSession) return sse(options, preference, 'forced-sse')
      if (!options.sessionId || options.cacheRetention === 'none') return sse(options, preference, 'no-session')
      const startedEpoch = epoch
      const endpoint = new URL(model?.baseUrl ?? 'https://chatgpt.com/backend-api')
      const proxy = await resolveProxy({ ...(options.accountId !== undefined ? { accountId: options.accountId } : {}), target: endpoint, signal: options.signal })
      options.signal?.throwIfAborted()
      if (startedEpoch !== epoch) throw new DOMException('Connection scope was cleared', 'AbortError')
      const group = hash([namespace, tokenScope(options.apiKey), endpoint.href, proxy])
      const keyOf = sessionId => 'dsh-' + hash([namespace, sessionId, tokenScope(options.apiKey), endpoint.href, proxy])
      const parentCacheKey = cacheSession ? keyOf(cacheSession) : undefined
      if (!allowWebSocket) {
        return { ...sse(options, preference, 'forced-sse'), network: { cacheSession: parentCacheKey } }
      }
      // Separate a fork's parent-cache socket from auxiliary/review requests on the same child ID,
      // because a reused WebSocket retains its initial handshake `session-id`.
      const key = cacheSession
        ? 'dsh-' + hash([namespace, options.sessionId, cacheSession, tokenScope(options.apiKey), endpoint.href, proxy])
        : keyOf(options.sessionId)
      const time = now()
      for (const entry of sessions.values()) if (!entry.active && time - entry.used >= idleMs) evict(entry)
      let entry = sessions.get(key)
      if (!entry) {
        if (sessions.size + retired.size >= maxSessions) {
          const oldest = [...sessions.values()].filter(item => !item.active).sort((a, b) => a.used - b.used)[0]
          if (oldest) evict(oldest)
          else {
            return {
              ...sse(options, preference, 'capacity'),
              ...(parentCacheKey ? { network: { cacheSession: parentCacheKey } } : {}),
            }
          }
        }
        let circuit = groups.get(group)
        if (!circuit) groups.set(group, circuit = { sessions: 0, active: 0, streak: 0, retryAt: 0, probing: false })
        circuit.sessions++
        entry = { key, group, circuit, active: 0, used: time, seen: zero(), retired: false, needsReset: false }
        sessions.set(key, entry)
      }
      entry.pinned = isPinned()
      observe(entry)
      const circuit = entry.circuit
      let transport = 'websocket-cached', selectionReason = 'websocket-preferred', probe = false
      if (circuit.probing) { transport = 'sse'; selectionReason = 'probe-busy'; recovery.recoveryDeferrals++ }
      else if (circuit.streak) {
        if (time < circuit.retryAt) { transport = 'sse'; selectionReason = 'ws-cooldown'; recovery.cooldownRequests++ }
        else if (entry.active) { transport = 'sse'; selectionReason = 'probe-busy'; recovery.recoveryDeferrals++ }
        else {
          // Reset only this idle SDK scope. Other conversations may still be
          // streaming SSE; account-wide quiescence can starve recovery forever.
          // The shared probing flag still permits only one recovery at a time.
          clear(entry)
          circuit.probing = probe = true
          selectionReason = 'ws-probe'
          recovery.recoveryAttempts++
        }
      } else if (entry.needsReset) {
        if (entry.active) { transport = 'sse'; selectionReason = 'probe-busy' }
        else clear(entry)
      }
      entry.active++; circuit.active++; entry.used = time
      const streak = circuit.streak
      let finished = false
      return {
        options: { ...options, sessionId: key, transport, websocketConnectTimeoutMs: 10000, env: {} },
        // A forked conversation's cache is filed under its parent's scoped key, not the raw session ID.
        network: { websocket: true, websocketProxy: proxy, ...(parentCacheKey ? { cacheSession: parentCacheKey } : {}) },
        diagnostic: { preference, scope: key, selectionReason, cooldownMs: Math.max(0, Math.ceil(circuit.retryAt - time)) },
        finish(outcome = {}) {
          if (finished) return
          finished = true
          const stats = observe(entry)
          entry.active--; circuit.active--; entry.used = now()
          const skippedForSize = outcome.oversizeRejected || stats.lastWebSocketError === CODEX_WEBSOCKET_MESSAGE_TOO_LARGE
          if (skippedForSize && !entry.active && !entry.retired) {
            // Clear the SDK's sticky SSE preference once this session has no requests in flight.
            sdk.reset(entry.key)
            entry.seen = zero()
            entry.needsReset = false
          }
          if (probe) {
            circuit.probing = false
            if (!entry.retired && outcome.status === 'ok' && outcome.transports?.at(-1) === 'websocket' && !outcome.transports.includes('sse') && stats.websocketFallbackActive !== true) {
              circuit.streak = 0; circuit.retryAt = 0; recovery.recoverySuccesses++
            } else if (!entry.retired && circuit.streak === streak) {
              // Cancellation/business failures are not new transport failures.
              circuit.retryAt = now() + delay(streak)
            }
          }
          if (entry.retired && !entry.active) { clear(entry); retired.delete(entry) }
        },
      }
    },
    dispose({ drain = false, preservePinned = false } = {}) {
      if (!drain) epoch++
      if (!preservePinned) namespace = randomUUID()
      for (const entry of sessions.values()) {
        if (preservePinned && entry.pinned) continue
        sessions.delete(entry.key)
        if (--entry.circuit.sessions === 0) groups.delete(entry.group)
        observe(entry); entry.retired = true
        if (!drain || !entry.active) sdk.close(entry.key)
        if (entry.active) retired.add(entry)
        else clear(entry)
      }
      if (!preservePinned) groups.clear()
    },
  }
}
