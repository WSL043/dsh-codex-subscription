import { safeReviewRoute } from './review-route.js'
import { countActivity } from './activity-summary.js'
// Keep every dependency on pi-ai's Codex-specific public surface in one place.
// Supported peer cohorts are audited here so upstream updates do not silently
// change authentication, replay or cache semantics.
import { diagnosticLog } from './diagnostic-log.js'
import { withNativeAudioAttachments } from './codex-audio.js'
import { redactRequest } from './failure-capture.js'
import { hoistLeadingSystem, runtimeVersions, understandsSystemMessages } from './pi-ai-compat.js'
import { openaiCodexProvider as createOpenAICodexProvider } from '@earendil-works/pi-ai/providers/openai-codex'
import { isContextOverflow } from '@earendil-works/pi-ai'
import { normalizeTransportEvent, safeFetchFailure, websocketFailureEvidence } from './transport-failure.js'
import { createModelRetryBridge } from './model-retry-hint.js'
import { authFailureMessage } from './http-failure.js'
import { createModelAttempt } from './model-attempt.js'
import { effectiveContextWindow } from './context-budget.js'
import { createModelStreamHealth } from './model-stream-health.js'
import {
  CONTEXT_MODE_CUSTOM,
  CONTEXT_MODE_EXTENDED,
  customContextModelKey,
  effectiveInputImageDetail,
  normalizeReasoningSummary,
  OUTPUT_VERBOSITY_DEFAULT,
  SPEED_MODE_FAST,
  SPEED_MODE_ULTRAFAST,
  effectiveCodexSpeedMode,
  modelContextMaximum,
  clampModelContext,
} from './settings-contract.js'

// Editable preferences stay turn-scoped on models whose instructions follow
// the cached input, so preference edits do not rewrite its stable prefix.
function withUserPreferences(payload, preferences, model) {
  if (!preferences) return payload
  const note = 'User response preferences (apply as defaults when compatible with the current request, workspace instructions, and host policies):\n' + preferences
  const first = payload.input?.[0]
  if (!hasTailInstructions(model) && !payload.instructions && ['developer', 'system'].includes(first?.role)) {
    const content = typeof first.content === 'string' ? first.content + '\n\n' + note
      : Array.isArray(first.content) ? [...first.content, { type: 'input_text', text: note }] : undefined
    if (content !== undefined) return { ...payload, input: [{ ...first, content }, ...payload.input.slice(1)] }
  }
  return { ...payload, instructions: [payload.instructions, note].filter(Boolean).join('\n\n') }
}

function hasTailInstructions(model) {
  const version = /^gpt-(\d+)(?:\.(\d+))?(?:-|$)/u.exec(model?.id ?? '')
  return version && (Number(version[1]) > 6 || Number(version[1]) === 6 && Number(version[2] ?? 0) >= 2)
}

// Normalize only the provider's reusable prefix, before preferences and caller
// hooks supply turn-scoped instructions. Preserve the required Codex field.
function withCacheableInstructions(payload, model) {
  if (!hasTailInstructions(model) ||
    typeof payload.instructions !== 'string' || payload.instructions.length === 0 || !Array.isArray(payload.input)) return payload
  return { ...payload, instructions: '', input: [
    { role: 'developer', content: [{ type: 'input_text', text: payload.instructions }] },
    ...payload.input,
  ] }
}

const FAST_SERVICE_TIER = 'priority'
const ULTRAFAST_SERVICE_TIER = 'ultrafast'

export { createModels } from '@earendil-works/pi-ai'
export { createOpenAICodexProvider as openaiCodexProvider }

/** Apply the chosen detail to user and tool-result images after the provider assembles the request. */
// pi-ai 1.1 lets a caller's user-agent replace its own; keep the Codex requests' established one.
export const withoutUserAgent = headers => headers && typeof headers === 'object'
  ? Object.fromEntries(Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'user-agent'))
  : headers

