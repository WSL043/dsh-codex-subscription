import { apiServiceTier, supportsApiVerbosity } from './api-model-options.js'
import { createApiCatalog, discoverApiModels } from './api-model-catalog.js'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai'
import { hoistLeadingSystem, runtimeVersions, understandsSystemMessages } from './pi-ai-compat.js'
import { withUserPreferences, withInputImageDetail, withReasoningSummary, isDshAutoReview } from './pi-ai-runtime.js'

export const API_KEY_PROVIDER = 'openai-api-key'
const recordKey = credentialKey('codex-subscription', API_KEY_PROVIDER)
const valid = value => typeof value === 'string' && value.length <= 4096 && /^[!-~]+$/u.test(value)
const failure = (code, message) => ({ ok: false, error: { code, message, details: { issues: [] } } })

/** Read the route's own record at dispatch time. Never consult OAuth, environment or profile settings. */
export function createApiKeyAccess(credentials, changed, beforeKeyChange, candidates = apiKeyProvider().getModels) {
  const catalog = createApiCatalog(API_KEY_PROVIDER, changed)
  // Serialize refresh, replacement and deletion so an older network response cannot republish a removed key.
  let tail = Promise.resolve()
  const enqueue = operation => {
    const task = tail.then(operation)
    tail = task.catch(() => {})
    return task
  }
  const read = async () => {
    const record = await credentials.readRecord(recordKey)
    return record?.kind === 'api-key' && valid(record.key) ? record.key : undefined
  }
  const load = async (signal, force = false) => {
    signal?.throwIfAborted()
    const key = await read()
    if (!key) return catalog.publish(undefined)
    if (!force && catalog.matches(key)) return catalog.status()
    const result = await discoverApiModels(key, candidates(), signal)
    signal?.throwIfAborted()
    if (key !== await read()) return catalog.publish(undefined)
    return catalog.publish(key, result)
  }
  const rpc = async (endpoint, payload, signal) => {
    try {
      signal?.throwIfAborted()
      if (endpoint === 'api-key/status' || endpoint === 'api-key/refresh') {
        return { ok: true, value: await load(signal, endpoint === 'api-key/refresh') }
      }
      if (endpoint === 'api-key/save') {
        const key = typeof payload?.apiKey === 'string' ? payload.apiKey.trim() : undefined
        if (!valid(key)) return failure('invalid-input', 'Enter a non-empty OpenAI API key without whitespace')
        // A failed candidate must not reset image consent or displace the current project.
        const result = await discoverApiModels(key, candidates(), signal)
        if (result.error) return failure(result.error, 'Could not verify the OpenAI API key')
        signal?.throwIfAborted()
        await beforeKeyChange?.(signal)
        signal?.throwIfAborted()
        await credentials.modifyRecord(recordKey, async () => ({ kind: 'api-key', key }))
        if (await read() !== key) return failure('storage', 'Could not verify credential storage')
        return { ok: true, value: catalog.publish(key, result) }
      }
      if (endpoint !== 'api-key/delete') return failure('invalid-input', 'Unknown OpenAI API key action')
      await beforeKeyChange?.(signal)
      signal?.throwIfAborted()
      await credentials.deleteRecord(recordKey)
      return { ok: true, value: catalog.publish(undefined) }
    } catch { return failure('storage', 'Could not access the OpenAI API key credential') }
  }
  return {
    getModels: catalog.getModels,
    initialize: ({ signal } = {}) => enqueue(() => load(signal)),
    rpc: (...args) => enqueue(() => rpc(...args)),
    async resolve() {
      let value
      try { value = await read() } catch { throw new LlmError('Could not read the OpenAI API key', 'AUTH_FAILED') }
      if (!value) throw new LlmError('No OpenAI API key configured', 'MISSING_CREDENTIAL')
      return value
    },
  }
}

/** Expose only pi-ai's standard OpenAI Responses models under a separate DSH route. */
export function apiKeyProvider(settings, conversation, native = openaiProvider()) {
  const stream = (method, model, context, options = {}) => {
    const prefs = settings()
    const local = conversation(options)
    const verbosity = local?.outputVerbosity ?? prefs.outputVerbosity
    const speed = local?.apiSpeedMode ?? prefs.apiSpeedMode
    const tier = apiServiceTier(model.id, speed === 'default' ? prefs.apiSpeedMode : speed)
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
    return native[method](fixedModel, transcript, { ...options, serviceTier: tier, fetch: fetchPlatform, async onPayload(payload, target) {
      let body = !options.purpose && !isDshAutoReview(context) ? withUserPreferences(payload, prefs.customInstructions?.trim(), model) : payload
      if (supportsApiVerbosity(model.id) && ['low', 'medium', 'high'].includes(verbosity)) body = { ...body, text: { ...body.text, verbosity } }
      if (['low', 'high'].includes(prefs.inputImageDetail)) body = withInputImageDetail(body, prefs.inputImageDetail)
      if (['none', 'concise', 'detailed'].includes(prefs.reasoningSummary)) body = withReasoningSummary(body, prefs.reasoningSummary)
      body = { ...body, service_tier: tier }
      return await options.onPayload?.(body, target) ?? body
    } })
  }
  const getModels = () => native.getModels().filter(model => model.api === 'openai-responses' && model.baseUrl === 'https://api.openai.com/v1')
    .map(model => ({ ...model, provider: API_KEY_PROVIDER }))
  return { id: API_KEY_PROVIDER, name: 'OpenAI API Key', baseUrl: native.baseUrl,
    auth: { apiKey: native.auth.apiKey }, getModels, getAllModels: getModels,
    stream: (...args) => stream('stream', ...args), streamSimple: (...args) => stream('streamSimple', ...args) }
}
