import { createAccountFailover } from './account-failover.js'
import { applyAccountTransition } from './account-transition.js'
import { catalogModelsReady, createCodexQuotaRetryHandler } from './quota-retry.js'
import {
  ACCOUNT_FAILOVER_FIELD,
  AUTO_QUOTA_RETRY_FIELD,
  normalizeAccountFailover,
  normalizeAutoQuotaRetry,
} from './settings-contract.js'

export function registerPluginFailoverWiring({
  tasks,
  ctx,
  settings,
  accountVault,
  modelCatalog,
  usageReader,
  accountUsageReader,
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
  const quotaRetryHandler = createCodexQuotaRetryHandler({
    tasks,
    usageReader,
    enabled: () => normalizeAutoQuotaRetry(settings.get()[AUTO_QUOTA_RETRY_FIELD]),
    modelsReady: catalogModelsReady(modelCatalog),
  })
  const disposeQuotaRetry = ctx.on('agent/request-error', (payload, next) => {
    if (quotaRetryLifetime.signal.aborted) return Promise.resolve(undefined)
    const signal = payload.signal === undefined
      ? quotaRetryLifetime.signal
      : AbortSignal.any([payload.signal, quotaRetryLifetime.signal])
    const operation = quotaRetryHandler({ ...payload, signal }, next)
    const tracked = operation.finally(() => activeQuotaRetries.delete(tracked))
    activeQuotaRetries.add(tracked)
    return tracked
  }, true)
  ctx.effect(() => async () => {
    disposeQuotaRetry()
    quotaRetryLifetime.abort(new Error('codex-subscription quota retry disposed'))
    await Promise.allSettled([...activeQuotaRetries])
  }, 'codex-subscription: abort and drain quota recovery')
  ctx.effect(() => settings.watch((value, previous) => {
    if (normalizeAutoQuotaRetry(value[AUTO_QUOTA_RETRY_FIELD])
      !== normalizeAutoQuotaRetry(previous?.[AUTO_QUOTA_RETRY_FIELD])) {
      quotaRetryHandler.notifyConfigurationChanged()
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
  const requestAttemptKey = (turn, step) => `${turn}:${step}`
  const disposeRequestAccount = ctx.on('agent/request', async ({ agent, turn, step }, next) => {
    if (agent !== null && typeof agent === 'object') {
      const accountId = await accountVault.activeId().catch(() => undefined)
      if (typeof accountId === 'string' && accountId.length > 0) {
        let snapshots = requestAccountSnapshots.get(agent)
        if (snapshots === undefined) {
          snapshots = new Map()
          requestAccountSnapshots.set(agent, snapshots)
        }
        const entry = { accountId, turn, step, confirmed: false, snapshots }
        snapshots.set(requestAttemptKey(turn, step), entry)
        if (requestAccountBySession.has(agent.session?.id) || requestAccountBySession.size < 256) requestAccountBySession.set(agent.session?.id, entry)
        else { entry.accountId = undefined; entry.confirmed = true }
      }
    }
    return next()
  })
  const disposeRequestSnapshots = ctx.on('agent/turn-stopping', ({ agent, turn }) => {
    const sessionId = agent?.session?.id
    accountFailover.endTurn({ sessionId, turn })
    if (requestAccountBySession.get(sessionId)?.turn === turn) requestAccountBySession.delete(sessionId)
    const snapshots = agent !== null && typeof agent === 'object' ? requestAccountSnapshots.get(agent) : undefined
    if (snapshots === undefined) return
    for (const key of snapshots.keys()) if (key.startsWith(`${turn}:`)) snapshots.delete(key)
  })
  const accountFailover = createAccountFailover({
    enabled: () => normalizeAccountFailover(settings.get()[ACCOUNT_FAILOVER_FIELD]),
    listAccounts: () => accountVault.list(),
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
    onSwitched: (from, to, cause) => {
      onAutoSwitch?.(from, to, cause)
      diagnosticLog.info('account-failover', 'the turn continues on another signed-in account')
    },
    log: { info: (area, message) => diagnosticLog.info(area, message), warn: (area, message, detail) => diagnosticLog.warn(area, message, detail) },
  })
  const disposeRequestSuccess = ctx.on('session/event', (session, event) => {
    if (event.type !== 'assistant/message' || event.data?.message?.source?.provider !== providerId) return
    const entry = requestAccountBySession.get(session.id)
    if (!entry || entry.turn !== event.data.turn || entry.step !== event.data.step) return
    accountFailover.succeeded({ sessionId: session.id, accountId: entry.accountId })
    entry.snapshots.delete(requestAttemptKey(entry.turn, entry.step))
    requestAccountBySession.delete(session.id)
  })
  const disposeFailoverSession = ctx.on('session/disposed', session => {
    requestAccountBySession.delete(session.id)
    accountFailover.disposeSession(session.id)
  })
  const disposeFailover = ctx.on('agent/request-error', (payload, next) => {
    const snapshots = payload.agent !== null && typeof payload.agent === 'object'
      ? requestAccountSnapshots.get(payload.agent)
      : undefined
    const entry = snapshots?.get(requestAttemptKey(payload.turn, payload.step))
    const requestAccountId = entry?.accountId
    snapshots?.delete(requestAttemptKey(payload.turn, payload.step))
    if (requestAccountBySession.get(payload.agent?.session?.id) === entry) requestAccountBySession.delete(payload.agent?.session?.id)
    if (entry?.confirmed && !requestAccountId) return next()
    if (failoverLifetime.signal.aborted) return Promise.resolve(undefined)
    const signal = payload.signal === undefined
      ? failoverLifetime.signal
      : AbortSignal.any([payload.signal, failoverLifetime.signal])
    // Registered after the quota listener with the same prepend flag, so this runs
    // first: another account that can serve now beats waiting for this one to reset.
    // The two never both claim a turn, because the one that recovers returns first.
    const operation = accountFailover({ ...payload, requestAccountId, signal }, next)
    const tracked = operation.finally(() => activeFailovers.delete(tracked))
    activeFailovers.add(tracked)
    return tracked
  }, true)
  ctx.effect(() => async () => {
    disposeRequestAccount()
    disposeRequestSnapshots()
    disposeRequestSuccess()
    disposeFailoverSession()
    disposeFailover()
    failoverLifetime.abort(new Error('codex-subscription account failover disposed'))
    await Promise.allSettled([...activeFailovers])
    requestAccountBySession.clear()
  }, 'codex-subscription: abort and drain account failover')

  return Object.freeze({
    accountFailover,
    quotaRetryHandler,
    requestAccountBySession,
  })
}
