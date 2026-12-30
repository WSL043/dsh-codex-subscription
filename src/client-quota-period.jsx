import { CalendarIcon, ClockIcon } from '@heroicons/react/24/outline'
import { fill, isApproximateWindow, percent, validDate, windowLabel } from './client-shared.js'
import { quotaCountdown, useDateTime, useMinuteClock } from './client-date-time.js'

export function orderedQuotaWindows(windows) {
  const duration = ({ windowSeconds }) => Number.isFinite(windowSeconds) && windowSeconds > 0 ? windowSeconds : Infinity
  return [...windows].sort((a, b) => duration(a) - duration(b))
}

export function quotaPeriodLabel(seconds, t, short = false) {
  if (!Number.isFinite(seconds) || seconds <= 0) return t('quotaDetails')
  if (short && isApproximateWindow(seconds, 18_000)) return t('quotaPeriodFiveHours')
  if (short && isApproximateWindow(seconds, 604_800)) return t('quotaPeriodWeekly')
  return windowLabel(seconds, t)
}

export const quotaPercent = value => Number.isFinite(value) && value >= 0 && value <= 100 ? percent(value) : undefined

export function ResetTime({ resetsAt, t, heading = false, previous = false }) {
  const { format, showQuotaCountdown, active } = useDateTime()
  const date = Number.isSafeInteger(resetsAt) && resetsAt > 0 ? validDate(resetsAt * 1_000) : undefined
  const now = useMinuteClock(active && showQuotaCountdown && !previous && !!date, resetsAt)
  const countdown = showQuotaCountdown && !previous && date ? quotaCountdown(resetsAt, now, t) : ''
  return <span className="codexQuotaReset">
    {heading && <span className="codexQuotaTitle">{t('quotaResetLabel')}</span>}
    {date ? <span className="codexQuotaMoment">
      <time dateTime={date.toISOString()} title={format(date, 'full')}>{heading ? format(date) : fill(t('quotaPopoverResetAt'), { value: format(date) })}</time>
      <CalendarIcon width={14} height={14} aria-hidden="true" />
    </span> : <span>{t(heading ? 'quotaResetMissing' : 'resetUnknown')}</span>}
    {countdown && <span className="codexQuotaMoment" aria-live="off">
      <span>{countdown}</span><ClockIcon width={14} height={14} aria-hidden="true" />
    </span>}
  </span>
}

export function QuotaPeriod({ quota, windowSeconds = quota?.windowSeconds, previous = false, t }) {
  const value = quotaPercent(quota?.remainingPercent)
  return <div className="codexQuotaPeriod">
    <span className="codexQuotaBalance">
      <span className="codexQuotaTitle">{quotaPeriodLabel(windowSeconds, t)}</span>
      {value === undefined ? <span>{t('unavailable')}</span> : <span><span className="codexQuotaPercent">{value}%</span> {t('quotaRemainingLabel')}</span>}
    </span>
    {quota && <ResetTime resetsAt={quota.resetsAt} t={t} heading previous={previous} />}
  </div>
}
