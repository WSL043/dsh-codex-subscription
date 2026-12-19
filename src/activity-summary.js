// Fixed vocabulary only. Process-local counts, never URLs, prompts, account or file IDs.
const allowed = new Set([
  'imageLow','imageHigh','imageOriginal','imageAuto','imageFallback',
  'audioAttached','audioSize','audioFormat','audioCount',
  'searchSources','searchCodex','searchHost','searchFallback','searchFiltered','searchEmpty',
  'fetchSuccess','fetchFailed','fetchDurationMs','fetchFallback',
  'predictions','predictionAccepted','predictionSkipped','predictionMs',
  'ultra','ultraWithoutTools','persistent','persistentInput','persistentTimer','persistentWake','persistentCancel','persistentExit','accountSwitch','quotaWait','quotaResume','quotaCancel','accountWake',
  'imageGenerated','imageReferences','imageFailure','sketchBatches','sketchOperations',
])
const counters = Object.create(null)
export function countActivity(name, increment = 1) {
  if (!allowed.has(name) || !Number.isSafeInteger(increment) || increment <= 0) return
  counters[name] = Math.min(Number.MAX_SAFE_INTEGER, (counters[name] ?? 0) + increment)
}
export function activitySummary(source = counters) {
  return Object.fromEntries(Object.entries(source ?? {}).filter(([key,n]) => allowed.has(key) && Number.isSafeInteger(n) && n > 0))
}

// No session, account, model, URL or tool arguments are persisted.
const recent = []
const known = new Set(['quotaWait','quotaResume','quotaCancel','accountSwitch','accountWake','persistentInput','persistentTimer','persistentWake','persistentCancel','persistentExit','fetchSuccess','fetchFailed','fetchStopped','fetchCancelled','searchEmpty','searchUnavailable','searchDone','searchFallback'])
export function safeTimeline(entries = recent) {
  if (!Array.isArray(entries)) return []
  return entries.slice(-20).filter(e => known.has(e?.event) && Number.isSafeInteger(e.time) && e.time>0 && e.time<=8640000000000000)
    .map(({time,event,ms,source,total})=>({time,event,
      ...(Number.isSafeInteger(total) && total>=0 && total<=10000 ? {total}:{}),
      ...(Number.isSafeInteger(ms) && ms>=0 ? {ms}:{}),
      ...(['http','deepseek-fetch-api','codex-subscription-fetch','other','Codex','DSH'].includes(source) ? {source}:{}),
    }))
}
export function recordActivity(event,ms,source,total) {
  if (!known.has(event)) return
  countActivity(event)
  recent.push({event,time:Date.now(),ms,source,total})
  if (recent.length > 20) recent.shift()
}
