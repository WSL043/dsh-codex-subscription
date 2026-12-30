import {
  QUICK_QUOTA_MODE_FIELD, QUICK_QUOTA_MODE_OFF, QUICK_QUOTA_MODE_PERCENT, QUICK_QUOTA_MODE_BAR, QUICK_QUOTA_MODE_FORECAST,
  DATE_TIME_FORMAT_FIELD, DATE_TIME_FORMATS, DEFAULT_DATE_TIME_FORMAT,
  SEARCH_PROVIDER_FIELD, SEARCH_PROVIDER_AUTO, SEARCH_PROVIDER_DSH, SEARCH_PROVIDER_CODEX, DEFAULT_SEARCH_PROVIDER,
  FETCH_PROVIDER_FIELD, FETCH_PROVIDER_DSH, FETCH_PROVIDER_CODEX, FETCH_PROVIDER_CODEX_FALLBACK, DEFAULT_FETCH_PROVIDER,
  COMPOSER_MODEL_PICKER_MODES, SPEED_SHORTCUT_FIELD, SPEED_SHORTCUT_STYLES, SPEED_MODE_FIELD, SPEED_MODE_STANDARD, SPEED_MODE_FAST, SPEED_MODE_ULTRAFAST, DEFAULT_SPEED_MODE,
  OUTPUT_VERBOSITY_FIELD, OUTPUT_VERBOSITY_DEFAULT, OUTPUT_VERBOSITY_LOW, OUTPUT_VERBOSITY_MEDIUM, OUTPUT_VERBOSITY_HIGH, DEFAULT_OUTPUT_VERBOSITY,
  DEFAULT_REASONING_EFFORT_FIELD, DEFAULT_REASONING_EFFORTS, DEFAULT_REASONING_EFFORT,
  INPUT_IMAGE_DETAIL_FIELD, INPUT_IMAGE_DETAILS, DEFAULT_INPUT_IMAGE_DETAIL, REASONING_SUMMARY_FIELD, REASONING_SUMMARIES, DEFAULT_REASONING_SUMMARY, RETRY_POLICY_FIELD, RETRY_POLICIES, DEFAULT_RETRY_POLICY, CONNECTORS_FIELD, CONNECTOR_MODES, DEFAULT_CONNECTOR_MODE,
  STREAM_IDLE_TIMEOUT_MINUTES_FIELD, STREAM_IDLE_TIMEOUT_MINUTES, DEFAULT_STREAM_IDLE_TIMEOUT_MINUTES,
  CONTEXT_MODE_FIELD, CONTEXT_MODE_STANDARD, CONTEXT_MODE_EXTENDED, CONTEXT_MODE_CUSTOM, DEFAULT_CONTEXT_MODE,
  VOICE_CALL_FIELD, VOICE_VOICE_FIELD, VOICE_VOICES, VOICE_LANGUAGE_FIELD, VOICE_LANGUAGES,
} from './settings-contract.js'
import { SUBAGENT_EFFORTS } from './subagent-defaults.js'

