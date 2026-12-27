import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { selectModelQuotaWindows } from './sidebar-quota.js'
import { recoveryCall } from './client-recovery.js'
import { QUICK_QUOTA_REFRESH_EVENT } from './client-shared.js'
import { createUsageController } from './usage-controller.js'
import { createSessionQuotaController } from './session-quota.js'
import { SIGN_IN_RENEW } from './http-failure.js'

const controllers = new WeakMap()
export function quotaUsageController(rpc) {
  if (!controllers.has(rpc)) controllers.set(rpc, createUsageController({
    request: async force => {
      const account = await recoveryCall(rpc, 'status')
      if (account?.authenticated !== true) return undefined
      const usage = await recoveryCall(rpc, 'usage', { force })
      const id = account.accounts?.find(item => item.active)?.id
      return id && usage ? { ...usage, alertScope: id } : usage
    },
    visible: () => document.visibilityState !== 'hidden',
    onSettled: ({ force, error }) => {
      if (force || error === SIGN_IN_RENEW) window.dispatchEvent(new Event('codex-subscription:usage-loaded'))
    },
    listen: ({ invalidate, wake }) => {
      window.addEventListener(QUICK_QUOTA_REFRESH_EVENT, invalidate)
      document.addEventListener('visibilitychange', wake)
      return () => { window.removeEventListener(QUICK_QUOTA_REFRESH_EVENT, invalidate); document.removeEventListener('visibilitychange', wake) }
    },
  }))
  return controllers.get(rpc)
}

export function useQuotaUsage(rpc, enabled) {
  const controller = quotaUsageController(rpc)
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  useEffect(() => enabled ? controller.retain() : undefined, [controller, enabled])
  return { ...snapshot, refresh: controller.refresh }
}

const EMPTY_QUOTA = Object.freeze({ usage: undefined, busy: false, error: undefined, now: 0 })
const subscribeNothing = () => () => {}
const snapshotNothing = () => EMPTY_QUOTA

// The composer quota follows the conversation's inference account. Each mounted
// session owns a controller keyed by its sessionId, so switching sessions swaps
// to a fresh empty snapshot immediately instead of inheriting the previous one.
export function useSessionQuota(rpc, enabled, sessionId) {
  const controller = useMemo(() => enabled && rpc && typeof sessionId === 'string' && sessionId.length > 0
    ? createSessionQuotaController(rpc, sessionId) : undefined, [rpc, enabled, sessionId])
  const snapshot = useSyncExternalStore(controller ? controller.subscribe : subscribeNothing, controller ? controller.getSnapshot : snapshotNothing)
  useEffect(() => controller ? controller.retain() : undefined, [controller])
  return snapshot
}

export function useQuickQuota(rpc, enabled, sessionId, model) {
  const snapshot = useSessionQuota(rpc, enabled, sessionId)
  const error = enabled ? snapshot.error : undefined
  const quotas = enabled && error === undefined && snapshot.usage !== undefined
    ? selectModelQuotaWindows(snapshot.usage, model).map(window => ({ ...window, alertScope: snapshot.usage.alertScope, fetchedAt: snapshot.usage.fetchedAt, now: snapshot.now }))
    : undefined
  return { quotas, error }
}