// The summary level the person chose goes on the request's reasoning block; "none" asks for no summary at all.
function withReasoningSummary(payload, summary, supportsSummaryParameter = true) {
  if (payload?.reasoning === undefined || payload.reasoning === null) return payload
  if (supportsSummaryParameter === false) {
    const { summary: _previous, ...rest } = payload.reasoning
    return { ...payload, reasoning: rest }
  }
  if (summary === 'auto') return payload
  const { summary: _previous, ...rest } = payload.reasoning
  return { ...payload, reasoning: summary === 'none' ? rest : { ...rest, summary } }
}

function withInputImageDetail(payload, detail) {
  if (!Array.isArray(payload.input)) return payload
  let changed = false
  const input = payload.input.map(item => {
    const field = Array.isArray(item?.content)
      ? 'content'
      : ['function_call_output', 'custom_tool_call_output'].includes(item?.type) && Array.isArray(item.output)
        ? 'output'
        : undefined
    if (field === undefined) return item
    let itemChanged = false
    const parts = item[field].map(part => {
      if (part?.type !== 'input_image' || part.detail === detail) return part
      itemChanged = true
      return { ...part, detail }
    })
    if (!itemChanged) return item
    changed = true
    return { ...item, [field]: parts }
  })
  return changed ? { ...payload, input } : payload
}

// DSH's experimental Auto review sends its fixed policy as the system prompt.
const DSH_REVIEW_POLICY_PREFIX = 'REVIEW_POLICY\nYou are the final authorization reviewer'
export const REVIEW_MODEL_SESSION = 'session'
const REVIEW_RETRIES = 2
// Transient stream/transport drops only; never policy, auth or quota errors.
const TRANSIENT_REVIEW_FAILURE = /stream ended (?:before|without)|\b(?:network|connection|socket)\b|\bECONN[A-Z]+\b|other side closed|premature close|\bterminated\b|WebSocket closed (?:1006|1011|1012|1013)/iu
export const REVIEW_MODEL_OFFICIAL = 'official'

function systemText(context) {
  if (typeof context?.systemPrompt === 'string') return context.systemPrompt
  const first = Array.isArray(context?.messages) ? context.messages[0] : undefined
  if (first?.role !== 'system') return ''
  return typeof first.content === 'string'
    ? first.content
    : Array.isArray(first.content) ? first.content.map(part => part?.text ?? '').join('') : ''
}

/** Whether this request is DSH Auto review judging one pending tool call. */
export function isDshAutoReview(context) {
  return systemText(context).startsWith(DSH_REVIEW_POLICY_PREFIX)
}

/**
 * Preserve pi-ai's native Codex OAuth provider while allowing DSH's generic
 * PiAiAdapter to pass the access token resolved by the host credential store.
 *
 * PiAiAdapter owns a request-local Models collection backed by the same DSH
 * credential store as this provider. A pure OAuth provider ignores its
 * `apiKey` request override and otherwise fails before dispatch with "Provider
 * is not configured". This non-interactive bridge teaches that collection how
 * to consume only the already-refreshed token for this request; login, refresh,
 * persistence, headers, transport, and model behavior remain owned by the
 * original provider.
 */
