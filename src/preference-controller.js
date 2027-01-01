import { connectorDefaults } from './connector-policy.js'
import { hiddenEfforts, modelEfforts } from './effort-visibility.js'
import { CHANNEL, unwrap } from './rpc-contract.js'
import { normalizeReasoningCache } from './preference-fields.js'
import { FETCH_ORDER_FIELD, FETCH_ORDER_RELOAD_REQUIRED } from './fetch-order.js'
import { normalizeSubagentModel, normalizeSubagentEffort } from './subagent-defaults.js'
import {
  ACCOUNT_FAILOVER_FIELD,
  ACCOUNT_FAILOVER_THRESHOLD_FIELD,
  AUTO_QUOTA_RETRY_FIELD,
  normalizeAccountFailover,
  normalizeAccountFailoverThreshold,
  DEFAULT_REASONING_EFFORT_FIELD,
  normalizeDefaultReasoningEffort,
  normalizeComposerModelPicker, normalizeSpeedShortcut, SPEED_SHORTCUT_FIELD,
  clampModelContext,
  CONTEXT_MODE_FIELD,
  CUSTOM_INSTRUCTIONS_FIELD,
  DISABLED_MODELS_FIELD,
  CUSTOM_CONTEXT_MODEL_CAPS,
  CUSTOM_CONTEXT_MODEL_DEFAULTS,
  CUSTOM_CONTEXT_MODEL_FIELDS,
  CUSTOM_CONTEXT_WINDOW_FIELD,
  INPUT_IMAGE_DETAIL_FIELD,
  REASONING_SUMMARY_FIELD,
  VOICE_CALL_FIELD,
  VOICE_VOICE_FIELD,
  VOICE_LANGUAGE_FIELD,
  normalizeVoiceCall,
  normalizeVoiceVoice,
  normalizeVoiceLanguage,
  RETRY_POLICY_FIELD,
  normalizeRetryPolicy,
  CONNECTORS_FIELD,
  CONNECTOR_ACCOUNT_FIELD,
  DEFAULT_CONNECTOR_ACCOUNT,
  normalizeConnectorMode,
  normalizeReasoningSummary,
  STREAM_IDLE_TIMEOUT_MINUTES_FIELD,
  LEGACY_QUICK_QUOTA_FIELD,
  normalizeAutoQuotaRetry,
  normalizeContextMode,
  normalizeCustomContextWindow,
  normalizeDateTimeFormat,
  normalizeDisabledModels,
  normalizeInputImageDetail,
  normalizeStreamIdleTimeoutMinutes,
  normalizeOutputVerbosity,
  normalizeQuickQuotaMode,
  normalizeSearchProvider,
  normalizeShowQuotaCountdown,
  normalizeSpeedMode,
  OUTPUT_VERBOSITY_FIELD,
  QUICK_QUOTA_MODE_FIELD,
  SHOW_QUOTA_COUNTDOWN_FIELD,
  DATE_TIME_FORMAT_FIELD,
  SEARCH_PROVIDER_FIELD,
  FETCH_PROVIDER_FIELD,
  normalizeFetchProvider,
  SPEED_MODE_FIELD,
} from './settings-contract.js'
import { readCapabilitySettings, CUSTOM_CONTEXT_OVERRIDES_FIELD } from './capability-settings.js'



function runtimeFields(value) {
  return {
    subagentAutoAdapter: value?.subagentAutoAdapter === true,
    subagentPreferGlobal: value?.subagentPreferGlobal === true,
    subagentGlobalPath: typeof value?.subagentGlobalPath === 'string' ? value.subagentGlobalPath : '',
    subagentRuntimeInherited: value?.subagentRuntimeInherited === true,
  }
}

