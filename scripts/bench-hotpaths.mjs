#!/usr/bin/env node
// Reproducible micro-benchmark for real plugin hot paths.
import { performance } from 'node:perf_hooks'
import { sanitizeLogText } from '../src/diagnostic-log-format.js'
import { compareVersions, declaresDshCompatibility } from '../src/dsh-compatibility.js'
import { fuzzyScore } from '../src/remote-control-files.js'
import { formatQuotaRunout } from '../src/quota-forecast-view.js'
import { firstWeekday } from '../src/usage-heatmap.js'
import { normalInv } from '../src/quota-exhaustion.js'

function bench(name, iterations, fn) {
  // Warmup
  for (let i = 0; i < Math.min(200, iterations); i++) fn(i)
  const start = performance.now()
  for (let i = 0; i < iterations; i++) fn(i)
  const elapsedMs = performance.now() - start
  const opsPerSec = Math.round((iterations / elapsedMs) * 1000)
  return { name, iterations, elapsedMs: Number(elapsedMs.toFixed(2)), opsPerSec }
}

const cleanLogs = [
  'model stream completed normally in 412ms',
  'remote control heartbeat acknowledged',
  'session preference cache hit',
  'websocket connection reused for session',
]
const sensitiveLogs = [
  'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123456',
  'proxy http://alice:secret@127.0.0.1:7890/?token=abc failed at /Users/alice/.dsh/config.json',
]
const paths = Array.from({ length: 500 }, (_, i) => `src/components/feature-${i % 20}/module-item-${i}.jsx`)
const versions = ['0.1.7-rc.2', '0.2.0-rc.1', '0.2.2-rc.1', '0.2.2-rc.5', '0.2.3-alpha.2', '0.2.3-alpha.3', '0.2.3-rc.1', '0.2.3']
const manifest = { engines: { dsh: '0.1.7-rc.2 || >=0.2.2-rc.1 <0.2.3-0 || 0.2.3-alpha.2 || 0.2.3-alpha.3 || >=0.2.3-rc.1 <0.2.4-0' } }
const t = key => ({
  quotaWhenToday: 'today {part}', quotaWhenTonight: 'tonight', quotaWhenEarlyToday: 'early today',
  quotaWhenEarly: '{day} early', quotaWhenRangeEnd: '{day} {part}', quotaWhenEarlyMorningRange: '{from}-{to}',
  dayPartNight: 'night', dayPartMorning: 'morning', dayPartAfternoon: 'afternoon', dayPartEvening: 'evening',
  quotaForecastWindow: 'Runs out around {when}',
}[key] ?? key)

const results = [
  bench('sanitizeLogText (clean lines)', 50_000, i => sanitizeLogText(cleanLogs[i & 3])),
  bench('sanitizeLogText (sensitive lines)', 20_000, i => sanitizeLogText(sensitiveLogs[i & 1])),
  bench('compareVersions', 100_000, i => compareVersions(versions[i & 7], versions[(i + 3) & 7])),
  bench('declaresDshCompatibility', 50_000, i => declaresDshCompatibility(manifest, versions[i & 7])),
  bench('fuzzyScore (500 paths x miss/hit)', 100_000, i => fuzzyScore('f12m4', paths[i % paths.length])),
  bench('formatQuotaRunout (Intl DateTimeFormat)', 2_000, i => formatQuotaRunout(
    { kind: 'time', earliest: 1_796_500_000_000 + (i % 7) * 86_400_000, latest: 1_796_510_000_000 + (i % 7) * 86_400_000 },
    { now: 1_796_400_000_000, locale: i % 2 === 0 ? 'zh-CN' : 'en-US', timeZone: 'Asia/Tokyo', t },
  )),
  bench('firstWeekday (Intl Locale)', 10_000, i => firstWeekday(i % 2 === 0 ? 'zh-CN' : 'en-US')),
  bench('normalInv (Monte Carlo quantiles)', 200_000, i => normalInv(((i % 999) + 1) / 1000)),
]

console.log(JSON.stringify(results, null, 2))
