import { AsyncLocalStorage } from 'node:async_hooks'
import { createUserMessage, LlmError } from '@deepseek-ai/dsh-llm'
import { scopedStream, wrapExecutionAdapter } from './execution-adapter.js'
import { isDshAutoReview } from './pi-ai-runtime.js'
import { installPersistentSleep } from './persistent-sleep.js'

const provider = 'openai-codex'
const clockSource = 'codex-persistent-time'
const minute = 60_000
const isReading = message => message?.source?.kind === 'time-context' || message?.source?.kind === clockSource
const selected = config => config?.provider === provider && config.reasoningEffort === 'persistent'
const root = agent => agent?.session && !['subagent', 'side'].includes(agent.session.header?.origin)
const unavailable = () => new LlmError('Persistent requires a matching live root request and an account that advertises this preset', 'UNSUPPORTED_OPTION')

// Only model-visible time moves. Never change DSH deadlines, approvals, or turn scheduling.
function renew(anchor, time, interval) {
  return interval > 0 && time - anchor >= interval * 1000 ? time : anchor
}

function readingDue(clock, time, budget) {
  const last = clock.reading?.time
  if (last === undefined || time < last || time - last >= minute) return true
  if (budget.refreshIntervalSeconds) return renew(clock.anchor, time, budget.refreshIntervalSeconds) !== clock.anchor
  const deadline = clock.anchor + budget.budgetSeconds * 1000
  if (time >= deadline) return last < deadline
  return deadline - time <= minute && time - last >= 1000
}

// A plugin reload in an open turn misses turn/start. Replay just the open tail in batches,
// never the previous turn or a fork’s inherited prefix. No prompt text is parsed as policy.
async function restoreAnchor(session, turn, interval, signal) {
  if (typeof session.readEvents !== 'function') return undefined
  const start = session.inheritedEventCount ?? 0, steps = []
  for (let end = session.seq; end > start; end -= 128) {
    const events = await session.readEvents(Math.max(start, end - 128), end)
    signal.throwIfAborted()
    for (let i = events.length - 1; i >= 0; i--) {
      const { type, data, time } = events[i]
      if (type === 'turn/end') return undefined
      if (type === 'turn/start') return data.turn === turn
        ? steps.reduceRight((anchor, at) => renew(anchor, at, interval), time) : undefined
      if (type === 'step/start' && data.turn === turn && interval) steps.push(time)
    }
  }
}

