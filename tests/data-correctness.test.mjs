import assert from 'node:assert/strict'
import test from 'node:test'

import { creditExpiry, creditExpiryDateText } from '../src/credit-expiry.js'
import { formatDateTime } from '../src/date-time.js'
import { nextMinuteChange, quotaCountdown } from '../src/client-date-time.js'
import ruStrings from '../src/locales/ru.js'
import { creditAmount, formatQuotaForecast, windowLabel } from '../src/client-shared.js'
import { estimateQuotaForecast, observeQuotaForecast } from '../src/quota-forecast.js'
import { forecastRunway, roundRunwaySeconds } from '../src/quota-pace.js'
import { formatDuration, heatmapCells } from '../src/usage-heatmap.js'
import { zh as zhStrings, en as enStrings } from '../src/client-locales.js'
const zh = key => zhStrings[key]
const en = key => enStrings[key]

const HOUR = 3_600_000
const win = (remainingPercent, windowSeconds, resetsAt) => ({ remainingPercent, windowSeconds, resetsAt })

function observed(windowSeconds, resetsAt, points, start = 1_900_000_000_000) {
  let state
  for (const [hours, remaining] of points) state = observeQuotaForecast(state, [win(remaining, windowSeconds, resetsAt)], start + hours * HOUR).state
  return { state, start }
}

test('the same snapshot gives the same forecast however long after it is read', () => {
  const { state, start } = observed(604_800, 2_000_000_000, [[0, 80], [0.5, 78], [1, 76]])
  const at = start + HOUR
  const first = estimateQuotaForecast(state, win(76, 604_800, 2_000_000_000), at + 60_000)
  const second = estimateQuotaForecast(state, win(76, 604_800, 2_000_000_000), at + 6 * 60_000)
  assert.equal(first.status, 'ready')
  assert.equal(second.pacePerHour, first.pacePerHour)
  assert.equal(second.runwaySeconds, first.runwaySeconds)
})

test('every place rounds the runway the same way', () => {
  assert.equal(roundRunwaySeconds(20.4 * 3600), 20 * 3600)
  assert.equal(roundRunwaySeconds(21.6 * 3600), 22 * 3600)
  assert.equal(roundRunwaySeconds(100 * 3600), 102 * 3600)
  assert.equal(roundRunwaySeconds(1000), 900)
  const raw = { status: 'ready', provisional: true, runwaySeconds: 20.4 * 3600 }
  assert.deepEqual(forecastRunway(raw), { kind: 'point', seconds: 20 * 3600 })
  const options = { fetchedAt: 1_900_000_000_000, now: 1_900_000_000_000 }
  assert.match(formatQuotaForecast(raw, zh, options), /预计.+用完/)
  assert.match(formatQuotaForecast({ status: 'ready', runwaySeconds: 20.4 * 3600 }, zh, options), /预计.*用完/u)
})

test('a provisional estimate that outlasts the reset remains rough rather than claiming enough until reset', () => {
  const start = 1_900_000_000_000
  const resetsAt = start / 1000 + 3 * 3600 + 3600
  // 2% in 1 h at 80% left would last 40 h, far beyond the 3 h to reset.
  const { state } = observed(18_000, resetsAt, [[0, 82], [0.5, 81], [1, 80]], start)
  const forecast = estimateQuotaForecast(state, win(80, 18_000, resetsAt), start + HOUR)
  assert.equal(forecast.status, 'ready')
  assert.equal(forecast.provisional, true)
  assert.equal(forecast.survivesReset, 'unknown')
  assert.equal(forecastRunway(forecast).kind, 'point')
})

test('heatmap keeps the newest report day on the grid and honours the first weekday', () => {
  const now = new Date(2026, 9, 18, 20, 0)
  const days = [{ date: '2026-10-19', tokens: 5 }, { date: '2026-10-18', tokens: 7 }]
  const cells = heatmapCells(days, { now, firstDay: 1 })
  assert.equal(cells.at(-1).date, '2026-10-19')
  assert.equal(cells.at(-1).tokens, 5)
  assert.equal(cells.at(-1).row, 0, '2026-10-19 is a Monday and starts a Monday-first column')
  assert.equal(heatmapCells(days, { now, firstDay: 0 }).at(-1).row, 1)
  assert.equal(heatmapCells([{ date: '2026-10-18', tokens: 7 }], { now }).at(-1).date, '2026-10-18')
})

test('durations use the interface language units', () => {
  assert.equal(formatDuration(115_668, zh), '32.1 小时')
  assert.equal(formatDuration(115_668, en), '32.1 h')
  assert.equal(formatDuration(90, zh), '2 分钟')
})

