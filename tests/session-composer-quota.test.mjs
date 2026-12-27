import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'
import { createCodexQuotaTool } from '../src/quota-tool.js'
import { inferenceAccounts } from '../src/inference-account.js'
import { createSessionQuotaController, sessionQuotaUsage } from '../src/session-quota.js'
import { QUICK_QUOTA_REFRESH_EVENT, QUOTA_PREFERENCE_EVENT, INFERENCE_ACCOUNT_CHANGED_EVENT, USAGE_LOADED_EVENT } from '../src/rpc-contract.js'
import { notifyQuickQuota } from '../src/client-shared.js'
import { SIGN_IN_RENEW } from '../src/http-failure.js'

const tick = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const usageOf = (remainingPercent, fetchedAt = 1000, windowSeconds = 604800) => ({
  fetchedAt,
  rateLimits: [{ id: 'codex', windows: [{ usedPercent: 100 - remainingPercent, remainingPercent, windowSeconds, resetsAt: 1900000000 }] }],
})

function rpcFixture(overrides = {}) {
  const calls = { readAccount: [], readAll: 0, usage: 0, lists: 0, selects: 0, modifies: 0 }
  let active = 'a'
  let accounts = [{ id: 'a' }, { id: 'b' }]
  const vault = {
    async list() { calls.lists += 1; return accounts.map(item => ({ ...item, active: item.id === active })) },
    async activeId() { return active },
    async readAccount(id) { return accounts.some(item => item.id === id) ? { access: 'credential-' + id, accountId: 'chatgpt-' + id } : undefined },
    async select() { calls.selects += 1; throw new Error('quota must not select an account') },
    async modifyAccount() { calls.modifies += 1; throw new Error('quota must not modify credentials') },
    async add() { throw new Error('quota must not add accounts') },
    async remove() { throw new Error('quota must not remove accounts') },
  }
  const accountUsageReader = overrides.accountUsageReader ?? {
    async readAccount(id, options) { calls.readAccount.push({ id, force: options?.force, aborted: options?.signal?.aborted === true }); return usageOf(id === 'a' ? 82 : 47) },
    async readAll() { calls.readAll += 1; throw new Error('usage/session must not call readAll') },
  }
  const usageReader = overrides.usageReader ?? {
    async read(options) { calls.usage += 1; return usageOf(active === 'a' ? 82 : 47) },
  }
  let epoch = 0
  const targets = new Map(overrides.targets ?? [['pinned', 'b'], ['global', '']])
  const routing = overrides.inferenceAccounts ?? {
    async quotaTarget(sessionId) {
      if (!targets.has(sessionId)) throw Object.assign(new Error('Session unavailable'), { code: 'session-unavailable' })
      return targets.get(sessionId)
    },
  }
  const handler = createSubscriptionRpcHandler({
    accountVault: vault,
    accountUsageReader,
    usageReader,
    inferenceAccounts: routing,
    accountEpoch: () => epoch,
    ...overrides.handler,
  })
  return {
    handler, calls, targets, vault, get active() { return active },
    setActive(id) { active = id },
    bumpEpoch() { epoch += 1 },
    setAccounts(next) { accounts = next },
  }
}

function quotaTool(f, id, overrides = {}) {
  const session = { id }
  const controller = new AbortController()
  const exec = { agent: { session }, signal: controller.signal }
  const tool = createCodexQuotaTool({
    rpc: f.handler,
    liveSession: key => key === id ? session : undefined,
    quotaTarget: async key => f.targets.get(key),
    allowed: () => true,
    ...overrides,
  })
  return { tool, exec, controller }
}

test('codex_quota follows the calling session without forcing a refresh or exposing account details', async () => {
  const f = rpcFixture()
  for (const [id, remainingPercent] of [['pinned', 47], ['global', 82]]) {
    const { tool, exec } = quotaTool(f, id)
    assert.equal(tool.isConcurrencySafe({}), true)
    const result = await tool.execute({}, exec)
    assert.deepEqual(result, {
      fetchedAt: '1970-01-01T00:00:01.000Z',
      windows: [{ windowSeconds: 604800, remainingPercent, resetsAt: new Date(1900000000000).toISOString() }],
    })
  }
  assert.deepEqual(f.calls.readAccount, [{ id: 'b', force: false, aborted: false }])
  assert.equal(f.calls.usage, 1)
  assert.equal(f.calls.readAll + f.calls.selects + f.calls.modifies, 0)
})

