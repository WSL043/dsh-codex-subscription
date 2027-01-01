import { MAX_CONTEXT_BUDGET, validModelKey } from './capability-settings.js'

export const DISABLED_MODELS_FIELD = 'disabledModels'
export const AUTO_QUOTA_RETRY_FIELD = 'autoQuotaRetry'
export const DEFAULT_AUTO_QUOTA_RETRY = false
export const ACCOUNT_FAILOVER_FIELD = 'accountFailover'
export const DEFAULT_ACCOUNT_FAILOVER = false
export const ACCOUNT_FAILOVER_THRESHOLD_FIELD = 'accountFailoverThreshold'
export const DEFAULT_ACCOUNT_FAILOVER_THRESHOLD = 0
export const QUICK_QUOTA_MODE_FIELD = 'quickQuotaMode'
export const LEGACY_QUICK_QUOTA_FIELD = 'quickQuotaVisible'
export const QUICK_QUOTA_MODE_OFF = 'off'
export const QUICK_QUOTA_MODE_PERCENT = 'percent'
export const QUICK_QUOTA_MODE_BAR = 'bar'
export const QUICK_QUOTA_MODE_FORECAST = 'forecast'
export const DEFAULT_QUICK_QUOTA_MODE = QUICK_QUOTA_MODE_OFF
export const SHOW_QUOTA_COUNTDOWN_FIELD = 'showQuotaCountdown'
export const DEFAULT_SHOW_QUOTA_COUNTDOWN = true
export const DATE_TIME_FORMAT_FIELD = 'dateTimeFormat'
export const DATE_TIME_FORMATS = Object.freeze(['auto', 'eu', 'us', 'iso', 'shortMonth'])
export const DEFAULT_DATE_TIME_FORMAT = 'auto'
export const SEARCH_PROVIDER_FIELD = 'searchProvider'
export const SEARCH_PROVIDER_AUTO = 'auto'
export const SEARCH_PROVIDER_DSH = 'dsh'
export const SEARCH_PROVIDER_CODEX = 'codex'
export const DEFAULT_SEARCH_PROVIDER = SEARCH_PROVIDER_AUTO
export const FETCH_PROVIDER_FIELD = 'fetchProvider'
export const FETCH_PROVIDER_DSH = 'dsh'
export const FETCH_PROVIDER_CODEX = 'codex'
export const FETCH_PROVIDER_CODEX_FALLBACK = 'codex-fallback'
export const DEFAULT_FETCH_PROVIDER = FETCH_PROVIDER_DSH
export const normalizeFetchProvider = value => [FETCH_PROVIDER_CODEX, FETCH_PROVIDER_CODEX_FALLBACK].includes(value) ? value : FETCH_PROVIDER_DSH
export const COMPOSER_MODEL_PICKER_MODES = Object.freeze(['auto', 'dsh', 'legacy'])
export const normalizeComposerModelPicker = value => COMPOSER_MODEL_PICKER_MODES.includes(value) ? value : 'auto'

export const SPEED_SHORTCUT_FIELD = 'speedShortcut'
export const SPEED_SHORTCUT_STYLES = Object.freeze(['off', 'icon', 'hover', 'label'])
export const normalizeSpeedShortcut = value => SPEED_SHORTCUT_STYLES.includes(value) ? value : 'off'

