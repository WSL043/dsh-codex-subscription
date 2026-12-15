import assert from 'node:assert/strict'
import test from 'node:test'
import { createPhoneConfig } from '../src/remote-control-config.js'
import { createPersistentPreset } from '../src/persistent-execution.js'
import { createUltraExecutionPreset } from '../src/ultra-execution.js'
import { ultraCatalogPreset } from '../src/ultra-effort.js'

const route = { provider: 'openai-codex', model: 'gpt-6.3-astra', reasoningEffort: 'persistent' }
const hour = 3_600_000
function fixture(t, { history = [], interval = 43_200 } = {}) {
  const listeners = {}, prompts = new Map(), controller = new AbortController()
  const { signal } = controller
  let time = 0, enabled = true, config = route
  const session = { id: 'fixture', header: {}, seq: history.length, readEvents: async (from, to) => history.slice(from, to) }
  const agent = { session, model: { current: () => config } }
  const catalog = { metadata: id => enabled && id === route.model ? { persistent: { budgetSeconds: 86_400, refreshIntervalSeconds: interval } } : {} }
  const prompt = { context(entry) { prompts.set(entry.name, entry); return () => prompts.delete(entry.name) }, refreshContext() {} }
  const ctx = { get: name => name === 'systemPrompt' ? prompt : undefined, on(name, handler) {
    const list = listeners[name] ??= new Set(); list.add(handler); return () => list.delete(handler)
  } }
  const shared = { catalog, resolveAgent: () => agent }
  const preset = createPersistentPreset({ ...shared, now: () => time })
  const ultra = createUltraExecutionPreset({ ...shared, prepareRequest: preset.prepareRequest })
  t.after(ultra.install(ctx)); t.after(preset.install(ctx))
  const emit = (type, turn = 1) => listeners['session/event'].forEach(fn => fn(session, { type, data: { turn }, time }))
  const request = async (at, turn = 1, next = route) => {
    time = at; config = next
    for (const fn of listeners['agent/request']) assert.equal(await fn({ agent, signal, turn }, async () => config), config)
  }
  const guidance = () => [...prompts.values()].map(p => p.text({ agent, signal })).join('')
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
  return { agent, emit, request, guidance, run, adapter, controller, disable() { enabled = false } }
}

test('Persistent follows the real turn boundary, renews once after long waits and resets cleanly', async t => {
  const f = fixture(t)
  f.emit('turn/start')
  const check = async (at, deadline, turn) => {
    await f.request(at * hour, turn)
    assert.ok(f.guidance().includes(`Turn deadline: ${new Date(deadline * hour).toISOString()}`))
  }
  await check(1, 24); await check(11, 24); await check(12, 36); await check(16, 36)
  await check(55, 79)
  await f.request(56 * hour, 1, { ...route, reasoningEffort: 'high' })
  assert.equal(f.guidance(), '')
  assert.equal(await f.run(), 'high')
  await check(57, 79)
  f.emit('turn/end'); assert.equal(f.guidance(), '')
  await assert.rejects(f.run(), /Persistent/)
  f.emit('turn/start', 2); await check(58, 81, 2)
  f.controller.abort()
  assert.equal(f.guidance(), '')
  await assert.rejects(f.run(), /Persistent/)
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
