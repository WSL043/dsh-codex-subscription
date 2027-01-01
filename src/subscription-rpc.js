import { connectorAccess, validSource } from './connector-policy.js'
import { safeTimeline } from './activity-summary.js'
import { effortChoices, hiddenEfforts, modelEfforts } from './effort-visibility.js'
import { REQUEST_BLOCKED, SIGN_IN_RENEW, isAccessFailureMessage } from './http-failure.js'
import { PREFERENCE_FIELDS } from './preference-fields.js'
import {
  ACCOUNT_FAILOVER_FIELD,
  ACCOUNT_FAILOVER_THRESHOLD_FIELD,
  AUTO_QUOTA_RETRY_FIELD,
  CONNECTOR_ACCOUNT_FIELD,
  CUSTOM_CONTEXT_MODEL_CAPS,
  CUSTOM_CONTEXT_MODEL_FIELDS,
  CUSTOM_CONTEXT_WINDOW_FIELD,
  CUSTOM_INSTRUCTIONS_FIELD,
  CUSTOM_INSTRUCTIONS_LIMIT,
  DISABLED_MODELS_FIELD,
  MAX_CONNECTOR_ACCOUNT_LENGTH,
  OUTPUT_VERBOSITY_FIELD,
  SHOW_QUOTA_COUNTDOWN_FIELD,
  SPEED_MODE_FIELD,
  normalizeCustomContextWindow,
  normalizeDisabledModels,
  validAccountFailoverThreshold,
} from './settings-contract.js'
import { FETCH_ORDER_FIELD, FETCH_ORDER_RELOAD_REQUIRED, validateFetchOrder } from './fetch-order.js'
import { normalizeSubagentModel } from './subagent-defaults.js'
import { capabilityPatch } from './capability-settings.js'
import { ORIGINAL_IMAGE_CHUNK_BYTES, ORIGINAL_IMAGE_ID_PATTERN } from './image-original-contract.js'
import { applyAccountTransition } from './account-transition.js'

const ok = value => ({ ok: true, value })

const publicError = (code, message) => ({
  ok: false,
  error: { code, message, details: { issues: [] } },
})

const sortedIfList = value => JSON.stringify(Array.isArray(value) ? [...value].sort() : value)

const USAGE_KNOWN_ERRORS = new Set([
  'ChatGPT subscription is not signed in',
  'ChatGPT sign-in needs to be renewed',
  'Account proxy is unreachable',
  REQUEST_BLOCKED,
])

const RESET_CREDIT_KNOWN_ERRORS = new Set([
  ...USAGE_KNOWN_ERRORS,
  'No quota reset is available',
  'No usable quota reset is available',
  'The available quota reset expires too soon',
  'This quota reset confirmation is no longer valid',
  'This quota reset is already in progress',
  'Wait before confirming this quota reset',
  'You must acknowledge that one quota reset will be consumed',
  'The signed-in ChatGPT account changed',
])

const knownErrorMessage = (known, error, fallback) => {
  if (error?.code === 'ERR_PROXY_UNAVAILABLE') return 'Account proxy is unreachable'
  return error instanceof Error && (known.has(error.message) || isAccessFailureMessage(error.message))
    ? error.message
    : fallback
}

async function rpcAction(signal, run, onError) {
  try {
    signal?.throwIfAborted()
    return await run()
  } catch (error) {
    if (signal?.aborted) throw error
    return onError(error)
  }
}

/** True once the running settings report every written value; the host swaps its config shortly after a write. */
export async function settlesLive(preferences, patch, signal, { attempts = 8, delayMs = 75 } = {}) {
  const live = () => {
    const current = preferences.status()
    return Object.entries(patch).every(([field, value]) => field === FETCH_ORDER_FIELD
      ? JSON.stringify(current[field]) === JSON.stringify(value)
      : field === 'modelReasoningEfforts'
        ? sortedIfList(Object.entries(current[field] ?? {})) === sortedIfList(Object.entries(value))
        : sortedIfList(current[field]) === sortedIfList(value))
  }
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (live()) return true
    await new Promise(resolve => setTimeout(resolve, delayMs))
    signal?.throwIfAborted()
  }
  return live()
}

