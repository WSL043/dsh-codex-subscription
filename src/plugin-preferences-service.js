import { connectorDefaults } from './connector-policy.js'
import { catalogEfforts, hiddenEfforts, modelEfforts } from './effort-visibility.js'
import { readCapabilitySettings } from './capability-settings.js'
import { FETCH_ORDER_FIELD } from './fetch-order.js'
import { normalizeReasoningCache } from './preference-fields.js'
import {
  ACCOUNT_FAILOVER_FIELD,
  ACCOUNT_FAILOVER_THRESHOLD_FIELD,
  AUTO_QUOTA_RETRY_FIELD,
  CONNECTOR_ACCOUNT_FIELD,
  CONNECTORS_FIELD,
  CONTEXT_MODE_FIELD,
  CUSTOM_CONTEXT_MODEL_CAPS,
  CUSTOM_CONTEXT_MODEL_DEFAULTS,
  CUSTOM_CONTEXT_MODEL_FIELDS,
  CUSTOM_CONTEXT_WINDOW_FIELD,
  CUSTOM_INSTRUCTIONS_FIELD,
  DATE_TIME_FORMAT_FIELD,
  DEFAULT_CONNECTOR_ACCOUNT,
  DEFAULT_REASONING_EFFORT_FIELD,
  DISABLED_MODELS_FIELD,
  FETCH_PROVIDER_CODEX,
  FETCH_PROVIDER_CODEX_FALLBACK,
  FETCH_PROVIDER_FIELD,
  INPUT_IMAGE_DETAIL_FIELD,
  LEGACY_QUICK_QUOTA_FIELD,
  OUTPUT_VERBOSITY_FIELD,
  QUICK_QUOTA_MODE_FIELD,
  REASONING_SUMMARY_FIELD,
  RETRY_POLICY_FIELD,
  SEARCH_PROVIDER_FIELD,
  SHOW_QUOTA_COUNTDOWN_FIELD,
  SPEED_MODE_FIELD,
  SPEED_SHORTCUT_FIELD,
  STREAM_IDLE_TIMEOUT_MINUTES_FIELD,
  VOICE_CALL_FIELD,
  VOICE_LANGUAGE_FIELD,
  VOICE_VOICE_FIELD,
  contextModelGroups,
  normalizeAccountFailover,
  normalizeAccountFailoverThreshold,
  normalizeAutoQuotaRetry,
  normalizeComposerModelPicker,
  normalizeConnectorMode,
  normalizeContextMode,
  normalizeCustomContextWindow,
  normalizeDateTimeFormat,
  normalizeDefaultReasoningEffort,
  normalizeDisabledModels,
  normalizeFetchProvider,
  normalizeInputImageDetail,
  normalizeOutputVerbosity,
  normalizeQuickQuotaMode,
  normalizeReasoningSummary,
  normalizeRetryPolicy,
  normalizeShowQuotaCountdown,
  normalizeSpeedShortcut,
  normalizeStreamIdleTimeoutMinutes,
  normalizeVoiceCall,
  normalizeVoiceLanguage,
  normalizeVoiceVoice,
  supportsCodexFastMode,
} from './settings-contract.js'
import { normalizeSubagentEffort, normalizeSubagentModel } from './subagent-defaults.js'
import { inspectSubagentRuntime, runtimePreferences, globalCli } from './subagent-runtime.js'

