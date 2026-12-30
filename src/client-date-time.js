import { createContext, useContext, useEffect, useState } from 'react'
import { fill, uiLocale } from './client-shared.js'
import { formatDateTime } from './date-time.js'
import { DEFAULT_DATE_TIME_FORMAT, DEFAULT_SHOW_QUOTA_COUNTDOWN } from './settings-contract.js'

export const DateTimeContext = createContext({})

export function useDateTime() {
  const { dateTimeFormat = DEFAULT_DATE_TIME_FORMAT, showQuotaCountdown = DEFAULT_SHOW_QUOTA_COUNTDOWN, active = true } = useContext(DateTimeContext)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return { dateTimeFormat, showQuotaCountdown, active,
    format: (value, style) => formatDateTime(value, dateTimeFormat, style, uiLocale(), timeZone) }
}

const MINUTE = 60_000
const millisecondsLeft = (seconds, now) => Number.isSafeInteger(seconds) && seconds <= 8_640_000_000_000
  ? seconds * 1000 - now : 0

export function quotaCountdown(resetsAt, now, t) {
  const minutes = Math.ceil(millisecondsLeft(resetsAt, now) / MINUTE)
  if (!(minutes > 0)) return ''
  const units = [[Math.floor(minutes / 1440), 'quotaCountdownDay'], [Math.floor(minutes / 60) % 24, 'quotaCountdownHour'], [minutes % 60, 'quotaCountdownMinute']]
  const value = units.filter(([n]) => n).map(([value, key]) => fill(t(key), { value })).join(' ')
  return fill(t('quotaCountdownIn'), { value })
}

// A countdown changes at the reset's second within the minute, not necessarily
// at :00. The format preview instead follows the local wall clock.
export function nextMinuteChange(now, resetsAt) {
  if (resetsAt === undefined) return now + MINUTE - now % MINUTE
  let next = Infinity
  for (const reset of Array.isArray(resetsAt) ? resetsAt : [resetsAt]) {
    const left = millisecondsLeft(reset, now)
    if (left > 0) next = Math.min(next, now + (left % MINUTE || MINUTE))
  }
  return next
}

export function useMinuteClock(active, resetsAt) {
  const [, tick] = useState(0)
  const now = Date.now()
  const next = active ? nextMinuteChange(now, resetsAt) : Infinity
  useEffect(() => {
    if (!Number.isFinite(next)) return
    let timer
    const update = () => tick(value => value + 1)
    const schedule = () => {
      clearTimeout(timer)
      if (document.hidden) return
      const delay = next - Date.now()
      if (delay > 0 && delay <= MINUTE) timer = setTimeout(schedule, delay)
      else update()
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener('focus', update)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
      window.removeEventListener('focus', update)
    }
  }, [next])
  return now
}
