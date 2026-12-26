import assert from 'node:assert/strict'
import test from 'node:test'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { createPhoneConfig } from '../src/remote-control-config.js'
import { createPersistentPreset } from '../src/persistent-execution.js'
import { createUltraExecutionPreset } from '../src/ultra-execution.js'
import { ultraCatalogPreset } from '../src/ultra-effort.js'

const route = { provider: 'openai-codex', model: 'gpt-6.3-astra', reasoningEffort: 'persistent' }
const hour = 3_600_000
const user = (text, source = { kind: 'user' }) => createUserMessage({ content: [{ type: 'text', text }], source })
function fixture(t, { history = [], interval = 43_200, budgetSeconds = 86_400 } = {}) {
  const listeners = {}, prompts = new Map(), controller = new AbortController()
  const { signal } = controller
  let time = 0, enabled = true, config = route
  const session = { id: 'fixture', header: {}, seq: history.length, readEvents: async (from, to) => history.slice(from, to) }
  const agent = { session, model: { current: () => config } }
  const catalog = { metadata: id => enabled && id === route.model ? { persistent: { budgetSeconds, refreshIntervalSeconds: interval } } : {} }
  const prompt = { context(entry) { prompts.set(entry.name, entry); return () => prompts.delete(entry.name) }, refreshContext() {} }
  const ctx = { get: name => name === 'systemPrompt' ? prompt : undefined, on(name, handler) {
    const list = listeners[name] ??= new Set(); list.add(handler); return () => list.delete(handler)
  } }
  const shared = { catalog, resolveAgent: () => agent }
  const preset = createPersistentPreset({ ...shared, now: () => time })
  const ultra = createUltraExecutionPreset({ ...shared, prepareRequest: preset.prepareRequest })
  t.after(ultra.install(ctx)); t.after(preset.install(ctx))
  const emit = (type, data = { turn: 1 }, surface) => {
    const event = { type, data, time, seq: session.seq++, ...surface }
    history.push(event)
    listeners['session/event'].forEach(fn => fn(session, event))
  }
  const propose = async (at, step, { messages = [], decision = { kind: 'enter', messages }, modelSelection = route } = {}) => {
    time = at
    const payload = { agent, signal, turn: 1, step, messages, modelSelection }
    for (const fn of listeners['agent/pre-step'] ?? []) decision = await fn(payload, async () => decision)
    return decision
  }
  const request = async (at, turn = 1, next = route, step = 1) => {
    time = at; config = next
    for (const fn of listeners['agent/request']) assert.equal(await fn({ agent, signal, turn, step }, async () => config), config)
  }
  const guidance = () => [...prompts.values()].map(p => p.text({ agent, signal })).join('')
  const enter = async (at, step, messages = [], admitted) => {
    const decision = await propose(at, step, { messages, decision: admitted })
    assert.equal(decision.kind, 'enter')
    assert.deepEqual(decision.messages.slice(0, messages.length), messages)
    emit('step/start', { turn: 1, step })
    await request(at, 1, route, step)
    for (const message of decision.messages) emit('user/message', message, { surfaceOp: 'append' })
    return decision.messages.slice(messages.length)
  }
  const inner = {
    async resolveModel(_provider, id) { return { id, reasoning: { defaultEffort: 'high', efforts: [{ id: 'high' }] } } },
    async prepareCall(...args) { return { model: await inner.resolveModel(...args), stream: inner.stream } },
    async *stream(input) {
      assert.notEqual(input.reasoningEffort, 'persistent')
      yield preset.preparePayload({ model: input.model, reasoning: { effort: input.reasoningEffort ?? 'high' } }).reasoning.effort
    },
  }
  const adapter = preset.wrapAdapter(ultra.wrapAdapter(inner))
  const run = async (opts = {}, target = adapter) => {
    for await (const value of target.stream({ ...config, sessionId: session.id, signal, ...opts })) return value
  }
  return { agent, emit, propose, enter, monitor: preset.monitor, request, guidance, run, adapter, controller, disable() { enabled = false } }
}

test('Persistent follows the real turn boundary, renews once after long waits and resets cleanly', async t => {
  const f = fixture(t)
  f.emit('turn/start')
  const check = async (at, deadline, turn) => {
    await f.request(at * hour, turn)
    assert.ok(f.guidance().includes(`Turn deadline: ${new Date(deadline * hour).toISOString()}`))
  }
  await check(1, 24)
  const guidance = f.guidance()
  await check(11, 24)
  assert.equal(f.guidance(), guidance)
  await check(12, 36); await check(16, 36)
  await check(55, 79)
  await f.request(56 * hour, 1, { ...route, reasoningEffort: 'high' })
  assert.equal(f.guidance(), '')
  assert.equal(await f.run(), 'high')
  await check(57, 79)
  f.emit('turn/end'); assert.equal(f.guidance(), '')
  await assert.rejects(f.run(), /Persistent/)
  f.emit('turn/start', { turn: 2 }); await check(58, 81, 2)
  f.controller.abort()
  assert.equal(f.guidance(), '')
  await assert.rejects(f.run(), /Persistent/)
})

function checkClock(messages, at) {
  assert.equal(messages.length, 1)
  const [clock] = messages
  assert.equal(clock.role, 'user')
  assert.ok(clock.id)
  assert.equal(clock.source.kind, 'codex-persistent-time')
  assert.ok(clock.content[0].text.includes(new Date(at).toISOString().replace('.000Z', 'Z')))
}

