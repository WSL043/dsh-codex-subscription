import { createAccountFailover } from './account-failover.js'
import { applyAccountTransition } from './account-transition.js'
import { compareVersions } from './dsh-compatibility.js'
import { catalogModelsReady, createCodexQuotaRetryHandler } from './quota-retry.js'
import { hostDshVersion } from './subagent-runtime.js'
import {
  ACCOUNT_FAILOVER_FIELD,
  ACCOUNT_FAILOVER_THRESHOLD_FIELD,
  AUTO_QUOTA_RETRY_FIELD,
  normalizeAccountFailover,
  normalizeAccountFailoverThreshold,
  normalizeAutoQuotaRetry,
} from './settings-contract.js'

// DSH 0.4.0-alpha.1 replaced the failure-only `agent/request-error` waterfall
// with `agent/request-finish`, which runs for every finished attempt and carries
// `reason` and `config` instead of `failure` and `provider`. Older hosts only
// emit request-error; newer hosts only emit request-finish. Register on exactly
// one of them so a host that keeps both contracts can never recover an attempt
// twice.
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u

export function hostUsesRequestFinish(ctx, resolveVersion = hostDshVersion) {
  const fromProfile = ctx?.get?.('profileContext')?.runtimeVersion
  const version = typeof fromProfile === 'string' && VERSION_PATTERN.test(fromProfile) ? fromProfile : resolveVersion()
  return typeof version === 'string' && VERSION_PATTERN.test(version) && compareVersions(version, '0.4.0-alpha.1') >= 0
}

export function failureFromRequestFinish(payload) {
  // Only a failed attempt may recover. Success reasons and user cancellation
  // (`aborted`) must pass through to the rest of the waterfall untouched; failing
  // to call next() here would also veto compaction's own finish handling.
  if (payload?.reason?.kind !== 'error') return undefined
  const failure = payload.reason.failure
  if (typeof payload?.config?.provider !== 'string' || failure === null || typeof failure !== 'object') return undefined
  return { ...payload, provider: payload.config.provider, failure }
}

