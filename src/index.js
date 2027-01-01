import { createImageRecovery } from './image-save-recovery.js'
import { createTaskMonitor } from './task-monitor.js'
import { hiddenEfforts, preferredEffort } from './effort-visibility.js'
import { createRequire } from 'node:module'
import { hostname } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import WebSocket from 'ws'
import * as dshCredentials from '@deepseek-ai/dsh-credentials'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import * as dshLlm from '@deepseek-ai/dsh-llm'
import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai'

// Match the settings host's volatile protocol, not a stale profile-local peer.
const z = createRequire(import.meta.resolve('@deepseek-ai/dsh-settings'))('@deepseek-ai/schemastery')

import { accountCredentialStore, createAccountUsageReader } from './account-usage.js'
import { createPassiveQuotaStore } from './passive-quota.js'
import { createAccountProxyStore } from './account-proxy-store.js'
import { DshOAuthAccountVault } from './account-vault.js'
import {
  CUSTOM_CONTEXT_OVERRIDES_FIELD, MAX_CONTEXT_BUDGET, QUOTA_ALERT_MODES, QUOTA_ALERTS_FIELD,
  QUOTA_THRESHOLD_FIELDS, SEARCH_DOMAINS_FIELD, SEARCH_MODE_FIELD, SEARCH_MODES,
  normalizeSearchDomains, readCapabilitySettings,
} from './capability-settings.js'
import { createCodexImageTool } from './codex-images.js'
import { createComposerPredictions } from './composer-predictions.js'
import { createSoundPlayback } from './sound-playback.js'
import { createSoundTool } from './codex-sound.js'
import { createConnectorAccountRouter, createConnectorTools } from './connectors.js'
import { createCodexAuthService, DshOAuthCredentialStore } from './credential-store.js'
import { createDefaultModelController } from './default-model.js'
import { withDefaultReasoningEffort } from './default-reasoning-effort.js'
import { diagnosticLog } from './diagnostic-log.js'
import { createDiagnosticOperations } from './diagnostic-operations.js'
import { createSubscriptionDiagnostics } from './diagnostics.js'
import { openCodexAuthUrl } from './external-url.js'
import { FETCH_ORDER_FIELD, validateFetchOrder } from './fetch-order.js'
import { createHiddenModelDirectory } from './hidden-model-directory.js'
import { setAuthFailureLogger } from './http-failure.js'
import { IMAGE_FEATURE_DEFAULTS } from './image-features.js'
import { DEFAULT_IMAGE_MODEL, IMAGE_MODELS } from './image-models.js'
import { inheritedOriginalImageRef } from './image-original-contract.js'
import { OriginalImageStore } from './image-original-store.js'
import { watchImageTool } from './image-tool-registration.js'
import { CodexLoginCoordinator, createCodexRpcHandler } from './login-coordinator.js'
import { createOfficialModelCatalog, latestCodexLuna, withModelCatalogReady } from './model-catalog.js'
import { createForkCacheSessions } from './fork-cache-session.js'
import { createCodexNetworkTransport } from './oauth-network.js'
import { createModels, openaiCodexProvider, openaiCodexSubscriptionProvider } from './pi-ai-runtime.js'
import { createPlanHistoryReader } from './plan-history.js'
import { registerPluginFailoverWiring } from './plugin-failover-wiring.js'
import { createPluginPreferencesService } from './plugin-preferences-service.js'
import { registerPluginWebWiring } from './plugin-web-wiring.js'
import { PREFERENCE_FIELDS, normalizeReasoningCache } from './preference-fields.js'
import { QuotaForecastStateStore } from './quota-forecast-store.js'
import { createQuotaForecastReader } from './quota-forecast.js'
import { createRemoteControl } from './remote-control.js'
import { createDshRemoteControl } from './remote-control-dsh.js'
import { createRemoteHistorySource } from './remote-history-source.js'
import { createRemoteImageAssets } from './remote-image-assets.js'
import { observeAdapter } from './request-observer.js'
import { createCodexResetCreditService } from './reset-credits.js'
import { retryPolicyFor } from './retry-policy.js'
import { createRuntimeManagement } from './runtime-management.js'
import { createSessionPreferences, inheritedCodexSpeed, safeSessionPreferences } from './session-preferences.js'
import { createSettingsAdapter } from './settings-adapter.js'
import {
  ACCOUNT_FAILOVER_FIELD, ACCOUNT_FAILOVER_THRESHOLD_FIELD, AUTO_QUOTA_RETRY_FIELD, CONNECTOR_ACCOUNT_FIELD, CONNECTORS_FIELD,
  CONTEXT_MODE_FIELD, CUSTOM_CONTEXT_MODEL_CAPS, CUSTOM_CONTEXT_MODEL_DEFAULTS,
  CUSTOM_CONTEXT_MODEL_FIELDS, CUSTOM_CONTEXT_WINDOW_FIELD, CUSTOM_INSTRUCTIONS_FIELD,
  CUSTOM_INSTRUCTIONS_LIMIT, DATE_TIME_FORMAT_FIELD, DEFAULT_ACCOUNT_FAILOVER, DEFAULT_ACCOUNT_FAILOVER_THRESHOLD, DEFAULT_AUTO_QUOTA_RETRY,
  DEFAULT_CONNECTOR_ACCOUNT, DEFAULT_CUSTOM_CONTEXT_WINDOW, DEFAULT_REASONING_EFFORT_FIELD,
  DEFAULT_SHOW_QUOTA_COUNTDOWN, DISABLED_MODELS_FIELD, INPUT_IMAGE_DETAIL_FIELD, LEGACY_QUICK_QUOTA_FIELD,
  MAX_CONNECTOR_ACCOUNT_LENGTH, QUICK_QUOTA_MODE_FIELD, QUICK_QUOTA_MODE_FORECAST,
  REASONING_SUMMARY_FIELD, RETRY_POLICY_FIELD, SHOW_QUOTA_COUNTDOWN_FIELD,
  SPEED_MODE_FIELD, STREAM_IDLE_TIMEOUT_MINUTES_FIELD, normalizeConnectorMode,
  normalizeContextMode, normalizeCustomContextWindow, normalizeDefaultReasoningEffort,
  normalizeDisabledModels, normalizeQuickQuotaMode, normalizeRetryPolicy,
  normalizeStreamIdleTimeoutMinutes,
} from './settings-contract.js'
import { createSketchAgentBridge } from './sketch-agent-bridge.js'
import { createSketchAgentTool } from './sketch-agent-tool.js'
import { createDirectSkydive, skydiveAnswer } from './skydive-direct.js'
import { watchSkydive } from './skydive-tool.js'
import { createSkydiveProbe } from './windows-skydive.js'
import { createSubagentBackendSwitcher, createSubscriptionSubagent, loadSubagentRuntime, presetEntries, subagentConfigListener } from './subagent-backend.js'
import { installMixedRouting } from './subagent-routing.js'
import { createSubagentCli } from './subagent-cli.js'
import { createSubagentDefaults, normalizeSubagentModel, readModelSelection } from './subagent-defaults.js'
import { createNativeMonitor, installNativeActivityBridge } from './subagent-activity.js'
import { hostDshVersion, inspectSubagentRuntime } from './subagent-runtime.js'
import { createCompactionBridge } from './subscription-compaction.js'
import { createSubscriptionConnection } from './subscription-connection.js'
import { readSubscriptionCredentials } from './subscription-credentials.js'
import { createResponseScopes } from './response-scopes.js'
import { createSubscriptionPreferencesTool } from './subscription-preferences-tool.js'
import { createQuotaProbe } from './quota-probe.js'
import { createCodexQuotaTool } from './quota-tool.js'
import { createReasoningBridge } from './subscription-reasoning.js'
import { createSubscriptionRpcHandler } from './subscription-rpc.js'
import { inferenceAccounts } from './inference-account.js'
import { createConnectorSessions } from './connector-sessions.js'
import { createAccountAliases } from './account-aliases.js'
import { registerSubscriptionTransport } from './subscription-transport.js'
import { createUltraExecutionPreset } from './ultra-execution.js'
import { createPersistentPreset } from './persistent-execution.js'
import { createUsageProfileReader } from './usage-profile.js'
import { createCodexUsageReader } from './usage.js'
import { PACKAGE_VERSION, USER_AGENT } from './version.js'
import { createVoiceHangupClassifier } from './voice-hangup.js'
import { createNativeVoiceHost } from './voice-native-host.js'
import { createVoicePreview } from './voice-preview.js'
import { createVoiceResultStore } from './voice-result-delivery.js'
import { withEndCallTool } from './voice-tools.js'
import { createVoiceTranscriptRecovery } from './voice-transcript-recovery.js'

