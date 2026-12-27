// One quota controller per mounted composer/session. Every reading belongs to the
// inference account the host resolved for that conversation; late answers from a
// previous session or pin are dropped by the usage controller's generation guard.
import { createUsageController } from './usage-controller.js'
import { recoveryCall } from './client-recovery.js'
import { QUICK_QUOTA_REFRESH_EVENT, QUOTA_PREFERENCE_EVENT, INFERENCE_ACCOUNT_CHANGED_EVENT, USAGE_LOADED_EVENT } from './rpc-contract.js'

/** Attach the account id that actually answered, so alerts, mute keys and caches never borrow another account. */
export function sessionQuotaUsage(value) {
  const usage = value?.usage
  if (usage === undefined || usage === null) return undefined
  const accountId = typeof value?.accountId === 'string' && value.accountId.length > 0 ? value.accountId : undefined
  return accountId === undefined ? usage : { ...usage, alertScope: accountId }
}

export function createSessionQuotaController(rpc, sessionId, options = {}) {
  const call = options.call ?? recoveryCall
  const windowTarget = options.window ?? (typeof window === 'undefined' ? undefined : window)
  const documentTarget = options.document ?? (typeof document === 'undefined' ? undefined : document)
  const visible = options.visible ?? (() => documentTarget?.visibilityState !== 'hidden')
  return createUsageController({
    request: async force => sessionQuotaUsage(await call(rpc, 'usage/session', { sessionId, force })),
    visible,
    listen: ({ invalidate, wake }) => {
      if (!windowTarget?.addEventListener) return undefined
      const accountChanged = () => invalidate()
      const preferenceChanged = () => invalidate({ preserveUsage: true })
      const pinChanged = event => { if (event?.detail?.sessionId === sessionId) invalidate() }
      const usageLoaded = () => wake()
      windowTarget.addEventListener(QUICK_QUOTA_REFRESH_EVENT, accountChanged)
      windowTarget.addEventListener(QUOTA_PREFERENCE_EVENT, preferenceChanged)
      windowTarget.addEventListener(INFERENCE_ACCOUNT_CHANGED_EVENT, pinChanged)
      windowTarget.addEventListener(USAGE_LOADED_EVENT, usageLoaded)
      documentTarget?.addEventListener?.('visibilitychange', wake)
      return () => {
        windowTarget.removeEventListener(QUICK_QUOTA_REFRESH_EVENT, accountChanged)
        windowTarget.removeEventListener(QUOTA_PREFERENCE_EVENT, preferenceChanged)
        windowTarget.removeEventListener(INFERENCE_ACCOUNT_CHANGED_EVENT, pinChanged)
        windowTarget.removeEventListener(USAGE_LOADED_EVENT, usageLoaded)
        documentTarget?.removeEventListener?.('visibilitychange', wake)
      }
    },
  })
}