export function registerPluginFailoverWiring({
  tasks,
  ctx,
  settings,
  accountVault,
  modelCatalog,
  usageReader,
  accountUsageReader,
  passiveQuota,
  planHistoryReader,
  usageProfileReader,
  resetCreditService,
  providerId = 'openai-codex',
  requestAccountBySession = new Map(),
  closeConnections,
  onAutoSwitch,
  onAccountChanged,
  onCleanupFailure,
  diagnosticLog,
}) {
  const quotaRetryLifetime = new AbortController()
  const activeQuotaRetries = new Set()
  // Each attempt owns its wake revision, including while the forced quota read
  // is in flight. A session selection must never wake a sibling or select the vault.
  const globalModelsReady = catalogModelsReady(modelCatalog)
  const quotaRetryHandler = {
    notifyAccountChanged() {
      for (const wait of activeQuotaRetries) if (!wait.pin) wait.handler.notifyAccountChanged()
    },
    notifySessionSelection(sessionId, pin, activeId) {
      for (const wait of activeQuotaRetries) {
        if (wait.sessionId !== sessionId || wait.pin === pin) continue
        const previous = wait.pin || activeId
        // Following and pinning the same account changes future wake routing,
        // but does not give this exhausted account another attempt.
        wait.pin = pin
        if (previous !== (pin || activeId)) wait.handler.notifyAccountChanged()
      }
    },
  }
  const requestEvent = hostUsesRequestFinish(ctx) ? 'agent/request-finish' : 'agent/request-error'
  const recoverFailedAttempt = (payload, next, recover) => {
    if (requestEvent === 'agent/request-error') return recover(payload, next)
    const failure = failureFromRequestFinish(payload)
    return failure === undefined ? next() : recover(failure, next)
  }
  const pinnedAttempts = new WeakMap()
  const runQuotaRetry = (payload, next) => {
    if (quotaRetryLifetime.signal.aborted) return Promise.resolve(undefined)
    const pin = pinnedAttempts.get(payload.agent) || ''
    pinnedAttempts.delete(payload.agent)
    const controller = new AbortController()
    const signal = AbortSignal.any([payload.signal, quotaRetryLifetime.signal, controller.signal].filter(Boolean))
    const wait = { sessionId: payload.agent?.session?.id, pin, controller }
    wait.handler = createCodexQuotaRetryHandler({
      tasks,
      usageReader: pin ? { read: options => accountUsageReader.readAccount(pin, options) } : usageReader,
      enabled: () => normalizeAutoQuotaRetry(settings.get()[AUTO_QUOTA_RETRY_FIELD]),
      // A fixed route checks its own credentials and model in inference.authorized.
      modelsReady: () => wait.pin ? true : globalModelsReady(),
      alternative: pin ? undefined : input => accountFailover.alternative({
        ...input, canRetry: () => !wait.pin && input.canRetry(),
      }),
    })
    activeQuotaRetries.add(wait)
    wait.operation = wait.handler({ ...payload, signal }, next).finally(() => activeQuotaRetries.delete(wait))
    return wait.operation
  }
  // `{ prepend: true }` is the Cordis 4.2.2+/DSH 0.4 EventOptions form and is
  // also accepted by every older supported Cordis, unlike the removed boolean.
  const disposeQuotaRetry = ctx.on(requestEvent, (payload, next) => recoverFailedAttempt(payload, next, runQuotaRetry), { prepend: true })
  ctx.effect(() => async () => {
    disposeQuotaRetry()
    quotaRetryLifetime.abort(new Error('codex-subscription quota retry disposed'))
    await Promise.allSettled([...activeQuotaRetries].map(wait => wait.operation))
  }, 'codex-subscription: abort and drain quota recovery')
  ctx.effect(() => settings.watch((value, previous) => {
    if (normalizeAutoQuotaRetry(value[AUTO_QUOTA_RETRY_FIELD])
      !== normalizeAutoQuotaRetry(previous?.[AUTO_QUOTA_RETRY_FIELD])) {
      for (const wait of activeQuotaRetries) wait.handler.notifyConfigurationChanged()
    }
  }), 'codex-subscription: update quota recovery preference')

  // Account-pool failover runs ahead of the quota-reset wait: when another account
  // can serve the turn right now, waiting hours for this one to reset is the wrong
  // answer. It only owns the decision; the switch and its cache invalidation stay
  // here, next to the other account transitions.
  const failoverLifetime = new AbortController()
  const activeFailovers = new Set()
  // Bind each model-request attempt to the account that was active before the
  // request waterfall ran. request-error can arrive after another turn or a
  // manual account/select changes the vault, so reading the vault only there can
  // misattribute a late response and rotate back to the account that failed.
  const requestAccountSnapshots = new WeakMap()
  const completedTurnMarkers = new Map()
  const failedOverTurns = new Map()
  const requestAttemptKey = (turn, step) => `${turn}:${step}`
  const disposeRequestAccount = ctx.on('agent/request', async ({ agent, turn, step }, next) => {
    const sessionId = agent?.session?.id
    if (typeof sessionId === 'string') completedTurnMarkers.delete(sessionId)
    if (agent !== null && typeof agent === 'object') {
      const epoch = accountFailover.generation()
      const accountId = await accountVault.activeId().catch(() => undefined)
      if (typeof accountId === 'string' && accountId.length > 0) {
        let snapshots = requestAccountSnapshots.get(agent)
        if (snapshots === undefined) {
          snapshots = new Map()
          requestAccountSnapshots.set(agent, snapshots)
        }
        const entry = { accountId, turn, step, epoch, confirmed: false, snapshots }
        snapshots.set(requestAttemptKey(turn, step), entry)
        if (requestAccountBySession.has(sessionId) || requestAccountBySession.size < 256) requestAccountBySession.set(sessionId, entry)
        else { entry.accountId = undefined; entry.confirmed = true }
      }
    }
    return next()
  })
  const disposeRequestSnapshots = ctx.on('agent/turn-stopping', ({ agent, turn }) => {
    const sessionId = agent?.session?.id
    accountFailover.endTurn({ sessionId, turn })
    if (requestAccountBySession.get(sessionId)?.turn === turn) requestAccountBySession.delete(sessionId)
    if (failedOverTurns.get(sessionId) === turn) failedOverTurns.delete(sessionId)
    const marker = completedTurnMarkers.get(sessionId)
    if (marker?.turn === turn) {
      completedTurnMarkers.delete(sessionId)
      if (!failoverLifetime.signal.aborted) {
        const operation = accountFailover.rebalance({
          accountId: marker.accountId,
          epoch: marker.epoch,
          signal: failoverLifetime.signal,
        })
        const tracked = operation.finally(() => activeFailovers.delete(tracked))
        activeFailovers.add(tracked)
      }
    }
    const snapshots = agent !== null && typeof agent === 'object' ? requestAccountSnapshots.get(agent) : undefined
    if (snapshots === undefined) return
    for (const key of snapshots.keys()) if (key.startsWith(`${turn}:`)) snapshots.delete(key)
  })
  const accountFailover = createAccountFailover({
    accountUsageReader,
    passiveQuota,
    enabled: () => normalizeAccountFailover(settings.get()[ACCOUNT_FAILOVER_FIELD]),
    threshold: () => normalizeAccountFailoverThreshold(settings.get()[ACCOUNT_FAILOVER_THRESHOLD_FIELD]),
    listAccounts: async () => (await accountVault.list()).filter(account => !account.needsRenewal),
    activeAccountId: () => accountVault.activeId(),
    // The vault serializes the write; everything else an account switch invalidates
    // is applied exactly as a manual account/select does, including the catalogue reload.
    switchAccount: async (id, options) => {
      if (!await accountVault.select(id, options)) return false
      await applyAccountTransition({
        closeConnections,
        usageReader,
        accountUsageReader,
        planHistoryReader,
        usageProfileReader,
        resetCreditService,
        modelCatalog,
        onAccountChanged: () => {
          onAccountChanged?.()
          // A parked quota wait is over: the turn is on a different account now.
          quotaRetryHandler.notifyAccountChanged()
        },
        onCleanupFailure,
      })
    },
    modelsReady: catalogModelsReady(modelCatalog),
    onRetry: (id, changed, cause) => tasks?.retry(id, changed, cause),
    onSwitched: (from, to, cause, meta) => {
      onAutoSwitch?.(from, to, cause, meta)
      if (cause !== 'threshold') diagnosticLog.info('account-failover', 'the turn continues on another signed-in account')
    },
    log: { info: (area, message) => diagnosticLog.info(area, message), warn: (area, message, detail) => diagnosticLog.warn(area, message, detail) },
  })
  const disposeRequestSuccess = ctx.on('session/event', (session, event) => {
    if (event.type !== 'assistant/message' || event.data?.message?.source?.provider !== providerId) return
    const entry = requestAccountBySession.get(session.id)
    if (!entry || entry.turn !== event.data.turn || entry.step !== event.data.step) return
    accountFailover.succeeded({ sessionId: session.id, accountId: entry.accountId })
    if (!entry.pin && typeof entry.accountId === 'string' && entry.accountId.length > 0 && failedOverTurns.get(session.id) !== entry.turn) {
      if (completedTurnMarkers.has(session.id) || completedTurnMarkers.size < 256) {
        completedTurnMarkers.set(session.id, { accountId: entry.accountId, turn: entry.turn, epoch: entry.epoch ?? accountFailover.generation() })
      }
    } else {
      completedTurnMarkers.delete(session.id)
    }
    entry.snapshots.delete(requestAttemptKey(entry.turn, entry.step))
    requestAccountBySession.delete(session.id)
  })
  const disposeFailoverSession = ctx.on('session/disposed', session => {
    requestAccountBySession.delete(session.id)
    completedTurnMarkers.delete(session.id)
    failedOverTurns.delete(session.id)
    for (const wait of activeQuotaRetries) if (wait.sessionId === session.id) wait.controller.abort()
    accountFailover.disposeSession(session.id)
  })
  const runFailover = (payload, next) => {
    const sessionId = payload.agent?.session?.id
    if (typeof sessionId === 'string') completedTurnMarkers.delete(sessionId)
    const snapshots = payload.agent !== null && typeof payload.agent === 'object'
      ? requestAccountSnapshots.get(payload.agent)
      : undefined
    const entry = snapshots?.get(requestAttemptKey(payload.turn, payload.step))
    const requestAccountId = entry?.accountId
    snapshots?.delete(requestAttemptKey(payload.turn, payload.step))
    if (requestAccountBySession.get(sessionId) === entry) requestAccountBySession.delete(sessionId)
    // A fixed request may wait on its own quota, never adopt a global switch.
    if (entry?.pin) {
      pinnedAttempts.set(payload.agent, entry.pin)
      return next()
    }
    if (entry?.confirmed && !requestAccountId) return next()
    if (failoverLifetime.signal.aborted) return Promise.resolve(undefined)
    const signal = payload.signal === undefined
      ? failoverLifetime.signal
      : AbortSignal.any([payload.signal, failoverLifetime.signal])
    // Registered after the quota listener with the same prepend flag, so this runs
    // first: another account that can serve now beats waiting for this one to reset.
    // The two never both claim a turn, because the one that recovers returns first.
    const operation = accountFailover({ ...payload, requestAccountId, signal }, next).then(result => {
      if (result?.kind === 'retry' && typeof sessionId === 'string' && Number.isSafeInteger(payload.turn)) {
        if (failedOverTurns.has(sessionId) || failedOverTurns.size < 256) failedOverTurns.set(sessionId, payload.turn)
        completedTurnMarkers.delete(sessionId)
      }
      return result
    })
    const tracked = operation.finally(() => activeFailovers.delete(tracked))
    activeFailovers.add(tracked)
    return tracked
  }
  const disposeFailover = ctx.on(requestEvent, (payload, next) => {
    if (requestEvent === 'agent/request-finish' && payload?.reason?.kind && payload.reason.kind !== 'success') {
      const sessionId = payload.agent?.session?.id
      if (typeof sessionId === 'string') completedTurnMarkers.delete(sessionId)
    }
    return recoverFailedAttempt(payload, next, runFailover)
  }, { prepend: true })
  ctx.effect(() => async () => {
    disposeRequestAccount()
    disposeRequestSnapshots()
    disposeRequestSuccess()
    disposeFailoverSession()
    disposeFailover()
    failoverLifetime.abort(new Error('codex-subscription account failover disposed'))
    await Promise.allSettled([...activeFailovers])
    requestAccountBySession.clear()
    completedTurnMarkers.clear()
    failedOverTurns.clear()
  }, 'codex-subscription: abort and drain account failover')

  return Object.freeze({
    accountFailover,
    quotaRetryHandler,
    requestAccountBySession,
  })
}
