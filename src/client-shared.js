import { CHANNEL, unwrap, QUICK_QUOTA_REFRESH_EVENT, QUOTA_PREFERENCE_EVENT, INFERENCE_ACCOUNT_CHANGED_EVENT } from './rpc-contract.js'
export { CHANNEL, unwrap, QUICK_QUOTA_REFRESH_EVENT, QUOTA_PREFERENCE_EVENT, INFERENCE_ACCOUNT_CHANGED_EVENT }
import { useCallback, useSyncExternalStore } from 'react'
import { quotaForecastView, formatQuotaRunout } from './quota-forecast-view.js'
import { ACCESS_DENIED, DEVICE_LIMIT, PURCHASE_LIMIT, SIGN_IN_RENEW } from './http-failure.js'
const ACCESS_FAILURE_KEYS = new Map([[ACCESS_DENIED, 'accessDenied'], [DEVICE_LIMIT, 'deviceLimit'], [PURCHASE_LIMIT, 'purchaseLimit'], [SIGN_IN_RENEW, 'resetRenewLogin']])
export const accessFailureText = (message, t) => {
  const key = ACCESS_FAILURE_KEYS.get(message)
  return key === undefined ? message : t(key)
}
export const usageFailureText = (message, t) => t(ACCESS_FAILURE_KEYS.get(message) ?? 'usageRefreshFailed')
export const NS = 'settings.codexSubscription'
export const PROJECT_URL = 'https://github.com/WSL043/dsh-codex-subscription'
export const SUPPORT_ISSUE_URL = `${PROJECT_URL}/issues/new?template=install-problem.yml`
export const accountStatusErrorText = (error, t) => {
  const key = {
    'credential-unavailable': 'accountCredentialUnavailable',
    'credential-malformed': 'accountCredentialMalformed',
    timeout: 'accountStatusTimeout',
    transport: 'accountStatusTransport',
    unknown: 'accountStatusUnknown',
  }[error?.code]
  return t(key ?? 'accountStatusUnknown')
}
export const fill = (text, values) => Object.entries(values).reduce((next, [key, value]) => next.replace(`{${key}}`, String(value)), text)
export const maskEmail = value => {
  if (typeof value !== 'string' || !value.includes('@')) return '••••'
  const [local, domain] = value.split('@', 2)
  if (local.length <= 2) return `${local.slice(0, 1)}••@${domain}`
  return `${local[0]}•••${local.at(-1)}@${domain}`
}
export const hours = seconds => Math.round((seconds / 3600) * 10) / 10
/** The language DSH shows its interface in, so dates and numbers match the text around them rather than the OS. */
export const uiLocale = () => (typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined)
export const percent = value => Number(value).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })
// The API reports credits as a long decimal string; two decimals are enough to read.
export const creditAmount = value => Number.isFinite(Number(value)) && String(value).trim() !== '' ? Number(value).toLocaleString(uiLocale(), { maximumFractionDigits: 2 }) : value
export const isApproximateWindow = (seconds, expected) => seconds >= expected * 0.95 && seconds <= expected * 1.05
export const windowLabel = (seconds, t) => {
  if (isApproximateWindow(seconds, 18_000)) return t('windowFiveHours')
  if (isApproximateWindow(seconds, 86_400)) return t('windowDaily')
  if (isApproximateWindow(seconds, 604_800)) return t('windowWeekly')
  if (isApproximateWindow(seconds, 2_592_000)) return t('windowMonthly')
  if (isApproximateWindow(seconds, 31_536_000)) return t('windowAnnual')
  return seconds >= 86_400 && seconds % 86_400 === 0
    ? fill(t('windowDays'), { value: (seconds / 86_400).toLocaleString(uiLocale()) })
    : seconds >= 172_800
      ? fill(t('windowDays'), { value: (Math.round(seconds / 8640) / 10).toLocaleString(uiLocale()) })
      : fill(t('windowHours'), { value: hours(seconds).toLocaleString(uiLocale()) })
}
export const validDate = value => {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : undefined
}
export const usePreferenceSnapshot = preference => useSyncExternalStore(
  preference.subscribe,
  preference.getSnapshot,
)
export const useSessionPreferenceSnapshot = (preferences, sessionId) => useSyncExternalStore(
  useCallback(listener => preferences.subscribe(sessionId, listener), [preferences, sessionId]),
  () => preferences.getSnapshot(sessionId),
)
export const useAccountStatusSnapshot = accountStatus => useSyncExternalStore(
  accountStatus.subscribe,
  accountStatus.getSnapshot,
)