test('Persistent clocks advance only on commit, then after a minute, wake or compaction', async t => {
  const f = fixture(t), messages = [user('start')]
  f.emit('turn/start')
  checkClock((await f.propose(0, 1, { messages })).messages.slice(1), 0)
  checkClock(await f.enter(0, 1, messages), 0)
  await f.request(30_000)
  assert.deepEqual(await f.enter(59_999, 2), [])
  checkClock(await f.enter(60_000, 3), 60_000)
  const finish = f.monitor.begin(f.agent, 2, () => {})
  finish()
  checkClock(await f.enter(62_000, 4), 62_000)
  const seq = f.agent.session.seq - 1
  f.emit('user/message', user('summary', { kind: 'compact-checkpoint', compactionId: 'fixture' }), {
    surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq],
  })
  checkClock(await f.enter(63_000, 5), 63_000)
})

test('Persistent clocks refresh at renewal and once per second in the final fixed minute', async t => {
  const renewal = fixture(t, { budgetSeconds: 60, interval: 60 })
  renewal.emit('turn/start')
  checkClock(await renewal.enter(58_000, 1, [user('start')]), 58_000)
  assert.deepEqual(await renewal.enter(59_000, 2), [])
  checkClock(await renewal.enter(60_000, 3), 60_000)
  const fixed = fixture(t, { interval: 0 }), lastMinute = 24 * hour - 60_000
  fixed.emit('turn/start')
  checkClock(await fixed.enter(lastMinute - 1000, 1, [user('start')]), lastMinute - 1000)
  checkClock(await fixed.enter(lastMinute, 2), lastMinute)
  assert.deepEqual(await fixed.enter(lastMinute + 999, 3), [])
  checkClock(await fixed.enter(lastMinute + 1000, 4), lastMinute + 1000)
  checkClock(await fixed.enter(24 * hour, 5), 24 * hour)
  assert.deepEqual(await fixed.enter(24 * hour + 1000, 6), [])
})

test('Persistent clocks respect the admitted batch and the captured root selection', async t => {
  const f = fixture(t), messages = [user('start')]
  f.emit('turn/start')
  const rejected = { kind: 'reject' }, empty = { kind: 'enter', messages: [] }
  assert.deepEqual(await f.propose(0, 1, { messages, decision: rejected }), rejected)
  assert.deepEqual(await f.propose(0, 1), empty)
  assert.deepEqual(await f.propose(0, 2, { messages, decision: empty }), empty)
  for (const origin of ['subagent', 'side']) {
    f.agent.session.header.origin = origin
    assert.deepEqual((await f.propose(0, 1, { messages })).messages, messages)
  }
  delete f.agent.session.header.origin
  const modelSelection = { ...route, reasoningEffort: 'high' }
  assert.deepEqual((await f.propose(0, 1, { messages, modelSelection })).messages, messages)
  const text = '1970-01-01T00:00:00Z'
  const native = user(text, { kind: 'time-context', form: 'snapshot', sections: [{ name: 'time', text }] })
  const decision = { kind: 'enter', messages: [...messages, native], startsRequestSeries: true }
  assert.deepEqual(await f.enter(0, 1, messages, decision), [native])
  assert.deepEqual(await f.enter(1000, 2), [])
})

test('restored open turns reconstruct renewals across compaction and honor a fixed budget', async t => {
  const history = [{ type: 'turn/start', data: { turn: 1 }, time: 0 },
    { type: 'step/start', data: { turn: 1 }, time: 13 * hour }, ...Array(140).fill({ type: 'compaction/end' })]
  for (const [interval, deadline] of [[43_200, 37], [0, 24]]) {
    const f = fixture(t, { history, interval })
    await f.request(16 * hour)
    assert.ok(f.guidance().includes(`Turn deadline: ${new Date(deadline * hour).toISOString()}`))
  }
})

test('preset needs an active root, including on prepared calls; auxiliaries and child requests stay ordinary', async t => {
  const f = fixture(t)
  const call = await f.adapter.prepareCall(route.provider, route.model)
  assert.deepEqual(call.model.reasoning.efforts.map(entry => entry.id), ['high', 'persistent'])
  assert.equal(call.model.reasoning.efforts.at(-1).name, 'Persistent')
  assert.equal(call.model.reasoning.defaultEffort, 'high')
  await assert.rejects(f.run(), /Persistent/)
  await f.request(0)
  assert.equal(await f.run({}, call), 'disabled')
  assert.equal(await f.run({ purpose: 'compaction' }), 'high')
  assert.equal(await f.run({ purpose: 'session-title' }), 'high')
  await assert.rejects(f.run({ sessionId: 'other' }), /Persistent/)
  for (const origin of ['subagent', 'side']) {
    f.agent.session.header.origin = origin; await f.request(hour)
    assert.equal(f.guidance(), '')
    assert.equal(await f.run(), 'high')
  }
  delete f.agent.session.header.origin; await f.request(2 * hour); f.disable()
  await assert.rejects(f.run({}, call), /Persistent/)
  await assert.rejects(f.request(3 * hour), /Persistent/)
  assert.deepEqual((await f.adapter.resolveModel(route.provider, route.model)).reasoning.efforts, [{ id: 'high' }])
})

test('Persistent never becomes a saved phone default or an effective Ultra effort', () => {
  const config = createPhoneConfig()
  const write = value => config.write([{ keyPath: 'model_reasoning_effort', value }])
  write('high'); assert.equal(config.read().model_reasoning_effort, 'high')
  write(' persistent '); assert.equal(config.read().model_reasoning_effort, undefined)
  const supported_reasoning_levels = ['high', 'ultra', 'persistent'].map(effort => ({ effort }))
  assert.deepEqual(ultraCatalogPreset({ supported_reasoning_levels, multi_agent_reasoning_effort: 'persistent' }), { effectiveEffort: 'high' })
})