export const SPEED_MODE_FIELD = 'speedMode'
export const SPEED_MODE_STANDARD = 'standard'
export const SPEED_MODE_FAST = 'fast'
export const SPEED_MODE_ULTRAFAST = 'ultrafast'
export const DEFAULT_SPEED_MODE = SPEED_MODE_STANDARD
export const OUTPUT_VERBOSITY_FIELD = 'outputVerbosity'
export const CUSTOM_INSTRUCTIONS_FIELD = 'customInstructions'
export const CUSTOM_INSTRUCTIONS_LIMIT = 1500
export const OUTPUT_VERBOSITY_DEFAULT = 'default'
export const OUTPUT_VERBOSITY_LOW = 'low'
export const OUTPUT_VERBOSITY_MEDIUM = 'medium'
export const OUTPUT_VERBOSITY_HIGH = 'high'
export const DEFAULT_OUTPUT_VERBOSITY = OUTPUT_VERBOSITY_DEFAULT
// The voice call started from the DSH composer: off by default; voice and answer language are the computer's own choice
// here because this host creates that call itself ('auto' = the voice model's default / the language the user speaks).
export const VOICE_CALL_FIELD = 'voiceCall'
export const VOICE_VOICE_FIELD = 'voiceVoice'
export const VOICE_VOICES = Object.freeze(['cove', 'juniper', 'maple', 'spruce', 'ember', 'vale', 'breeze', 'arbor', 'sol', 'marin', 'aube', 'bubbie', 'haetsal', 'hanul', 'himari', 'leher', 'miko', 'neer', 'porto', 'rindo', 'rio', 'rivage', 'selva', 'sonna', 'tinta', 'viola'])
export const VOICE_LANGUAGE_FIELD = 'voiceLanguage'
export const VOICE_LANGUAGES = Object.freeze(['auto', 'zh', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'pt', 'ru'])
export const normalizeVoiceCall = value => value === 'on' ? 'on' : 'off'
export const normalizeVoiceVoice = value => VOICE_VOICES.includes(value) ? value : 'cove'
export const normalizeVoiceLanguage = value => VOICE_LANGUAGES.includes(value) ? value : 'auto'
export const DEFAULT_REASONING_EFFORT_FIELD = 'defaultReasoningEffort'
export const DEFAULT_REASONING_EFFORTS = Object.freeze(['auto', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'])
export const DEFAULT_REASONING_EFFORT = 'auto'
export const normalizeDefaultReasoningEffort = value => DEFAULT_REASONING_EFFORTS.includes(value) ? value : DEFAULT_REASONING_EFFORT
export const normalizeDefaultReasoningEffortChoice = normalizeDefaultReasoningEffort

export const REASONING_SUMMARY_FIELD = 'reasoningSummary'
export const REASONING_SUMMARIES = Object.freeze(['auto', 'concise', 'detailed', 'none'])
export const DEFAULT_REASONING_SUMMARY = 'auto'
export const RETRY_POLICY_FIELD = 'retryPolicy'
export const RETRY_POLICIES = Object.freeze(['default', 'off', '10', '20', 'unlimited'])
export const DEFAULT_RETRY_POLICY = 'default'
export const CONNECTORS_FIELD = 'connectors'
export const CONNECTOR_MODES = Object.freeze(['off', 'read', 'ask', 'write'])
export const DEFAULT_CONNECTOR_MODE = 'off'
export const CONNECTOR_ACCOUNT_FIELD = 'connectorAccount'
export const DEFAULT_CONNECTOR_ACCOUNT = '' // Follow the active account; otherwise a local vault ID.
export const MAX_CONNECTOR_ACCOUNT_LENGTH = 128
export const INPUT_IMAGE_DETAIL_FIELD = 'inputImageDetail'
export const INPUT_IMAGE_DETAILS = Object.freeze(['low', 'high', 'original', 'auto'])
export const DEFAULT_INPUT_IMAGE_DETAIL = 'auto'
export const STREAM_IDLE_TIMEOUT_MINUTES_FIELD = 'streamIdleTimeoutMinutes'
export const STREAM_IDLE_TIMEOUT_MINUTES = Object.freeze([2, 5, 10, 20, 30])
export const DEFAULT_STREAM_IDLE_TIMEOUT_MINUTES = 10
export const CONTEXT_MODE_FIELD = 'contextMode'
export const CONTEXT_MODE_STANDARD = 'standard'
export const CONTEXT_MODE_EXTENDED = 'extended'
export const CONTEXT_MODE_CUSTOM = 'custom'
export const DEFAULT_CONTEXT_MODE = CONTEXT_MODE_STANDARD
export const CUSTOM_CONTEXT_WINDOW_FIELD = 'customContextWindow'
export const DEFAULT_CUSTOM_CONTEXT_WINDOW = 272_000
export const MIN_CUSTOM_CONTEXT_WINDOW = 128_000
export const MAX_CUSTOM_CONTEXT_WINDOW = 1_000_000
export const CUSTOM_CONTEXT_MODEL_FIELDS = Object.freeze({
  'gpt-5.4': 'customContextGpt54',
  'gpt-5.4-mini': 'customContextGpt54Mini',
  'gpt-5.5': 'customContextGpt55',
  'gpt-5.6': 'customContextGpt56',
  'gpt-6-astra': 'customContextGpt6Astra',
})
export const CUSTOM_CONTEXT_MODEL_CAPS = Object.freeze({
  'gpt-5.4': 1_000_000,
  'gpt-5.4-mini': 400_000,
  'gpt-5.5': 272_000,
  'gpt-5.6': 872_000,
  // Codex's audited override limit, not the API model's total context window.
  // https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json
  'gpt-6-astra': 872_000,
})
export const AUDITED_CODEX_CONTEXT_CAPS = Object.freeze({
  'gpt-6-sol': 872_000,
  'gpt-6-luna': 872_000,
  'gpt-6.1-sol': 872_000,
  'gpt-6.1-terra': 872_000,
  'gpt-6.2-astra': 872_000,
  'gpt-6.2-sol': 872_000,
  'gpt-6.3-astra': 872_000,
})
export const CUSTOM_CONTEXT_MODEL_DEFAULTS = Object.freeze({
  'gpt-5.4': 272_000,
  'gpt-5.4-mini': 272_000,
  'gpt-5.5': 272_000,
  'gpt-5.6': 272_000,
  'gpt-6-astra': 272_000,
})

export const normalizeAutoQuotaRetry = value => typeof value === 'boolean' ? value : DEFAULT_AUTO_QUOTA_RETRY
export const normalizeAccountFailover = value => typeof value === 'boolean' ? value : DEFAULT_ACCOUNT_FAILOVER
export const validAccountFailoverThreshold = value => Number.isInteger(value) && value >= 0 && value <= 99
export const normalizeAccountFailoverThreshold = value => validAccountFailoverThreshold(value) ? value : DEFAULT_ACCOUNT_FAILOVER_THRESHOLD
export const normalizeShowQuotaCountdown = value => typeof value === 'boolean' ? value : DEFAULT_SHOW_QUOTA_COUNTDOWN
export const normalizeDateTimeFormat = value => DATE_TIME_FORMATS.includes(value) ? value : DEFAULT_DATE_TIME_FORMAT

export const normalizeDisabledModels = value => Array.isArray(value)
  ? [...new Set(value.filter(id => typeof id === 'string' && /^[a-z][a-z0-9._-]{0,79}$/u.test(id)))].slice(0, 100)
  : []

export const normalizeSearchProvider = value => [SEARCH_PROVIDER_AUTO, SEARCH_PROVIDER_DSH, SEARCH_PROVIDER_CODEX].includes(value)
  ? value
  : DEFAULT_SEARCH_PROVIDER

export const normalizeOutputVerbosity = value => [
  OUTPUT_VERBOSITY_DEFAULT,
  OUTPUT_VERBOSITY_LOW,
  OUTPUT_VERBOSITY_MEDIUM,
  OUTPUT_VERBOSITY_HIGH,
].includes(value) ? value : DEFAULT_OUTPUT_VERBOSITY

export const normalizeReasoningSummary = value => REASONING_SUMMARIES.includes(value) ? value : DEFAULT_REASONING_SUMMARY

export const normalizeRetryPolicy = value => RETRY_POLICIES.includes(value) ? value : DEFAULT_RETRY_POLICY

export const normalizeConnectorMode = value => CONNECTOR_MODES.includes(value) ? value : DEFAULT_CONNECTOR_MODE

export const normalizeInputImageDetail = value => INPUT_IMAGE_DETAILS.includes(value)
  ? value
  : DEFAULT_INPUT_IMAGE_DETAIL

// Official Codex image_preparation.rs rejects detail='low' on Responses-Lite models
// and allows detail='original' only when supports_image_detail_original is enabled.
export function effectiveInputImageDetail(value, metadata) {
  const detail = normalizeInputImageDetail(value)
  if (detail === 'low' && metadata?.useResponsesLite === true) return 'auto'
  if (detail === 'original' && metadata?.supportsImageDetailOriginal === false) return 'high'
  return detail
}

export const normalizeStreamIdleTimeoutMinutes = value => STREAM_IDLE_TIMEOUT_MINUTES.includes(value)
  ? value
  : DEFAULT_STREAM_IDLE_TIMEOUT_MINUTES

export const normalizeSpeedMode = value => [SPEED_MODE_STANDARD, SPEED_MODE_FAST, SPEED_MODE_ULTRAFAST].includes(value)
  ? value
  : DEFAULT_SPEED_MODE

// Session-only choice. The profile default remains a concrete speed.
export const normalizeSessionSpeedMode = value => value === 'default' ? value : normalizeSpeedMode(value)
export const resolveSessionSpeedMode = (value, fallback) => normalizeSpeedMode(value === 'default' ? fallback : value)

export function effectiveCodexSpeedMode(mode, modelId, capability) {
  if (mode === SPEED_MODE_ULTRAFAST && capability?.supportsUltrafast === true) return mode
  if (mode === SPEED_MODE_FAST && (capability?.supportsFast ?? supportsCodexFastMode(modelId))) return mode
  return SPEED_MODE_STANDARD
}

export const normalizeContextMode = value => [CONTEXT_MODE_STANDARD, CONTEXT_MODE_EXTENDED, CONTEXT_MODE_CUSTOM].includes(value)
  ? value
  : DEFAULT_CONTEXT_MODE

export const normalizeCustomContextWindow = (value, maximum = MAX_CUSTOM_CONTEXT_WINDOW) => {
  if (!Number.isInteger(value)) return DEFAULT_CUSTOM_CONTEXT_WINDOW
  return Math.min(Math.max(value, MIN_CUSTOM_CONTEXT_WINDOW), maximum)
}

export const formatContextWindow = value => value === 1_000_000 ? '1M' : `${Math.round(value / 1_000)}K`

export const parseContextWindow = value => {
  const match = /^\s*(\d+)\s*$/u.exec(String(value))
  if (match === null) return Number.NaN
  return Number(match[1])
}

export const customContextModelKey = modelId => modelId?.startsWith('gpt-5.6-') ? 'gpt-5.6' : modelId

export function modelContextMaximum(model) {
  const explicit = Number.isSafeInteger(model?.maxContextWindow) && model.maxContextWindow > 0 ? model.maxContextWindow : undefined
  const key = customContextModelKey(model?.id)
  const fallback = CUSTOM_CONTEXT_MODEL_CAPS[key] ?? AUDITED_CODEX_CONTEXT_CAPS[key] ?? model?.contextWindow
  return Math.min(MAX_CONTEXT_BUDGET, explicit ?? fallback ?? DEFAULT_CUSTOM_CONTEXT_WINDOW)
}

export function clampModelContext(value, maximum, fallback = DEFAULT_CUSTOM_CONTEXT_WINDOW) {
  const requested = Number.isSafeInteger(value) ? value : fallback
  return Math.max(Math.min(MIN_CUSTOM_CONTEXT_WINDOW, maximum), Math.min(requested, maximum))
}

export function contextModelGroups(models) {
  const groups = new Map()
  for (const model of models ?? []) {
    if (model?.id === 'gpt-5.3-codex-spark') {
      groups.set(model.id, { key: model.id, label: model.name ?? model.id, maximum: 128_000, fixed: true })
      continue
    }
    const key = customContextModelKey(model?.id)
    if (!validModelKey(key)) continue
    const maximum = modelContextMaximum(model)
    if (key !== 'gpt-5.6') {
      groups.set(key, { key, label: model.name ?? model.id, maximum,
        ...(Object.hasOwn(CUSTOM_CONTEXT_MODEL_FIELDS, key) ? {} : { default: clampModelContext(model.contextWindow, maximum) }),
      })
      continue
    }
    const variant = String(model.name ?? model.id).replace(/^GPT-5\.6[ -]/iu, '')
    const current = groups.get(key)
    groups.set(key, {
      key,
      label: `GPT-5.6 ${current === undefined ? variant : `${current.label.replace(/^GPT-5\.6 /u, '')} / ${variant}`}`,
      maximum: Math.min(current?.maximum ?? maximum, maximum),
    })
  }
  return [...groups.values()]
}

export const normalizeQuickQuotaMode = (value, legacyVisible = false) => (
  [QUICK_QUOTA_MODE_OFF, QUICK_QUOTA_MODE_PERCENT, QUICK_QUOTA_MODE_BAR, QUICK_QUOTA_MODE_FORECAST].includes(value)
    ? value
    : legacyVisible === true
      ? QUICK_QUOTA_MODE_PERCENT
      : DEFAULT_QUICK_QUOTA_MODE
)

export const isAstraModel = modelId => typeof modelId === 'string' && /^gpt-6(?:\.\d+)*-astra$/u.test(modelId)

export const supportsCodexFastMode = modelId => typeof modelId === 'string' && (
  /^gpt-5\.(?:5|6)(?:$|-)/u.test(modelId) || modelId === 'gpt-5.4' || /^gpt-6(?:$|[.-])/u.test(modelId)
)