export const name = 'codex-subscription'
export const inject = ['llm', 'credentials', 'settings', 'web', 'loader', 'tools', 'attachments']

export { createSearchProviderSwitcher } from './plugin-web-wiring.js'
export { createSubscriptionRpcHandler } from './subscription-rpc.js'

const PROVIDER = 'openai-codex'
const OAUTH_EXPIRY_SKEW_MS = 5 * 60_000
const CREDENTIAL_REF = dshCredentials.credentialRef('OPENAI_CODEX_SUBSCRIPTION_OAUTH')
const LEGACY_CREDENTIAL_REF = dshCredentials.credentialRef('WSL043_OPENAI_CODEX_OAUTH')
const ACCOUNT_VAULT_KEY = dshCredentials.credentialKey('codex-subscription', 'accounts')
const MAX_REQUEST_IMAGE_BYTES = 20 * 1024 * 1024
const REQUEST_IMAGE_PIXEL_BUDGET = 2048 * 2048
const REQUEST_IMAGE_MAX_BYTES = 1024 * 1024
// Keep maxRequestImages aligned with requestImageBudgetCount (20 * 1 MiB base64 == 20 MiB)
// and offload in batches of 5 so long computer-use sessions keep prompt-cache headroom (#338).
const MAX_REQUEST_IMAGES = 20
const IMAGE_OFFLOAD_COUNT_QUANTUM = 5

const settingsFields = {
  webProvidersManagedByDsh: z.boolean().default(false),
  webSearchFallbackProvider: z.string(),
  webFetchFallbackProvider: z.string(),
  [FETCH_ORDER_FIELD]: z.transform(z.array(z.string()).min(1).max(100), validateFetchOrder),
  modelReasoningEfforts: z.dict(z.string()).default({}),
  hiddenEfforts: z.array(z.string()).max(32).default([]),
  [DISABLED_MODELS_FIELD]: z.transform(z.array(z.string()).max(100), normalizeDisabledModels).default([]),
  [AUTO_QUOTA_RETRY_FIELD]: z.boolean().default(DEFAULT_AUTO_QUOTA_RETRY),
  [ACCOUNT_FAILOVER_FIELD]: z.boolean().default(DEFAULT_ACCOUNT_FAILOVER),
  [ACCOUNT_FAILOVER_THRESHOLD_FIELD]: z.number().step(1).min(0).max(99).default(DEFAULT_ACCOUNT_FAILOVER_THRESHOLD),
  [SHOW_QUOTA_COUNTDOWN_FIELD]: z.boolean().default(DEFAULT_SHOW_QUOTA_COUNTDOWN),
  [CUSTOM_INSTRUCTIONS_FIELD]: z.string().max(CUSTOM_INSTRUCTIONS_LIMIT).default(''),
  subagentDefaultModel: z.transform(z.string().max(80), normalizeSubagentModel).default(''),
  subagentNativeFallback: z.boolean().default(true),
  subagentAutoAdapter: z.boolean(),
  subagentPreferGlobal: z.boolean(),
  subagentGlobalPath: z.string().max(4096),
  [CONNECTOR_ACCOUNT_FIELD]: z.string().max(MAX_CONNECTOR_ACCOUNT_LENGTH).default(DEFAULT_CONNECTOR_ACCOUNT),
  sessionConnectors: z.boolean().default(false),
  childConnectors: z.boolean().default(false),
  childConnectorSource: z.string().max(MAX_CONNECTOR_ACCOUNT_LENGTH + 3).default('global'),
  childConnectorMode: z.union(['global', 'off', 'read', 'ask', 'write']).default('read'),
  ...Object.fromEntries(Object.entries(PREFERENCE_FIELDS).map(([field, rule]) => [field, rule.default === undefined ? z.union(rule.choices) : z.union(rule.choices).default(rule.default)])),
  imageModel: z.union(Object.keys(IMAGE_MODELS)).default(DEFAULT_IMAGE_MODEL),
  imageQuality: z.union(['auto', 'low', 'medium', 'high', 'xhigh', 'max']).default('auto'),
  ...Object.fromEntries(Object.entries(IMAGE_FEATURE_DEFAULTS).map(([key, value]) => [key, z.boolean().default(value)])),
  [CUSTOM_CONTEXT_OVERRIDES_FIELD]: z.dict(z.number().step(1).min(1).max(MAX_CONTEXT_BUDGET)).default({}),
  [SEARCH_MODE_FIELD]: z.union(SEARCH_MODES).default('live'),
  [SEARCH_DOMAINS_FIELD]: z.transform(z.array(z.string()).max(20), normalizeSearchDomains).default([]),
  ...Object.fromEntries(QUOTA_THRESHOLD_FIELDS.map(key => [key, z.number().step(1).min(1).max(100).default(20)])),
  [QUOTA_ALERTS_FIELD]: z.union(QUOTA_ALERT_MODES).default('important'),
  [LEGACY_QUICK_QUOTA_FIELD]: z.boolean(),
  [CUSTOM_CONTEXT_WINDOW_FIELD]: z.number().step(1).min(128_000).max(1_000_000).default(DEFAULT_CUSTOM_CONTEXT_WINDOW),
  ...Object.fromEntries(Object.entries(CUSTOM_CONTEXT_MODEL_FIELDS).map(([modelKey, field]) => [field, z.number().step(1).min(128_000).max(CUSTOM_CONTEXT_MODEL_CAPS[modelKey]).default(CUSTOM_CONTEXT_MODEL_DEFAULTS[modelKey])])),
}

// Keep the metadata API usable by older hosts; the host-matched Schemastery
// above also creates the runtime references required by newer volatile loaders.
export const Config = z.object(Object.fromEntries(Object.entries(settingsFields).map(([key, field]) => [key, field.extra('volatile', true)])))