test('codex_quota discards a global reading when the identity changes before delivery', async () => {
  const f = rpcFixture()
  let revision = 0
  const { tool, exec } = quotaTool(f, 'global', {
    epoch: () => revision,
    quotaTarget: async () => { revision++; return '' },
  })
  await assert.rejects(tool.execute({}, exec), /Could not read Codex quota/)
})

test('codex_quota keeps zero, omits missing reset times and never includes other limits or account fields', async () => {
  const usage = usageOf(0)
  usage.planType = 'private'
  usage.rateLimits[0].windows.push({ windowSeconds: 18000, remainingPercent: 91.5, name: 'private' })
  usage.rateLimits.unshift({ id: 'code_review', windows: [{ remainingPercent: 64 }] })
  const f = rpcFixture({ usageReader: { async read() { return usage } } })
  const { tool, exec } = quotaTool(f, 'global')
  const result = await tool.execute({}, exec)
  assert.deepEqual(result.windows, [
    { windowSeconds: 604800, remainingPercent: 0, resetsAt: new Date(1900000000000).toISOString() },
    { windowSeconds: 18000, remainingPercent: 91.5 },
  ])
  assert.deepEqual(Object.keys(result).sort(), ['fetchedAt', 'windows'])
  usage.rateLimits.pop()
  assert.deepEqual((await tool.execute({}, exec)).windows, [])
})

test('codex_quota rejects overrides, disabled callers and stale sessions before reading', async () => {
  const f = rpcFixture()
  const { tool, exec } = quotaTool(f, 'global')
  for (const args of [{ sessionId: 'pinned' }, { accountId: 'b' }, { force: true }]) {
    await assert.rejects(tool.execute(args, exec), /no arguments/)
  }
  const disabled = quotaTool(f, 'global', { allowed: () => false })
  await assert.rejects(disabled.tool.execute({}, disabled.exec), /unavailable/)
  await assert.rejects(tool.execute({}, { ...exec, agent: { session: { id: 'global' } } }), /unavailable/)
  assert.equal(f.calls.usage + f.calls.readAccount.length, 0)
})

test('codex_quota discards a changed pin, redacts failures and propagates cancellation', async () => {
  const pending = deferred()
  const f = rpcFixture({ accountUsageReader: { async readAccount() { return pending.promise } } })
  const { tool, exec, controller } = quotaTool(f, 'pinned')
  const reading = tool.execute({}, exec)
  await tick()
  f.targets.set('pinned', '')
  pending.resolve(usageOf(47))
  await assert.rejects(reading, /Could not read Codex quota/)
  assert.equal(f.calls.usage, 0)
  const failed = quotaTool(f, 'global', { rpc: async () => { throw new Error('private') } })
  await assert.rejects(failed.tool.execute({}, failed.exec), { message: 'Could not read Codex quota for this session' })
  controller.abort()
  await assert.rejects(tool.execute({}, exec), { name: 'AbortError' })
})

test('a pinned conversation reads only that account, never the global reading or the account roster', async () => {
  const f = rpcFixture()
  // The global active account is A (82%). The conversation is pinned to B.
  const response = await f.handler('usage/session', { sessionId: 'pinned' })
  assert.equal(response.ok, true)
  assert.equal(response.value.mode, 'pinned')
  assert.equal(response.value.accountId, 'b')
  assert.equal(response.value.usage.rateLimits[0].windows[0].remainingPercent, 47)
  assert.deepEqual(f.calls.readAccount, [{ id: 'b', force: false, aborted: false }])
  assert.equal(f.calls.usage, 0, 'a pinned read never asks the global reader')
  assert.equal(f.calls.readAll, 0, 'usage/session never performs a bulk roster read')
  assert.equal(f.calls.selects, 0)
  assert.equal(f.calls.modifies, 0)
  await f.handler('usage/session', { sessionId: 'pinned', force: true })
  assert.equal(f.calls.readAccount.at(-1).force, true)
  f.setActive('b')
  const whenActive = await f.handler('usage/session', { sessionId: 'pinned' })
  assert.equal(whenActive.value.accountId, 'b')
  assert.equal(f.calls.usage, 0, 'even while B is globally active, pinned reads stay on the pinned reader')
})