function buildPreferencePatch(payload) {
  const patch = capabilityPatch(payload)
  if (Object.hasOwn(payload ?? {}, CUSTOM_INSTRUCTIONS_FIELD)) {
    const instructions = payload[CUSTOM_INSTRUCTIONS_FIELD]
    if (typeof instructions !== 'string' || instructions.length > CUSTOM_INSTRUCTIONS_LIMIT) {
      return { error: publicError('internal', 'Invalid custom instructions preference') }
    }
    patch[CUSTOM_INSTRUCTIONS_FIELD] = instructions
  }
  if (Object.hasOwn(payload ?? {}, 'modelReasoningEfforts')) {
    const value = payload.modelReasoningEfforts
    const normalized = modelEfforts(value)
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(normalized).length !== Object.keys(value).length) {
      return { error: publicError('invalid-input', 'Invalid model reasoning defaults') }
    }
    patch.modelReasoningEfforts = normalized
  }
  if (Object.hasOwn(payload ?? {}, 'hiddenEfforts')) {
    const value = payload.hiddenEfforts
    if (!Array.isArray(value) || value.length >= effortChoices.length || hiddenEfforts(value).length !== value.length) {
      return { error: publicError('invalid-input', 'Invalid hidden reasoning levels') }
    }
    patch.hiddenEfforts = hiddenEfforts(value)
  }
  if (Object.hasOwn(payload ?? {}, DISABLED_MODELS_FIELD)) {
    const disabled = payload[DISABLED_MODELS_FIELD]
    if (!Array.isArray(disabled) || disabled.length > 100 || disabled.length !== normalizeDisabledModels(disabled).length) {
      return { error: publicError('internal', 'Invalid disabled models preference') }
    }
    patch[DISABLED_MODELS_FIELD] = disabled
  }
  if (Object.hasOwn(payload ?? {}, AUTO_QUOTA_RETRY_FIELD)) {
    if (typeof payload[AUTO_QUOTA_RETRY_FIELD] !== 'boolean') {
      return { error: publicError('internal', 'Invalid automatic quota retry preference') }
    }
    patch[AUTO_QUOTA_RETRY_FIELD] = payload[AUTO_QUOTA_RETRY_FIELD]
  }
  if (Object.hasOwn(payload ?? {}, ACCOUNT_FAILOVER_FIELD)) {
    if (typeof payload[ACCOUNT_FAILOVER_FIELD] !== 'boolean') {
      return { error: publicError('internal', 'Invalid account failover preference') }
    }
    patch[ACCOUNT_FAILOVER_FIELD] = payload[ACCOUNT_FAILOVER_FIELD]
  }
  if (Object.hasOwn(payload ?? {}, ACCOUNT_FAILOVER_THRESHOLD_FIELD)) {
    if (!validAccountFailoverThreshold(payload[ACCOUNT_FAILOVER_THRESHOLD_FIELD])) {
      return { error: publicError('internal', 'Invalid account failover threshold preference') }
    }
    patch[ACCOUNT_FAILOVER_THRESHOLD_FIELD] = payload[ACCOUNT_FAILOVER_THRESHOLD_FIELD]
  }
  if (Object.hasOwn(payload ?? {}, SHOW_QUOTA_COUNTDOWN_FIELD)) {
    if (typeof payload[SHOW_QUOTA_COUNTDOWN_FIELD] !== 'boolean') {
      return { error: publicError('internal', 'Invalid quota countdown preference') }
    }
    patch[SHOW_QUOTA_COUNTDOWN_FIELD] = payload[SHOW_QUOTA_COUNTDOWN_FIELD]
  }
  for (const [field, rule] of Object.entries(PREFERENCE_FIELDS)) {
    if (!Object.hasOwn(payload ?? {}, field)) continue
    if (!rule.choices.includes(payload[field])) return { error: publicError('internal', rule.error) }
    patch[field] = payload[field]
  }
  if (Object.hasOwn(payload ?? {}, FETCH_ORDER_FIELD)) {
    if (Object.hasOwn(payload, 'fetchProvider')) {
      return { error: publicError('invalid-input', 'Choose a webpage order or a legacy source, not both') }
    }
    try { patch[FETCH_ORDER_FIELD] = validateFetchOrder(payload[FETCH_ORDER_FIELD]) }
    catch { return { error: publicError('invalid-input', 'Invalid webpage reading order') } }
  }
  if (Object.hasOwn(payload ?? {}, 'webFetchFallbackProvider')) {
    const id = payload.webFetchFallbackProvider
    if (typeof id !== 'string' || !/^[a-zA-Z0-9._:-]{1,128}$/u.test(id)
      || ['codex-subscription-fetch', 'codex-subscription-fetch-fallback'].includes(id)) {
      return { error: publicError('invalid-input', 'Invalid DSH fallback fetch provider') }
    }
    patch.webFetchFallbackProvider = id
  }
  for (const field of ['sessionConnectors', 'childConnectors', 'childConnectorMode', 'childConnectorSource']) {
    if (!Object.hasOwn(payload ?? {}, field)) continue
    const value = payload[field]
    const valid = field === 'childConnectorMode' ? connectorAccess.includes(value)
      : field === 'childConnectorSource' ? validSource(value, true) : typeof value === 'boolean'
    if (!valid) return { error: publicError('invalid-input', 'Invalid connector routing setting') }
    patch[field] = value
  }
  if (Object.hasOwn(payload ?? {}, CONNECTOR_ACCOUNT_FIELD)) {
    const id = payload[CONNECTOR_ACCOUNT_FIELD]
    if (typeof id !== 'string' || id.length > MAX_CONNECTOR_ACCOUNT_LENGTH) {
      return { error: publicError('invalid-input', 'Invalid connector account') }
    }
    patch[CONNECTOR_ACCOUNT_FIELD] = id
  }
  if (Object.hasOwn(payload ?? {}, 'subagentNativeFallback')) {
    if (typeof payload.subagentNativeFallback !== 'boolean') {
      return { error: publicError('invalid-input', 'Invalid subtask fallback') }
    }
    patch.subagentNativeFallback = payload.subagentNativeFallback
  }
  if (['subagentAutoAdapter', 'subagentPreferGlobal', 'subagentGlobalPath'].some(key => Object.hasOwn(payload ?? {}, key))) {
    const { subagentAutoAdapter, subagentPreferGlobal, subagentGlobalPath } = payload
    if (typeof subagentAutoAdapter !== 'boolean' || typeof subagentPreferGlobal !== 'boolean' ||
        typeof subagentGlobalPath !== 'string' || subagentGlobalPath.length > 4096 || /[\x00-\x1f]/u.test(subagentGlobalPath)) return { error: publicError('invalid-input', 'Invalid runtime preferences') }
    Object.assign(patch, { subagentAutoAdapter, subagentPreferGlobal, subagentGlobalPath: subagentGlobalPath.trim() })
  }
  if (Object.hasOwn(payload ?? {}, 'subagentDefaultModel')) {
    if (normalizeSubagentModel(payload.subagentDefaultModel) !== payload.subagentDefaultModel) {
      return { error: publicError('internal', 'Invalid subtask model') }
    }
    patch.subagentDefaultModel = payload.subagentDefaultModel
  }
  if (Object.hasOwn(payload ?? {}, CUSTOM_CONTEXT_WINDOW_FIELD)) {
    if (normalizeCustomContextWindow(payload[CUSTOM_CONTEXT_WINDOW_FIELD]) !== payload[CUSTOM_CONTEXT_WINDOW_FIELD]) {
      return { error: publicError('internal', 'Invalid custom context window') }
    }
    patch[CUSTOM_CONTEXT_WINDOW_FIELD] = payload[CUSTOM_CONTEXT_WINDOW_FIELD]
  }
  for (const [modelKey, field] of Object.entries(CUSTOM_CONTEXT_MODEL_FIELDS)) {
    if (!Object.hasOwn(payload ?? {}, field)) continue
    if (normalizeCustomContextWindow(payload[field], CUSTOM_CONTEXT_MODEL_CAPS[modelKey]) !== payload[field]) {
      return { error: publicError('internal', 'Invalid custom model context window') }
    }
    patch[field] = payload[field]
  }
  if (Object.keys(patch).length === 0) {
    return { error: publicError('internal', 'Invalid preference update') }
  }
  return { patch }
}