export function createPersistentPreset({ catalog, resolveAgent, now = Date.now }) {
  const scope = new AsyncLocalStorage()
  let installed = false, turns = new WeakMap()
  const sleeping = new Map()
  let sequence = 0
  const monitor = {
    begin(agent, seconds, wake) {
      const id = agent.session?.id ?? agent.id
      if (!id) return
      const turn = turns.get(agent.session)
      const start = Date.now()
      const entry = { waitId: ++sequence, wake, start, deadline: start + seconds * 1000, elapsed: turn?.waited ?? 0 }
      sleeping.set(id, entry)
      return () => {
        if (sleeping.get(id) === entry) sleeping.delete(id)
        if (turn) {
          turn.waited = entry.elapsed + Math.max(0, Date.now() - start)
          turn.reading = undefined
        }
      }
    },
    read(id, wake, waitId) {
      const entry = sleeping.get(id)
      if (!entry) return null
      if (wake) {
        if (entry.waitId !== waitId) return false
        sleeping.delete(id)
        entry.wake()
        return true
      }
      const { start, deadline, elapsed } = entry
      return { start, deadline, elapsed, waitId: entry.waitId }
    },
  }
  const metadata = model => installed ? catalog.metadata(model)?.persistent : undefined
  const active = (agent, executing) => {
    if (!installed || !root(agent)) return false
    const config = agent.model?.current?.() ?? agent.options
    if (!selected(config) || !metadata(config.model)) return false
    // Tool declarations are captured before request preparation; execution is later.
    const request = turns.get(agent.session)?.request
    return !executing || (request?.model === config.model && !request.signal.aborted)
  }
  const describe = info => {
    if (!metadata(info.id) || !info.reasoning?.efforts?.length) return info
    const efforts = info.reasoning.efforts.filter(entry => entry.id !== 'persistent')
    return { ...info, reasoning: { ...info.reasoning, efforts: [...efforts, { id: 'persistent', name: 'Persistent' }] } }
  }
  const guidance = ({ agent, signal }) => {
    const request = turns.get(agent?.session)?.request
    if (!request || request.signal !== signal || signal.aborted) return ''
    return [
      'Persistent mode for this root turn only. Work toward the user’s underlying goal, test the result and try alternatives after recoverable failures.',
      'Before finishing, consider what another pass could meaningfully complete, improve, or verify within scope. Do that work now and reassess.',
      'Give progress updates during long work. If waiting on an external condition is necessary, use codex_sleep when available, then recheck. Respect cancellation, permissions and tool limits.',
      'Stop when complete, genuinely blocked, or out of time. Do not invent extra work, wait to fill the budget, or schedule future runs. Only the latest runtime context applies.',
      `Turn deadline: ${new Date(request.deadline).toISOString()}.`,
    ].join(' ')
  }
  async function remind({ agent, turn, step, messages, signal, modelSelection }, next) {
    const decision = await next()
    if (decision.kind === 'reject' || signal.aborted || !root(agent)) return decision
    if (!decision.messages.length && (step === 1 || messages.length)) return decision
    const selection = modelSelection ?? agent.model?.current?.() ?? agent.options
    const budget = selected(selection) && metadata(selection.model)
    if (!budget || decision.messages.some(isReading)) return decision

    const clock = turns.get(agent.session)
    const time = now()
    if (clock?.turn === turn && !decision.startsRequestSeries && !readingDue(clock, time, budget)) return decision
    const text = `Current UTC time: ${new Date(time).toISOString().slice(0, 19)}Z`
    const reading = createUserMessage({
      content: [{ type: 'text', text: `<system-reminder>\n${text}\n</system-reminder>` }],
      source: { kind: clockSource, form: 'snapshot', sections: [{ name: clockSource, text }] },
    })
    return { ...decision, messages: [...decision.messages, reading] }
  }
  async function prepareRequest(agent, config, signal, turn) {
    const session = agent.session
    let clock = turns.get(session)
    if (clock) clock.request = undefined
    if (!selected(config) || !root(agent)) {
      if (clock) clock.reading = undefined
      return
    }
    const budget = metadata(config.model)
    if (!budget) throw unavailable()
    signal.throwIfAborted()
    if (clock?.turn !== turn) {
      const anchor = await restoreAnchor(session, turn, budget.refreshIntervalSeconds, signal)
      signal.throwIfAborted()
      if (!installed || turns.get(session) !== clock) throw unavailable()
      clock = { turn, anchor: anchor ?? now() }
      turns.set(session, clock)
    }
    const time = now()
    clock.anchor = renew(clock.anchor, time, budget.refreshIntervalSeconds)
    clock.request = { signal, model: config.model, deadline: clock.anchor + budget.budgetSeconds * 1000 }
  }
  const stream = (factory, options, captured) => {
    if (!selected(options)) return scopedStream(scope, undefined, factory, options)
    const agent = resolveAgent()
    const auxiliary = options.purpose !== undefined || isDshAutoReview(options)
    const child = agent?.session && !root(agent)
    // Pi validates effort against native thinking levels. Let it use its ordinary
    // default; only the final subscription payload can encode Persistent.
    const { reasoningEffort: _preset, ...input } = options
    if (auxiliary || child) return scopedStream(scope, undefined, factory, input)
    const request = turns.get(agent?.session)?.request
    if (!captured || !metadata(options.model) || !request || request.signal.aborted ||
      agent.session.id !== options.sessionId || request.model !== options.model) throw unavailable()
    return scopedStream(scope, { session: agent.session, request }, factory, input)
  }
  return {
    prepareRequest,
    monitor,
    supported: id => !!metadata(id),
    install(ctx) {
      const prompt = ctx.get?.('systemPrompt')
      if (typeof prompt?.context !== 'function' || typeof prompt.refreshContext !== 'function') return () => {}
      const disposePrompt = prompt.context({ name: 'dsh-codex-subscription:persistent', order: 9001, text: guidance, interpolate: false, required: true })
      // time-context also prepends its listener. Wrap it again after a late mount
      // so next() returns the native reading before we decide whether to add one.
      const listen = () => ctx.on('agent/pre-step', remind, { prepend: true })
      let disposeReminder = listen()
      const disposeStatus = ctx.on('internal/status', fiber => {
        if (fiber.runtime?.name !== 'time-context') return
        disposeReminder()
        disposeReminder = listen()
      })
      const disposeEvents = ctx.on('session/event', (session, event) => {
        if (event.type === 'turn/start') turns.set(session, { turn: event.data.turn, anchor: event.time })
        if (event.type === 'turn/end') turns.delete(session)
        const clock = turns.get(session)
        if (!clock?.request) return
        if (event.type === 'user/message' && isReading(event.data)) {
          clock.reading = { time: event.time, seq: event.seq }
        } else if ((event.type === 'compaction/end' && !event.data.error) ||
          (clock.reading && event.surfaceOp?.op === 'replace' && event.sourceEventSeqs?.includes(clock.reading.seq))) {
          clock.reading = undefined
        }
      })
      installed = true
      const disposeSleep = installPersistentSleep(ctx, active, monitor)
      return () => {
        installed = false; turns = new WeakMap()
        sleeping.clear()
        disposeStatus(); disposeReminder()
        disposeSleep(); disposeEvents(); disposePrompt()
      }
    },
    wrapAdapter: adapter => wrapExecutionAdapter(adapter, { describe, capture: metadata, stream }),
    preparePayload(payload) {
      const state = scope.getStore()
      if (!state) return payload
      const { session, request } = state
      if (request.signal.aborted || turns.get(session)?.request !== request || request.model !== payload.model || !metadata(payload.model)) throw unavailable()
      return { ...payload, reasoning: { ...payload.reasoning, effort: 'disabled' } }
    },
  }
}
