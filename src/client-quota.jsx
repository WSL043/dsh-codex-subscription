import { useEffect, useSyncExternalStore } from 'react'
import { selectModelQuotaWindows } from './sidebar-quota.js'
import { recoveryCall } from './client-recovery.js'
import { QUICK_QUOTA_REFRESH_EVENT } from './client-shared.js'
import { createUsageController } from './usage-controller.js'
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

export function useQuickQuota(rpc, enabled, model) {
  const snapshot = useQuotaUsage(rpc, enabled)
  return enabled ? selectModelQuotaWindows(snapshot.usage, model).map(window => ({ ...window, alertScope: snapshot.usage.alertScope, fetchedAt: snapshot.usage.fetchedAt, now: snapshot.now, refreshError: snapshot.error !== undefined })) : undefined
}