export function createPluginPreferencesService({
  ctx,
  settings,
  modelCatalog,
  subagentCatalog,
  subagentCli,
  getSubagentBackend,
  subagentDefaults,
  provider,
  ultra,
  persistent,
  modelPins = () => new Map(),
  accountVault,
  webSettings,
  nativeWebSettings,
  fetchRoutingAvailable,
  fetchOrderSettings,
  runWithWebSyncLock,
  ensureWebSettingsReady,
}) {
  return {
    status: () => {
      const models = modelCatalog.getModels()
      const pins = modelPins()
      const changes = modelCatalog.changes?.()
      const overrides = modelEfforts(settings.get().modelReasoningEfforts)
      const reviewRouting = provider.reviewRouting?.()
      const subagentBackend = getSubagentBackend()
      const fetchRouted = fetchRoutingAvailable()
      return {
        ...(Object.keys(overrides).length ? { modelReasoningEfforts: overrides } : {}),
        hiddenEfforts: hiddenEfforts(settings.get().hiddenEfforts),
        [DISABLED_MODELS_FIELD]: normalizeDisabledModels(settings.get()[DISABLED_MODELS_FIELD]),
        [AUTO_QUOTA_RETRY_FIELD]: normalizeAutoQuotaRetry(settings.get()[AUTO_QUOTA_RETRY_FIELD]),
        [ACCOUNT_FAILOVER_FIELD]: normalizeAccountFailover(settings.get()[ACCOUNT_FAILOVER_FIELD]),
        [ACCOUNT_FAILOVER_THRESHOLD_FIELD]: normalizeAccountFailoverThreshold(settings.get()[ACCOUNT_FAILOVER_THRESHOLD_FIELD]),
        compactionMode: settings.get().compactionMode ?? 'dsh',
        reasoningCache: normalizeReasoningCache(settings.get().reasoningCache),
        [DEFAULT_REASONING_EFFORT_FIELD]: normalizeDefaultReasoningEffort(settings.get()[DEFAULT_REASONING_EFFORT_FIELD]),
        connectionMode: settings.get().connectionMode ?? 'sse',
        ...(reviewRouting ? { reviewRouting } : {}),
        reviewModel: settings.get().reviewModel ?? 'session',
        remoteControl: settings.get().remoteControl ?? 'off',
        skydiveAvailable: ['darwin','win32'].includes(process.platform),
        skydiveWindows: process.platform === 'win32',
        skydiveWindowsMode: settings.get().skydiveWindowsMode ?? 'status',
        skydive: settings.get().skydive === 'on' ? 'on' : 'off',
        composerPredictions: settings.get().composerPredictions === 'on' ? 'on' : 'off',
        composerModelPicker: normalizeComposerModelPicker(settings.get().composerModelPicker),
        otherModels: settings.get().otherModels === 'off' ? 'off' : 'on',
        subagentBackend: settings.get().subagentBackend ?? 'dsh',
        subagentNativeFallback: settings.get().subagentNativeFallback !== false,
        subagentDefaultModel: normalizeSubagentModel(settings.get().subagentDefaultModel),
        subagentDefaultEffort: normalizeSubagentEffort(settings.get().subagentDefaultEffort),
        subagentModels: subagentDefaults.list(),
        subagentBackendAvailable: subagentBackend !== undefined,
        ...runtimePreferences(settings.get()),
        subagentRuntimeInstalled: inspectSubagentRuntime(undefined, subagentCli, process.platform, settings.get()).installed,
        ...readCapabilitySettings(settings.get()),
        [QUICK_QUOTA_MODE_FIELD]: normalizeQuickQuotaMode(
          settings.get()[QUICK_QUOTA_MODE_FIELD],
          settings.get()[LEGACY_QUICK_QUOTA_FIELD],
        ),
        [SHOW_QUOTA_COUNTDOWN_FIELD]: normalizeShowQuotaCountdown(settings.get()[SHOW_QUOTA_COUNTDOWN_FIELD]),
        [DATE_TIME_FORMAT_FIELD]: normalizeDateTimeFormat(settings.get()[DATE_TIME_FORMAT_FIELD]),
        [SEARCH_PROVIDER_FIELD]: settings.get()[SEARCH_PROVIDER_FIELD],
        [FETCH_PROVIDER_FIELD]: normalizeFetchProvider(settings.get()[FETCH_PROVIDER_FIELD]),
        ...(nativeWebSettings() ? {
          webProvidersManagedByDsh: true,
          webSearchFallbackProvider: settings.get().webSearchFallbackProvider,
          webFetchFallbackProvider: settings.get().webFetchFallbackProvider,
        } : {}),
        fetchRoutingAvailable: fetchRouted,
        ...fetchOrderSettings?.status(),
        [SPEED_MODE_FIELD]: settings.get()[SPEED_MODE_FIELD],
        [SPEED_SHORTCUT_FIELD]: normalizeSpeedShortcut(settings.get()[SPEED_SHORTCUT_FIELD]),
        [CUSTOM_INSTRUCTIONS_FIELD]: settings.get()[CUSTOM_INSTRUCTIONS_FIELD] ?? '',
        [OUTPUT_VERBOSITY_FIELD]: normalizeOutputVerbosity(settings.get()[OUTPUT_VERBOSITY_FIELD]),
        [INPUT_IMAGE_DETAIL_FIELD]: normalizeInputImageDetail(settings.get()[INPUT_IMAGE_DETAIL_FIELD]),
        [REASONING_SUMMARY_FIELD]: normalizeReasoningSummary(settings.get()[REASONING_SUMMARY_FIELD]),
        [VOICE_CALL_FIELD]: normalizeVoiceCall(settings.get()[VOICE_CALL_FIELD]),
        [VOICE_VOICE_FIELD]: normalizeVoiceVoice(settings.get()[VOICE_VOICE_FIELD]),
        [VOICE_LANGUAGE_FIELD]: normalizeVoiceLanguage(settings.get()[VOICE_LANGUAGE_FIELD]),
        [RETRY_POLICY_FIELD]: normalizeRetryPolicy(settings.get()[RETRY_POLICY_FIELD]),
        [CONNECTORS_FIELD]: normalizeConnectorMode(settings.get()[CONNECTORS_FIELD]),
        [CONNECTOR_ACCOUNT_FIELD]: settings.get()[CONNECTOR_ACCOUNT_FIELD] ?? DEFAULT_CONNECTOR_ACCOUNT,
        ...connectorDefaults(settings.get()),
        [STREAM_IDLE_TIMEOUT_MINUTES_FIELD]: normalizeStreamIdleTimeoutMinutes(settings.get()[STREAM_IDLE_TIMEOUT_MINUTES_FIELD]),
        [CONTEXT_MODE_FIELD]: normalizeContextMode(settings.get()[CONTEXT_MODE_FIELD]),
        [CUSTOM_CONTEXT_WINDOW_FIELD]: normalizeCustomContextWindow(settings.get()[CUSTOM_CONTEXT_WINDOW_FIELD]),
        ...Object.fromEntries(Object.entries(CUSTOM_CONTEXT_MODEL_FIELDS).map(([modelKey, field]) => [field, normalizeCustomContextWindow(settings.get()[field] ?? CUSTOM_CONTEXT_MODEL_DEFAULTS[modelKey], CUSTOM_CONTEXT_MODEL_CAPS[modelKey])])),
        contextModels: contextModelGroups(models),
        availableModels: models.map(({ id, name, input }) => {
          const meta = modelCatalog.metadata?.(id)
          const efforts = catalogEfforts(meta, ultra.supported(id), persistent?.supported(id))
          return { id, name, ...(efforts.length ? { efforts } : {}),
            ...(pins.has(id) ? { pinned: pins.get(id) } : {}),
            ...(input?.includes('image') ? { image:true } : {}),
            ...(meta?.effectiveContextWindowPercent ? { contextPercent: meta.effectiveContextWindowPercent } : {}),
            ...(meta?.supportsImageDetailOriginal === false ? { supportsImageDetailOriginal: false } : {}),
            ...(meta?.useResponsesLite ? { useResponsesLite: true } : {}),
            ...(meta?.supportsAudio ? { audio:true } : {}),
            ...(meta?.defaultReasoningEffort ? { recommended:meta.defaultReasoningEffort } : {})}
        }),
        catalogStatus: { ...modelCatalog.status(), ...(changes ? { changes } : {}), ...(modelCatalog.snapshotTime?.() ? { asOf: modelCatalog.snapshotTime() } : {}) },
        verbosityModels: provider.getModels().filter(model => modelCatalog.metadata(model.id)?.supportVerbosity ?? model.id !== 'gpt-5.3-codex-spark').map(model => model.id),
        ultrafastModels: provider.getModels().filter(model => modelCatalog.metadata(model.id)?.supportsUltrafast === true).map(model => model.id),
        ultraModels: provider.getModels().filter(model => ultra.supported(model.id)).map(model => model.id),
        fastModels: provider.getModels().filter(model => modelCatalog.metadata(model.id)?.supportsFast ?? supportsCodexFastMode(model.id)).map(model => model.id),
        writable: ctx.settings.writable,
      }
    },
    update: async patch => {
      if (Object.hasOwn(patch, 'subagentPreferGlobal') && patch.subagentPreferGlobal && patch.subagentGlobalPath && !globalCli(process.platform, patch.subagentGlobalPath)) {
        throw new Error('Select an installed global Codex CLI')
      }
      if (patch.skydive === 'off' && process.platform === 'win32') patch.skydiveWindowsMode = 'status'
      if (patch.skydive === 'on' && !['darwin','win32'].includes(process.platform)) throw new Error('Skydive requires a Mac or Windows host')
      const subagentBackend = getSubagentBackend()
      const fetchRouted = fetchRoutingAvailable()
      if (patch.subagentDefaultModel && !subagentDefaults.list().some(model => model.id === patch.subagentDefaultModel)) {
        throw new Error('Codex subtask model is unavailable or disallowed')
      }
      if (patch.childConnectorSource?.startsWith('id:') && !await accountVault.readAccount(patch.childConnectorSource.slice(3))) {
        throw Object.assign(new Error('Unknown connector account'), { code: 'connector-account-unavailable' })
      }
      const connectorAccount = patch[CONNECTOR_ACCOUNT_FIELD]
      if (connectorAccount && (await accountVault.readAccount(connectorAccount)) === undefined) {
        const error = new Error('The selected ChatGPT connector account is not signed in')
        error.code = 'connector-account-unavailable'
        throw error
      }
      await ensureWebSettingsReady?.()
      if (nativeWebSettings() && (Object.hasOwn(patch, SEARCH_PROVIDER_FIELD) || Object.hasOwn(patch, FETCH_PROVIDER_FIELD))) {
        throw new Error('Select the provider in DSH Web Search and Fetch settings')
      }
      if ([FETCH_PROVIDER_CODEX, FETCH_PROVIDER_CODEX_FALLBACK].includes(patch[FETCH_PROVIDER_FIELD]) && !fetchRouted) throw new Error('This DSH version does not support Codex webpage reading')
      if (Object.hasOwn(patch, 'subagentBackend')) {
        if (!subagentBackend) throw new Error('DSH subagent services are unavailable')
        await subagentBackend.select(patch.subagentBackend)
        if (patch.subagentBackend === 'codex') await subagentCatalog.refresh().catch(() => {})
      }
      const applyMutation = async () => {
        const rest = { ...patch }
        delete rest.subagentBackend
        const hasFetchOrder = Object.hasOwn(rest, FETCH_ORDER_FIELD)
        const fetchOrder = rest[FETCH_ORDER_FIELD]
        if (hasFetchOrder) delete rest[FETCH_ORDER_FIELD]
        const hasFetchProvider = Object.hasOwn(rest, FETCH_PROVIDER_FIELD)
        const fetchProvider = rest[FETCH_PROVIDER_FIELD]
        if (Object.keys(rest).length) await settings.update(rest)
        if (hasFetchOrder) {
          await webSettings?.migrate()
          await fetchOrderSettings.update(fetchOrder)
        } else if (hasFetchProvider && settings.get()[FETCH_ORDER_FIELD] !== undefined) {
          await fetchOrderSettings.update(fetchOrderSettings.legacyOrder(fetchProvider))
        }
      }
      await (runWithWebSyncLock ? runWithWebSyncLock(applyMutation) : applyMutation())
    },
  }
}