test('a follow-global conversation reads the shared active account and tags its id', async () => {
  const f = rpcFixture()
  let response = await f.handler('usage/session', { sessionId: 'global' })
  assert.equal(response.ok, true)
  assert.equal(response.value.mode, 'global')
  assert.equal(response.value.accountId, 'a')
  assert.equal(response.value.usage.rateLimits[0].windows[0].remainingPercent, 82)
  assert.equal(f.calls.readAccount.length, 0)
  assert.equal(f.calls.usage, 1)
  assert.equal(f.calls.readAll, 0)
  f.setActive('b')
  response = await f.handler('usage/session', { sessionId: 'global' })
  assert.equal(response.value.accountId, 'b')
  assert.equal(response.value.usage.rateLimits[0].windows[0].remainingPercent, 47)
  assert.equal(f.calls.readAccount.length, 0)
})

test('a removed or revoked pinned account is unavailable and never borrows the global account', async () => {
  const removed = rpcFixture()
  removed.setAccounts([{ id: 'a' }])
  const response = await removed.handler('usage/session', { sessionId: 'pinned' })
  assert.equal(response.ok, false)
  assert.equal(response.error.code, 'unavailable')
  assert.equal(response.error.message, 'Selected Codex account is unavailable')
  assert.equal(removed.calls.readAccount.length, 0)
  assert.equal(removed.calls.usage, 0)
  assert.equal(removed.calls.readAll, 0)

  const revoked = rpcFixture()
  revoked.setAccounts([{ id: 'a' }, { id: 'b', needsRenewal: true }])
  const renewed = await revoked.handler('usage/session', { sessionId: 'pinned' })
  assert.equal(renewed.ok, false)
  assert.equal(renewed.error.message, SIGN_IN_RENEW)
  assert.equal(revoked.calls.readAccount.length, 0)
  assert.equal(revoked.calls.usage, 0)

  const racing = rpcFixture({
    accountUsageReader: { async readAccount() { throw new Error('ChatGPT sign-in needs to be renewed') }, async readAll() { throw new Error('no bulk read') } },
  })
  const failed = await racing.handler('usage/session', { sessionId: 'pinned' })
  assert.equal(failed.ok, false)
  assert.equal(failed.error.message, SIGN_IN_RENEW)
  assert.equal(racing.calls.usage, 0, 'a failed pinned read never falls back to global')

  const leaking = rpcFixture({
    accountUsageReader: { async readAccount() { throw new Error('secret https://example.invalid/token') }, async readAll() { throw new Error('no bulk read') } },
  })
  const sanitized = await leaking.handler('usage/session', { sessionId: 'pinned' })
  assert.equal(sanitized.ok, false)
  assert.equal(sanitized.error.message, 'Could not read ChatGPT usage')
  assert.equal(JSON.stringify(sanitized).includes('secret'), false)
  assert.equal(leaking.calls.usage, 0)
})

test('missing sessions and failed child initialization are reported unavailable without reading any quota', async () => {
  const missing = rpcFixture()
  const noSession = await missing.handler('usage/session', { sessionId: 'unknown' })
  assert.equal(noSession.ok, false)
  assert.equal(noSession.error.code, 'not-found')
  assert.equal(noSession.error.message, 'Session unavailable')
  assert.equal(missing.calls.readAccount.length, 0)
  assert.equal(missing.calls.usage, 0)

  const child = rpcFixture({
    inferenceAccounts: { async quotaTarget() { throw Object.assign(new Error('Unable to initialize the child account'), { code: 'account-unavailable' }) } },
  })
  const failedChild = await child.handler('usage/session', { sessionId: 'child' })
  assert.equal(failedChild.ok, false)
  assert.equal(failedChild.error.code, 'unavailable')
  assert.equal(failedChild.error.message, 'Unable to initialize the child account')
  assert.equal(child.calls.readAccount.length, 0)
  assert.equal(child.calls.usage, 0)

  const unavailable = createSubscriptionRpcHandler({ accountVault: { list: async () => [], activeId: async () => undefined } })
  const none = await unavailable('usage/session', { sessionId: 's1' })
  assert.equal(none.ok, false)
  assert.equal(none.error.message, 'Session quota is unavailable')
})

