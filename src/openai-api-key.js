import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai'
import { hoistLeadingSystem, runtimeVersions, understandsSystemMessages } from './pi-ai-compat.js'
import { withUserPreferences, withInputImageDetail, withReasoningSummary, isDshAutoReview } from './pi-ai-runtime.js'

export const API_KEY_PROVIDER = 'openai-api-key'
const recordKey = credentialKey('codex-subscription', API_KEY_PROVIDER)
const valid = value => typeof value === 'string' && value.length <= 4096 && /^[!-~]+$/u.test(value)
const state = configured => ({ configured, provider: API_KEY_PROVIDER })
const failure = (code, message) => ({ ok: false, error: { code, message, details: { issues: [] } } })

/** Read the route's own record at dispatch time. Never consult OAuth, environment or profile settings. */
export function createApiKeyAccess(credentials, changed, beforeKeyChange) {
  const read = async () => {
    const record = await credentials.readRecord(recordKey)
    return record?.kind === 'api-key' && valid(record.key) ? record.key : undefined
  }
  return {
    async resolve() {
      let value
      try { value = await read() } catch { throw new LlmError('Could not read the OpenAI API key', 'AUTH_FAILED') }
      if (!value) throw new LlmError('No OpenAI API key configured', 'MISSING_CREDENTIAL')
      return value
    },
    async rpc(endpoint, payload, signal) {
      signal?.throwIfAborted()
      try {
        if (endpoint === 'api-key/status') return { ok: true, value: state(Boolean(await read())) }
        if (endpoint === 'api-key/save') {
          const key = typeof payload?.apiKey === 'string' ? payload.apiKey.trim() : undefined
          if (!valid(key)) return failure('invalid-input', 'Enter a non-empty OpenAI API key without whitespace')
          await beforeKeyChange?.(signal)
          await credentials.modifyRecord(recordKey, async () => ({ kind: 'api-key', key }))
        } else if (endpoint === 'api-key/delete') {
          await beforeKeyChange?.(signal)
          await credentials.deleteRecord(recordKey)
        } else return failure('invalid-input', 'Unknown OpenAI API key action')
        changed?.()
        return { ok: true, value: state(endpoint === 'api-key/save') }
      } catch { return failure('operation-error', 'Could not access the OpenAI API key credential') }
    },
  }
}

/** Expose only pi-ai's standard OpenAI Responses models under a separate DSH route. */
export function apiKeyProvider(settings, conversation, native = openaiProvider()) {
  const stream = (method, model, context, options = {}) => {
    const prefs = settings()
    const verbosity = conversation(options)?.outputVerbosity ?? prefs.outputVerbosity
    // pi-ai recognizes native provider IDs when replaying Responses tool-call/item IDs.
    // Keep the alias at the DSH boundary, not inside the wire-format converter.
    const compatible = understandsSystemMessages(runtimeVersions().piAi) ? context : hoistLeadingSystem(context)
    const transcript = { ...compatible, messages: compatible.messages.map(message => message.role === 'assistant' && message.provider === API_KEY_PROVIDER
      ? { ...message, provider: native.id } : message) }
    if (!valid(options.apiKey)) throw new LlmError('No OpenAI API key configured', 'MISSING_CREDENTIAL')
    const fixedModel = { ...model, provider: native.id, baseUrl: 'https://api.openai.com/v1' }
    const send = options.fetch ?? fetch
    const fetchPlatform = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input)
      if (url.href !== 'https://api.openai.com/v1/responses') throw new Error('Unexpected OpenAI Responses endpoint')
      const response = await send(input, { ...init, redirect: 'error' })
      // Authentication errors can echo parts of the credential in the SDK's user-visible message.
      if (response.status !== 401 && response.status !== 403) return response
      await response.body?.cancel().catch(() => {})
      return Response.json({ error: { message: 'OpenAI API authentication or permission denied' } }, { status: response.status })
    }
    return native[method](fixedModel, transcript, { ...options, fetch: fetchPlatform, async onPayload(payload, target) {
      let body = !options.purpose && !isDshAutoReview(context) ? withUserPreferences(payload, prefs.customInstructions?.trim(), model) : payload
      if (/^gpt-(?:5|[6-9])(?:[.-]|$)/u.test(model.id) && ['low', 'medium', 'high'].includes(verbosity)) body = { ...body, text: { ...body.text, verbosity } }
      if (['low', 'high'].includes(prefs.inputImageDetail)) body = withInputImageDetail(body, prefs.inputImageDetail)
      if (['none', 'concise', 'detailed'].includes(prefs.reasoningSummary)) body = withReasoningSummary(body, prefs.reasoningSummary)
      return await options.onPayload?.(body, target) ?? body
    } })
  }
  const getModels = () => native.getModels().filter(model => model.api === 'openai-responses' && model.baseUrl === 'https://api.openai.com/v1')
    .map(model => ({ ...model, provider: API_KEY_PROVIDER }))
  return { id: API_KEY_PROVIDER, name: 'OpenAI API Key', baseUrl: native.baseUrl,
    auth: { apiKey: native.auth.apiKey }, getModels, getAllModels: getModels,
    stream: (...args) => stream('stream', ...args), streamSimple: (...args) => stream('streamSimple', ...args) }
}