export function createPreferenceController(rpc) {
  let updating = false
  let error = false
  let fallback = { status: 'loading' }
  let pendingPatch
  let failedPatch
  let generation = 0
  let contextModels = []
  let availableModels = []
  let verbosityModels = []
  let fastModels
  let ultrafastModels = []
  let ultraModels = []
  let catalogStatus
  let modelsLoading = false
  let modelError = false
  let modelRefreshGeneration = 0
  let modelRefreshStarted = false
  let disposed = false
  let subagentBackendAvailable = false
  let subagentRuntimeInstalled = false
  let subagentModels = []
  let fetchRoutingAvailable = false
  let fetchOrderNeedsReload = false
  let restartRequired = false
  let composerModelPickerActive = false, pickerIssue

  const sameModels = (left, right) => left.length === right.length
    && left.every((model, index) => JSON.stringify(model) === JSON.stringify(right[index]))
  const read = () => {
    const current = fallback ?? { status: 'unavailable' }
    const value = pendingPatch === undefined ? current.value : { ...current.value, ...pendingPatch }
    const capabilities = readCapabilitySettings(value)
    return Object.freeze({
      // Keep accepted ready surfaces mounted while a Host write is pending.
      status: current.status,
      ...capabilities,
      autoQuotaRetry: normalizeAutoQuotaRetry(value?.[AUTO_QUOTA_RETRY_FIELD]),
      accountFailover: normalizeAccountFailover(value?.[ACCOUNT_FAILOVER_FIELD]),
      accountFailoverThreshold: normalizeAccountFailoverThreshold(value?.[ACCOUNT_FAILOVER_THRESHOLD_FIELD]),
      connectionMode: value?.connectionMode === 'websocket' ? 'websocket' : 'sse',
      ...(value?.reviewRouting ? {reviewRouting:value.reviewRouting} : {}),
      reviewModel: value?.reviewModel === 'official' ? 'official' : 'session',
      remoteControl: value?.remoteControl === 'on' ? 'on' : 'off',
      skydiveAvailable: value?.skydiveAvailable === true,
      skydiveWindows: value?.skydiveWindows === true,
      skydiveWindowsMode: ['text','frame','direct'].includes(value?.skydiveWindowsMode) ? value.skydiveWindowsMode : 'status',
      skydive: value?.skydive === 'on' ? 'on' : 'off',
      composerPredictions: value?.composerPredictions === 'on' ? 'on' : 'off',
      composerModelPicker: normalizeComposerModelPicker(value?.composerModelPicker),
      composerModelPickerActive, ...(pickerIssue ? { pickerIssue } : {}),
      otherModels: value?.otherModels === 'off' ? 'off' : 'on',
      compactionMode: value?.compactionMode === 'cloud' ? 'cloud' : 'dsh',
      reasoningCache: normalizeReasoningCache(value?.reasoningCache),
      defaultReasoningEffort: normalizeDefaultReasoningEffort(value?.[DEFAULT_REASONING_EFFORT_FIELD]),
      subagentBackend: value?.subagentBackend === 'codex' ? 'codex' : 'dsh',
      subagentNativeFallback: value?.subagentNativeFallback !== false,
      subagentDefaultModel: normalizeSubagentModel(value?.subagentDefaultModel),
      ...runtimeFields(value),
      subagentDefaultEffort: normalizeSubagentEffort(value?.subagentDefaultEffort),
      subagentModels,
      subagentBackendAvailable,
      subagentRuntimeInstalled,
      quickQuotaMode: normalizeQuickQuotaMode(
        value?.[QUICK_QUOTA_MODE_FIELD],
        value?.[LEGACY_QUICK_QUOTA_FIELD],
      ),
      showQuotaCountdown: normalizeShowQuotaCountdown(value?.[SHOW_QUOTA_COUNTDOWN_FIELD]),
      dateTimeFormat: normalizeDateTimeFormat(value?.[DATE_TIME_FORMAT_FIELD]),
      searchProvider: normalizeSearchProvider(value?.[SEARCH_PROVIDER_FIELD]),
      webProvidersManagedByDsh: value?.webProvidersManagedByDsh === true,
      webSearchFallbackProvider: value?.webSearchFallbackProvider,
      webFetchFallbackProvider: value?.webFetchFallbackProvider,
      fetchProvider: normalizeFetchProvider(value?.[FETCH_PROVIDER_FIELD]),
      [FETCH_ORDER_FIELD]: Array.isArray(value?.[FETCH_ORDER_FIELD]) ? [...value[FETCH_ORDER_FIELD]] : [],
      fetchSources: Array.isArray(value?.fetchSources) ? value.fetchSources : [],
      fetchOrderAvailable: value?.fetchOrderAvailable === true,
      fetchRoutingAvailable,
      speedMode: normalizeSpeedMode(value?.[SPEED_MODE_FIELD]),
      [SPEED_SHORTCUT_FIELD]: normalizeSpeedShortcut(value?.[SPEED_SHORTCUT_FIELD]),
      [CUSTOM_INSTRUCTIONS_FIELD]: value?.[CUSTOM_INSTRUCTIONS_FIELD] ?? '',
      outputVerbosity: normalizeOutputVerbosity(value?.[OUTPUT_VERBOSITY_FIELD]),
      inputImageDetail: normalizeInputImageDetail(value?.[INPUT_IMAGE_DETAIL_FIELD]),
      reasoningSummary: normalizeReasoningSummary(value?.[REASONING_SUMMARY_FIELD]),
      voiceCall: normalizeVoiceCall(value?.[VOICE_CALL_FIELD]),
      voiceVoice: normalizeVoiceVoice(value?.[VOICE_VOICE_FIELD]),
      voiceLanguage: normalizeVoiceLanguage(value?.[VOICE_LANGUAGE_FIELD]),
      retryPolicy: normalizeRetryPolicy(value?.[RETRY_POLICY_FIELD]),
      connectors: normalizeConnectorMode(value?.[CONNECTORS_FIELD]),
      [CONNECTOR_ACCOUNT_FIELD]: value?.[CONNECTOR_ACCOUNT_FIELD] ?? DEFAULT_CONNECTOR_ACCOUNT,
      ...connectorDefaults(value),
      streamIdleTimeoutMinutes: normalizeStreamIdleTimeoutMinutes(value?.[STREAM_IDLE_TIMEOUT_MINUTES_FIELD]),
      contextMode: normalizeContextMode(value?.[CONTEXT_MODE_FIELD]),
      customContextWindow: normalizeCustomContextWindow(value?.[CUSTOM_CONTEXT_WINDOW_FIELD]),
      customContextWindows: {
        ...Object.fromEntries(Object.entries(CUSTOM_CONTEXT_MODEL_FIELDS).map(([modelKey, field]) => [modelKey, normalizeCustomContextWindow(value?.[field] ?? CUSTOM_CONTEXT_MODEL_DEFAULTS[modelKey], CUSTOM_CONTEXT_MODEL_CAPS[modelKey])])),
        ...Object.fromEntries(contextModels.map(model => [model.key, clampModelContext(capabilities[CUSTOM_CONTEXT_OVERRIDES_FIELD][model.key] ?? value?.[CUSTOM_CONTEXT_MODEL_FIELDS[model.key]], model.maximum, model.default ?? CUSTOM_CONTEXT_MODEL_DEFAULTS[model.key])])),
      },
      contextModels,
      availableModels,
      hiddenEfforts: hiddenEfforts(value?.hiddenEfforts),
      modelReasoningEfforts: modelEfforts(value?.modelReasoningEfforts),
      disabledModels: normalizeDisabledModels(value?.[DISABLED_MODELS_FIELD]),
      verbosityModels,
      fastModels,
      ultrafastModels,
      ultraModels,
      catalogStatus,
      modelsLoading,
      modelError,
      writable: !updating && current.status === 'ready' && current.writable === true,
      fetchOrderNeedsReload,
      // The host itself refuses writes (not just a save in flight); the settings page says so once.
      hostReadOnly: current.status === 'ready' && current.writable === false,
      saving: updating,
      restartRequired,
      error,
    })
  }
  let snapshot = read()
  const listeners = new Set()
  const publish = () => {
    if (disposed) return
    snapshot = read()
    for (const listener of [...listeners]) {
      if (disposed) break
      listener()
    }
  }
  const acceptFallback = (value, refreshed = false) => {
    if (refreshed) fetchOrderNeedsReload = false
    // Sticky until the page reloads: the host kept the written value on disk but not in the running settings.
    if (value?.liveSynced === false) restartRequired = true
    subagentBackendAvailable = value?.subagentBackendAvailable === true
    subagentRuntimeInstalled = value?.subagentRuntimeInstalled === true
    fetchRoutingAvailable = value?.fetchRoutingAvailable === true
    if (!modelRefreshStarted) {
      contextModels = Array.isArray(value?.contextModels) ? value.contextModels : []
      availableModels = Array.isArray(value?.availableModels) ? value.availableModels : []
      subagentModels = Array.isArray(value?.subagentModels) ? value.subagentModels : []
      verbosityModels = Array.isArray(value?.verbosityModels) ? value.verbosityModels : []
      fastModels = Array.isArray(value?.fastModels) ? value.fastModels : undefined
      ultrafastModels = Array.isArray(value?.ultrafastModels) ? value.ultrafastModels : []
      ultraModels = Array.isArray(value?.ultraModels) ? value.ultraModels : []
      catalogStatus = value?.catalogStatus
    }
    fallback = {
      status: 'ready',
      value: {
        hiddenEfforts: hiddenEfforts(value?.hiddenEfforts),
        modelReasoningEfforts: modelEfforts(value?.modelReasoningEfforts),
        [DISABLED_MODELS_FIELD]: normalizeDisabledModels(value?.[DISABLED_MODELS_FIELD]),
        [AUTO_QUOTA_RETRY_FIELD]: normalizeAutoQuotaRetry(value?.[AUTO_QUOTA_RETRY_FIELD]),
        [ACCOUNT_FAILOVER_FIELD]: normalizeAccountFailover(value?.[ACCOUNT_FAILOVER_FIELD]),
        [ACCOUNT_FAILOVER_THRESHOLD_FIELD]: normalizeAccountFailoverThreshold(value?.[ACCOUNT_FAILOVER_THRESHOLD_FIELD]),
        connectionMode: value?.connectionMode === 'websocket' ? 'websocket' : 'sse',
        ...(value?.reviewRouting ? {reviewRouting:value.reviewRouting} : {}),
        reviewModel: value?.reviewModel === 'official' ? 'official' : 'session',
        remoteControl: value?.remoteControl === 'on' ? 'on' : 'off',
        skydiveAvailable: value?.skydiveAvailable === true,
        skydiveWindows: value?.skydiveWindows === true,
        skydiveWindowsMode: ['text','frame','direct'].includes(value?.skydiveWindowsMode) ? value.skydiveWindowsMode : 'status',
        skydive: value?.skydive === 'on' ? 'on' : 'off',
        composerPredictions: value?.composerPredictions === 'on' ? 'on' : 'off',
        composerModelPicker: normalizeComposerModelPicker(value?.composerModelPicker),
        [SPEED_SHORTCUT_FIELD]: normalizeSpeedShortcut(value?.[SPEED_SHORTCUT_FIELD]),
        otherModels: value?.otherModels === 'off' ? 'off' : 'on',
        compactionMode: value?.compactionMode === 'cloud' ? 'cloud' : 'dsh',
        reasoningCache: normalizeReasoningCache(value?.reasoningCache),
        [DEFAULT_REASONING_EFFORT_FIELD]: normalizeDefaultReasoningEffort(value?.[DEFAULT_REASONING_EFFORT_FIELD]),
        subagentBackend: value?.subagentBackend === 'codex' ? 'codex' : 'dsh',
        subagentNativeFallback: value?.subagentNativeFallback !== false,
        subagentDefaultModel: normalizeSubagentModel(value?.subagentDefaultModel),
        ...runtimeFields(value),
        subagentDefaultEffort: normalizeSubagentEffort(value?.subagentDefaultEffort),
        ...readCapabilitySettings(value),
        [QUICK_QUOTA_MODE_FIELD]: normalizeQuickQuotaMode(
          value?.[QUICK_QUOTA_MODE_FIELD],
          value?.[LEGACY_QUICK_QUOTA_FIELD],
        ),
        [SHOW_QUOTA_COUNTDOWN_FIELD]: normalizeShowQuotaCountdown(value?.[SHOW_QUOTA_COUNTDOWN_FIELD]),
        [DATE_TIME_FORMAT_FIELD]: normalizeDateTimeFormat(value?.[DATE_TIME_FORMAT_FIELD]),
        [SEARCH_PROVIDER_FIELD]: normalizeSearchProvider(value?.[SEARCH_PROVIDER_FIELD]),
        webProvidersManagedByDsh: value?.webProvidersManagedByDsh === true,
        webSearchFallbackProvider: value?.webSearchFallbackProvider,
        webFetchFallbackProvider: value?.webFetchFallbackProvider,
        [FETCH_PROVIDER_FIELD]: normalizeFetchProvider(value?.[FETCH_PROVIDER_FIELD]),
        [FETCH_ORDER_FIELD]: Array.isArray(value?.[FETCH_ORDER_FIELD]) ? [...value[FETCH_ORDER_FIELD]] : [],
        fetchSources: Array.isArray(value?.fetchSources) ? value.fetchSources : [],
        fetchOrderAvailable: value?.fetchOrderAvailable === true,
        [SPEED_MODE_FIELD]: normalizeSpeedMode(value?.[SPEED_MODE_FIELD]),
        [CUSTOM_INSTRUCTIONS_FIELD]: typeof value?.[CUSTOM_INSTRUCTIONS_FIELD] === 'string' ? value[CUSTOM_INSTRUCTIONS_FIELD] : '',
        [OUTPUT_VERBOSITY_FIELD]: normalizeOutputVerbosity(value?.[OUTPUT_VERBOSITY_FIELD]),
        [INPUT_IMAGE_DETAIL_FIELD]: normalizeInputImageDetail(value?.[INPUT_IMAGE_DETAIL_FIELD]),
        [REASONING_SUMMARY_FIELD]: normalizeReasoningSummary(value?.[REASONING_SUMMARY_FIELD]),
        [VOICE_CALL_FIELD]: normalizeVoiceCall(value?.[VOICE_CALL_FIELD]),
        [VOICE_VOICE_FIELD]: normalizeVoiceVoice(value?.[VOICE_VOICE_FIELD]),
        [VOICE_LANGUAGE_FIELD]: normalizeVoiceLanguage(value?.[VOICE_LANGUAGE_FIELD]),
        [RETRY_POLICY_FIELD]: normalizeRetryPolicy(value?.[RETRY_POLICY_FIELD]),
        [CONNECTORS_FIELD]: normalizeConnectorMode(value?.[CONNECTORS_FIELD]),
        [CONNECTOR_ACCOUNT_FIELD]: value?.[CONNECTOR_ACCOUNT_FIELD] ?? DEFAULT_CONNECTOR_ACCOUNT,
        ...connectorDefaults(value),
        [STREAM_IDLE_TIMEOUT_MINUTES_FIELD]: normalizeStreamIdleTimeoutMinutes(value?.[STREAM_IDLE_TIMEOUT_MINUTES_FIELD]),
        [CONTEXT_MODE_FIELD]: normalizeContextMode(value?.[CONTEXT_MODE_FIELD]),
        [CUSTOM_CONTEXT_WINDOW_FIELD]: normalizeCustomContextWindow(value?.[CUSTOM_CONTEXT_WINDOW_FIELD]),
        ...Object.fromEntries(Object.entries(CUSTOM_CONTEXT_MODEL_FIELDS).map(([modelKey, field]) => [field, normalizeCustomContextWindow(value?.[field] ?? CUSTOM_CONTEXT_MODEL_DEFAULTS[modelKey], CUSTOM_CONTEXT_MODEL_CAPS[modelKey])])),
      },
      writable: value?.writable === true,
    }
  }
  const load = async () => {
    if (disposed) return
    const current = ++generation
    updating = false
    pendingPatch = undefined
    fallback = { status: 'loading' }
    failedPatch = undefined
    error = false
    publish()
    if (disposed || current !== generation) return
    try {
      const value = unwrap(await rpc.call(CHANNEL, 'preferences/status', {}))
      if (current !== generation || disposed) return
      acceptFallback(value, true)
      publish()
    } catch {
      if (current !== generation || disposed) return
      fallback = { status: 'unavailable' }
      publish()
    }
  }
  const refreshModels = async () => {
    if (disposed) return false
    const current = ++modelRefreshGeneration
    modelRefreshStarted = true
    modelError = false
    modelsLoading = true
    publish()
    if (disposed || current !== modelRefreshGeneration) return false
    try {
      const value = unwrap(await rpc.call(CHANNEL, 'preferences/models', {}))
      if (disposed || current !== modelRefreshGeneration) return false
      const nextContextModels = Array.isArray(value?.contextModels) ? value.contextModels : []
      const nextAvailableModels = Array.isArray(value?.availableModels) ? value.availableModels : []
      const nextSubagentModels = Array.isArray(value?.subagentModels) ? value.subagentModels : []
      const nextVerbosityModels = Array.isArray(value?.verbosityModels) ? value.verbosityModels : []
      const nextFastModels = Array.isArray(value?.fastModels) ? value.fastModels : undefined
      const nextUltrafastModels = Array.isArray(value?.ultrafastModels) ? value.ultrafastModels : []
      const nextUltraModels = Array.isArray(value?.ultraModels) ? value.ultraModels : []
      catalogStatus = value?.catalogStatus
      const changed = !sameModels(contextModels, nextContextModels)
        || !sameModels(availableModels, nextAvailableModels)
        || !sameModels(subagentModels, nextSubagentModels)
        || !sameModels(verbosityModels, nextVerbosityModels)
        || JSON.stringify(fastModels) !== JSON.stringify(nextFastModels)
        || JSON.stringify(ultrafastModels) !== JSON.stringify(nextUltrafastModels)
        || JSON.stringify(ultraModels) !== JSON.stringify(nextUltraModels)
      if (changed) {
        contextModels = nextContextModels
        availableModels = nextAvailableModels
        subagentModels = nextSubagentModels
        verbosityModels = nextVerbosityModels
        fastModels = nextFastModels
        ultrafastModels = nextUltrafastModels
        ultraModels = nextUltraModels
        publish()
      }
      return changed
    } catch (error) {
      if (disposed || current !== modelRefreshGeneration) return false
      const failure = error?.message === 'Codex model catalog refresh timed out' ? 'timeout' : true
      if (modelError !== failure) {
        modelError = failure
        publish()
      }
      return false
    } finally {
      if (!disposed && current === modelRefreshGeneration) { modelsLoading = false; publish() }
    }
  }
  const set = async patch => {
    if (disposed || snapshot.status !== 'ready' || snapshot.writable !== true) return
    if (fetchOrderNeedsReload && [FETCH_ORDER_FIELD, FETCH_PROVIDER_FIELD, 'webFetchFallbackProvider'].some(field => Object.hasOwn(patch, field))) return
    const current = ++generation
    updating = true
    pendingPatch = patch
    error = false
    failedPatch = undefined
    publish()
    if (disposed || current !== generation) return
    try {
      const value = unwrap(await rpc.call(CHANNEL, 'preferences/update', patch))
      if (current !== generation) return
      acceptFallback(value)
      // Enabling Codex refreshes its catalog before the host replies. Keep that
      // authoritative child list even if the page already refreshed main models.
      if ((patch.subagentBackend === 'codex' || patch.hiddenEfforts || patch.disabledModels) && Array.isArray(value?.subagentModels)) subagentModels = value.subagentModels
      // The Host may normalize or reject a requested value; its response wins.
      pendingPatch = undefined
      return true
    } catch (failure) {
      if (current === generation) {
        pendingPatch = undefined
        error = true
        if (failure?.code === FETCH_ORDER_RELOAD_REQUIRED) fetchOrderNeedsReload = true
        failedPatch = failure?.code === FETCH_ORDER_RELOAD_REQUIRED ? undefined : patch
      }
    } finally {
      if (current === generation) {
        updating = false
        publish()
      }
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: listener => {
      if (disposed) return () => {}
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    load,
    set,
    setComposerModelPickerActive(active, issue) {
      if (composerModelPickerActive === active && issue === pickerIssue) return
      pickerIssue = issue
      composerModelPickerActive = active
      publish()
    },
    retry: () => failedPatch === undefined ? load() : set(failedPatch),
    refreshModels,
    dispose: () => {
      if (disposed) return
      disposed = true
      generation += 1
      modelRefreshGeneration += 1
      listeners.clear()
    },
  }
}