test('one date preference preserves the precision of reset times, tooltips, events and reports', () => {
  const at = new Date(2027, 0, 3, 1, 44, 5)
  for (const locale of ['ru', 'en-US', 'de', 'fr', 'es', 'pt', 'zh', 'ja']) {
    const expected = at.toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    assert.equal(formatDateTime(at, 'auto', 'short', locale), expected.replace(/[\u202f\u00a0]/gu, ' '))
    assert.equal(formatDateTime(at, 'auto', 'full', locale), at.toLocaleString(locale).replace(/[\u202f\u00a0]/gu, ' '))
    assert.equal(formatDateTime(at, 'auto', 'time', locale), at.toLocaleTimeString(locale).replace(/[\u202f\u00a0]/gu, ' '))
  }
  assert.equal(formatDateTime(at, 'eu'), '03.01, 01:44')
  assert.equal(formatDateTime(at, 'us'), '01/03, 01:44 AM')
  assert.equal(formatDateTime(at, 'iso'), '2027-01-03 01:44')
  assert.equal(formatDateTime(at, 'eu', 'full'), '03.01.2027, 01:44:05')
  assert.equal(formatDateTime(at, 'us', 'full'), '01/03/2027, 01:44:05 AM')
  assert.equal(formatDateTime(at, 'iso', 'time'), '01:44:05')
  assert.equal(formatDateTime(at, 'shortMonth', 'clock'), '01:44')
  assert.equal(formatDateTime(at, 'eu', 'day'), '03.01')
  const late = new Date(2026, 11, 29, 23, 13, 7)
  assert.equal(formatDateTime(late, 'shortMonth', 'short', 'ru'), '29 дек 23:13')
  assert.equal(formatDateTime(late, 'shortMonth', 'short', 'en'), '29 Dec 23:13')
  assert.equal(formatDateTime(late, 'shortMonth', 'full', 'ru'), '29 дек 2026 23:13:07')
  assert.equal(formatDateTime(late, 'us', 'time'), '11:13:07 PM')
  const noon = Date.UTC(2026, 11, 31, 12)
  assert.equal(formatDateTime(noon, 'us', 'clock', 'ru', 'UTC'), '12:00 PM')
  assert.equal(formatDateTime(noon + 12 * HOUR, 'us', 'clock', 'ru', 'UTC'), '12:00 AM')
  assert.equal(formatDateTime(null, 'iso'), '')
  assert.equal(formatDateTime(false, 'iso'), '')
  assert.equal(formatDateTime('2027-02-29', 'iso', 'date'), '')
  assert.equal(formatDateTime(NaN, 'auto'), '')
})

test('switching the system time zone changes the local year but not heatmap or estimated expiry days', () => {
  const original = process.env.TZ, at = Date.UTC(2026, 11, 31, 22, 44)
  try {
    process.env.TZ = 'UTC'
    assert.equal(formatDateTime(at, 'iso'), '2026-12-31 22:44')
    process.env.TZ = 'Europe/Moscow'
    assert.equal(formatDateTime(at, 'iso'), '2027-01-01 01:44')
    assert.equal(formatDateTime(at, 'shortMonth', 'short', 'ru'), '1 янв 01:44')
    assert.equal(formatDateTime(at, 'iso', 'short', 'en', 'Pacific/Kiritimati'), '2027-01-01 12:44')
    assert.equal(formatDateTime('2027-01-01', 'eu', 'date', 'en', 'America/Los_Angeles'), '01.01.2027')
    assert.equal(creditExpiryDateText(at, 'estimate', 'ru', 'iso'), '2026-12-31')
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
})

test('countdowns round up, omit zero units, and stop at each reset without moving the reading', () => {
  const now = Date.UTC(2026, 11, 31, 23, 59, 43), ru = key => ruStrings[key]
  const soon = now / 1000 + 1, later = now / 1000 + 162 * 60
  assert.equal(quotaCountdown(later, now, ru), 'через 2ч 42мин')
  assert.equal(quotaCountdown(later, now + 42 * 60_000, en), 'in 2h')
  assert.equal(quotaCountdown(now / 1000 + 8834 * 60, now, ru), 'через 6д 3ч 14мин')
  assert.equal(quotaCountdown(soon, now + 999, ru), 'через 1мин')
  for (const reset of [soon, undefined, null, NaN, -1, Number.MAX_SAFE_INTEGER]) assert.equal(quotaCountdown(reset, now + 1000, en), '')
  assert.equal(nextMinuteChange(now), now + 17_000)
  assert.equal(nextMinuteChange(now, [later, soon]), now + 1000)
  assert.equal(nextMinuteChange(now + 1000, [later, soon]), now + 60_000)
  assert.equal(nextMinuteChange(now + 4 * HOUR, [soon, later]), Infinity)
})

test('a Pro balance far above the grant gets no expiry estimate', () => {
  const now = Date.UTC(2026, 9, 2, 12)
  assert.equal(creditExpiry({ planType: 'pro', balance: '70000' }, now), undefined)
  assert.equal(creditExpiry({ planType: 'pro', balance: '63561.07' }, now).source, 'estimate')
})

test('the estimated expiry date is a UTC calendar day in every time zone', () => {
  const expiresAt = Date.UTC(2026, 11, 31, 12)
  const original = process.env.TZ
  try {
    for (const zone of ['Pacific/Kiritimati', 'Asia/Shanghai', 'America/Los_Angeles']) {
      process.env.TZ = zone
      assert.match(creditExpiryDateText(expiresAt, 'estimate', 'en-US'), /^12\/31\/2026$/u, zone)
    }
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
})

test('spend-limit amounts are shortened like the balance', () => {
  assert.equal(creditAmount('1234.56789012'), (1234.57).toLocaleString(undefined, { maximumFractionDigits: 2 }))
  assert.equal(creditAmount('5000'), (5000).toLocaleString(undefined, { maximumFractionDigits: 2 }))
})

test('windows of two days or more are labelled in days with one decimal', () => {
  const t = key => ({ windowDays: '{value} days', windowHours: '{value} hours' })[key]
  assert.equal(windowLabel(108 * 3600, t), '4.5 days')
  assert.equal(windowLabel(3 * 86_400, t), '3 days')
  assert.equal(windowLabel(36 * 3600, t), '36 hours')
})
