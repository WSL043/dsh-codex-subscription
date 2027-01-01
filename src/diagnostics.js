import { safeReviewRoute } from './review-route.js'
import { activitySummary, safeTimeline } from './activity-summary.js'
import { hostDshVersion } from './subagent-runtime.js'
import { runtimeVersions } from './pi-ai-compat.js'
import { PACKAGE_VERSION } from './version.js'
import { collectChecks } from './diagnostic-checks.js'
import { capabilityCoverage } from './diagnostic-capabilities.js'
import { safeOperations } from './diagnostic-operations.js'
import { diagnosticLog } from './diagnostic-log.js'
import { MODEL_OUTCOMES, safeAttempt } from './model-attempt.js'
import { safeStreamHealth } from './model-stream-health.js'
import { isNetworkDiagnosticArea, NETWORK_FAILURE_LIMIT, NETWORK_HISTORY_LIMIT, safeNetworkTiming } from './diagnostic-events.js'

const statuses = MODEL_OUTCOMES
const stages = new Set(['transport', 'http', 'prepare', 'request', 'payload', 'stream'])
const codes = new Set(['timeout', 'dns', 'tls', 'connection', 'network', 'http-error'])

function safeHistory(raw) {
  if (!raw || !Array.isArray(raw.events)) return undefined
  const maximum = NETWORK_HISTORY_LIMIT + NETWORK_FAILURE_LIMIT
  const events = raw.events.slice(-maximum).flatMap(value => {
    if (!value || !isNetworkDiagnosticArea(value.area) || !statuses.has(value.status)
      || !Number.isSafeInteger(value.sequence) || value.sequence < 1
      || !Number.isSafeInteger(value.observedAt) || value.observedAt < 0) return []
    return [{ area: value.area, status: value.status, sequence: value.sequence, observedAt: value.observedAt, ...safeAttempt(value), ...safeNetworkTiming(value),
      ...(codes.has(value.code) ? { code: value.code } : {}),
      ...(Number.isInteger(value.httpStatus) && value.httpStatus >= 100 && value.httpStatus <= 599 ? { httpStatus: value.httpStatus } : {}),
    }]
  })
  return { scope: 'plugin-process', capacity: NETWORK_HISTORY_LIMIT,
    dropped: (Number.isSafeInteger(raw.dropped) && raw.dropped >= 0 ? raw.dropped : 0) + Math.max(0, raw.events.length - maximum), events }
}

function safeRequests(network) {
  const raw = network?.snapshot?.() ?? {}
  const result = {}
  for (const [area, value] of Object.entries(raw)) {
    if (!isNetworkDiagnosticArea(area) || value === null || typeof value !== 'object') continue
    const timing = safeNetworkTiming(value)
    if (!statuses.has(value.status) || !timing.route || !timing.elapsed) continue
    result[area] = {
      status: value.status, ...safeAttempt(value),
      ...(stages.has(value.stage) ? { stage: value.stage } : {}),
      ...(codes.has(value.code) ? { code: value.code } : {}),
      ...(Number.isInteger(value.httpStatus) && value.httpStatus >= 100 && value.httpStatus <= 599 ? { httpStatus: value.httpStatus } : {}),
      ...timing,
    }
  }
  return result
}

/** pi-ai and DSH's adapter come from the host; a profile can pair an adapter with an older library, so the report names both. */
function libraryVersions() {
  const { piAi, adapter } = runtimeVersions()
  const valid = value => typeof value === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,32})?$/u.test(value)
  return { ...(valid(piAi) ? { piAi } : {}), ...(valid(adapter) ? { adapter } : {}) }
}