export function createSubscriptionRpcHandler({
  nativeMonitor,
  tasks, inspectSubagent, checkSkydive, directSkydive,
  recoveryImages, liveSession,
  previousAccount,
  sleepMonitor,
  accountProxyStore,
  accountVault,
  inferenceAccounts,
  accountEpoch,
  connectorSessions,
  accountAliases,
  authHandler,
  usageReader,
  accountUsageReader,
  quotaProbe,
  planHistoryReader,
  usageProfileReader,
  resetCreditService,
  preferences,
  sessionPreferences,
  defaultModel,
  runtimeManagement,
  remoteControl,
  desktopVoice,
  nativeVoice,
  voicePreview,
  composerPredictions,
  diagnosticsReader,
  modelCatalog,
  subagentCatalog,
  originalImages, soundPlayback,
  resolveInheritedOriginal,
  closeConnections,
  onAccountChanged,
  onCleanupFailure,
}) {
  const handleNativeVoice = (action, payload, signal) => rpcAction(signal, async () => {
    if (!nativeVoice) return publicError('voice-native-unavailable', 'Native voice is unavailable')
    if (action === 'probe') return ok(await nativeVoice.probe(signal))
    const sessionId = payload?.sessionId
    if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 512) {
      return publicError('invalid-input', 'Invalid voice request')
    }
    if (action === 'start') {
      const current = preferences?.status?.() ?? {}
      if (current.voiceCall !== 'on') return publicError('unavailable', 'Voice is turned off')
      if (payload.captureAllowed !== true) return publicError('invalid-input', 'Microphone permission is required')
      return ok(await nativeVoice.start({
        sessionId,
        captureAllowed: true,
        voice: current.voiceVoice,
        language: current.voiceLanguage,
      }, signal))
    }
    const leaseToken = payload?.leaseToken
    if (typeof leaseToken !== 'string' || leaseToken.length < 16 || leaseToken.length > 128) {
      return publicError('invalid-input', 'Invalid voice owner')
    }
    if (action === 'status') return ok(nativeVoice.status(sessionId, leaseToken))
    if (action === 'stop') return ok(await nativeVoice.stop({ sessionId, leaseToken }))
    if (action === 'control' && ['mute', 'outputMute'].includes(payload.action) && typeof payload.muted === 'boolean') {
      return ok(await nativeVoice[payload.action]({ sessionId, leaseToken, muted: payload.muted }))
    }
    return publicError('invalid-input', 'Invalid voice request')
  }, error => publicError(error?.code === 'voice-native-unavailable' ? 'voice-native-unavailable' : 'operation-error', 'Could not use native voice'))

  const handleDefaultModel = (endpoint, payload, signal) => rpcAction(signal, async () => {
    if (!defaultModel) return publicError('unavailable', 'The default model is unavailable')
    const value = endpoint === 'default-model/status'
      ? defaultModel.status()
      : endpoint === 'default-model/reset'
        ? await defaultModel.reset()
        : await defaultModel.select({ model: payload?.model })
    return ok(value)
  }, error => {
    if (error?.code === 'invalid-model') return publicError('invalid-input', 'Invalid default model')
    if (error?.code === 'unavailable') {
      return publicError('unavailable', endpoint === 'default-model/status'
        ? 'The default model is unavailable'
        : 'Could not save the default model')
    }
    return publicError('internal', endpoint === 'default-model/status'
      ? 'Could not read the default model'
      : 'Could not save the default model')
  })

  const handleVoiceSession = (endpoint, payload, signal) => rpcAction(signal, async () => {
    if (!desktopVoice) return publicError('unavailable', 'Voice is unavailable')
    if (typeof payload?.sessionId !== 'string' || payload.sessionId.length === 0 || payload.sessionId.length > 512) {
      return publicError('invalid-input', 'Invalid voice request')
    }
    if (endpoint === 'voice/stop') {
      desktopVoice.stop(payload.sessionId, payload.ticket)
      return ok({})
    }
    const current = preferences?.status?.() ?? {}
    if (current.voiceCall !== 'on') return publicError('unavailable', 'Voice is turned off')
    // A browser call takes over only after the previous host microphone and
    // its remote session have been released, so late cleanup cannot stop it.
    await nativeVoice?.close()
    signal?.throwIfAborted()
    return ok(await desktopVoice.start({
      issueTicket: true,
      sessionId: payload.sessionId,
      sdp: payload.sdp,
      voice: current.voiceVoice,
      language: current.voiceLanguage,
      signal,
    }))
  }, () => publicError('operation-error', 'Could not start the voice call'))

  const handleVoicePreview = (endpoint, payload, signal) => rpcAction(signal, async () => {
    if (!voicePreview) return publicError('unavailable', 'Voice preview is unavailable')
    if (endpoint === 'voice/catalog') return ok({ voices: await voicePreview.available(payload?.language, signal) })
    const value = await voicePreview.preview(payload?.voice, payload?.language, signal)
    return value === undefined ? publicError('not-found', 'No sample for this voice') : ok(value)
  }, error => publicError(
    ['voice-auth', 'voice-catalog', 'voice-download'].includes(error?.code) ? error.code : 'operation-error',
    'Could not load the voice sample',
  ))

  const handleRemote = (action, payload, signal) => rpcAction(signal, async () => {
    if (!remoteControl) return publicError('unavailable', 'Remote Control is unavailable')
    const runners = {
      status: () => remoteControl.status(),
      enable: () => remoteControl.enable(),
      disable: () => remoteControl.disable(),
      clients: () => remoteControl.clients(signal),
      revoke: () => remoteControl.revoke(payload?.clientId, signal),
      'pair-status': () => remoteControl.pairingStatus(payload?.pairingCode, signal),
      pair: () => remoteControl.pair(signal),
    }
    return ok(await runners[action]())
  }, error => publicError(typeof error?.code === 'string' ? error.code : 'operation-error', 'Remote Control request failed'))

  const handleRuntime = (action, _payload, signal) => rpcAction(signal, async () => {
    if (!runtimeManagement) return publicError('unavailable', 'Runtime management is unavailable')
    const value = action === 'status'
      ? await runtimeManagement.status()
      : action === 'cancel'
        ? await runtimeManagement.cancel()
        : await runtimeManagement.start(action)
    return ok(value)
  }, error => {
    const code = ['busy', 'active-tasks', 'restart-required', 'unavailable'].includes(error.message) ? error.message : 'operation-error'
    return publicError(code, code)
  })

  const handlePreferences = (endpoint, payload, signal) => rpcAction(signal, async () => {
    if (Object.hasOwn(payload ?? {}, 'sessionId')) {
      const { sessionId, ...changes } = payload
      const updating = endpoint === 'preferences/update'
      const entries = Object.entries(changes)
      if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 512 || (updating
        ? entries.length === 0 || entries.some(([field, value]) =>
          ![SPEED_MODE_FIELD, OUTPUT_VERBOSITY_FIELD].includes(field)
          || !(field === SPEED_MODE_FIELD && value === 'default') && !PREFERENCE_FIELDS[field].choices.includes(value))
        : entries.length !== 0)) {
        return publicError('invalid-input', 'Invalid Codex session preference request')
      }
      const session = await sessionPreferences?.resolve(sessionId, signal)
      signal?.throwIfAborted()
      if (!session) return publicError('not-found', 'Session is unavailable')
      const writable = sessionPreferences.writable
      if (updating && !writable) return publicError('unavailable', 'Codex session preferences are read-only')
      const values = updating ? await sessionPreferences.update(session, changes, signal) : sessionPreferences.current(session)
      return ok({ ...values, writable })
    }
    let patch
    let liveSynced = true
    if (endpoint === 'preferences/update') {
      const built = buildPreferencePatch(payload)
      if (built.error) return built.error
      patch = built.patch
      await preferences.update(patch)
      liveSynced = await settlesLive(preferences, patch, signal)
    }
    const status = preferences.status()
    // A volatile write swaps the fiber's config asynchronously, so the in-flight
    // fiber can still report the pre-write snapshot. Overlay the accepted patch
    // so the receipt always describes the persisted state (issue #160).
    // A write that reached the profile but never reached the running settings (a host that cannot hot-update them)
    // is reported as such instead of looking applied, so the UI can say a restart is needed (issue #164).
    return ok(patch === undefined ? status : { ...status, ...patch, ...(liveSynced ? {} : { liveSynced: false }) })
  }, error => {
    if (error?.code === FETCH_ORDER_RELOAD_REQUIRED) {
      return publicError(FETCH_ORDER_RELOAD_REQUIRED, 'Webpage reading settings may have changed or been partially saved. Reload and verify them before editing again.')
    }
    if (error?.code === 'connector-account-unavailable') {
      return publicError('invalid-input', 'The selected ChatGPT connector account is not signed in')
    }
    return publicError('internal', 'Could not update preferences')
  })

  const handleResetCredit = (endpoint, payload, signal) => rpcAction(signal, async () => {
    const value = endpoint === 'reset-credit/inspect'
      ? await resetCreditService.inspect({ signal })
      : endpoint === 'reset-credit/prepare'
        ? await resetCreditService.prepare({ creditRef: payload?.creditRef, signal })
        : await resetCreditService.consume({
          challengeId: payload?.challengeId,
          acknowledged: payload?.acknowledged,
          signal,
        })
    return ok(value)
  }, error => {
    const fallback = endpoint === 'reset-credit/inspect'
      ? 'Could not read quota reset details'
      : endpoint === 'reset-credit/prepare'
        ? 'Could not prepare a quota reset'
        : 'Could not use the quota reset'
    return publicError('internal', knownErrorMessage(RESET_CREDIT_KNOWN_ERRORS, error, fallback))
  })

  const handleProxy = (action, payload, signal) => rpcAction(signal, async () => {
    if (!accountProxyStore) return publicError('unavailable', 'Account proxy settings are unavailable')
    const listAccounts = async () => (await accountVault?.list?.()) ?? []
    if (action === 'status') return ok(accountProxyStore.status(await listAccounts()))
    if (action === 'test') {
      const result = await accountProxyStore.test({
        url: typeof payload?.url === 'string' ? payload.url : undefined,
        scope: payload?.scope === 'default' || payload?.scope === 'account' ? payload.scope : undefined,
        accountId: typeof payload?.accountId === 'string' ? payload.accountId : undefined,
        slot: payload?.slot === 'backup' ? 'backup' : 'primary',
      }, signal)
      return ok(result)
    }
    if (action === 'save') {
      if (payload?.scope === 'default') {
        if (typeof payload.url !== 'string') return publicError('invalid-proxy', 'Invalid proxy URL')
        await accountProxyStore.saveDefault(payload.url, signal)
        return ok(accountProxyStore.status(await listAccounts()))
      }
      if (payload?.scope === 'account') {
        const accountId = payload.accountId
        const accounts = await listAccounts()
        if (typeof accountId !== 'string' || !accounts.some(account => account.id === accountId)) {
          return publicError('invalid-input', 'Account is unavailable')
        }
        const patch = {}
        if (Object.hasOwn(payload, 'primary')) {
          if (typeof payload.primary !== 'string') return publicError('invalid-proxy', 'Invalid proxy URL')
          patch.primary = payload.primary
        }
        if (Object.hasOwn(payload, 'backup')) {
          if (typeof payload.backup !== 'string') return publicError('invalid-proxy', 'Invalid proxy URL')
          patch.backup = payload.backup
        }
        if (!Object.hasOwn(patch, 'primary') && !Object.hasOwn(patch, 'backup')) {
          return publicError('invalid-input', 'No proxy changes provided')
        }
        await accountProxyStore.saveAccount(accountId, patch, signal)
        return ok(accountProxyStore.status(accounts))
      }
      return publicError('invalid-input', 'Invalid proxy scope')
    }
    return publicError('invalid-input', 'Invalid proxy action')
  }, error => {
    if (error?.code === 'invalid-proxy') return publicError('invalid-proxy', 'Invalid proxy URL')
    if (error?.code === 'invalid-account') return publicError('invalid-input', 'Account is unavailable')
    if (error?.code === 'read-only') return publicError('read-only', 'Proxy settings are read-only')
    return publicError('operation-error', 'Could not update proxy settings')
  })

  const endpoints = {
    'proxy/status': (payload, signal) => handleProxy('status', payload, signal),
    'proxy/save': (payload, signal) => handleProxy('save', payload, signal),
    'proxy/test': (payload, signal) => handleProxy('test', payload, signal),

    'predictions/models': (_payload, signal) => rpcAction(signal, async () =>
      ok(await composerPredictions?.modelNames(modelCatalog?.getModels?.() ?? [], signal) ?? []),
    () => publicError('operation-error', 'Could not read supported input prediction models')),

    'predictions/generate': (payload, signal) => rpcAction(signal, async () =>
      ok(composerPredictions ? await composerPredictions.generate(payload, signal) : { prediction: null }),
    error => publicError(error?.code === 'invalid-input' ? 'invalid-input' : 'operation-error', 'Could not generate an input prediction')),

    'default-model/status': (payload, signal) => handleDefaultModel('default-model/status', payload, signal),
    'default-model/select': (payload, signal) => handleDefaultModel('default-model/select', payload, signal),
    'default-model/reset': (payload, signal) => handleDefaultModel('default-model/reset', payload, signal),

    'voice/status': (payload, signal) => rpcAction(signal, () => {
      if (!desktopVoice || typeof payload?.sessionId !== 'string') return publicError('unavailable', 'Voice is unavailable')
      return ok(desktopVoice.status(payload.sessionId))
    }, () => publicError('operation-error', 'Could not read the voice status')),

    'voice/playback': (payload, signal) => {
      signal?.throwIfAborted()
      if (typeof payload?.sessionId !== 'string' || !['playing', 'waiting'].includes(payload.state)) {
        return publicError('invalid-input', 'Invalid playback event')
      }
      desktopVoice?.playback?.(payload.sessionId, payload.state)
      return ok({})
    },

    'voice/start': (payload, signal) => handleVoiceSession('voice/start', payload, signal),
    'voice/stop': (payload, signal) => handleVoiceSession('voice/stop', payload, signal),
    'voice/catalog': (payload, signal) => handleVoicePreview('voice/catalog', payload, signal),
    'voice/preview': (payload, signal) => handleVoicePreview('voice/preview', payload, signal),

    'remote/status': (payload, signal) => handleRemote('status', payload, signal),
    'remote/enable': (payload, signal) => handleRemote('enable', payload, signal),
    'remote/disable': (payload, signal) => handleRemote('disable', payload, signal),
    'remote/pair': (payload, signal) => handleRemote('pair', payload, signal),
    'remote/pair-status': (payload, signal) => handleRemote('pair-status', payload, signal),
    'remote/clients': (payload, signal) => handleRemote('clients', payload, signal),
    'remote/revoke': (payload, signal) => handleRemote('revoke', payload, signal),

    'activity/web': () => ok(safeTimeline().filter(e => /^(fetch|search)/.test(e.event))),
    'subagent/check': () => ok(inspectSubagent?.() ?? null),
    'skydive/pending': p => ok(directSkydive?.status(p ?? {}) ?? null),
    'skydive/finish': p => ok(directSkydive?.finish(p ?? {}) ?? false),
    'skydive/offer': (p, signal) => rpcAction(signal, async () => ok(await directSkydive.offer(p, signal)),
      () => publicError('not-found', 'Skydive unavailable')),
    'skydive/check': (_payload, signal) => rpcAction(signal, async () => ok(await checkSkydive?.(signal) ?? 'unknown'),
      () => ok('unknown')),
    'activity/native': p => ok(typeof p?.sessionId === 'string' && liveSession?.(p.sessionId)?.id === p.sessionId ? nativeMonitor?.read(p.sessionId) ?? [] : []),
    'activity/native-badges': p => ok(nativeMonitor?.badges(p?.ids) ?? []),
    'activity/native-result': p => ok(typeof p?.sessionId === 'string' && liveSession?.(p.sessionId)?.id === p.sessionId ? nativeMonitor?.result(p.sessionId, p.id) ?? '' : ''),
    'activity/native-stop': p => ok(typeof p?.sessionId === 'string' && liveSession?.(p.sessionId)?.id === p.sessionId
      && nativeMonitor?.cancel(p.sessionId, p.id) === true),
    'activity/status': payload => {
      const id = payload?.sessionId
      const task = tasks?.read(id)
      const recovery = recoveryImages?.status(id)
      return ok(recovery ? { ...task, recovery } : task ?? null)
    },
    'image/recover': (payload, signal) => rpcAction(signal, async () => {
      const id = payload?.sessionId
      if (typeof id !== 'string' || liveSession?.(id)?.id !== id || typeof payload.token !== 'string') return publicError('not-found','Session unavailable')
      return ok(await recoveryImages.retry(id,payload.token))
    }, () => publicError('operation-error','Image recovery failed')),
    'activity/cancel-wait': payload => ok(tasks?.cancel(payload?.sessionId, payload?.token) ?? false),
    'persistent/status': payload => ok(sleepMonitor?.read(payload?.sessionId, false) ?? null),
    'persistent/wake': payload => ok(sleepMonitor?.read(payload?.sessionId, true, payload?.waitId) ?? null),
    'storage/originals': (_payload, signal) => rpcAction(signal, async () => ok(await originalImages.inventory(signal)),
      () => publicError('unavailable','Image inventory unavailable')),
    'storage/status': (_payload, signal) => rpcAction(signal, async () => ok(await usageReader.storage()),
      () => publicError('operation-error', 'Could not manage forecast cache')),
    'storage/clear-forecast': (_payload, signal) => rpcAction(signal, async () => {
      await usageReader.clear()
      return ok(await usageReader.storage())
    }, () => publicError('operation-error', 'Could not manage forecast cache')),

    'runtime/status': (payload, signal) => handleRuntime('status', payload, signal),
    'runtime/install': (payload, signal) => handleRuntime('install', payload, signal),
    'runtime/remove': (payload, signal) => handleRuntime('remove', payload, signal),
    'runtime/cancel': (payload, signal) => handleRuntime('cancel', payload, signal),

    'sound/chunk': (payload, signal) => rpcAction(signal, async () => {
      const result = await soundPlayback?.read(payload, signal)
      return result ? ok(result) : publicError('not-found', 'Sound unavailable')
    }, () => publicError('not-found', 'Sound unavailable')),

    'image/original/chunk': (payload, signal) => rpcAction(signal, async () => {
      if (typeof payload?.sessionId !== 'string' || payload.sessionId.length === 0 || payload.sessionId.length > 512
        || typeof payload?.assetId !== 'string' || !ORIGINAL_IMAGE_ID_PATTERN.test(payload.assetId)
        || !Number.isSafeInteger(payload?.offset) || payload.offset < 0 || payload.offset % ORIGINAL_IMAGE_CHUNK_BYTES !== 0) {
        return publicError('invalid-input', 'Invalid original image request')
      }
      const inherited = resolveInheritedOriginal?.(payload.sessionId, payload.assetId)
      const chunk = await originalImages?.chunk(payload.sessionId, payload.assetId, payload.offset, inherited)
      return chunk === undefined ? publicError('not-found', 'Original image is unavailable') : ok(chunk)
    }, () => publicError('internal', 'Could not read the original image')),

    diagnostics: (_payload, signal) => rpcAction(signal, async () => ok(await diagnosticsReader()),
      () => publicError('internal', 'Could not create support diagnostics')),

    'preferences/models': (_payload, signal) => rpcAction(signal, async () => {
      if (typeof modelCatalog?.refresh !== 'function' || typeof preferences?.status !== 'function') {
        return publicError('internal', 'Could not refresh Codex model catalog')
      }
      const native = subagentCatalog && preferences.status()?.subagentBackend === 'codex'
        ? subagentCatalog.refresh({ signal }).catch(() => {}) : undefined
      await Promise.all([modelCatalog.refresh({ signal }), native])
      signal?.throwIfAborted()
      const value = preferences.status()
      return ok({
        availableModels: Array.isArray(value?.availableModels) ? value.availableModels : [],
        subagentModels: Array.isArray(value?.subagentModels) ? value.subagentModels : [],
        contextModels: Array.isArray(value?.contextModels) ? value.contextModels : [],
        verbosityModels: Array.isArray(value?.verbosityModels) ? value.verbosityModels : [],
        fastModels: Array.isArray(value?.fastModels) ? value.fastModels : [],
        ultrafastModels: Array.isArray(value?.ultrafastModels) ? value.ultrafastModels : [],
        ultraModels: Array.isArray(value?.ultraModels) ? value.ultraModels : [],
        catalogStatus: value?.catalogStatus,
      })
    }, error => error?.code === 'token-revoked'
      ? publicError('token-revoked', 'ChatGPT sign-in needs to be renewed')
      : error?.name === 'TimeoutError'
      ? publicError('internal', 'Codex model catalog refresh timed out')
      : publicError('internal', 'Could not refresh Codex model catalog')),

    'connectors/routing': (payload, signal) => rpcAction(signal, async () => ok(await connectorSessions.menu(payload, signal)),
      () => publicError('invalid-input', 'Connector settings unavailable or changed; reopen the menu')),
    'account/alias': (payload, signal) => rpcAction(signal, async () => ok(await accountAliases.update(payload, signal)),
      () => publicError('invalid-input', 'Could not save account alias; check the name or refresh accounts')),
    'account/routing': (payload, signal) => rpcAction(signal, async () => ok(await inferenceAccounts.menu(payload, signal)),
      () => publicError('invalid-input', 'Could not read or save the inference account')),
    'preferences/status': (payload, signal) => handlePreferences('preferences/status', payload, signal),
    'preferences/update': (payload, signal) => handlePreferences('preferences/update', payload, signal),

    usage: (payload, signal) => rpcAction(signal, async () =>
      ok(await usageReader.read({ force: payload?.force === true, signal })),
    error => publicError('internal', knownErrorMessage(USAGE_KNOWN_ERRORS, error, 'Could not read ChatGPT usage'))),

    // Quota of the inference account this conversation actually uses. Pinned
    // accounts are read strictly through their own credential store; only a
    // follow-global conversation reads the active account. No account is selected
    // and no bulk account roster is read.
    'usage/session': (payload, signal) => rpcAction(signal, async () => {
      if (payload === null || typeof payload !== 'object' || Array.isArray(payload)
        || Object.keys(payload).some(key => key !== 'sessionId' && key !== 'force')
        || typeof payload.sessionId !== 'string' || payload.sessionId.length === 0 || payload.sessionId.length > 512
        || (payload.force !== undefined && typeof payload.force !== 'boolean')) {
        return publicError('invalid-input', 'Invalid quota request')
      }
      if (!inferenceAccounts || typeof inferenceAccounts.quotaTarget !== 'function' || !accountUsageReader || !usageReader) {
        return publicError('unavailable', 'Session quota is unavailable')
      }
      let target
      try { target = await inferenceAccounts.quotaTarget(payload.sessionId, signal) }
      catch (error) {
        if (error?.code === 'session-unavailable') return publicError('not-found', 'Session unavailable')
        if (error?.code === 'account-unavailable') return publicError('unavailable', 'Unable to initialize the child account')
        throw error
      }
      signal?.throwIfAborted()
      if (typeof target !== 'string') throw new Error('Invalid inference account preference')
      if (target.length > 0) {
        if (typeof accountVault?.list === 'function') {
          const account = (await accountVault.list()).find(item => item.id === target)
          signal?.throwIfAborted()
          if (!account) return publicError('unavailable', 'Selected Codex account is unavailable')
          if (account.needsRenewal) return publicError('unavailable', SIGN_IN_RENEW)
        } else if (!await accountVault?.readAccount?.(target)) {
          signal?.throwIfAborted()
          return publicError('unavailable', 'Selected Codex account is unavailable')
        }
        const usage = await accountUsageReader.readAccount(target, { force: payload.force === true, signal })
        signal?.throwIfAborted()
        return ok({ mode: 'pinned', accountId: target, usage })
      }
      // Follow global. The reading must belong to the account id returned with it:
      // if a committed switch happens while reading, retry instead of pairing the
      // old reading with the new account (or the new reading with the old id).
      for (let attempt = 0; attempt < 3; attempt++) {
        const epoch = accountEpoch?.() ?? 0
        const before = await accountVault?.activeId?.()
        signal?.throwIfAborted()
        const usage = await usageReader.read({ force: payload.force === true, signal })
        const after = await accountVault?.activeId?.()
        if (epoch === (accountEpoch?.() ?? 0) && before === after) {
          return ok({ mode: 'global', ...(typeof after === 'string' && after.length > 0 ? { accountId: after } : {}), usage })
        }
        signal?.throwIfAborted()
      }
      return publicError('unavailable', 'Codex active account changed while reading quota')
    }, error => publicError('internal', knownErrorMessage(USAGE_KNOWN_ERRORS, error, 'Could not read ChatGPT usage'))),

    'usage/profile': (payload, signal) => rpcAction(signal, async () =>
      ok(await usageProfileReader.read({ force: payload?.force === true, signal })),
    error => publicError('internal', knownErrorMessage(USAGE_KNOWN_ERRORS, error, 'Could not read ChatGPT usage profile'))),

    'usage/probe': (payload, signal) => rpcAction(signal, async () => ok(await quotaProbe.run(payload, signal)),
    () => publicError('unavailable', 'Quota probe unavailable')),

    'usage/accounts': (payload, signal) => rpcAction(signal, async () =>
      ok({ accounts: await accountUsageReader.readAll({ force: payload?.force === true, signal }) }),
    () => publicError('internal', 'Could not read the usage of the signed-in accounts')),

    'usage/history': (payload, signal) => rpcAction(signal, async () =>
      ok(await planHistoryReader.read({ force: payload?.force === true, signal })),
    error => publicError('internal', knownErrorMessage(USAGE_KNOWN_ERRORS, error, 'Could not read ChatGPT usage history'))),

    'reset-credit/inspect': (payload, signal) => handleResetCredit('reset-credit/inspect', payload, signal),
    'reset-credit/prepare': (payload, signal) => handleResetCredit('reset-credit/prepare', payload, signal),
    'reset-credit/consume': (payload, signal) => handleResetCredit('reset-credit/consume', payload, signal),
  }

  return async (endpoint, payload, signal) => {
    if (endpoint.startsWith('voice/native/')) {
      return handleNativeVoice(endpoint.slice('voice/native/'.length), payload, signal)
    }
    const handler = Object.hasOwn(endpoints, endpoint) ? endpoints[endpoint] : undefined
    if (handler) return handler(payload, signal)
    let result = await authHandler(endpoint, payload, signal)
    if (result.ok && accountAliases) {
      try {
        if (endpoint === 'account/remove') accountAliases.remove(payload?.id)
        if (endpoint === 'logout') accountAliases.clear()
      } catch { onCleanupFailure?.() }
      if (Array.isArray(result.value?.accounts)) {
        result = ok({ ...result.value, accounts: result.value.accounts.map(accountAliases.decorate) })
      }
    }
    if (endpoint === 'status' && result.ok && Array.isArray(result.value?.accounts)) {
      const previous = previousAccount?.()
      const accounts = result.value.accounts
      if (previous && accounts.some(a => a.active && a.id === previous.to) && accounts.some(a => !a.active && a.id === previous.from)) {
        return ok({ ...result.value, autoSwitch: { from: previous.from, time: previous.time, cause: previous.cause, ...(Number.isInteger(previous.threshold) ? { threshold: previous.threshold } : {}) } })
      }
    }
    if (result.ok === true && (endpoint === 'logout' || endpoint === 'account/select' || endpoint === 'account/remove'
      || (endpoint === 'login/status' && result.value?.authenticated === true))) {
      // The account transaction has committed. Auxiliary cache failures must not
      // misreport that transaction or prevent the remaining invalidations.
      await applyAccountTransition({
        endpoint, payload, closeConnections, usageReader, accountUsageReader, quotaProbe, planHistoryReader,
        usageProfileReader, resetCreditService, modelCatalog, onAccountChanged, onCleanupFailure,
      })
    } else if (result.ok === true && result.value?.authenticated === true
      && modelCatalog?.status?.().source === 'unavailable' && modelCatalog.status().refresh === 'idle') {
      // Quota polling also reads sign-in status. Do not refresh the model catalog
      // every five seconds; startup, account changes and explicit refresh own it.
      void modelCatalog?.refresh({ signal: undefined }).catch(() => {})
    }
    return result
  }
}