test('invalid usage/session payloads are rejected before touching accounts or readers', async () => {
  const f = rpcFixture()
  for (const payload of [null, [], {}, { sessionId: '' }, { sessionId: 5 }, { sessionId: 'x'.repeat(513) },
    { sessionId: 'pinned', extra: true }, { sessionId: 'pinned', force: 'yes' }, { sessionId: 'pinned', force: null }]) {
    const response = await f.handler('usage/session', payload)
    assert.equal(response.ok, false)
    assert.equal(response.error.code, 'invalid-input')
    assert.equal(response.error.message, 'Invalid quota request')
  }
  assert.equal(f.calls.lists, 0)
  assert.equal(f.calls.readAccount.length, 0)
  assert.equal(f.calls.usage, 0)
})

test('a global switch during a reading retries and never pairs old usage with the new account id', async () => {
  const f = rpcFixture()
  f.setActive('a')
  let reads = 0
  const switching = rpcFixture({
    usageReader: {
      async read() {
        reads += 1
        if (reads === 1) {
          // The active account changes after the reading started; the first reading belongs to A.
          f.setActive('b')
          return usageOf(82)
        }
        return usageOf(47)
      },
    },
  })
  // Drive the first reader through the same fixture state so the handler observes activeId changes.
  switching.vault.activeId = async () => f.active
  const response = await switching.handler('usage/session', { sessionId: 'global' })
  assert.equal(response.ok, true)
  assert.equal(response.value.accountId, 'b')
  assert.equal(response.value.usage.rateLimits[0].windows[0].remainingPercent, 47)
  assert.equal(reads, 2, 'the mismatched reading is discarded and retried once')
})

test('a double switch back to the same active id is detected by the committed-transition epoch', async () => {
  let epoch = 0
  let active = 'a'
  let reads = 0
  const handler = createSubscriptionRpcHandler({
    accountVault: { async list() { return [{ id: 'a' }, { id: 'b' }] }, async activeId() { return active }, async readAccount() { return {} } },
    accountUsageReader: { async readAccount() { throw new Error('not pinned') } },
    usageReader: {
      async read() {
        reads += 1
        if (reads === 1) {
          active = 'b'; epoch += 1
          active = 'a'; epoch += 1
          return usageOf(82, 1000)
        }
        return usageOf(82, 2000)
      },
    },
    inferenceAccounts: { async quotaTarget() { return '' } },
    accountEpoch: () => epoch,
  })
  const response = await handler('usage/session', { sessionId: 'global' })
  assert.equal(response.ok, true)
  assert.equal(response.value.accountId, 'a')
  assert.equal(response.value.usage.fetchedAt, 2000, 'the retried reading replaces the reading taken across two transitions')
  assert.equal(reads, 2)
})

test('three consecutive transitions during one reading end unavailable instead of guessing the account', async () => {
  let epoch = 0
  const calls = []
  const handler = createSubscriptionRpcHandler({
    accountVault: { async list() { return [{ id: 'a' }, { id: 'b' }] }, async activeId() { return 'a' }, async readAccount() { return {} } },
    accountUsageReader: { async readAccount() { throw new Error('not pinned') } },
    usageReader: { async read() { epoch += 1; calls.push(epoch); return usageOf(82) } },
    inferenceAccounts: { async quotaTarget() { return '' } },
    accountEpoch: () => epoch,
  })
  const response = await handler('usage/session', { sessionId: 'global' })
  assert.equal(response.ok, false)
  assert.equal(response.error.code, 'unavailable')
  assert.equal(response.error.message, 'Codex active account changed while reading quota')
  assert.equal(calls.length, 3)
})