export function apply(ctx, config = {}) {
  const hostVersion = hostDshVersion()
  // rc.4 can activate the provider without publishing its settings client.
  // Only this release's registry internals have been verified.
  if (hostVersion === '0.3.0-rc.4' && typeof ctx.loader?.await === 'function') {
    void Promise.resolve().then(() => ctx.loader.await()).then(() => {
      if (ctx.fiber?.state !== 2 /* FiberState.ACTIVE */) return
      const modules = ctx.get('clientModules')
      const name = ctx.fiber.entry?.options?.name
      if (!name || typeof modules?.clientPath !== 'function' || typeof modules.dirty?.add !== 'function'
        || typeof modules.flush !== 'function' || modules.clientPath('dsh-codex-subscription')) return
      modules.dirty.add(name)
      return modules.flush(() => ctx.logger?.warn?.('Could not restore the rc.4 settings client'))
    }).catch(() => ctx.logger?.warn?.('Could not check the rc.4 settings client'))
  }
  const settings = createSettingsAdapter(ctx, config)
  if (!process.env.NODE_TEST_CONTEXT) diagnosticLog.attach(dshHomePath('state', 'codex-subscription', 'diagnostic-log.jsonl'))
  diagnosticLog.info('plugin', `loaded ${PACKAGE_VERSION}`, `DSH ${hostVersion ?? 'unknown'}, node ${process.version}, ${process.platform}`)
  setAuthFailureLogger((message, detail) => diagnosticLog.error('auth', message, detail))
  const profileDir = ctx.get?.('profileContext')?.dir
  const settingsPath = ctx.settings.documentPath
  const preferencesRoot = typeof profileDir === 'string' && isAbsolute(profileDir) ? profileDir
    : typeof settingsPath === 'string' && isAbsolute(settingsPath) ? dirname(settingsPath) : undefined
  const accountVault = new DshOAuthAccountVault(ctx.credentials, { key: ACCOUNT_VAULT_KEY, legacyRef: CREDENTIAL_REF, legacyRefs: [LEGACY_CREDENTIAL_REF] })
  const accountAliases = createAccountAliases(preferencesRoot && join(preferencesRoot, 'state', 'codex-subscription', 'aliases'),
    accountVault, () => ctx.settings.writable !== false)
  let onProxyChanged = () => {}
  const accountProxyStore = createAccountProxyStore({
    file: preferencesRoot
      ? join(preferencesRoot, 'state', 'codex-subscription', 'account-proxies.json')
      : dshHomePath('state', 'codex-subscription', 'account-proxies.json'),
    writable: () => ctx.settings.writable !== false,
    onChanged: () => onProxyChanged(),
  })
  const recentTokenAccounts = new Map()
  const rememberTokenAccount = (token, id) => {
    if (typeof token !== 'string' || !token || typeof id !== 'string' || !id) return
    recentTokenAccounts.delete(token)
    recentTokenAccounts.set(token, id)
    if (recentTokenAccounts.size > 32) recentTokenAccounts.delete(recentTokenAccounts.keys().next().value)
  }
  const resolveAccountForToken = async apiKey => {
    if (typeof apiKey !== 'string' || !apiKey) return undefined
    const direct = await accountVault.accountForAccessToken(apiKey).catch(() => undefined)
    if (direct !== undefined) {
      rememberTokenAccount(apiKey, direct)
      return direct
    }
    return recentTokenAccounts.get(apiKey)
  }
  const passiveQuota = createPassiveQuotaStore()
  let passiveLifecycleEpoch = 0
  const network = createCodexNetworkTransport({
    onModelProxyProtocol: event => diagnosticLog.info('model-connection', `socket #${event.socketId} ${event.protocol} request #${event.requestNumber}`),
    onModelResponseHeaders: (accountId, headers) => passiveQuota.observeHeaders(accountId, headers),
    resolveAccountProxy: id => accountProxyStore.planFor(id),
    hasAccountProxies: () => accountProxyStore.hasAccountProxies(),
    resolveAccountForToken,
    onTokenRevoked: token => accountVault.noteRevoked(token),
    isTokenRevoked: token => accountVault.isRevoked(token),
    resolveActiveAccountId: () => accountVault.activeId(),
  })
  ctx.effect(() => () => network.dispose(), 'codex-subscription: model SSE proxy pool')
  const diagnosticOperations = createDiagnosticOperations()
  ctx.effect(() => ctx.on?.('tools/result', (exec, result) => diagnosticOperations.tool(exec, result)), 'codex-subscription: operation evidence')

  const originalImages = new OriginalImageStore()
  const recoveryImages = createImageRecovery({ store:originalImages })
  const store = new DshOAuthCredentialStore(ctx.credentials, CREDENTIAL_REF, [LEGACY_CREDENTIAL_REF], { expirySkewMs: OAUTH_EXPIRY_SKEW_MS, vault: accountVault, withAccount: network.withAccount })
  const baseProvider = openaiCodexProvider()
  let resolveAuth = async () => undefined
  let subagentBackend
  const subagentCli = createSubagentCli({ profile: () => ctx.get?.('profileContext') })
  const inspectRuntime = () => inspectSubagentRuntime(undefined, subagentCli, process.platform, settings.get())
  const runtimeManagement = createRuntimeManagement({
    inspect: inspectRuntime,
    cli: subagentCli,
    active: () => subagentBackend?.activeCount() ?? 0,
    selectDsh: async () => { if (subagentBackend) await subagentBackend.select('dsh'); else await settings.update({ subagentBackend: 'dsh' }) },
  })
  const modelCatalog = createOfficialModelCatalog({
    onUpdated: () => ctx.llm.emitAdaptersUpdated?.(),
    onCacheError: error => ctx.logger?.debug?.('could not access the Codex model catalog cache (%s)', error?.code ?? error?.name ?? 'unknown error'),
    cacheDirectory: dshHomePath('state', 'codex-subscription', 'model-catalog'),
    getAuth: options => resolveAuth(options),
    readCredential: options => store.read(PROVIDER, options),
    baseModels: () => baseProvider.getModels(),
    fetch: (input, init) => network.fetch('catalog', input, init),
    retryDelaysMs: [5_000, 15_000, 30_000, 60_000, 120_000, 300_000],
  })
  const subagentCatalog = createOfficialModelCatalog({
    subagent: true,
    nativeVersion: () => inspectRuntime().version,
    getAuth: options => resolveAuth(options),
    readCredential: options => store.read(PROVIDER, options),
    baseModels: () => baseProvider.getModels(),
    fetch: (input, init) => network.fetch('catalog', input, init),
  })
  ctx.effect(() => () => subagentCatalog.clear())
  const subagentDefaults = createSubagentDefaults({
    readSettings: settings.get,
    catalog: subagentCatalog,
    modelSelection: () => readModelSelection(ctx.get?.('subagentModelSelection')),
    projections: () => ctx.get?.('sessionProjections'),
  })
  const resolveAgent = () => ctx.get?.('agents')?.currentInitiator?.()
  const tasks = createTaskMonitor()
  const nativeMonitor = createNativeMonitor()
  const persistent = createPersistentPreset({ catalog: modelCatalog, resolveAgent })
  const ultra = createUltraExecutionPreset({
    tasks,
    catalog: modelCatalog,
    resolveAgent,
    prepareRequest: persistent.prepareRequest,
    defaultEffort: id => {
      const config = settings.get()
      return hiddenEfforts(config.hiddenEfforts).includes('ultra') ? 'auto' : preferredEffort(config, id)
    },
  })
  ctx.inject(['systemPrompt'], scope => scope.effect(() => {
    const dispose = ultra.install(scope)
    const disposePersistent = persistent.install(scope)
    ctx.llm.emitAdaptersUpdated?.()
    return () => { disposePersistent(); dispose(); ctx.llm.emitAdaptersUpdated?.() }
  }, 'codex-subscription: execution presets'))

  const connection = createSubscriptionConnection({
    resolveMode: () => settings.get().connectionMode,
    isPinned: () => Boolean(inference.current()),
    resolveProxy: opts => network.resolveProxyForAccount(opts),
  })
  let remoteControl
  onProxyChanged = () => { connection.dispose({ drain: true }); network.drainModelProxyPool(); void remoteControl?.resetAccount?.().catch(() => {}) }
  ctx.on('subagent/start', event => {
    tasks.child(event, true)
    if (event.local || !nativeMonitor.ownsRunning(event.parentSessionId, event.id)) return
    try {
      const events = ctx.get('sessions')?.get(event.parentSessionId)?.snapshotEvents()
      const entry = events?.findLast(e => e.type === 'subagent/catalog' && e.data?.childId === event.id)
      nativeMonitor.name(event.parentSessionId, event.id, entry?.data?.name)
    } catch { /* A missing display name must not affect delegation. */ }
  })
  ctx.on('subagent/end', event => tasks.child(event, false))
  const requestAccountBySession = new Map()
  // The settings surface edits DSH's own default model instead of keeping a
  // second copy, so every new conversation opens on what the user selected.
  const defaultModel = createDefaultModelController({
    resolveService: () => ctx.get?.('agentDefaultModel'),
    resolveEditor: () => ctx.get?.('configEditor'),
    listModels: () => modelCatalog.getModels().map(model => model.id),
  })
  const accountScope = async () => {
    const bound = inference.current()
    if (bound) return bound.accountId
    await resolveAuth()
    const credential = await store.read(PROVIDER)
    return credential?.type === 'oauth' ? credential.accountId : undefined
  }
  const compaction = createCompactionBridge({ tasks, enabled: () => settings.get().compactionMode === 'cloud', accountScope })
  const reasoning = createReasoningBridge({
    enabled: () => normalizeReasoningCache(settings.get().reasoningCache) === 'on',
    supportsModel: id => (inference.current()?.catalog ?? modelCatalog).metadata(id)?.supportsReasoningEffortUpdates === true,
    supportsPersistent: id => !!(inference.current()?.catalog ?? modelCatalog).metadata(id)?.persistent,
    resolveSession: id => ctx.get?.('sessions')?.get?.(id),
    cloud: () => settings.get().compactionMode === 'cloud',
    unlimited: () => settings.get()[RETRY_POLICY_FIELD] === 'unlimited',
    accountScope,
    diagnostic: reason => diagnosticLog.info('model', `cache-preserving reasoning: ${reason}`),
    lockDiagnostic: event => diagnosticLog[event.event === 'conflict' ? 'warn' : 'info']('model', 'reasoning checkpoint lock', JSON.stringify(event)),
  })

  const liveSession = id => ctx.get?.('sessions')?.get?.(id)
  const forkCacheSessions = createForkCacheSessions({ resolveSession: liveSession })
  const sessionPreferenceError = error => ctx.logger?.warn?.('Could not access Codex session preferences (%s)', error?.code ?? error?.name ?? 'unknown error')
  const sessionPrefs = createSessionPreferences({
    directory: preferencesRoot && join(preferencesRoot, 'state', 'codex-subscription', 'preferences'),
    defaults: settings.get,
    parentSpeed: id => parentSpeed(ctx.get?.('agents')?.get?.(id)),
  })
  const responseScopes = createResponseScopes({ live:liveSession, preferences:sessionPrefs, defaults:settings.get })
  const sessionRequestPreferences = session => {
    try { return responseScopes.apply(session,sessionPrefs.forRequest(session)) }
    catch (error) { sessionPreferenceError(error); return safeSessionPreferences }
  }
  const parentSpeed = parent => inheritedCodexSpeed(parent, sessionRequestPreferences, id => modelCatalog.metadata(id))
  try { sessionPrefs.initialize() } catch (error) { sessionPreferenceError(error) }
  ctx.on('session/created', session => {
    reasoning.sessionCreated(session)
    forkCacheSessions.created(session)
    void inference.created(session)?.catch(sessionPreferenceError)
    void connectorSessions.created(session)?.catch(sessionPreferenceError)
    try { sessionPrefs.created(session) } catch (error) { sessionPreferenceError(error) }
  })
  ctx.on('session/disposed', session => {
    responseScopes.dispose(session)
    tasks.remove(session.id)
    recoveryImages.discard(session.id)
    reasoning.sessionDisposed(session)
    forkCacheSessions.disposed(session)
    sessionPrefs.disposed(session)
    inference.dispose(session.id)
    connectorSessions.dispose(session)
  })
  const resolveRequestPreferences = options => {
    if (typeof options?.sessionId !== 'string') return settings.get()
    const session = liveSession(options.sessionId)
    return session ? sessionRequestPreferences(session) : safeSessionPreferences
  }
  const resolvePreferenceSession = async (id, signal) => {
    const live = liveSession(id)
    if (live) return live
    // A session can be viewed and configured while its agent is dormant. Use
    // only the stored header; never start an agent or read its log for this RPC.
    const stored = await ctx.get?.('sessionPersistence')?.stat?.(id, { signal })
    const header = stored?.header ?? stored?.meta
    if (header?.id === id) return liveSession(id) ?? { id, header }
  }
  // All authentication for a pin uses its own read/refresh store; never select it globally.
  const bindings = new Map()
  function accountBinding(id) {
    if (bindings.has(id)) return bindings.get(id)
    const credentials = accountCredentialStore(accountVault, id, OAUTH_EXPIRY_SKEW_MS, network.withAccount)
    const models = createAccountModels(credentials)
    const getAuth = options => network.withAccount(id, () => models.getAuth(PROVIDER, options))
    const readCredential = options => credentials.read(PROVIDER, options)
    const catalog = createOfficialModelCatalog({
      getAuth, readCredential, baseModels: () => baseProvider.getModels(),
      fetch: (input, init) => network.withAccount(id, () => network.fetch('catalog', input, init)),
      retryDelaysMs: [],
    })
    const binding = { store: credentials, resolveAuth: getAuth, catalog }
    bindings.set(id, binding)
    return binding
  }
  function clearBindings(id) {
    for (const [key, binding] of bindings) if (!id || key === id) {
      binding.catalog.clear()
      bindings.delete(key)
    }
  }
  ctx.effect(() => () => clearBindings())
  const inference = inferenceAccounts({
    aliases: accountAliases,
    directory: preferencesRoot && join(preferencesRoot, 'state', 'codex-subscription', 'inference-accounts'),
    live: liveSession, resolve: resolvePreferenceSession, vault: accountVault, writable: () => ctx.settings.writable !== false,
    onSelection: (id, pin, activeId) => quotaRetryHandler.notifySessionSelection(id, pin, activeId),
    onAttempt(id, pin) {
      const entry = requestAccountBySession.get(id)
      if (entry) entry.pin = pin
    },
    async authorized(id, { model, signal }) {
      const binding = accountBinding(id)
      if (!await accountVault.readAccount(id)) throw new dshLlm.LlmError('Selected Codex account has been removed; choose another account', 'AUTH_FAILED')
      const { access, accountId } = await readSubscriptionCredentials(binding.resolveAuth, opts => binding.store.read(PROVIDER, opts), signal)
      if (!access || !accountId) throw new dshLlm.LlmError('Selected Codex account unavailable; choose another account or sign in again', 'AUTH_FAILED')
      rememberTokenAccount(access, id)
      const catalog = binding.catalog
      if (!catalog.snapshotTime() || Date.now() - catalog.snapshotTime() > 300_000) await catalog.refresh({ signal })
      if (!catalog.getModels().some(item => item.id === model)) throw new dshLlm.LlmError('Model unavailable for the selected Codex account', 'UNKNOWN_MODEL')
      return { access, accountId, catalog }
    },
  })
  ctx.on('session/event', (session, event) => {
    responseScopes.event(session,event)
    if (event.type === 'model/selection') connectorSessions.modelChanged(session)
    reasoning.sessionEvent(session, event)
  })
  ctx.effect(() => () => connection.dispose())

  const provider = openaiCodexSubscriptionProvider({
    tasks,
    ultra,
    persistent,
    connection,
    compaction,
    reasoning,
    resolveConversationPreferences: resolveRequestPreferences,
    resolveCustomInstructions: () => settings.get()[CUSTOM_INSTRUCTIONS_FIELD],
    resolveInputImageDetail: () => settings.get()[INPUT_IMAGE_DETAIL_FIELD],
    resolveReasoningSummary: () => settings.get()[REASONING_SUMMARY_FIELD],
    resolveContextMode: () => normalizeContextMode(settings.get()[CONTEXT_MODE_FIELD]),
    resolveCustomContextWindow: modelKey => {
      const overrides = readCapabilitySettings(settings.get())[CUSTOM_CONTEXT_OVERRIDES_FIELD]
      if (Object.hasOwn(overrides, modelKey)) return overrides[modelKey]
      const field = CUSTOM_CONTEXT_MODEL_FIELDS[modelKey]
      if (field === undefined) return undefined
      return normalizeCustomContextWindow(settings.get()[field] ?? CUSTOM_CONTEXT_MODEL_DEFAULTS[modelKey], CUSTOM_CONTEXT_MODEL_CAPS[modelKey])
    },
    resolveReviewModel: () => settings.get().reviewModel,
    resolveAttachments: () => ctx.get?.('attachments'),
    resolveSessionMessages: sessionId => ctx.get?.('sessions')?.get?.(sessionId)?.deriveMessages?.() ?? [],
    resolveCacheSession: forkCacheSessions.resolve,
    resolveFileText: ref => { try { return ctx.llm.fileRequestText?.(ref) } catch { return undefined } },
    // The picker lists global models; request-time tiers and review routes must
    // instead be permitted by the credential that will actually be sent.
    catalog: {
      getModels: () => modelCatalog.getModels(),
      metadata: id => (inference.current()?.catalog ?? modelCatalog).metadata(id),
      reviewModel: id => (inference.current()?.catalog ?? modelCatalog).reviewModel(id),
    },
    runNetwork: network.run,
    runOAuthRefresh: network.refreshOAuth,
    beginModelAttempt: network.beginModelAttempt,
    resolveAccountForToken,
    onUnknownAccountToken: () => {
      if (accountProxyStore.hasAccountProxies()) {
        throw Object.assign(new Error('Codex account proxy is unreachable; host network fallback is blocked for account isolation'), { code: 'ERR_PROXY_UNAVAILABLE' })
      }
    },
    onRequestAccount: async ({ sessionId, apiKey }) => {
      const entry = requestAccountBySession.get(sessionId)
      if (!entry || entry.confirmed) return
      const accountId = await resolveAccountForToken(apiKey)
      if (requestAccountBySession.get(sessionId) === entry) {
        inference.record(sessionId, accountId)
        entry.accountId = accountId
        entry.confirmed = true
      }
    },
  })
  const authModels = createModels({ credentials: store })
  authModels.setProvider(provider)
  resolveAuth = options => authModels.getAuth(PROVIDER, options)

  const profile = Object.freeze({
    provider: PROVIDER,
    displayName: 'ChatGPT subscription',
    piProvider: provider,
    configuredMaxTokens: new Map(),
    modelErrors: new Map(),
    maxRequestImageBytes: MAX_REQUEST_IMAGE_BYTES,
    maxRequestImages: MAX_REQUEST_IMAGES,
    imageOffloadCountQuantum: IMAGE_OFFLOAD_COUNT_QUANTUM,
    requestImagePixelBudget: REQUEST_IMAGE_PIXEL_BUDGET,
    requestImageMaxBytes: REQUEST_IMAGE_MAX_BYTES,
    maxImageBytes: REQUEST_IMAGE_MAX_BYTES,
    requestImageBudgetCount: MAX_REQUEST_IMAGES,
    // pi-ai owns prompt_cache_key and encrypted reasoning replay. The explicit
    // profile values make the subscription cache contract auditable.
    cacheRetention: 'short',
    // The request-local connection policy upgrades this only when opted in.
    transport: 'sse',
  })
  // Retries are DSH's own: this only hands its retry layer the policy the person chose.
  const retryProfile = choice => {
    const retryPolicy = retryPolicyFor(choice, dshLlm.resolveRetryPolicy)
    return retryPolicy === undefined ? {} : { retryPolicy }
  }
  let profileKey
  let profileSnapshot
  const profiles = () => {
    const current = settings.get()
    const streamIdleTimeoutMinutes = normalizeStreamIdleTimeoutMinutes(current[STREAM_IDLE_TIMEOUT_MINUTES_FIELD])
    const retryChoice = normalizeRetryPolicy(current[RETRY_POLICY_FIELD])
    const key = JSON.stringify([modelCatalog.revision(), streamIdleTimeoutMinutes, retryChoice, normalizeContextMode(current[CONTEXT_MODE_FIELD]), current[CUSTOM_CONTEXT_OVERRIDES_FIELD], ...Object.values(CUSTOM_CONTEXT_MODEL_FIELDS).map(field => current[field])])
    if (key !== profileKey) {
      profileKey = key
      profileSnapshot = new Map([[PROVIDER, Object.freeze({ ...profile, streamIdleTimeoutMs: streamIdleTimeoutMinutes * 60 * 1000, ...retryProfile(retryChoice) })]])
    }
    return profileSnapshot
  }

  const currentAgent = () => ctx.get?.('agents')?.currentInitiator?.()
  const latestLuna = () => latestCodexLuna(modelCatalog.getModels())
  const resolveWebModel = () => {
    const request = currentAgent()?.session.requestContext?.()
    return (request?.provider === PROVIDER ? request.model : undefined) || latestLuna()
  }
  const webWiring = registerPluginWebWiring({
    ctx,
    settings,
    store,
    resolveAuth: options => resolveAuth(options),
    network,
    resolveWebModel,
    currentAgent,
    providerId: PROVIDER,
    diagnosticLog,
  })
  const modelPins = () => {
    const pins = new Map()
    try {
      for (const session of ctx.get?.('sessions')?.list?.() ?? []) {
        const route = session.requestContext?.()
        if (route?.provider === PROVIDER && typeof route.model === 'string') pins.set(route.model, 'session')
      }
    } catch {}
    const selection = defaultModel.status()
    if (selection.managed) pins.set(selection.model, 'default')
    return pins
  }
  const preferences = createPluginPreferencesService({
    modelPins, persistent,
    ctx,
    settings,
    modelCatalog,
    subagentCatalog,
    subagentCli,
    getSubagentBackend: () => subagentBackend,
    subagentDefaults,
    provider,
    ultra,
    accountVault,
    webSettings: webWiring.webSettings,
    nativeWebSettings: webWiring.nativeWebSettings,
    fetchRoutingAvailable: webWiring.fetchRoutingAvailable,
    fetchOrderSettings: webWiring.fetchOrderSettings,
    runWithWebSyncLock: webWiring.runWithWebSyncLock,
    ensureWebSettingsReady: webWiring.ensureWebSettingsReady,
  })

  ctx.inject(['subagents', 'subprocess', 'sandboxPolicy'], scoped => {
    const instance = createSubscriptionSubagent({
      nativeMonitor,
      ctx: scoped,
      nativeHome: dshHomePath('state', 'codex-subscription', 'native-subagent'),
      resolveAuth,
      store,
      childBinding: async parent => {
        const id = await inference.pickChild(parent.session)
        return id ? accountBinding(id) : undefined
      },
      vault: accountVault,
      withAccount: network.withAccount,
      refresh: provider.auth.oauth.refresh,
      resolveProxy: opts => network.resolveProxyForAccount(opts),
      loadRuntime: () => loadSubagentRuntime({ cli: subagentCli, settings: settings.get() }),
      maintenance: runtimeManagement.blocked,
      defaults: subagentDefaults,
      parentSpeed,
      reportSpeed: (id, parent, child) => tasks.speeds(id, settings.get().speedMode ?? 'standard', parent, child),
      modelMetadata: async (id, signal) => {
        if (!subagentCatalog.metadata(id)) await subagentCatalog.refresh({ signal }).catch(() => signal.throwIfAborted())
        return subagentCatalog.metadata(id)
      },
    })
    scoped.subagents.registerProvider(instance.provider)
    scoped.effect(() => installNativeActivityBridge(scoped.subagents, nativeMonitor, message => scoped.logger.warn(message)),
      'codex-subscription: external activity')
    const switcher = createSubagentBackendSwitcher({
      entries: () => [...scoped.loader.entries(), ...presetEntries(scoped)],
      prepare: instance.prepare,
      hostVersion,
      persist: mode => settings.update({ subagentBackend: mode }),
    })
    // Web presets mount their scoped tool rows lazily, after the settings page.
    const unconfigure = scoped.on('internal/config', subagentConfigListener(switcher), { global: true })
    scoped.effect(
      () => installMixedRouting(
        scoped.subagents,
        instance.provider,
        switcher,
        () => scoped.get?.('subagentModelSelection'),
        message => scoped.logger?.warn?.(message),
        () => settings.get().subagentNativeFallback !== false,
      ),
      'codex-subscription: route explicit non-Codex subtasks to spawn',
    )
    let requested = 'dsh'
    const select = async (mode, options) => {
      requested = mode
      try { await switcher.select(mode, options) } catch (error) { requested = settings.get().subagentBackend ?? 'dsh'; throw error }
    }
    subagentBackend = {
      select, activeCount: instance.activeCount,
      canSpawn: typeof scoped.subprocess?.spawn === 'function',
      policy: typeof scoped.sandboxPolicy?.resolve === 'function',
    }
    const sync = value => {
      const mode = value.subagentBackend ?? 'dsh'
      if (mode !== requested) void select(mode, { validate: false }).catch(() => scoped.logger.warn('Could not switch the subscription subagent backend'))
    }
    void scoped.loader.await().then(() => sync(settings.get())).catch(() => scoped.logger.warn('Could not initialize the subscription subagent backend'))
    const unwatch = settings.watch(sync)
    scoped.effect(() => async () => {
      unwatch()
      unconfigure()
      subagentBackend = undefined
      instance.dispose()
      await switcher.dispose()
    }, 'codex-subscription: subagent backend')
  })

  const adapterAuth = Object.freeze({
    credentials: store,
    authContext: Object.freeze({ env: async () => undefined, fileExists: async () => false }),
  })
  ctx.effect(() => watchImageTool(settings, () => ctx.tools.register(createCodexImageTool({
    recoveryImages, tasks,
    getFeatures: () => settings.get(),
    allowed: sessionId => settings.get().otherModels !== 'off'
      || ctx.get?.('sessions')?.get?.(sessionId)?.requestContext?.()?.provider === PROVIDER,
    getAuth: resolveAuth,
    readCredential: options => store.read(PROVIDER, options),
    attachments: ctx.attachments,
    resolveSession: sessionId => ctx.get?.('sessions')?.get?.(sessionId),
    getSessionMessages: sessionId => ctx.get?.('sessions')?.get?.(sessionId)?.deriveMessages?.() ?? [],
    originalImages,
    fetch: (input, init) => network.fetch('image', input, init),
  }))), 'codex-subscription: image tool availability')
  const directSkydive = process.platform === 'win32' ? createDirectSkydive({
    enabled: () => settings.get().skydive === 'on' && settings.get().skydiveWindowsMode === 'direct',
    identity: session => liveSession(session.id) === session ? inference.identity(session).id : undefined,
    exchange: async (account, sdp, signal) => {
      const binding = accountBinding(account)
      const credential = await readSubscriptionCredentials(binding.resolveAuth, options => binding.store.read(PROVIDER, options), signal)
      return skydiveAnswer(sdp, credential, (url, init) => network.withAccount(account,
        () => network.fetch('connectors', url, init, { accountId: account })), signal)
    },
  }) : undefined
  ctx.effect(() => watchSkydive(ctx, settings, { direct: directSkydive }), 'codex-subscription: Skydive')

  const connectorSelection = (value = settings.get()) => ({
    account: value[CONNECTOR_ACCOUNT_FIELD] ?? DEFAULT_CONNECTOR_ACCOUNT,
    mode: normalizeConnectorMode(value[CONNECTORS_FIELD]),
  })
  const createAccountModels = credentials => {
    const accountModels = createModels({ credentials })
    accountModels.setProvider(provider)
    return accountModels
  }
  const connectorSessions = createConnectorSessions({
    directory: preferencesRoot && join(preferencesRoot, 'state', 'codex-subscription', 'connector-sessions'),
    settings: { get: settings.get, writable: () => ctx.settings.writable !== false },
    live: liveSession, resolve: resolvePreferenceSession, vault: accountVault, inference,
    aliases: accountAliases,
    providerOf(session, preview) {
      const request = session.requestContext?.()?.provider ?? session.requestHeader?.()?.config?.provider
      if (!preview) return request
      // The picker may already show a pending selection before the first model call.
      return ctx.get?.('agents')?.get?.(session.id)?.model?.current?.()?.provider ?? request
        ?? ctx.get?.('agentDefaultModel')?.currentSelection?.()?.provider
    },
  })
  const connectorOptions = {
    vault: accountVault,
    getSelection: connectorSessions.selection,
    runForAccount: network.withAccount,
    createAuth: id => {
      const accountModels = createAccountModels(accountCredentialStore(accountVault, id, OAUTH_EXPIRY_SKEW_MS, network.withAccount))
      return async ({ signal }) => {
        try { return await network.withAccount(id, () => accountModels.getAuth(PROVIDER, { signal })) }
        catch {
          signal?.throwIfAborted()
          throw new Error('Could not authorize the selected ChatGPT connector account; check the connection or renew its sign-in')
        }
      }
    },
    fetch: (input, init) => network.fetch('connectors', input, init),
  }
  const connectorAccounts = createConnectorAccountRouter(connectorOptions)
  const soundAccounts = createConnectorAccountRouter({
    ...connectorOptions,
    getSelection(session) {
      if (liveSession(session.id) !== session) throw new Error('Sound session unavailable')
      const selection = connectorSessions.selection(session)
      const { revision } = inference.identity(session)
      return { mode: selection.mode, account: inference.pin(session) || '', revision: selection.revision + '/' + revision }
    },
  })
  const soundPlayback = createSoundPlayback({ liveSession, get: name => ctx.get?.(name) })
  ctx.effect(() => soundPlayback.clear, 'codex-subscription: release audio preview')
  const sound = createSoundTool({
    get: name => ctx.get?.(name),
    async open(signal, session) {
      await connectorSessions.ready(session)
      await inference.quotaTarget(session.id, signal)
      return soundAccounts.open(signal, session)
    },
    fetch: (accountId, url, init, isAllowedHost) => network.withAccount(accountId,
      () => network.fetch('connectors', url, init, { accountId, isAllowedHost })),
  })
  ctx.effect(() => {
    let disposers = []
    const sync = (value, previous) => {
      const selection = connectorSelection(value)
      if (previous !== undefined) {
        const before = connectorSelection(previous)
        if (selection.account !== before.account || selection.mode !== before.mode || value.otherModels !== previous.otherModels ||
            value.sessionConnectors !== previous.sessionConnectors) {
          connectorSessions.invalidate()
          connectorAccounts.clear()
          soundAccounts.clear()
        }
      }
      const on = selection.mode !== 'off'
      if (on && disposers.length === 0) {
        disposers = [...createConnectorTools({
          open: async (signal, session) => {
            await connectorSessions.ready(session)
            return connectorAccounts.open(signal, session)
          },
          allowed: () => webWiring.servesCurrentModel(),
          getApproval: () => ctx.get?.('approval'),
        }), sound].map(tool => ctx.tools.register(tool))
      } else if (!on && disposers.length > 0) {
        for (const dispose of disposers) dispose()
        disposers = []
      }
    }
    sync()
    const unwatch = settings.watch(sync)
    return () => { unwatch(); connectorAccounts.clear(); soundAccounts.clear(); for (const dispose of disposers) dispose(); disposers = [] }
  }, 'codex-subscription: ChatGPT connectors')

  const adapter = new PiAiAdapter({
    profiles,
    resolveApiKey: async () => {
      const bound = inference.current()
      if (bound) return bound.access
      let resolved
      try { resolved = await resolveAuth() }
      catch (error) {
        // DSH lists models by resolving the route's key; signed out has to read as "no credential".
        if (error?.code === 'MISSING_CREDENTIAL') throw new dshLlm.LlmError('ChatGPT subscription is not signed in', 'MISSING_CREDENTIAL')
        throw new dshLlm.LlmError('ChatGPT subscription authorization failed', 'AUTH_FAILED')
      }
      if (typeof resolved?.auth.apiKey !== 'string' || resolved.auth.apiKey.length === 0) {
        throw new dshLlm.LlmError('ChatGPT subscription is not signed in', 'MISSING_CREDENTIAL')
      }
      await resolveAccountForToken(resolved.auth.apiKey)
      return resolved.auth.apiKey
    },
    auth: adapterAuth,
    resolveAttachments: () => ctx.get?.('attachments'),
  })
  // Hiding a model means "do not use it": the host directory drops hidden models, except those a session, the default or a plugin setting still uses.
  const hiddenDirectory = createHiddenModelDirectory({
    provider: PROVIDER,
    disabled: () => normalizeDisabledModels(settings.get()[DISABLED_MODELS_FIELD]),
    pinned: () => [...modelPins().keys()],
    fallback: () => { const selection = defaultModel.status(); return selection.managed ? selection.model : undefined },
    emit: () => ctx.llm.emitAdaptersUpdated?.(),
  })
  ctx.effect(() => settings.watch((value, previous) => hiddenDirectory.settingsChanged(normalizeDisabledModels(value[DISABLED_MODELS_FIELD]), normalizeDisabledModels(previous[DISABLED_MODELS_FIELD]))), 'codex-subscription: hidden model directory')
  ctx.effect(() => ctx.on?.('session/event', (_session, event) => { if (event?.type === 'request/context') hiddenDirectory.dependenciesChanged() }), 'codex-subscription: hidden model dependencies')
  ctx.effect(() => settings.watch((value, previous) => {
    if (JSON.stringify(value.modelReasoningEfforts) !== JSON.stringify(previous.modelReasoningEfforts)
      || hiddenEfforts(value.hiddenEfforts).join() !== hiddenEfforts(previous.hiddenEfforts).join() || normalizeDefaultReasoningEffort(value[DEFAULT_REASONING_EFFORT_FIELD]) !== normalizeDefaultReasoningEffort(previous[DEFAULT_REASONING_EFFORT_FIELD])) ctx.llm.emitAdaptersUpdated?.()
  }), 'codex-subscription: default reasoning effort')
  ctx.effect(() => {
    const lifetime = new AbortController()
    const observed = observeAdapter(reasoning.wrapAdapter(compaction.wrapAdapter(provider.wrapRetryAdapter(adapter))), provider)
    const defaults = withDefaultReasoningEffort(persistent.wrapAdapter(ultra.wrapAdapter(observed)), {
      hidden: () => hiddenEfforts(settings.get().hiddenEfforts),
      preference: id => preferredEffort(settings.get(), id),
      modelDefault: id => modelCatalog.metadata(id)?.defaultReasoningEffort,
    })
    const readyAdapter = withModelCatalogReady(hiddenDirectory.wrap(defaults), modelCatalog, { signal: lifetime.signal })
    const disposeAdapter = ctx.llm.registerAdapter([PROVIDER], inference.wrap(readyAdapter))
    // Defer credential work until the synchronous apply() has installed resolveAuth.
    void Promise.resolve().then(() => modelCatalog.refresh({ signal: lifetime.signal }))
      .catch(error => { if (!lifetime.signal.aborted) ctx.logger?.debug?.('could not refresh Codex model catalog (%s)', error?.code ?? error?.name ?? 'unknown error') })
    return () => {
      lifetime.abort()
      disposeAdapter?.()
      modelCatalog.clear()
    }
  }, 'codex-subscription: official model catalog')

  const auth = createCodexAuthService(authModels, store, {
    runLogin: (operation, context) => network.run('login', operation, { accountId: context?.renewId ?? null }),
    accountVault,
    createLoginModels: credentials => {
      const loginModels = createModels({ credentials })
      loginModels.setProvider(provider)
      return loginModels
    },
  })
  const coordinator = new CodexLoginCoordinator(auth)
  const remoteImages = createRemoteImageAssets({
    credentials: ({ signal }) => readSubscriptionCredentials(resolveAuth, options => store.read(PROVIDER, { ...options, signal }), signal),
    fetch: (input, init) => network.fetch('remote', input, init, {
      isAllowedHost: host => host === 'chatgpt.com' || /(?:^|\.)(?:blob\.core\.windows\.net|oaiusercontent\.com|openai\.com)$/u.test(host),
    }),
    stateFile: dshHomePath('state', 'codex-subscription', 'remote-images.json'),
  })
  const remoteBridge = createDshRemoteControl({
    controller: () => ctx.get?.('sessionController'),
    agents: () => ctx.get?.('agents'),
    permissions: () => ctx.get?.('permissionPresets'),
    workspaces: () => ctx.get?.('workspaceRegistry'),
    attachments: () => ctx.attachments,
    remoteImages,
    usage: () => usageReader,
    usageProfile: () => usageProfileReader,
    projections: () => ctx.get?.('sessionProjections'),
    skills: () => ctx.get?.('skills'),
    commands: () => ctx.get?.('commands'),
    llm: () => ctx.llm,
    modelController: () => ctx.get?.('modelController'),
    modelMetadata: (provider, model) => provider === PROVIDER ? modelCatalog.metadata(model) : undefined,
    historySource: createRemoteHistorySource({ query: () => ctx.get?.('sessionQuery') }),
    speed: {
      tiers: (provider, model) => provider === PROVIDER ? (modelCatalog.metadata(model)?.serviceTiers ?? []) : [],
      current: session => sessionPrefs.forRequest(session).speedMode,
      set: (mode, session) => sessionPrefs.update(session, { [SPEED_MODE_FIELD]: mode }),
      temporary: sessionPrefs.temporary,
    },
    trace: entry => { try { remoteControl.host.note(entry) } catch { /* diagnostics only */ } },
    userAgent: USER_AGENT,
    configFile: dshHomePath('state', 'codex-subscription', 'remote-config.json'),
    voice: {
      WebSocket,
      recovery: createVoiceTranscriptRecovery(dshHomePath('state', 'codex-subscription', 'voice-transcript-recovery')),
      resultStore: createVoiceResultStore(dshHomePath('state', 'codex-subscription', 'voice-results')),
      flushSession: session => ctx.get?.('sessions')?.flush?.(session),
      resolveProxy: opts => network.resolveProxyForAccount(opts),
      fetch: (input, init) => network.fetch('voice', input, init),
      credentials: signal => readSubscriptionCredentials(resolveAuth, options => store.read(PROVIDER, { ...options, signal }), signal),
      classifyHangUp: createVoiceHangupClassifier({
        stream: request => ctx.llm.stream(request),
        provider: PROVIDER,
        model: () => latestLuna() ?? (modelCatalog.getModels().some(model => model.id === 'gpt-5.4-mini') ? 'gpt-5.4-mini' : 'gpt-6-luna'),
      }),
    },
  })
  ctx.effect(() => () => remoteBridge.close())
  remoteControl = createRemoteControl({
    credentials: signal => readSubscriptionCredentials(resolveAuth, options => store.read(PROVIDER, { ...options, signal }), signal),
    activeAccountId: () => accountVault.activeId(),
    accountForAccessToken: token => accountVault.accountForAccessToken(token),
    WebSocket,
    fetch: (input, init) => network.fetch('remote', input, init),
    resolveProxy: opts => network.resolveProxyForAccount(opts),
    stateFile: dshHomePath('state', 'codex-subscription', 'remote-control.json'),
    debugFile: dshHomePath('state', 'codex-subscription', 'remote-debug.jsonl'),
    hostName: `DSH (${hostname()})`,
    userAgent: USER_AGENT,
    // Only for acceptance runs against a local stand-in relay; anything but chatgpt.com or a loopback address is refused.
    base: process.env.DSH_CODEX_REMOTE_BASE || undefined,
    methods: remoteBridge.methods,
    onActive: (_client, notify) => remoteBridge.adopt(notify),
    onClose: (_client, notify) => remoteBridge.forget(notify),
    onStop: remoteBridge.clearUploads,
  })
  ctx.on('agent/assistant-stream', ({ agent, frame }) => { try { remoteBridge.onStream(agent?.session, frame) } catch { /* the phone view must never disturb the session */ } })
  ctx.on('session/event', (session, event) => { try { remoteBridge.onSessionEvent(session, event) } catch { /* the phone view must never disturb the session */ } })
  // Prepended: the DSH window answers these too and would otherwise claim them before the phone sees them.
  ctx.on('approval/request', (request, next) => { try { return remoteBridge.onApproval(request, next) } catch { return next() } }, { prepend: true })
  ctx.on('user-questions/request', (request, next) => { try { return remoteBridge.onQuestion(request, next) } catch { return next() } }, { prepend: true })
  ctx.effect(() => {
    let wanted = false
    const follow = value => {
      const next = value.remoteControl === 'on'
      if (next === wanted) return
      wanted = next
      void (next ? remoteControl.enable() : remoteControl.disable()).catch(error => ctx.logger?.debug?.('Remote Control: %s', error?.code ?? error?.message))
    }
    follow(settings.get())
    const unwatch = settings.watch(follow)
    return () => { unwatch(); void remoteControl.disable().catch(() => {}) }
  }, 'codex-subscription: Remote Control host')

  const baseUsageReader = createCodexUsageReader({
    getAuth: resolveAuth,
    readCredential: options => store.read(PROVIDER, options),
    fetch: (input, init) => network.fetch('quota', input, init),
    onObserved: ({ access, usage, error, observedAt }) => {
      const epoch = passiveLifecycleEpoch
      if (usage && access) {
        void resolveAccountForToken(access).then(id => {
          if (id && epoch === passiveLifecycleEpoch) passiveQuota.observeUsage(id, usage)
        }).catch(() => {})
      } else if (error) {
        void accountVault.activeId().then(id => {
          if (id && epoch === passiveLifecycleEpoch) passiveQuota.observeError(id, error, observedAt)
        }).catch(() => {})
      }
    },
  })
  const planHistoryReader = createPlanHistoryReader({ getAuth: resolveAuth, readCredential: options => store.read(PROVIDER, options), fetch: (input, init) => network.fetch('quota', input, init) })
  const usageProfileReader = createUsageProfileReader({ getAuth: resolveAuth, readCredential: options => store.read(PROVIDER, options), fetch: (input, init) => network.fetch('quota', input, init) })
  const usageReader = createQuotaForecastReader({
    reader: baseUsageReader,
    enabled: () => normalizeQuickQuotaMode(settings.get()[QUICK_QUOTA_MODE_FIELD], settings.get()[LEGACY_QUICK_QUOTA_FIELD]) === QUICK_QUOTA_MODE_FORECAST,
    scope: async () => await accountVault?.activeId() ?? 'legacy',
    stateStore: new QuotaForecastStateStore({ filename: dshHomePath('state', 'codex-subscription', 'quota-forecast.json') }),
  })
  ctx.effect(() => {
    let forecasting = false
    const warmForecast = (value, previous) => {
      const next = normalizeQuickQuotaMode(value[QUICK_QUOTA_MODE_FIELD], value[LEGACY_QUICK_QUOTA_FIELD]) === QUICK_QUOTA_MODE_FORECAST
      if (!next) {
        if (forecasting) void usageReader.clear().catch(error => ctx.logger?.debug?.('could not clear Codex quota forecast: %s', error.message))
        forecasting = false
        return
      }
      // Saving the time display or failover threshold must not trigger a new quota request.
      if (forecasting && (value[DATE_TIME_FORMAT_FIELD] !== previous[DATE_TIME_FORMAT_FIELD]
        || value[SHOW_QUOTA_COUNTDOWN_FIELD] !== previous[SHOW_QUOTA_COUNTDOWN_FIELD]
        || value[ACCOUNT_FAILOVER_THRESHOLD_FIELD] !== previous[ACCOUNT_FAILOVER_THRESHOLD_FIELD])) return
      forecasting = true
      void usageReader.read().catch(error => ctx.logger?.debug?.('could not warm Codex quota forecast: %s', error.message))
    }
    warmForecast(settings.get())
    const unwatch = settings.watch(warmForecast)
    return () => { unwatch(); usageReader.clearCache() }
  }, 'codex-subscription: quota forecast warm-up')

  const resetCreditService = createCodexResetCreditService({ getAuth: resolveAuth, readCredential: options => store.read(PROVIDER, options), usageReader, fetch: (input, init) => network.fetch('quota-reset', input, init) })
  const sketchBridge = createSketchAgentBridge({ enabled: () => settings.get().imageSketchAgent && settings.get().imageSketch && settings.get().imageEditing })
  ctx.effect(() => {
    let dispose
    const sync = () => {
      const value = settings.get()
      if (value.imageSketchAgent && value.imageSketch && value.imageEditing) {
        dispose ??= ctx.tools.register(createSketchAgentTool(sketchBridge, ctx.attachments, sessionId => ctx.get?.('sessions')?.get?.(sessionId)?.deriveMessages?.() ?? []))
      } else {
        dispose?.(); dispose = undefined; sketchBridge.dispose()
      }
    }
    sync()
    const unwatch = settings.watch(sync)
    return () => { unwatch(); dispose?.(); sketchBridge.dispose() }
  }, 'codex-subscription: native sketch tool')
  const accountUsageReader = createAccountUsageReader({
    vault: accountVault,
    createModels: createAccountModels,
    fetch: (input, init) => network.fetch('quota', input, init),
    expirySkewMs: OAUTH_EXPIRY_SKEW_MS,
    runForAccount: network.withAccount,
    onObserved: ({ accountId, usage, error, observedAt }) => {
      if (usage) passiveQuota.observeUsage(accountId, usage)
      else if (error) passiveQuota.observeError(accountId, error, observedAt)
    },
  })
  const desktopVoice = withEndCallTool(remoteBridge.desktopVoice, tool => ctx.tools.register(tool))
  const nativeVoice = createNativeVoiceHost({ desktopVoice, log: diagnosticLog })
  ctx.effect(() => {
    const close = () => { void nativeVoice.close().catch(() => diagnosticLog.warn('voice-native', 'native call cleanup is waiting for a cancelled start')) }
    const sync = () => { if (settings.get().voiceCall !== 'on') close() }
    const unwatch = settings.watch(sync)
    return () => { unwatch(); close() }
  })
  const voicePreview = createVoicePreview({
    fetch: (input, init) => network.fetch('voice', input, init, {
      standardHttps: true,
      isAllowedHost: host => host === 'chatgpt.com' || /(?:^|\.)oaistatic\.com$/u.test(host),
    }),
    credentials: signal => readSubscriptionCredentials(resolveAuth, options => store.read(PROVIDER, { ...options, signal }), signal),
    userAgent: USER_AGENT,
  })
  ctx.effect(() => () => voicePreview.clear())
  const composerPredictions = createComposerPredictions({
    fetch: (input, init) => network.fetch('predictions', input, init, { standardHttps: true }),
    credentials: signal => readSubscriptionCredentials(resolveAuth, options => store.read(PROVIDER, { ...options, signal }), signal),
    modelAvailable: id => provider.getModels().some(model => model.id === id),
    enabled: () => settings.get().composerPredictions === 'on',
    userAgent: USER_AGENT,
  })
  ctx.effect(() => () => composerPredictions.clear())
  ctx.effect(() => settings.watch(value => { if (value.composerPredictions !== 'on') composerPredictions.clear() }))

  let previousAccount
  let accountTransitionEpoch = 0
  const clearAccountCaches = () => {
    previousAccount = undefined
    accountTransitionEpoch += 1
    tasks.clear()
    recoveryImages.clear()
    void remoteControl.resetAccount().catch(() => {})
    remoteBridge.clearUploads(); subagentCatalog.clear(); usageProfileReader.clear(); voicePreview.clear(); composerPredictions.clear()
  }
  const quotaProbe = createQuotaProbe({ vault: accountVault, accountBinding, network, accountUsageReader })
  ctx.effect(() => () => quotaProbe.cancel(), 'codex-subscription: cancel manual probes')
  const { accountFailover, quotaRetryHandler } = registerPluginFailoverWiring({
    onAutoSwitch: (from, to, cause, meta) => {
      previousAccount = { from, to, cause, ...(Number.isInteger(meta?.threshold) ? { threshold: meta.threshold } : {}), time: Date.now() }
    },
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
    providerId: PROVIDER,
    requestAccountBySession,
    closeConnections: () => { connection.dispose({ drain: true, preservePinned: true }); network.drainModelProxyPool?.() },
    onAccountChanged: () => {
      clearAccountCaches()
      connectorAccounts.activeChanged()
      soundAccounts.activeChanged()
    },
    onCleanupFailure: () => diagnosticOperations.record('account/cleanup', 'failed'),
    diagnosticLog,
  })

  const subscriptionHandler = createSubscriptionRpcHandler({
    nativeMonitor,
    previousAccount: () => previousAccount,
    quotaProbe,
    accountEpoch: () => accountTransitionEpoch,
    recoveryImages, liveSession,
    sleepMonitor: persistent.monitor,
    tasks,
    directSkydive,
    checkSkydive: process.platform === 'win32' ? createSkydiveProbe(settings) : undefined,
    inspectSubagent: () => {
      const runtime = inspectRuntime()
      return {
        adapter: !!runtime.adapterInstalled, present: !!runtime.present,
        installed: !!runtime.installed, version: /^\d+\.\d+\.\d+[\w.-]{0,60}$/.test(runtime.version) ? runtime.version : undefined,
        spawn: !!subagentBackend?.canSpawn, policy: !!subagentBackend?.policy,
        models: subagentDefaults.list().length,
      }
    },
    accountProxyStore,
    accountVault,
    accountAliases,
    inferenceAccounts: inference,
    authHandler: createCodexRpcHandler(coordinator, { openExternal: openCodexAuthUrl }),
    usageReader,
    accountUsageReader,
    connectorSessions,
    planHistoryReader,
    usageProfileReader,
    resetCreditService,
    preferences,
    sessionPreferences: { ...sessionPrefs, resolve: resolvePreferenceSession },
    defaultModel,
    runtimeManagement,
    remoteControl,
    desktopVoice,
    nativeVoice,
    voicePreview,
    composerPredictions,
    onAccountChanged: (endpoint, id) => {
      if (endpoint === 'account/remove') {
        clearBindings(id)
        passiveLifecycleEpoch += 1
        passiveQuota.remove(id)
      }
      if (endpoint === 'logout' || endpoint === 'login/status') {
        clearBindings()
        passiveLifecycleEpoch += 1
        passiveQuota.clear()
      }
      clearAccountCaches(); quotaRetryHandler.notifyAccountChanged(); accountFailover.clear(endpoint === 'account/select' ? id : undefined)
      if (endpoint === 'account/remove' && typeof id === 'string') void accountProxyStore.removeAccount(id).catch(() => {})
      if (endpoint === 'logout') void accountProxyStore.clearAccounts().catch(() => {})
      if (endpoint === 'account/select') { connectorAccounts.activeChanged(); soundAccounts.activeChanged() }
      else { connectorAccounts.clear(); soundAccounts.clear() }
    },
    diagnosticsReader: () => createSubscriptionDiagnostics({ auth, preferences, login: coordinator.supportState(), network, modelCatalog, connection, compaction, review: provider, operations: diagnosticOperations, runtimeManagement, storage: () => usageReader.storage(), tools: ctx.tools }),
    onCleanupFailure: () => diagnosticOperations.record('account/cleanup', 'failed'),
    modelCatalog,
    subagentCatalog,
    closeConnections: endpoint => {
      if (endpoint === 'account/select') connection.dispose({ drain: true, preservePinned: true })
      else connection.dispose()
      network.drainModelProxyPool?.()
    },
    originalImages, soundPlayback,
    resolveInheritedOriginal: (sessionId, assetId) => inheritedOriginalImageRef(ctx.get?.('sessions')?.get?.(sessionId), assetId),
  })
  const handler = diagnosticOperations.wrap((endpoint, payload, signal) => endpoint.startsWith('sketch/') ? sketchBridge.rpc(endpoint, payload) : subscriptionHandler(endpoint, payload, signal))

  ctx.effect(() => ctx.tools.register(createSubscriptionPreferencesTool(handler, () => ctx.get?.('approval'), responseScopes)), 'codex-subscription: response preferences tool')
  ctx.effect(() => ctx.tools.register(createCodexQuotaTool({
    rpc: handler, liveSession, epoch: () => accountTransitionEpoch, quotaTarget: inference.quotaTarget,
    allowed: session => settings.get().otherModels !== 'off' || session.requestContext?.()?.provider === PROVIDER,
  })), 'codex-subscription: quota tool')
  ctx.inject(['connection'], connectionContext => connectionContext.effect(
    () => registerSubscriptionTransport(connectionContext.connection, handler),
    'codex-subscription: DSH-trusted account RPC',
  ))
}

export { createCodexAuthService, DshOAuthCredentialStore } from './credential-store.js'
export { createSubscriptionDiagnostics } from './diagnostics.js'
export { normalizeContextMode, normalizeCustomContextWindow } from './settings-contract.js'
export { createDefaultModelController, DEFAULT_MODEL_PROVIDER } from './default-model.js'
export { assertCodexAuthUrl, commandForCodexAuthUrl, openCodexAuthUrl } from './external-url.js'
export { CodexLoginCoordinator, createCodexRpcHandler } from './login-coordinator.js'
export { CODEX_USAGE_URL, createCodexUsageReader, parseCodexUsage } from './usage.js'
export { CODEX_RESET_CONSUME_URL, CODEX_RESET_CREDITS_URL, createCodexResetCreditService } from './reset-credits.js'
export { CODEX_IMAGE_GENERATION_URL, CODEX_IMAGE_TOOL_NAME, createCodexImageTool, decodeCodexPng } from './codex-images.js'