export const notifyQuickQuota = () => window.dispatchEvent(new Event(QUICK_QUOTA_REFRESH_EVENT))

const formatQuotaForecastView = (view, t, options) => {
  if (view.kind !== 'time') return t(({ resolution: 'forecastResolution', 'changing-pace': 'forecastChanging', stale: 'forecastStale', idle: 'quotaForecastIdle', reset: 'quotaForecastUntilReset', exhausted: 'quotaExhausted' })[view.kind] ?? 'quotaForecastCalibrating')
  const when = formatQuotaRunout(view, { t, locale: options.locale ?? uiLocale(), now: options.now, timeZone: options.timeZone, dateTimeFormat: options.dateTimeFormat })
  return fill(t(view.provisional ? 'quotaForecastRoughAt' : 'quotaForecastAt'), { when })
}

export const formatQuotaForecast = (forecast, t, options = {}) => formatQuotaForecastView(quotaForecastView(forecast, options), t, options)

const NUMBER_FORMAT_CACHE = new Map()
function cachedNumberFormat(key, locale, options) {
  let fmt = NUMBER_FORMAT_CACHE.get(key)
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, options)
    if (NUMBER_FORMAT_CACHE.size >= 64) NUMBER_FORMAT_CACHE.delete(NUMBER_FORMAT_CACHE.keys().next().value)
    NUMBER_FORMAT_CACHE.set(key, fmt)
  }
  return fmt
}

export function formatQuotaForecastLines(forecast, t, options = {}) {
  const view = quotaForecastView(forecast, options)
  const locale = options.locale ?? uiLocale()
  const risk = view.risk
  if (!risk || risk.level === 'hold') {
    if (view.kind === 'idle' && view.spanMs >= 60_000) {
      const minutes = Math.round(view.spanMs / 60_000)
      const hours = minutes >= 120
      const unit = hours ? 'hour' : 'minute'
      const duration = cachedNumberFormat(`unit|${locale}|${unit}`, locale, { style: 'unit', unit, unitDisplay: 'long' })
        .format(hours ? Math.round(minutes / 60) : minutes)
      return [{ role: 'status', text: fill(t('quotaForecastIdleFor'), { duration }) }]
    }
    return [{ role: 'status', text: formatQuotaForecastView(view, t, options) }]
  }
  const percent = cachedNumberFormat(`pct|${locale}`, locale, { style: 'percent', maximumFractionDigits: 0 })
  let text = t('quotaResetOutlookUncertain')
  if (risk.ifRunsOut) {
    const when = formatQuotaRunout({ kind: 'time', ...risk.ifRunsOut }, { ...options, t, locale })
    text = fill(t(risk.level === 'very-likely' ? 'quotaResetOutlookExpectedWhen' : 'quotaResetOutlookIfExhausted'), { when })
  } else if (!risk.uncertain && risk.level === 'low') {
    text = t(risk.extreme ? 'quotaResetOutlookLastsSure' : 'quotaResetOutlookLasts')
  }
  const lines = [{ role: 'outlook', text }]
  if ((risk.level !== 'low' || risk.uncertain) && Number.isFinite(risk.dailyUsed) && Number.isFinite(risk.dailyBudget)) {
    lines.push({ role: 'budget', text: fill(t('quotaResetOutlookBudget'), {
      used: percent.format(risk.dailyUsed / 100), budget: percent.format(risk.dailyBudget / 100),
    }) })
  }
  if (view.kind === 'time') lines.push({ role: 'status', text: formatQuotaForecastView(view, t, options) })
  return lines
}
