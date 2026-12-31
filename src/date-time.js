const day = { month: 'numeric', day: 'numeric' }
const clock = { hour: '2-digit', minute: '2-digit' }
const time = { hour: 'numeric', minute: 'numeric', second: 'numeric' }
const date = { year: 'numeric', ...day }
const styles = {
  short: { ...day, ...clock }, full: { ...date, ...time },
  day, longDay: { ...day, month: 'long' }, date, clock, time,
  parts: { ...date, ...time, hourCycle: 'h23' },
  named: { day: 'numeric', month: 'short' }, month: { month: 'short' },
}

// Reuse explicit zones across the daily grid. A formatter with an implicit
// zone would otherwise keep the old local time after a system zone change.
const formatters = new Map()
function formatter(style, locale, timeZone) {
  if (timeZone === undefined) return new Intl.DateTimeFormat(locale, styles[style])
  const key = `${style}|${locale}|${timeZone}`
  if (!formatters.has(key)) {
    if (formatters.size >= 64) formatters.delete(formatters.keys().next().value)
    formatters.set(key, new Intl.DateTimeFormat(locale, { ...styles[style], timeZone }))
  }
  return formatters.get(key)
}

const pad = number => String(number).padStart(2, '0')

/** Display only. Calendar keys are days, not instants at local midnight. */
export function formatDateTime(value, format, style = 'short', locale, timeZone) {
  if (typeof value !== 'number' && typeof value !== 'string' && !(value instanceof Date)) return ''
  if (value === '') return ''
  const instant = new Date(value)
  if (!Number.isFinite(instant.getTime())) return ''
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    if (instant.toISOString().slice(0, 10) !== value) return ''
    timeZone = 'UTC'
  }
  if (!format || format === 'auto') return formatter(style, locale, timeZone).format(instant).replace(/[\u202f\u00a0]/gu, ' ')

  const parts = formatter('parts', 'en-GB', timeZone).formatToParts(instant)
  const part = name => parts.find(item => item.type === name).value
  const hour = Number(part('hour'))
  const seconds = style === 'time' || style === 'full' ? `:${pad(part('second'))}` : ''
  const suffix = format === 'us' ? (hour >= 12 ? ' PM' : ' AM') : ''
  const at = `${pad(format === 'us' ? hour % 12 || 12 : hour)}:${pad(part('minute'))}${seconds}${suffix}`
  if (style === 'clock' || style === 'time') return at

  const year = part('year'), month = pad(part('month')), day = pad(part('day'))
  const withYear = style === 'date' || style === 'full'
  let label
  if (format === 'iso') label = `${year}-${month}-${day}`
  else if (format === 'us') label = `${month}/${day}${withYear ? '/' + year : ''}`
  else if (format === 'shortMonth') {
    // Include the day for grammatical case, but keep the month unit in CJK.
    const name = formatter('named', locale, timeZone).formatToParts(instant).find(item => item.type === 'month').value
    const short = /^\d+$/u.test(name) ? formatter('month', locale, timeZone).format(instant) : name.replace(/\.$/u, '')
    label = `${Number(day)} ${short}${withYear ? ' ' + year : ''}`
  } else label = `${day}.${month}${withYear ? '.' + year : ''}`
  if (style !== 'short' && style !== 'full') return label
  return `${label}${format === 'us' || format === 'eu' ? ', ' : ' '}${at}`
}
