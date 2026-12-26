import { RPC_ENDPOINTS } from './rpc-contract.js'

const knownCodes = new Set(['unavailable', 'invalid-input', 'not-found', 'internal', 'operation-error', 'timeout', 'credential-lock-timeout'])
const packageName = /^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]{0,99}$/u
const slotName = /^[a-z0-9][a-z0-9_.-]{0,99}$/u

function slotConflictId({ slot, key, id, priority = 0 }) {
  return `${slot}:${key ?? id ?? ''}:${priority}`
}

export function createClientIncidentDiagnostics(now = Date.now) {
  const failures = new Map()
  const pending = new Set()
  const slotConflicts = new Map()
  let activeCount = 0
  return {
    recordSlotConflict({ slot, key, id, priority = 0, registrant } = {}) {
      if (typeof slot !== 'string' || !slotName.test(slot)) return
      const entry = {
        slot,
        ...(typeof key === 'string' && slotName.test(key) ? { key } : {}),
        ...(typeof id === 'string' && slotName.test(id) ? { id } : {}),
        priority: Number.isSafeInteger(priority) ? priority : 0,
        registrant: typeof registrant === 'string' && packageName.test(registrant) ? registrant : 'unknown',
        at: now(),
      }
      if (slotConflicts.size < 16 || slotConflicts.has(slotConflictId(entry))) slotConflicts.set(slotConflictId(entry), entry)
    },
    clearSlotConflict(target = {}) {
      slotConflicts.delete(slotConflictId(target))
    },
    async observeRpc(endpoint, run, signal) {
      if (!RPC_ENDPOINTS.includes(endpoint) || endpoint === 'diagnostics') return run()
      const start = now()
      const entry = { endpoint, start }
      activeCount++
      if (pending.size < 32) pending.add(entry)
      let active = true
      const finish = () => {
        if (active) { active = false; activeCount--; pending.delete(entry) }
      }
      const fail = (kind, code) => failures.set(endpoint, {
        endpoint, kind, at: now(), durationMs: Math.max(0, now() - start),
        ...(knownCodes.has(code) ? { code } : {}),
      })
      const aborted = () => {
        finish()
        if (signal.reason?.code === 'timeout' || signal.reason?.name === 'TimeoutError') fail('timeout')
      }
      if (signal?.aborted) aborted()
      else signal?.addEventListener('abort', aborted, { once: true })
      try {
        const result = await run()
        if (!signal?.aborted) {
          if (result?.ok !== true) fail(result?.ok === false ? 'rpc-rejected' : 'invalid-response', result?.error?.code)
          else {
            const last = failures.get(endpoint)
            if (last && last.nextSuccessAt === undefined) last.nextSuccessAt = now()
          }
        }
        return result
      } catch (error) {
        if (!signal?.aborted) fail('transport-threw', error?.code)
        throw error
      } finally {
        signal?.removeEventListener('abort', aborted)
        finish()
      }
    },
    snapshot() {
      const at = now()
      const active = Array.from(pending).slice(0, 32)
      return {
        ...(failures.size ? { rpcFailures: Array.from(failures.values(), value => ({ ...value })) } : {}),
        ...(active.length ? { inFlight: active.map(({ endpoint, start }) => ({ endpoint, ageMs: Math.max(0, at - start) })) } : {}),
        ...(slotConflicts.size ? { slotConflicts: Array.from(slotConflicts.values(), value => ({ ...value })) } : {}),
        ...(activeCount > active.length ? { truncated: true } : {}),
      }
    },
  }
}