test('inference quotaTarget follows the same sidecar routing and fails closed for uninitialized children', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'codex-quota-target-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const sessions = new Map()
  const session = (id, header = {}) => {
    const value = { id, header: { createdAt: 2, ...header }, requestContext: () => ({ provider: 'openai-codex' }) }
    sessions.set(id, value)
    return value
  }
  const lookup = id => sessions.get(id)
  let active = 'a'
  const vault = { activeId: async () => active, list: async () => ['a', 'b'].map(id => ({ id, active: active === id })) }
  const routing = inferenceAccounts({ directory, vault, live: lookup, resolve: lookup, writable: () => true, now: () => 1,
    authorized: async id => ({ access: 'token-' + id }) })
  const parent = session('parent')
  session('follow')
  session('pinned')
  await routing.menu({ sessionId: 'pinned', account: 'b' })
  assert.equal(await routing.quotaTarget('pinned'), 'b')
  assert.equal(await routing.quotaTarget('follow'), '')
  assert.equal(await routing.quotaTarget('parent'), '')

  await routing.menu({ account: 'inherit' })
  await routing.menu({ sessionId: parent.id, account: 'b' })
  const child = session('child', { origin: 'subagent', parentSession: parent.id })
  await routing.created(child)
  assert.equal(await routing.quotaTarget(child.id), 'b', 'an inherited child reports the parent pin')

  await assert.rejects(routing.quotaTarget('missing'), error => error.code === 'session-unavailable')

  // A child whose account snapshot cannot be initialized must be unavailable, not follow-global.
  await routing.menu({ account: 'global' })
  vault.activeId = async () => undefined
  const failed = session('failed-child', { origin: 'subagent', parentSession: parent.id, createdAt: 3 })
  const initialization = routing.created(failed)
  await assert.rejects(initialization, /No active Codex account/)
  await assert.rejects(routing.quotaTarget(failed.id), error => error.code === 'account-unavailable')
})

test('sessionQuotaUsage tags the actual answering account without mutating the reading', () => {
  const reading = usageOf(47)
  const tagged = sessionQuotaUsage({ mode: 'pinned', accountId: 'b', usage: reading })
  assert.equal(tagged.alertScope, 'b')
  assert.equal(reading.alertScope, undefined)
  assert.equal(sessionQuotaUsage({ mode: 'global', usage: reading }).alertScope, undefined)
  assert.equal(sessionQuotaUsage({ accountId: 'b', usage: undefined }), undefined)
  assert.equal(sessionQuotaUsage(undefined), undefined)
})

function controllerFixture() {
  const calls = []
  const pending = []
  const window = new EventTarget()
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const call = (_rpc, endpoint, payload) => {
    calls.push({ endpoint, ...payload })
    const gate = deferred()
    pending.push(gate)
    return gate.promise
  }
  const make = (sessionId = 's1') => createSessionQuotaController({}, sessionId, { call, window, document, visible: () => document.visibilityState !== 'hidden' })
  return { calls, pending, window, document, make }
}

test('one session controller polls only usage/session and tags the resolved account for alerts and mute', async () => {
  const f = controllerFixture()
  const controller = f.make('s1')
  const release = controller.retain()
  await tick()
  assert.deepEqual(f.calls, [{ endpoint: 'usage/session', sessionId: 's1', force: false }])
  f.pending[0].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await tick()
  assert.equal(controller.getSnapshot().usage.alertScope, 'b')
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 47)
  release()
  assert.equal(controller.getSnapshot().usage, undefined)
  assert.ok(f.calls.every(call => call.endpoint === 'usage/session'))
  assert.equal(f.calls.some(call => call.endpoint === 'usage/accounts'), false)
})