// One enum contract feeds persisted Host schemas and RPC writes.
export const PREFERENCE_FIELDS = Object.freeze({
  compactionMode: { choices: ['dsh', 'cloud'], default: 'dsh', error: 'Invalid compaction mode' },
  reasoningCache: { choices: ['off', 'on', 'sol'], default: 'on', error: 'Invalid reasoning cache preference' },
  [DEFAULT_REASONING_EFFORT_FIELD]: { choices: DEFAULT_REASONING_EFFORTS, default: DEFAULT_REASONING_EFFORT, error: 'Invalid default reasoning effort' },
  composerPredictions: { choices: ['off', 'on'], default: 'off', error: 'Invalid input prediction setting' },
  composerModelPicker: { choices: COMPOSER_MODEL_PICKER_MODES, default: 'auto', error: 'Invalid composer model picker' },
  connectionMode: { choices: ['sse', 'websocket'], default: 'sse', error: 'Invalid connection mode' },
  reviewModel: { choices: ['session', 'official'], default: 'session', error: 'Invalid review model' },
  remoteControl: { choices: ['off', 'on'], default: 'off', error: 'Invalid Remote Control setting' },
  skydiveWindowsMode: { choices: ['status','text','frame','direct'], default: 'status', error: 'Invalid Windows Skydive permission' },
  skydive: { choices: ['off', 'on'], default: 'off', error: 'Invalid Skydive setting' },
  otherModels: { choices: ['on', 'off'], default: 'on', error: 'Invalid other-models setting' },
  subagentBackend: { choices: ['dsh', 'codex'], default: 'dsh', error: 'Invalid subagent backend' },
  subagentDefaultEffort: { choices: SUBAGENT_EFFORTS, default: 'auto', error: 'Invalid subtask reasoning effort' },
  [QUICK_QUOTA_MODE_FIELD]: { choices: [QUICK_QUOTA_MODE_OFF, QUICK_QUOTA_MODE_PERCENT, QUICK_QUOTA_MODE_BAR, QUICK_QUOTA_MODE_FORECAST], error: 'Invalid quick quota preference' },
  [DATE_TIME_FORMAT_FIELD]: { choices: DATE_TIME_FORMATS, default: DEFAULT_DATE_TIME_FORMAT, error: 'Invalid date and time format' },
  [SEARCH_PROVIDER_FIELD]: { choices: [SEARCH_PROVIDER_AUTO, SEARCH_PROVIDER_DSH, SEARCH_PROVIDER_CODEX], default: DEFAULT_SEARCH_PROVIDER, error: 'Invalid search provider preference' },
  [FETCH_PROVIDER_FIELD]: { choices: [FETCH_PROVIDER_DSH, FETCH_PROVIDER_CODEX, FETCH_PROVIDER_CODEX_FALLBACK], default: DEFAULT_FETCH_PROVIDER, error: 'Invalid fetch provider preference' },
  [SPEED_SHORTCUT_FIELD]: { choices: SPEED_SHORTCUT_STYLES, default: 'off', error: 'Invalid speed shortcut style' },
  [SPEED_MODE_FIELD]: { choices: [SPEED_MODE_STANDARD, SPEED_MODE_FAST, SPEED_MODE_ULTRAFAST], default: DEFAULT_SPEED_MODE, error: 'Invalid speed mode preference' },
  [OUTPUT_VERBOSITY_FIELD]: { choices: [OUTPUT_VERBOSITY_DEFAULT, OUTPUT_VERBOSITY_LOW, OUTPUT_VERBOSITY_MEDIUM, OUTPUT_VERBOSITY_HIGH], default: DEFAULT_OUTPUT_VERBOSITY, error: 'Invalid output verbosity preference' },
  [REASONING_SUMMARY_FIELD]: { choices: REASONING_SUMMARIES, default: DEFAULT_REASONING_SUMMARY, error: 'Invalid reasoning summary preference' },
  [RETRY_POLICY_FIELD]: { choices: RETRY_POLICIES, default: DEFAULT_RETRY_POLICY, error: 'Invalid retry policy preference' },
  [CONNECTORS_FIELD]: { choices: CONNECTOR_MODES, default: DEFAULT_CONNECTOR_MODE, error: 'Invalid connectors preference' },
  [INPUT_IMAGE_DETAIL_FIELD]: { choices: INPUT_IMAGE_DETAILS, default: DEFAULT_INPUT_IMAGE_DETAIL, error: 'Invalid input image detail preference' },
  [STREAM_IDLE_TIMEOUT_MINUTES_FIELD]: { choices: STREAM_IDLE_TIMEOUT_MINUTES, default: DEFAULT_STREAM_IDLE_TIMEOUT_MINUTES, error: 'Invalid stream idle timeout preference' },
  [VOICE_CALL_FIELD]: { choices: ['off', 'on'], default: 'off', error: 'Invalid voice call setting' },
  [VOICE_VOICE_FIELD]: { choices: VOICE_VOICES, default: 'cove', error: 'Invalid voice preference' },
  [VOICE_LANGUAGE_FIELD]: { choices: VOICE_LANGUAGES, default: 'auto', error: 'Invalid voice language preference' },
  [CONTEXT_MODE_FIELD]: { choices: [CONTEXT_MODE_STANDARD, CONTEXT_MODE_EXTENDED, CONTEXT_MODE_CUSTOM], default: DEFAULT_CONTEXT_MODE, error: 'Invalid context mode preference' },
})

// Default only absent settings; preserve explicit off and legacy opt-ins.
export const normalizeReasoningCache = value => value === undefined || value === 'on' || value === 'sol' ? 'on' : 'off'
