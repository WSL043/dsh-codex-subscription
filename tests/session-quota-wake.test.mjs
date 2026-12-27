import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate as flush } from 'node:timers/promises'
import { inferenceAccounts } from '../src/inference-account.js'
import { registerPluginFailoverWiring } from '../src/plugin-failover-wiring.js'

// Drive the real selection sidecar and both recovery listeners. No network or clock advances.
async function fixture(t, { legacy = false, gate } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'codex-quota-wake-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const listeners = new Map(), cleanup = [], reads = [], catalogs = []
  let active = 'A', enabled = true, update
  const ctx = {
    get: () => ({ runtimeVersion: legacy ? '0.3.0' : '0.4.0-rc.1' }),
    effect(fn) { cleanup.push(fn()) },
    on(event, listener, options) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event)[options?.prepend ? 'unshift' : 'push'](listener)
      return () => {}
    },
  }
  const vault = {
    list: async () => ['A', 'B', 'C'].map(id => ({ id, active: id === active })),
    activeId: async () => active,
    select: () => assert.fail('a session choice cannot switch the global account'),
  }
  const read = async id => {
    reads.push(id)
    await gate
    return { rateLimits: [{ id: 'codex', windows: [{ usedPercent: 100, resetsAt: Date.now() / 1000 + 14400 }] }] }
  }
  const { quotaRetryHandler, requestAccountBySession } = registerPluginFailoverWiring({
    ctx, accountVault: vault, settings: {
      get: () => ({ autoQuotaRetry: enabled, accountFailover: false }),
      watch(fn) { update = fn; return () => {} },
    },
    usageReader: { read: () => read(active) }, accountUsageReader: { readAccount: read },
    modelCatalog: { refresh: async () => catalogs.push(active), getModels: () => ['model'] },
  })
  const dispose = async () => { for (const fn of cleanup.splice(0)) await fn() }
  t.after(dispose)
  const session = id => ({ id, header: { createdAt: 1 } })
  const routing = inferenceAccounts({
    directory, vault, writable: () => true, resolve: async id => session(id),
    onSelection: quotaRetryHandler.notifySessionSelection,
  })
  const select = (sessionId, account) => routing.menu({ sessionId, account })
  async function park(id, pin) {
    if (pin) await select(id, pin)
    const events = [], stop = new AbortController()
    const agent = { session: { ...session(id), append: (type, data) => events.push({ type, data }) } }
    const attempt = { agent, turn: 1, step: 1, signal: stop.signal }
    await listeners.get('agent/request')[0](attempt, async () => {})
    requestAccountBySession.get(id).pin = pin
    const provider = 'openai-codex'
    const failure = { code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit (plus plan). Try again in ~240 min.' }
    const payload = legacy ? { ...attempt, failure, provider } : { ...attempt, reason: { kind: 'error', failure }, config: { provider } }
    const chain = listeners.get(legacy ? 'agent/request-error' : 'agent/request-finish')
    let index = 0
    const next = () => chain[index++]?.(payload, next) ?? Promise.resolve('downstream')
    const result = next()
    await flush()
    if (!gate) assert.ok(events[0]?.data.delayMs > 14_000_000)
    return { events, stop, result }
  }
  return { select, park, reads, catalogs, dispose,
    remove: id => listeners.get('session/disposed')[0](session(id)),
    global(id) { active = id; quotaRetryHandler.notifyAccountChanged() },
    disable() { enabled = false; update({ autoQuotaRetry: false }, { autoQuotaRetry: true }) },
  }
}

async function resumed(wait) {
  assert.deepEqual(await wait.result, { kind: 'retry' })
  assert.deepEqual(wait.events.map(e => e.type), ['llm/retry', 'llm/retry-started'])
  assert.equal(wait.events[1].data.retryId, wait.events[0].data.retryId)
}

for (const legacy of [false, true]) test(`switching a pin wakes just that session (legacy=${legacy})`, { timeout: 4000 }, async t => {
  const f = await fixture(t, { legacy })
  const first = await f.park('one', 'B'), second = await f.park('two', 'B'), follow = await f.park('three')
  await f.select('one', 'B')
  await assert.rejects(f.select('one', 'removed'))
  await f.select('unrelated', 'C')
  await f.select(undefined, 'C')
  await flush()
  assert.equal(first.events.length, 1)
  await f.select('one', 'C')
  await resumed(first)
  assert.equal(second.events.length, 1)
  assert.equal(follow.events.length, 1)
  assert.deepEqual(f.reads, ['B', 'B', 'A'])
  assert.deepEqual(f.catalogs, [])
  f.global('C')
  await resumed(follow)
  assert.equal(second.events.length, 1)
  await f.select('two', '')
  await resumed(second)
  assert.deepEqual(f.catalogs, ['C', 'C'])
})

test('same-account mode changes update global wake eligibility without retrying', { timeout: 4000 }, async t => {
  const f = await fixture(t)
  const fixed = await f.park('fixed', 'A'), global = await f.park('global')
  await f.select('fixed', '')
  await f.select('global', 'A')
  await flush()
  assert.equal(fixed.events.length, 1)
  assert.equal(global.events.length, 1)
  f.global('B')
  await resumed(fixed)
  assert.equal(global.events.length, 1)
  await f.select('global', 'C')
  await resumed(global)
})

test('a pin committed during a global usage read is not lost', { timeout: 4000 }, async t => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = await fixture(t, { gate })
  const wait = await f.park('global')
  await f.select('global', 'B')
  release()
  await resumed(wait)
  assert.deepEqual(f.catalogs, [])
})

test('rapid pin changes during one read resume the original step only once', { timeout: 4000 }, async t => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = await fixture(t, { gate })
  const wait = await f.park('rapid', 'B')
  await f.select('rapid', '')
  await f.select('rapid', 'C')
  f.global('B')
  release()
  await resumed(wait)
  assert.deepEqual(f.catalogs, [])
})

for (const end of ['abort', 'dispose', 'remove', 'disable']) test(`${end} prevents a pinned retry`, { timeout: 4000 }, async t => {
  const f = await fixture(t)
  const wait = await f.park('one', 'B')
  if (end === 'abort') wait.stop.abort()
  else if (end === 'dispose') await f.dispose()
  else if (end === 'remove') f.remove('one')
  else f.disable()
  await f.select('one', 'C')
  assert.equal(await wait.result, end === 'disable' ? 'downstream' : undefined)
  assert.equal(wait.events.length, 1)
})