test('a global account switch clears the old reading immediately and ignores a late response from it', async () => {
  const f = controllerFixture()
  const controller = f.make('s1')
  const release = controller.retain()
  await tick()
  f.pending[0].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await tick()
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 47)

  const oldRequest = controller.refresh()
  await tick()
  assert.equal(f.calls.length, 2)
  f.window.dispatchEvent(new Event(QUICK_QUOTA_REFRESH_EVENT))
  assert.equal(controller.getSnapshot().usage, undefined, 'switching accounts clears the previous account at once')
  await tick()
  assert.equal(f.calls.length, 3)

  f.pending[1].resolve({ mode: 'global', accountId: 'a', usage: usageOf(82) })
  await oldRequest
  await tick()
  assert.equal(controller.getSnapshot().usage, undefined, 'a late response from the old reading is dropped')

  f.pending[2].resolve({ mode: 'global', accountId: 'b', usage: usageOf(47) })
  await tick()
  assert.equal(controller.getSnapshot().usage.alertScope, 'b')
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 47)
  release()
})

test('a pin change clears and refreshes only that session and late old-pin responses cannot overwrite it', async () => {
  const f = controllerFixture()
  const controller = f.make('s1')
  const release = controller.retain()
  await tick()
  f.pending[0].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await tick()

  const oldPinRequest = controller.refresh()
  await tick()
  assert.equal(f.calls.length, 2)
  f.window.dispatchEvent(Object.assign(new Event(INFERENCE_ACCOUNT_CHANGED_EVENT), { detail: { sessionId: 'other', account: 'c' } }))
  await tick()
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 47, 'another session pin does not disturb this composer')
  assert.equal(f.calls.length, 2)

  f.window.dispatchEvent(Object.assign(new Event(INFERENCE_ACCOUNT_CHANGED_EVENT), { detail: { sessionId: 's1', account: 'c' } }))
  assert.equal(controller.getSnapshot().usage, undefined, 'the old pinned account is cleared at once')
  await tick()
  assert.equal(f.calls.length, 3)
  assert.deepEqual(f.calls[2], { endpoint: 'usage/session', sessionId: 's1', force: false })

  f.pending[1].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await oldPinRequest
  await tick()
  assert.equal(controller.getSnapshot().usage, undefined, 'the late old-pin answer cannot overwrite the new pin')
  f.pending[2].resolve({ mode: 'pinned', accountId: 'c', usage: usageOf(33) })
  await tick()
  assert.equal(controller.getSnapshot().usage.alertScope, 'c')
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 33)
  release()
})

test('a removed pinned account clears the old value and is reported unavailable, never as the global reading', async t => {
  // A timestamp may contain the same digits as the global remaining percentage.
  t.mock.method(Date, 'now', () => 1_782_000_000_082)
  const f = controllerFixture()
  const controller = f.make('s1')
  const release = controller.retain()
  await tick()
  f.pending[0].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await tick()
  assert.equal(controller.getSnapshot().usage.alertScope, 'b')

  f.window.dispatchEvent(new Event(QUICK_QUOTA_REFRESH_EVENT))
  assert.equal(controller.getSnapshot().usage, undefined)
  await tick()
  assert.equal(f.calls.length, 2)
  f.pending[1].reject(new Error('Selected Codex account is unavailable'))
  await tick()
  assert.equal(controller.getSnapshot().error, 'Selected Codex account is unavailable')
  assert.equal(controller.getSnapshot().usage, undefined)
  assert.equal(controller.getSnapshot().busy, false)
  assert.deepEqual(f.calls, [
    { endpoint: 'usage/session', sessionId: 's1', force: false },
    { endpoint: 'usage/session', sessionId: 's1', force: false },
  ])
  release()
})

test('separate composers for two sessions keep independent snapshots and releasing one does not clear the other', async () => {
  const f = controllerFixture()
  const first = f.make('s1')
  const second = f.make('s2')
  const releaseFirst = first.retain()
  await tick()
  const releaseSecond = second.retain()
  await tick()
  assert.deepEqual(f.calls.map(call => [call.endpoint, call.sessionId]), [['usage/session', 's1'], ['usage/session', 's2']])
  assert.equal(first.getSnapshot().usage, undefined)
  assert.equal(second.getSnapshot().usage, undefined)

  f.pending[1].resolve({ mode: 'pinned', accountId: 'c', usage: usageOf(33) })
  await tick()
  assert.equal(second.getSnapshot().usage.alertScope, 'c')
  assert.equal(first.getSnapshot().usage, undefined, 'session s2 resolving does not touch session s1')
  f.pending[0].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await tick()
  assert.equal(first.getSnapshot().usage.alertScope, 'b')
  assert.equal(second.getSnapshot().usage.alertScope, 'c')

  releaseFirst()
  assert.equal(first.getSnapshot().usage, undefined)
  assert.equal(second.getSnapshot().usage.alertScope, 'c')
  const before = f.calls.length
  f.window.dispatchEvent(new Event(QUICK_QUOTA_REFRESH_EVENT))
  await tick()
  assert.equal(f.calls.length, before + 1, 'the released composer no longer polls; the retained one still refreshes')
  releaseSecond()
})