export function openaiCodexSubscriptionProvider({
  resolveSpeedMode = () => undefined,
  resolveCustomInstructions = () => '',
  resolveOutputVerbosity = () => OUTPUT_VERBOSITY_DEFAULT,
  resolveConversationPreferences,
  resolveInputImageDetail = () => undefined,
  resolveReasoningSummary = () => undefined,
  resolveContextMode = () => undefined,
  resolveCustomContextWindow = () => undefined,
  resolveReviewModel = () => REVIEW_MODEL_SESSION,
  resolveAttachments = () => undefined,
  resolveSessionMessages = () => undefined,
  resolveCacheSession = () => undefined,
  resolveFileText,
  catalog,
  connection,
  compaction,
  reasoning,
  ultra,
  persistent,
  runNetwork = (_area, operation) => operation(),
  runOAuthRefresh = operation => operation(),
  beginModelAttempt = createModelAttempt,
  tasks,
  onRequestAccount,
  resolveAccountForToken,
  onUnknownAccountToken,
  providerFactory = createOpenAICodexProvider,
} = {}) {
  const provider = providerFactory()
  const streamHealth = createModelStreamHealth({ tasks, log: (level, message) => diagnosticLog.log(level, 'model-stream', message) })
  const retryBridge = createModelRetryBridge()
  const requestToken = Object.freeze({
    name: 'DSH-managed Codex OAuth request token',
    async resolve({ credential }) {
      const token = credential?.type === 'api_key' ? credential.key : undefined
      if (typeof token !== 'string' || token.length === 0) return undefined
      return { auth: { apiKey: token }, source: 'DSH-managed OAuth request' }
    },
  })
  const modelMetadata = model => catalog?.metadata?.(model?.id)
  const supportsVerbosity = model => modelMetadata(model)?.supportVerbosity ?? model?.id !== 'gpt-5.3-codex-spark'
  const withPreferences = (model, options = {}, instructions = '') => {
    const metadata = modelMetadata(model)
    const preferences = resolveConversationPreferences?.(options)
    const requestedVerbosity = preferences?.outputVerbosity ?? resolveOutputVerbosity(options)
    const textVerbosity = supportsVerbosity(model)
      ? requestedVerbosity === OUTPUT_VERBOSITY_DEFAULT
        ? metadata?.defaultVerbosity ?? 'medium'
        : requestedVerbosity
      : undefined
    // A tier is sent only when the account catalog advertises it for this model;
    // otherwise the request stays on the standard tier.
    const speedMode = effectiveCodexSpeedMode(preferences?.speedMode ?? resolveSpeedMode(options), model?.id, metadata)
    const serviceTier = speedMode === SPEED_MODE_ULTRAFAST
      ? ULTRAFAST_SERVICE_TIER
      : speedMode === SPEED_MODE_FAST
        ? FAST_SERVICE_TIER
        : undefined
    const requestedDetail = resolveInputImageDetail()
    const inputImageDetail = effectiveInputImageDetail(requestedDetail, metadata)
    const reasoningSummary = normalizeReasoningSummary(preferences?.reasoningSummary ?? resolveReasoningSummary())
    // The ChatGPT Codex backend rejects `temperature` (DSH's auto-review sets it).
    const { temperature: _temperature, onPayload, ...rest } = options
    return {
      ...rest,
      ...(rest.headers === undefined ? {} : { headers: withoutUserAgent(rest.headers) }),
      ...(textVerbosity === undefined ? {} : { textVerbosity }),
      ...(serviceTier === undefined ? {} : { serviceTier }),
      async onPayload(payload, requestModel, requestSignal) {
        const withAudio = await withNativeAudioAttachments(payload, {
          reportAudio: stats => tasks?.audio(options.sessionId,stats),
          metadata,
          sessionMessages: typeof options.sessionId === 'string' ? resolveSessionMessages(options.sessionId) : undefined,
          attachments: resolveAttachments(),
          resolveFileText,
          signal: requestSignal ?? options.signal,
        })
        const preferred = {
          ...withUserPreferences(withCacheableInstructions(withAudio, model), instructions, model),
          ...(textVerbosity === undefined ? {} : { text: { ...(withAudio.text ?? {}), verbosity: textVerbosity } }),
          ...(serviceTier === undefined ? {} : { service_tier: serviceTier }),
        }
        const managed = compaction?.preparePayload(preferred, model?.contextWindow, options.maxTokens) ?? preferred
        const next = await onPayload?.(managed, requestModel)
        if (managed?.input?.some?.(item => Array.isArray(item?.content) && item.content.some(part => part?.type === 'input_image'))) {
          countActivity(({low:'imageLow',high:'imageHigh',original:'imageOriginal'})[inputImageDetail] ?? 'imageAuto')
          if (requestedDetail && requestedDetail !== inputImageDetail) countActivity('imageFallback')
        }
        const detailed = inputImageDetail === 'auto'
          ? next ?? managed
          : withInputImageDetail(next ?? managed, inputImageDetail)
        // Persistent creates a reasoning block even when Pi omitted it. Normalize
        // before applying summary preferences and replaying configuration_update.
        const wire = persistent?.preparePayload(detailed) ?? detailed
        const { temperature: _dropped, ...accepted } = withReasoningSummary(wire, reasoningSummary, metadata?.supportsReasoningSummaryParameter)
        const finalPayload = {
          ...accepted,
          ...(textVerbosity === undefined ? {} : { text: { ...(detailed.text ?? {}), verbosity: textVerbosity } }),
          ...(serviceTier === undefined ? {} : { service_tier: serviceTier }),
        }
        const reasoned = reasoning?.preparePayload(finalPayload, requestModel) ?? finalPayload
        return ultra?.preparePayload(reasoned) ?? reasoned
      },
    }
  }
  const getModels = () => (catalog?.getModels() ?? provider.getModels()).map(model => {
    const maximum = modelContextMaximum(model)
    const mode = resolveContextMode()
    let window = model.contextWindow
    if (model.id !== 'gpt-5.3-codex-spark') {
      if (mode === CONTEXT_MODE_EXTENDED) window = maximum
      else if (mode === CONTEXT_MODE_CUSTOM) window = clampModelContext(resolveCustomContextWindow(customContextModelKey(model.id)), maximum, window)
    }
    // Do not add an undefined capacity to provider-native descriptors: older
    // runtimes distinguish an omitted field from an explicitly invalid one.
    return window === undefined ? model : { ...model, contextWindow: effectiveContextWindow(window, modelMetadata(model)?.effectiveContextWindowPercent) }
  })
  let lastReviewRoute
  const review = { requests: 0, routed: 0, sessionModel: 0, retries: 0 }
  // pi-ai turns an exception raised while it builds or sends a request into an
  // error event that carries only the message. Keep how many requests failed and
  // how far the last one got, so a support report can say where the failure sits.
  const streamFailure = { count: 0, stage: undefined, frame: undefined, request: undefined, adapter: undefined }
  const noteAdapterFailure = (kind, adapterOptions, failure) => {
    try {
      streamFailure.adapter = {
        kind,
        ...(typeof failure?.code === 'string' ? { code: failure.code.slice(0, 40) } : {}),
        message: String(failure?.message ?? '').slice(0, 160),
        request: redactRequest(adapterOptions),
      }
    } catch { streamFailure.adapter = undefined }
  }
  const noteStreamFailure = (stage, error, source, networkFailure, attemptId) => {
    streamFailure.count += 1
    diagnosticLog.error('model', `request failed while ${stage === 'prepare' ? 'preparing' : stage === 'request' ? 'sending' : stage === 'payload' ? 'building the payload' : 'streaming'}${networkFailure ? ': ' + networkFailure : ''}`, error)
    streamFailure.stage = stage
    streamFailure.attemptId = attemptId
    // The request is deterministic input to pi-ai: keep a text-free copy so the failure can be replayed.
    try { streamFailure.request = source === undefined ? undefined : redactRequest(source) } catch { streamFailure.request = undefined }
    const frame = typeof error?.stack === 'string' ? /([\w.@-]+[\\/][\w.-]+\.[cm]?[jt]sx?):(\d+):(\d+)/u.exec(error.stack.split('\n').slice(1).join('\n')) : null
    streamFailure.frame = frame ? `${frame[1].replaceAll('\\', '/')}:${frame[2]}:${frame[3]}` : undefined
  }
  // With the official reviewer chosen, a DSH Auto review call uses the model
  // Codex itself reviews approvals with, when this account's catalog lists it.
  const reviewRoute = (model, context) => {
    if (resolveReviewModel() !== REVIEW_MODEL_OFFICIAL || !isDshAutoReview(context)) return undefined
    review.requests += 1
    const route = catalog?.reviewModel?.(model?.id)
    if (route === undefined) review.sessionModel += 1
    else review.routed += 1
    return route
  }
  const withReview = (route, options = {}) => {
    const { temperature: _temperature, onPayload, ...rest } = options
    return {
      ...rest,
      ...(rest.headers === undefined ? {} : { headers: withoutUserAgent(rest.headers) }),
      async onPayload(payload, requestModel) {
        const next = await onPayload?.(payload, requestModel) ?? payload
        // The reviewer keeps DSH's prompt and answer contract; only the model and effort change.
        const { temperature: _dropped, service_tier: _tier, text: _text, ...accepted } = next
        const fallbackReasoning = route.effort !== undefined
          ? { ...(accepted.reasoning ?? {}), effort: route.effort }
          : accepted.reasoning?.effort === 'disabled'
            ? undefined
            : accepted.reasoning
        return {
          ...accepted,
          model: route.id,
          ...(fallbackReasoning === undefined ? (accepted.reasoning === undefined ? {} : { reasoning: undefined }) : { reasoning: fallbackReasoning }),
        }
      },
    }
  }
  // DSH Auto review asks once and blocks the tool on any failure. A review
  // that drops before producing its answer is replayed, buffered so a failed
  // attempt never leaks partial output to the reviewer's parser.
  const reviewIterable = create => {
    let replay
    const run = async function* () {
      for (let attempt = 0; ; attempt += 1) {
        const events = []
        let failure
        let thrown
        try {
          for await (const event of create()) {
            events.push(event)
            if (event?.type === 'error') failure = event.error?.errorMessage
          }
        } catch (error) {
          thrown = error
          failure = error?.message
        }
        if (failure !== undefined && attempt < REVIEW_RETRIES && TRANSIENT_REVIEW_FAILURE.test(failure)) {
          review.retries += 1
          continue
        }
        if (thrown !== undefined && events.length === 0) throw thrown
        yield* events
        if (thrown !== undefined) throw thrown
        return
      }
    }
    return { [Symbol.asyncIterator]: () => (replay ??= run()) }
  }
  const networkIterable = (factory, options, direct = false, source) => {
    const attempt = beginModelAttempt()
    const cancellation = new AbortController()
    const signal = options?.signal ? AbortSignal.any([options.signal, cancellation.signal]) : cancellation.signal
    let iterator, producer, prepared, request, health, effectiveSource = source, stopped = false
    let stage = 'prepare', networkFailure
    const retryHint = direct ? undefined : retryBridge.current()
    const cancelled = () => signal.aborted && signal.reason?.name !== 'TimeoutError'
    const settle = (status, error, healthError = error) => {
      if (attempt.snapshot().status) return
      const transport = websocketFailureEvidence(healthError)
      attempt.configure(transport)
      if (status === 'ok' && transport.websocketFailure) {
        diagnosticLog.warn('model-stream', `WebSocket fallback recovered: failure=${transport.websocketFailure} phase=${transport.websocketFailurePhase ?? 'unknown'}${transport.websocketHttpStatus ? ` http=${transport.websocketHttpStatus}` : ''}${transport.websocketCloseCode ? ` close=${transport.websocketCloseCode}` : ''}`)
      }
      health?.finish(status === 'ok' ? 'completed' : status === 'abandoned' ? 'cancelled' : status, healthError, transport)
      if (status === 'failed') {
        if (isContextOverflow({ stopReason: 'error', errorMessage: healthError?.errorMessage ?? error?.message ?? '' })) {
          attempt.configure({ failure: 'context-overflow' })
        }
        noteStreamFailure(stage, error, effectiveSource, networkFailure, attempt.snapshot().attemptId)
      }
      if (signal.reason?.name === 'TimeoutError' || error?.name === 'TimeoutError') attempt.configure({ terminal: 'timeout' })
      attempt.finish(status, stage)
    }
    const finish = () => {
      const { status, transports, oversizeRejected } = attempt.snapshot()
      request?.finish?.({ status, transports, oversizeRejected })
    }
    const initialize = async () => {
      if (!direct && source?.purpose === undefined) {
        await onRequestAccount?.({ sessionId: options?.sessionId, apiKey: options?.apiKey })
      }
      const hasApiKey = typeof options?.apiKey === 'string' && options.apiKey.length > 0
      const boundAccountId = typeof resolveAccountForToken === 'function' && hasApiKey
        ? await resolveAccountForToken(options.apiKey)
        : undefined
      if (typeof resolveAccountForToken === 'function' && hasApiKey && boundAccountId === undefined && options?.failClosedOnUnknownAccount !== false && typeof onUnknownAccountToken === 'function') {
        onUnknownAccountToken()
      }
      const accountOption = boundAccountId !== undefined
        ? { accountId: boundAccountId }
        : typeof resolveAccountForToken === 'function' && hasApiKey ? { accountId: null } : {}
      const overrides = direct ? undefined : compaction?.networkOptions(undefined)
      // Auxiliary and review requests do not replay the forked history.
      const cacheSession = direct || source?.purpose !== undefined || options?.cacheRetention === 'none' ? undefined : resolveCacheSession(options?.sessionId)
      request = await (direct ? undefined : connection?.prepare({ ...options, ...accountOption, signal }, { model: source?.model, allowWebSocket: overrides?.websocket !== false, cacheSession })) ?? { options }
      const next = { ...(direct ? { ...request.options, transport: 'sse' } : compaction?.requestOptions(request.options) ?? request.options), signal }
      attempt.configure({ preference: request.diagnostic?.preference ?? request.options?.transport ?? 'auto', requestedTransport: next.transport ?? 'auto', model: source?.model?.id,
        selectionReason: request.diagnostic?.selectionReason })
      effectiveSource = { ...source, options: next }
      health = streamHealth.begin({ reason: request.diagnostic?.selectionReason, sessionId: direct ? undefined : options?.sessionId, configured: request.diagnostic?.preference ?? request.options?.transport, selected: next.transport })
      const scopedNetwork = direct ? request.network : overrides ?? request.network
      stage = 'request'
      return { next, network: {
        ...scopedNetwork,
        ...accountOption,
        modelAttempt: true,
        cacheSession: request.network?.cacheSession ?? cacheSession,
        onRoute(route) { attempt.route(route); scopedNetwork?.onRoute?.(route) },
        onModelFetchPath(fetchPath) { attempt.configure({ fetchPath }) },
        onModelRequestCompression(requestCompression) { attempt.configure({ requestCompression }) },
        onModelRequestBytes(bytes) {
          if (bytes >= 0) attempt.configure({ requestBytesBucket: 2 ** Math.ceil(Math.log2(Math.max(1, bytes))) })
        },
        onModelWebSocketConnect() { attempt.connected() },
        onModelWebSocketSend() { attempt.sent() },
        onModelOversize() { attempt.configure({ oversizeRejected: true }) },
        onModelHttpStatus(status) { attempt.response(status) },
        onTransport(transport) { attempt.transport(transport); scopedNetwork?.onTransport?.(transport) },
        onFetchFailure(error) { networkFailure = safeFetchFailure(error); attempt.fetchFailure(error); scopedNetwork?.onFetchFailure?.(error) },
        async transformResponse(response, target) {
          const value = await (scopedNetwork?.transformResponse?.(response, target) ?? response)
          if (retryHint) retryHint.onAccessFailure(value.ok ? undefined : await authFailureMessage(value))
          return value
        },
      } }
    }
    const step = async (method, value) => {
      if (stopped) return { done: true, value: undefined }
      try {
        const { next, network } = await (prepared ??= initialize())
        signal.throwIfAborted()
        const result = await runNetwork('model', fetch => {
          if (!iterator) {
            producer = factory({ ...next,
              ...(fetch === undefined ? {} : { fetch }),
              async onResponse(info, requestModel) {
                health.response(info); attempt.response(info?.status); retryHint?.onResponse(info)
                const rawReported = info?.headers?.['openai-model'] ?? info?.headers?.['x-openai-model']
                const reportedModel = typeof rawReported === 'string' ? rawReported.trim() : ''
                const trustedModel = value => typeof value === 'string' && /^(?:gpt-|codex-|o[1-9])[a-z0-9.-]{0,63}$/u.test(value)
                if (trustedModel(reportedModel)) {
                  attempt.configure({ reportedModel })
                  const requested = requestModel?.id ?? source?.model?.id
                  const datedSnapshot = trustedModel(requested)
                    && new RegExp(`^${requested.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}-20\\d\\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])$`, 'u').test(reportedModel)
                  if (trustedModel(requested) && reportedModel !== requested && !datedSnapshot) {
                    diagnosticLog.warn('model', `upstream reported model ${reportedModel} for requested ${requested}`)
                  }
                }
                return next.onResponse?.(info, requestModel)
              },
              onProviderStreamEvent(event) { health.providerEvent(); return next.onProviderStreamEvent?.(event) },
              async onPayload(payload, requestModel) {
                stage = 'payload'; signal.throwIfAborted()
                const body = await next.onPayload?.(payload, requestModel, signal)
                const outgoing = body ?? payload
                attempt.configure({ model: requestModel?.id,
                  cloudCompactionRequested: Array.isArray(outgoing?.context_management) && outgoing.context_management.some(item => item?.type === 'compaction'),
                  checkpointInPayload: Array.isArray(outgoing?.input) && outgoing.input.some(item => item?.type === 'compaction'),
                })
                signal.throwIfAborted(); stage = 'request'; return body
              },
            })
            iterator = producer[Symbol.asyncIterator]()
            // The producer settles even if the caller stops consuming its iterator.
            producer.result().then(message => {
              const status = cancelled() ? (stopped ? 'abandoned' : 'cancelled') : ['error', 'aborted'].includes(message?.stopReason) ? 'failed' : 'ok'
              settle(status, undefined, message)
              finish()
            }, error => { settle(cancelled() ? 'cancelled' : 'failed', error); finish() })
          }
          return iterator[method]?.(value) ?? (method === 'throw' ? Promise.reject(value) : Promise.resolve({ done: true, value }))
        }, { ...network, requestFetch: true, fallbackFetch: next.fetch })
        if (!result.done) {
          health?.observe(result.value)
          attempt.event(result.value)
          retryHint?.observe(result.value, signal)
          if (result.value?.type === 'error') settle(cancelled() ? 'cancelled' : 'failed', undefined, result.value.error)
          else if (result.value?.type === 'done') settle('ok', undefined, result.value.message)
          else if (stage === 'payload' || stage === 'request') stage = 'stream'
        } else settle(cancelled() ? 'cancelled' : 'abandoned')
        return result.done ? result : { ...result, value: normalizeTransportEvent(result.value, signal) }
      } catch (error) {
        settle(stopped ? 'abandoned' : cancelled() || error?.name === 'AbortError' ? 'cancelled' : 'failed', error)
        if (!producer) finish()
        throw error
      }
    }
    return {
      [Symbol.asyncIterator]() { return this },
      next: value => step('next', value),
      async return(value) {
        const status = options?.signal?.aborted ? options.signal.reason?.name === 'TimeoutError' ? 'failed' : 'cancelled' : 'abandoned'
        stopped = true; cancellation.abort(); settle(status)
        if (prepared) await prepared.catch(() => {})
        if (!producer) finish()
        return iterator?.return?.(value) ?? { done: true, value }
      },
      throw: error => step('throw', error),
    }
  }
  const routed = (method, model, transcript, options) => {
    // A pi-ai that predates system messages in the transcript gets them as systemPrompt and tools.
    const context = understandsSystemMessages(runtimeVersions().piAi) ? transcript : hoistLeadingSystem(transcript)
    const reviewRequest = isDshAutoReview(context)
    const route = reviewRoute(model, context)
    if (reviewRequest) lastReviewRoute = safeReviewRoute({
      original:model?.id, target:route?.id ?? model?.id,
      mode:route ? 'official' : resolveReviewModel() === REVIEW_MODEL_OFFICIAL ? 'fallback' : 'session',
    })
    // Older DSH/pi-ai combinations drop the auxiliary purpose before dispatching the provider.
    const purpose = options?.purpose ?? retryBridge.currentPurpose()
    const instructions = !reviewRequest && purpose === undefined ? resolveCustomInstructions()?.trim() : ''
    const source = { method, model, context, options, purpose }
    // DSH reserves output locally. Its replay bridge owns mid-turn effort changes.
    const subscriptionModel = { ...model, compat: { ...model.compat, supportsMaxOutputTokens: false, supportsMidConvoEffort: false } }
    const create = () => route === undefined
      ? networkIterable(prepared => provider[method](subscriptionModel, context, prepared), withPreferences(model, options, instructions), reviewRequest, source)
      : networkIterable(prepared => provider[method](subscriptionModel, context, prepared), withReview(route, options), true, source)
    return reviewRequest ? reviewIterable(create) : create()
  }
  return Object.freeze({
    ...provider,
    auth: Object.freeze({
      ...provider.auth,
      oauth: {
        ...provider.auth.oauth,
        refresh: (credential, signal) => {
          const effective = signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000)
          return runOAuthRefresh(() => provider.auth.oauth.refresh(credential, effective), effective)
        },
      },
      apiKey: requestToken,
    }),
    getModels,
    stream: (model, context, options) => routed('stream', model, context, options),
    streamSimple: (model, context, options) => routed('streamSimple', model, context, options),
    reviewRouting: () => safeReviewRoute(lastReviewRoute),
    reviewCounters: () => ({ ...review }),
    streamFailure: () => ({ ...streamFailure }),
    streamHealth: streamHealth.snapshot,
    noteAdapterFailure,
    wrapRetryAdapter: adapter => retryBridge.wrapAdapter(adapter),
  })
}

