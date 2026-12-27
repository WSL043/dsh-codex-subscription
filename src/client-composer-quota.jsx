import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { useAnchoredPosition, useDismissOnOutsidePointer, usePopover } from './client-primitives.jsx'
import { QUICK_QUOTA_MODE_BAR, QUICK_QUOTA_MODE_FORECAST, QUICK_QUOTA_MODE_OFF } from './settings-contract.js'
import { fill, percent, uiLocale, windowLabel, usePreferenceSnapshot, formatQuotaForecast, usageFailureText } from './client-shared.js'
import { useQuickQuota } from './client-quota.jsx'
import { quotaWarning } from './capability-settings.js'

export function CodexComposerQuota({ preference, rpc, t, directory, openSettings, sessionId, activity }) {
  const preferenceSnapshot = usePreferenceSnapshot(preference)
  const modelState = useSyncExternalStore(listener => directory.subscribe(listener), () => directory.getSnapshot())
  const current = modelState.current
  const quotaEnabled = preferenceSnapshot.status === 'ready' && preferenceSnapshot.quickQuotaMode !== QUICK_QUOTA_MODE_OFF && current?.provider === 'openai-codex'
  const { quotas, error: quotaError } = useQuickQuota(rpc, quotaEnabled, sessionId, current?.model)
  const [open, setOpen] = useState(false)
  const [mutedPeriod, setMutedPeriod] = useState(null)
  // Only the vault's random local alias is used, never a login or credential.
  const scope = quotas?.[0]?.alertScope
  const period = JSON.stringify([scope, current?.model, preferenceSnapshot.quotaAlerts,
    preferenceSnapshot.quotaShortThreshold, preferenceSnapshot.quotaLongThreshold,
    ...(quotas ?? []).map(q => [q.windowSeconds, q.resetsAt]).sort((a,b)=>a[0]-b[0])])
  const key = scope && 'codex-subscription:quiet:' + scope + ':' + current?.model
  useEffect(() => {
    if (!key || typeof window === 'undefined') { setMutedPeriod(null); return }
    const sync = () => {
      try { setMutedPeriod(key ? localStorage.getItem(key) : null) }
      catch { setMutedPeriod(null) }
    }
    sync()
    window.addEventListener('storage', sync)
    window.addEventListener('codex-quota-mute', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('codex-quota-mute', sync)
    }
  }, [key, period])
  const toggleMute = () => {
    const next = mutedPeriod === period ? null : period
    setMutedPeriod(next)
    if (!key) return
    try {
      if (next) localStorage.setItem(key, next)
      else localStorage.removeItem(key)
      window.dispatchEvent(new Event('codex-quota-mute'))
    } catch {}
  }
  const trigger = useRef(null)
  const panel = useRef(null)
  const pinned = useRef(false)
  const dismissTimer = useRef(null)
  const enter = () => { clearTimeout(dismissTimer.current); setOpen(true) }
  const leave = () => { clearTimeout(dismissTimer.current); if (!pinned.current) dismissTimer.current = setTimeout(() => setOpen(false), 150) }
  const dismiss = () => { clearTimeout(dismissTimer.current); pinned.current = false; setOpen(false) }
  useEffect(() => () => clearTimeout(dismissTimer.current), [])
  const id = useId()
  const visible = open && quotaEnabled && !!quotas?.length
  usePopover(panel, visible)
  const position = useAnchoredPosition({ open: visible, anchorRef: trigger, panelRef: panel, side: 'top', gap: 8, margin: 12 })
  useDismissOnOutsidePointer(trigger, visible, dismiss, panel)
  useEffect(() => { dismiss() }, [current?.model, quotaEnabled, sessionId])
  useEffect(() => {
    if (!visible) return
    const escape = event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      dismiss()
      trigger.current?.focus()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [visible])
  if (quotaEnabled && quotaError !== undefined) return quotaUnavailableView(quotaError, t)
  if (!quotaEnabled || !quotas?.length) return null
  const shortQuota = quotas.find(quota => Math.abs(quota.windowSeconds - 18000) < 60)
  const tightest = quotas.reduce((a,b) => a.remainingPercent <= b.remainingPercent ? a : b)
  const compactQuotas = [shortQuota && shortQuota.remainingPercent === tightest.remainingPercent ? shortQuota : tightest]
  const forecastMode = preferenceSnapshot.quickQuotaMode === QUICK_QUOTA_MODE_FORECAST
  const reached = quotaWarning({ fetchedAt: quotas[0]?.fetchedAt, rateLimits: [{ id: 'current', windows: quotas }] }, preferenceSnapshot.quotaAlerts, Date.now(), preferenceSnapshot)
  const warning = reached && mutedPeriod !== period
  const label = quotas.map(quota => `${windowLabel(quota.windowSeconds, t)}: ${fill(t('remaining'), { value: percent(quota.remainingPercent) })}`).join('; ')
  return <>
    <button ref={trigger} type="button" className="codexComposerQuota" data-mode={preferenceSnapshot.quickQuotaMode} data-warning={warning ? true : undefined} aria-label={`${t('quotaDetails')}: ${label}${warning ? `; ${t('quotaThresholdReached')}` : ''}`}
      aria-haspopup="dialog" aria-expanded={visible} aria-controls={visible ? id : undefined}
      onMouseEnter={enter} onMouseLeave={leave}
      onClick={() => { clearTimeout(dismissTimer.current); if (pinned.current) dismiss(); else { pinned.current = true; setOpen(true); requestAnimationFrame(() => panel.current?.focus()) } }}>
      {compactQuotas.map((quota, index) => <span className="codexQuotaCompactWindow" key={`${quota.windowSeconds}-${index}`}>
        <span>{shortWindow(quota.windowSeconds, t)}</span>
        {preferenceSnapshot.quickQuotaMode === QUICK_QUOTA_MODE_BAR ? <progress className="codexComposerQuotaBar" max={100} value={quota.remainingPercent} aria-hidden="true" /> : null}
        {preferenceSnapshot.quickQuotaMode !== QUICK_QUOTA_MODE_BAR ? <span>{`${percent(quota.remainingPercent)}%`}</span> : null}
      </span>)}
    </button>
    {visible ? <section ref={panel} id={id} popover="manual" role="dialog" aria-label={t('quotaDetails')}
      className="codexQuotaPopover" tabIndex={-1} onMouseEnter={enter} onMouseLeave={leave}
      style={{ ...position, visibility: position ? 'visible' : 'hidden' }}>
      {quotas.map((quota, index) => <div className="codexQuotaDetail" key={`${quota.windowSeconds}-${index}`}>
        <div><span>{windowLabel(quota.windowSeconds, t)}</span><strong>{fill(t('remaining'), { value: percent(quota.remainingPercent) })}</strong><span className="codexQuotaReset">{shortReset(quota, t)}</span></div>
        {forecastMode && quota.forecast !== undefined ? <p>{formatQuotaForecast(quota.forecast, t, quota)}</p> : null}
      </div>)}
      {reached && quotas.every(q => Number.isSafeInteger(q.resetsAt)) ? <button type="button" className="codexQuotaSettingsLink" aria-pressed={mutedPeriod === period}
        onClick={toggleMute}>{mutedPeriod === period ? '✓ ' : ''}{t('periodSilent')}</button> : null}
      {activity?.current && <button type="button" className="codexQuotaSettingsLink"
        onClick={() => { dismiss(); activity.current?.() }}>{t('sessionActivity')}</button>}
      {openSettings ? <button type="button" className="codexQuotaSettingsLink" onClick={() => { dismiss(); openSettings() }}>{t('openSubscriptionSettings')}</button> : null}
    </section> : null}
  </>
}

function shortWindow(seconds, t) {
  if (Math.abs(seconds - 604800) < 60) return t('quotaShortWeek')
  if (Math.abs(seconds - 86400) < 60) return t('quotaShortDay')
  return seconds < 86400 ? `${Math.round(seconds / 360) / 10}h` : `${Math.round(seconds / 8640) / 10}d`
}
function quotaUnavailableView(error, t) {
  return <span className="codexComposerQuota" data-unavailable="true" role="status"
    title={usageFailureText(error, t)} aria-label={`${t('quotaDetails')}: ${t('quotaUnavailable')}`}>{t('quotaUnavailable')}</span>
}
function shortReset(quota, t) {
  if (!Number.isSafeInteger(quota.resetsAt)) return t('resetUnknown')
  const value = new Date(quota.resetsAt * 1000).toLocaleString(uiLocale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  return fill(t('quotaPopoverResetAt'), { value })
}