test('quota preference changes keep rows while refreshing, and the shared usage-loaded signal wakes a silent refresh', async () => {
  const f = controllerFixture()
  const controller = f.make('s1')
  const release = controller.retain()
  await tick()
  const withForecast = usageOf(47)
  withForecast.rateLimits[0].windows[0].forecast = { status: 'ready', survivesReset: true }
  f.pending[0].resolve({ mode: 'pinned', accountId: 'b', usage: withForecast })
  await tick()
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].forecast.status, 'ready')

  f.window.dispatchEvent(new Event(QUOTA_PREFERENCE_EVENT))
  await tick()
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 47, 'rows stay visible on a display-mode change')
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].forecast, undefined, 'obsolete predictions are removed')
  f.pending[1].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await tick()

  const before = f.calls.length
  f.window.dispatchEvent(new Event(USAGE_LOADED_EVENT))
  await tick()
  assert.equal(f.calls.length, before + 1)
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 47, 'a background refresh keeps the current reading until it settles')
  f.pending[2].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(40) })
  await tick()
  assert.equal(controller.getSnapshot().usage.rateLimits[0].windows[0].remainingPercent, 40)

  // A hidden tab pauses polling; becoming visible resumes a fresh read.
  f.document.visibilityState = 'hidden'
  f.document.dispatchEvent(new Event('visibilitychange'))
  const hiddenCalls = f.calls.length
  f.window.dispatchEvent(new Event(QUICK_QUOTA_REFRESH_EVENT))
  assert.equal(controller.getSnapshot().usage, undefined)
  await tick()
  assert.equal(f.calls.length, hiddenCalls, 'no read starts while the tab is hidden')
  f.document.visibilityState = 'visible'
  f.document.dispatchEvent(new Event('visibilitychange'))
  await tick()
  assert.equal(f.calls.length, hiddenCalls + 1)
  release()
  assert.equal(controller.getSnapshot().usage, undefined)
  const afterRelease = f.calls.length
  f.window.dispatchEvent(new Event(QUICK_QUOTA_REFRESH_EVENT))
  await tick()
  assert.equal(f.calls.length, afterRelease, 'released listeners do not poll anymore')
})

test('notifyQuickQuota dispatches the shared refresh event with its binding intact', () => {
  const previous = globalThis.window
  const target = new EventTarget()
  globalThis.window = target
  try {
    const seen = []
    target.addEventListener(QUICK_QUOTA_REFRESH_EVENT, event => seen.push(event.type))
    assert.doesNotThrow(() => notifyQuickQuota())
    assert.deepEqual(seen, [QUICK_QUOTA_REFRESH_EVENT])
  } finally {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  }
})

test('releasing a session while its request is in flight discards the late answer and cannot repopulate the composer', async () => {
  const f = controllerFixture()
  const controller = f.make('s1')
  const release = controller.retain()
  await tick()
  assert.equal(f.calls.length, 1)
  assert.equal(controller.getSnapshot().busy, true)
  release()
  assert.deepEqual({ ...controller.getSnapshot(), now: 0 }, { usage: undefined, busy: false, error: undefined, now: 0 })
  f.pending[0].resolve({ mode: 'pinned', accountId: 'b', usage: usageOf(47) })
  await tick()
  assert.equal(controller.getSnapshot().usage, undefined, 'a late answer for a switched-away session never appears')
  assert.equal(controller.getSnapshot().error, undefined)
})