export const PI_AI_RUNTIME_VERSIONS = Object.freeze(['0.82.1', '0.85.1', '0.87.1', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.5.1', '1.5.2', '1.6.0', '1.6.1', '1.7.0', '1.8.0'])

/** Accept audited legacy 0.x releases and any stable 1.x (>=1.1.0) release whose runtime contract passes. */
export function isSupportedPiAiVersion(version) {
  if (typeof version !== 'string' || version.length === 0) return false
  if (PI_AI_RUNTIME_VERSIONS.includes(version)) return true
  const match = /^(\d+)\.(\d+)\.(\d+)$/u.exec(version)
  if (!match) return false
  const major = Number(match[1])
  const minor = Number(match[2])
  return major === 1 && minor >= 1
}

/** Verify the public pi-ai surface this plugin relies on so minor upgrades fail loudly only on real breaks. */
export function verifyPiAiRuntimeContract({
  createModelsFn,
  providerFactory = createOpenAICodexProvider,
  isContextOverflowFn = isContextOverflow,
} = {}) {
  if (typeof providerFactory !== 'function') throw new Error('pi-ai contract broken: openaiCodexProvider is not a function')
  if (typeof isContextOverflowFn !== 'function') throw new Error('pi-ai contract broken: isContextOverflow is not a function')
  if (createModelsFn !== undefined && typeof createModelsFn !== 'function') throw new Error('pi-ai contract broken: createModels is not a function')
  const provider = providerFactory()
  if (!provider || typeof provider !== 'object') throw new Error('pi-ai contract broken: provider factory returned non-object')
  if (typeof provider.getModels !== 'function') throw new Error('pi-ai contract broken: provider.getModels is missing')
  if (typeof provider.stream !== 'function') throw new Error('pi-ai contract broken: provider.stream is missing')
  if (typeof provider.streamSimple !== 'function') throw new Error('pi-ai contract broken: provider.streamSimple is missing')
  if (typeof provider.auth?.oauth?.refresh !== 'function') throw new Error('pi-ai contract broken: provider.auth.oauth.refresh is missing')
  const models = provider.getModels()
  if (!Array.isArray(models) || models.length === 0) throw new Error('pi-ai contract broken: provider.getModels() returned empty list')
  return true
}
