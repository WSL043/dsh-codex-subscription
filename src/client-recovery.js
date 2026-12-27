import { CHANNEL, unwrap } from './rpc-contract.js'
import { classifyAccountStatusError } from './account-status-controller.js'
import { PACKAGE_VERSION } from './version.js'

// Usage reads have a 15-second host network deadline, plus credential refresh
// and RPC overhead. Do not cancel a valid slow response at the generic 10s limit.
// Account selection can wait 30s for DSH's credential writer lock before it reports a timeout.
export async function recoveryCall(rpc, endpoint, payload = {}, timeoutMs = endpoint === 'account/select' ? 35_000
  : endpoint === 'usage/probe' ? 75_000
  : endpoint === 'usage' || endpoint.startsWith('usage/') ? 30_000 : 10_000, externalSignal) {
  let timer
  const controller = new AbortController()
  try {
    return await Promise.race([
      Promise.resolve().then(() => rpc.call(CHANNEL, endpoint, payload, externalSignal ? AbortSignal.any([externalSignal, controller.signal]) : controller.signal)).then(unwrap),
      new Promise((_, reject) => { timer = setTimeout(() => { const error = Object.assign(new Error('Request timed out'), { code: 'timeout' }); reject(error); controller.abort(error) }, timeoutMs) }),
    ])
  } finally { clearTimeout(timer) }
}

// Deliberately exclude server messages, page URLs, credentials and account identity.
export function clientDiagnostic(error, now = Date.now()) {
  return { source: 'client-fallback', pluginVersion: PACKAGE_VERSION, generatedAt: new Date(now).toISOString(), serverDiagnostics: 'unavailable', error: classifyAccountStatusError(error) }
}
