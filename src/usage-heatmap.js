const pad = value => String(value).padStart(2, '0')
export const dayKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const FIRST_WEEKDAY_CACHE = new Map()

/** Monday-first for locales that start the week there; Intl knows, with Sunday as the fallback. */
export function firstWeekday(locale) {
  const key = locale ?? 'en-US'
  const cached = FIRST_WEEKDAY_CACHE.get(key)
  if (cached !== undefined) return cached
  let result = 0
  try {
    const info = new Intl.Locale(key)
    const day = (info.getWeekInfo?.() ?? info.weekInfo)?.firstDay
    result = Number.isInteger(day) ? day % 7 : 0
  } catch { result = 0 }
  if (FIRST_WEEKDAY_CACHE.size >= 64) FIRST_WEEKDAY_CACHE.delete(FIRST_WEEKDAY_CACHE.keys().next().value)
  FIRST_WEEKDAY_CACHE.set(key, result)
  return result
}

/**
 * Grid cells for the last `weeks` weeks. The report's day keys carry no time zone, so the grid never ends before the newest
 * day the report has: late in the evening or early morning the report can be a day ahead of the local calendar, and that
 * day would otherwise fall off the grid.
 */
export function heatmapCells(days, { now = new Date(), weeks = 26, firstDay = 0 } = {}) {
  const byDate = new Map()
  for (const day of days) {
    if (typeof day?.date !== 'string' || !Number.isFinite(day?.tokens) || day.tokens < 0) continue
    byDate.set(day.date, (byDate.get(day.date) ?? 0) + day.tokens)
  }
  const end = new Date(now); end.setHours(0, 0, 0, 0)
  for (const day of days) {
    const [year, month, date] = day.date.split('-').map(Number)
    const parsed = new Date(year, month - 1, date)
    if (parsed > end && parsed - end <= 2 * 86_400_000) end.setTime(parsed.getTime())
  }
  const start = new Date(end)
  start.setDate(start.getDate() - ((weeks - 1) * 7 + ((end.getDay() - firstDay + 7) % 7)))
  const cells = []
  for (let index = 0; index < weeks * 7; index += 1) {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    if (date > end) break
    cells.push({ date: dayKey(date), tokens: byDate.get(dayKey(date)) ?? 0, column: Math.floor(index / 7), row: index % 7 })
  }
  return cells
}

/** "32.1 小时" / "5 分钟": the unit words come from the interface language. */
export function formatDuration(seconds, t, locale) {
  return seconds >= 3600
    ? t('overviewHours').replace('{value}', (Math.round(seconds / 360) / 10).toLocaleString(locale))
    : t('overviewMinutes').replace('{value}', Math.max(1, Math.round(seconds / 60)).toLocaleString(locale))
}