/** Build a support report that deliberately excludes OAuth and account metadata. */
export async function createSubscriptionDiagnostics({ auth, preferences, login = { phase: 'idle' }, network, modelCatalog, connection, compaction, review, inspectionOptions, operations, runtimeManagement, storage, tools }) {
  const collected = {}
  const checks = await collectChecks([
    ['account', 'account', () => auth.status()],
    ['preferences', 'settings', () => preferences.status()],
    ['catalog', 'models', () => modelCatalog?.status?.()],
    ['gaps', 'models', () => modelCatalog?.capabilityGaps?.()],
    ['requests', 'transport', () => network?.snapshot ? safeRequests(network) : undefined],
    ['history', 'transport', () => safeHistory(network?.history?.())],
    ['websocket', 'transport', () => connection ? safeCounters(connection, ['requests', 'connectionsCreated', 'connectionsReused', 'deltaRequests', 'websocketFailures', 'sseFallbacks', 'recoveryAttempts', 'recoverySuccesses', 'recoveryDeferrals', 'cooldownRequests']) : undefined],
    ['transportRecovery', 'transport', () => {
      const value = connection?.recoverySnapshot?.()
      if (!Array.isArray(value?.sessions)) return undefined
      return { scope: 'plugin-process', capacity: 32, dropped: Math.max(0, value.sessions.length - 32), sessions: value.sessions.slice(-32).flatMap(item => {
        if (!/^dsh-[a-f0-9]{56}$/.test(item?.scope) || !['preferred', 'probing', 'cooldown'].includes(item.state)) return []
        if (!Number.isSafeInteger(item.active) || item.active < 0 || !Number.isSafeInteger(item.cooldownMs) || item.cooldownMs < 0 || item.cooldownMs > 360000) return []
        return [{ scope: item.scope, state: item.state, active: item.active, cooldownMs: item.cooldownMs }]
      }) }
    }],
    ['compaction', 'compaction', () => compaction ? safeCounters(compaction, ['requests', 'checkpointsReceived', 'checkpointsSaved', 'checkpointsReused']) : undefined],
    ['reviewRouting', 'transport', () => safeReviewRoute(review?.reviewRouting?.())],
    ['review', 'transport', () => typeof review?.reviewCounters === 'function' ? safeCounters({ snapshot: () => review.reviewCounters() }, ['requests', 'routed', 'sessionModel', 'retries']) : undefined],
    ['streamFailure', 'transport', () => {
      const value = review?.streamFailure?.()
      if (!Number.isSafeInteger(value?.count)) return undefined
      return { count: value.count, ...(typeof value.attemptId === 'string' && /^[a-f0-9-]{36}$/.test(value.attemptId) ? { attemptId: value.attemptId } : {}), ...(['prepare', 'request', 'payload', 'stream'].includes(value.stage) ? { stage: value.stage } : {}), ...(typeof value.frame === 'string' && /^[\w.@/-]{1,120}:\d+:\d+$/u.test(value.frame) ? { frame: value.frame } : {}), ...(value.request && typeof value.request === 'object' && JSON.stringify(value.request).length <= 120_000 ? { request: value.request } : {}), ...(value.adapter && typeof value.adapter === 'object' && JSON.stringify(value.adapter).length <= 120_000 ? { adapter: value.adapter } : {}) }
    }],
    ['streamHealth', 'transport', () => typeof review?.streamHealth === 'function' ? safeStreamHealth(review.streamHealth()) : undefined],
    ['operations', 'transport', () => safeOperations(operations?.snapshot?.())],
    ['runtime', 'subagents', async () => {
      const value = await runtimeManagement?.status?.()
      return value ? Object.fromEntries(['available', 'installed', 'restartRequired'].filter(key => typeof value[key] === 'boolean').map(key => [key, value[key]])) : undefined
    }],
    ['storage', 'storage', async () => typeof storage === 'function' ? (await storage(), { readable: true }) : undefined],
    ['tools', 'host-ui', () => typeof tools?.get === 'function' ? {
      images: !!tools.get('codex_image_generate'), sketch: !!tools.get('codex_sketch'),
    } : undefined],
  ].map(([id, capability, read]) => ({ id, capability, run: read ? async signal => {
    const value = await read()
    if (value === undefined) return { status: 'unknown', reason: 'not-instrumented' }
    if (!signal.aborted) collected[id] = value
    return { status: 'pass', reason: 'inspection-completed' }
  } : undefined })), inspectionOptions)
  let account = { status: 'unknown' }
  const issues = []
  if (collected.account) {
    const status = collected.account
    account = { status: status.authenticated === true ? 'signed-in' : 'signed-out' }
  } else {
    issues.push({ code: 'account-status-unavailable' })
  }

  const preference = collected.preferences ?? {}
  const catalog = collected.catalog
  // Report only bounded capability identifiers, never the raw server catalog.
  const gaps = (Array.isArray(collected.gaps) ? collected.gaps : []).slice(0, 20).flatMap(value => {
    if (!value || typeof value.model !== 'string' || !/^[a-z][a-z0-9._-]{0,79}$/u.test(value.model)) return []
    const fields = Object.fromEntries(['reasoning', 'inputs', 'speeds'].flatMap(key => {
      const names = [...new Set((Array.isArray(value[key]) ? value[key] : [])
        .filter(name => typeof name === 'string' && /^[a-z][a-z0-9_-]{0,31}$/u.test(name)))].slice(0, 16)
      return names.length ? [[key, names]] : []
    }))
    return Object.keys(fields).length ? [{ model: value.model, ...fields }] : []
  })
  if (gaps.length) issues.push({ code: 'catalog-capabilities-not-adapted' })
  return {
    schemaVersion: 3,
    generatedAt: new Date().toISOString(),
    inspection: {
      schemaVersion: 1,
      meaning: 'collection-success-is-not-feature-success',
      checks,
      capabilities: capabilityCoverage({ account, preference, runtime: collected.runtime, catalog, tools: collected.tools, storage: collected.storage, checks, operations: collected.operations, history: collected.history }),
    },
    package: 'dsh-codex-subscription',
    version: PACKAGE_VERSION,
    runtime: { node: process.version, platform: process.platform, arch: process.arch, ...(hostDshVersion() ? { dsh: hostDshVersion() } : {}), ...libraryVersions() },
    account,
    login,
    requests: collected.requests ?? {},
    activity: activitySummary(),
    ...(safeTimeline().length ? { timeline:safeTimeline() } : {}),
    log: diagnosticLog.snapshot(300),
    ...(collected.history ? { requestHistory: collected.history } : {}),
    ...(collected.operations ? { operations: collected.operations } : {}),
    ...(collected.websocket ? { websocket: collected.websocket } : {}),
    ...(collected.transportRecovery ? { transportRecovery: collected.transportRecovery } : {}),
    ...(collected.compaction ? { compaction: collected.compaction } : {}),
    ...(collected.reviewRouting ? { reviewRouting:collected.reviewRouting } : {}),
    ...(collected.review ? { review: collected.review } : {}),
    ...(collected.streamFailure ? { streamFailure: collected.streamFailure } : {}),
    ...(collected.streamHealth?.length ? { streamHealth: collected.streamHealth } : {}),
    ...(catalog && ['unavailable', 'cached', 'online'].includes(catalog.source)
      && ['idle', 'refreshing', 'ok', 'failed'].includes(catalog.refresh)
      ? { catalog: { source: catalog.source, refresh: catalog.refresh, ...(gaps.length ? { unsupported: gaps } : {}) } } : {}),
    configuration: {
      ...(typeof preference.autoQuotaRetry === 'boolean' ? { autoQuotaRetry: preference.autoQuotaRetry } : {}),
      ...(typeof preference.accountFailover === 'boolean' ? { accountFailover: preference.accountFailover } : {}),
      ...(Number.isInteger(preference.accountFailoverThreshold) && preference.accountFailoverThreshold > 0 ? { accountFailoverThreshold: preference.accountFailoverThreshold } : {}),
      connectionMode: preference.connectionMode,
      compactionMode: preference.compactionMode,
      composerModelPicker: preference.composerModelPicker,
      contextMode: preference.contextMode,
      quickQuotaMode: preference.quickQuotaMode,
      ...(typeof preference.outputVerbosity === 'string' ? { outputVerbosity: preference.outputVerbosity } : {}),
      searchProvider: preference.searchProvider,
      speedMode: preference.speedMode,
      ...(typeof preference.writable === 'boolean' ? { writable: preference.writable } : {}),
    },
    issues,
  }
}

function safeCounters(source, keys) {
  const values = source.snapshot()
  return Object.fromEntries(keys.filter(key => Number.isSafeInteger(values?.[key]) && values[key] >= 0).map(key => [key, values[key]]))
}
