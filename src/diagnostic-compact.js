import { safeReviewRoute } from './review-route.js'
import { activitySummary, safeTimeline } from './activity-summary.js'
const preferences = {
  accountFailover: [true, false],
  connectionMode: ['sse', 'websocket'], compactionMode: ['dsh', 'cloud'],
  composerModelPicker: ['auto', 'dsh', 'legacy'], contextMode: ['standard', 'extended', 'custom'],
  searchProvider: ['auto', 'dsh', 'codex'],
  speedMode: ['standard', 'fast', 'ultrafast'], outputVerbosity: ['default', 'low', 'medium', 'high'],
}

function recentOperations(events, key, attemptAlias = () => undefined, keep = () => false) {
  const latest = new Map(), failures = new Map()
  for (const event of events ?? []) {
    latest.set(key(event), event)
    if (event.status === 'failed') failures.set(key(event), event)
  }
  return [...new Set([...(events ?? []).filter(keep), ...latest.values(), ...failures.values()])].sort((a, b) => a.observedAt - b.observedAt)
    .map(({ observedAt, sequence, attemptId, capability, ...event }) => {
      const attempt = attemptAlias(attemptId)
      return { at: new Date(observedAt).toISOString(), ...event, ...(attempt ? { attempt } : {}) }
    })
}

function counters(value, keys) {
  if (!value || typeof value !== 'object') return undefined
  return Object.fromEntries(keys.filter(key => Number.isSafeInteger(value[key]) && value[key] >= 0).map(key => [key, value[key]]))
}

// The report that can be pasted into a public issue uses only structured observations.
export function compactDiagnostic(report) {
  const activity = activitySummary(report.activity)
  const reviewRouting = safeReviewRoute(report.reviewRouting)
  const review = counters(report.review, ['requests','routed','sessionModel','retries'])
  const streams = Array.isArray(report.streamHealth) ? report.streamHealth.slice(-20) : []
  const timeline = safeTimeline(report.timeline ?? [])
  const failure = streams.slice().reverse().find(e => e?.status === 'failed')
  const latencies = streams.map(e => e?.firstEventMs).filter(n => Number.isSafeInteger(n) && n >= 0).sort((a,b)=>a-b)
  const latency = latencies.length ? { samples:latencies.length, p50:latencies[Math.ceil(latencies.length*.5)-1], p95:latencies[Math.ceil(latencies.length*.95)-1] } : undefined
  const attempts = new Map()
  const network = recentOperations(report.requestHistory?.events, event => event.model ? `${event.area}:${event.model}` : event.area, id => {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/u.test(id)) return undefined
    if (!attempts.has(id)) attempts.set(id, `op${attempts.size + 1}`)
    return attempts.get(id)
  }, event => event.area === 'model')
  const websocket = counters(report.websocket, ['requests', 'connectionsCreated', 'connectionsReused', 'deltaRequests',
    'websocketFailures', 'sseFallbacks', 'recoveryAttempts', 'recoverySuccesses', 'recoveryDeferrals', 'cooldownRequests'])
  const compaction = counters(report.compaction, ['requests', 'checkpointsReceived', 'checkpointsSaved', 'checkpointsReused'])
  const history = counters(report.requestHistory, ['capacity', 'dropped'])
  const failureAttempt = attempts.get(report.streamFailure?.attemptId)
  const configuration = Object.fromEntries(Object.entries(preferences).flatMap(([key, allowed]) =>
    allowed.includes(report.configuration?.[key]) ? [[key, report.configuration[key]]] : []))
  const slots = (report.client?.topology ?? []).flatMap(({ scope, slots: items }) => {
    const observed = items.filter(item => item.declared && item.occupants.length > 0)
    return observed.length ? [{ scope, slots: observed.map(({ name, occupants }) => ({
      name, occupants: occupants.map(({ registrant, active }) => ({ registrant, active })),
    })) }] : []
  })
  const truncated = (report.requestHistory?.dropped ?? 0) > 0 || (report.operations?.dropped ?? 0) > 0 || report.client?.truncated === true
  const unavailable = [...(report.inspection?.checks ?? []), ...(report.client?.checks ?? [])]
    .filter(check => ['inspection-failed', 'inspection-timeout', 'host-inspection-unavailable'].includes(check.reason))
    .map(({ id, reason }) => ({ id, reason }))
  return {
    format: 'support-2',
    ...(Object.keys(activity).length ? {activity} : {}),
    ...(timeline.length ? { timeline } : {}),
    ...(failure ? { interrupted: {
      phase: failure.outputStarted ? 'output' : failure.eventCount ? 'events' : 'waiting',
      ...(Number.isSafeInteger(failure.lastEventAgoMs) && failure.lastEventAgoMs >= 0 ? {idleMs:failure.lastEventAgoMs} : {})
    }} : {}),
    ...(reviewRouting ? {reviewRouting} : {}),
    ...(review && Object.keys(review).length ? {review} : {}),
    ...(latency ? {firstEventMs:latency} : {}),
    plugin: report.version ?? report.pluginVersion,
    dsh: report.runtime?.dsh,
    ...(report.client?.version && report.version && report.client.version !== report.version ? { pluginClient: report.client.version } : {}),
    ...(report.runtime ? { runtime: report.runtime } : {}),
    generatedAt: report.generatedAt,
    ...(report.serverDiagnostics === 'unavailable' ? { serverDiagnostics: 'unavailable', error: report.error } : {}),
    ...(!report.client?.topology?.length ? { clientDiagnostics: 'unavailable' } : {}),
    ...(report.client?.incidents && Object.keys(report.client.incidents).length ? { clientIncidents: report.client.incidents } : {}),
    account: report.account?.status,
    catalog: report.catalog,
    configuration,
    ...(report.login?.phase !== undefined ? { login: report.login } : {}),
    ...(unavailable.length ? { unavailable } : {}),
    ...(truncated ? { historyTruncated: true } : {}),
    ...(slots.length ? { uiSlots: slots } : {}),
    ...(report.requestHistory ? { network } : {}),
    ...(history ? { networkHistory: { scope: 'plugin-process', ...history, retained: report.requestHistory.events?.length ?? 0, exported: network.length } } : {}),
    ...(websocket ? { websocket: { scope: 'plugin-process', ...websocket } } : {}),
    ...(failureAttempt ? { lastModelStreamFailure: { attempt: failureAttempt } } : {}),
    ...(report.operations ? { operations: recentOperations(report.operations.events, event => `${event.source}:${event.action}`) } : {}),
    ...(compaction ? { pluginCompaction: compaction } : {}),
  }
}
