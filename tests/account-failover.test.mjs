import assert from 'node:assert/strict'
import test from 'node:test'
import { createCodexQuotaRetryHandler } from '../src/quota-retry.js'

import {
  classifyFailoverFailure,
  createAccountFailover,
  createCapacityStreaks,
  orderAccountCandidates,
  publishAccountRetry,
  usageLimitParkMs,
  MAX_FAILOVER_RETRIES,
} from '../src/account-failover.js'

const USAGE_LIMIT = 'You have hit your ChatGPT usage limit (plus plan). Try again in ~42 min.'
const CAPACITY = 'Selected model is at capacity. Please try a different model.'

const accounts = [
  { id: 'account-a', label: 'Account 1' },
  { id: 'account-b', label: 'Account 2' },
  { id: 'account-c', label: 'Account 3' },
]

const signal = () => new AbortController().signal

const meter = (...windows) => ({ rateLimits: [{ id: 'codex', windows }] })
const poolRequest = (events, turn = 1) => ({
  agent: { session: { id: 'pool', append: (type, data) => events.push({ type, data }) } },
  turn, step: 1, provider: 'openai-codex', signal: signal(),
  failure: { code: 'PI_AI_ERROR', message: USAGE_LIMIT },
})

test('quota selection skips exhausted and inaccessible accounts and compares the tightest window (#326)', async () => {
  const entries = [
    { id: 'a' },
    { id: 'b', usage: meter({ usedPercent: 100, resetsAt: 222222 }) },
    { id: 'c', usage: { ordinaryUsageAllowed: false } },
    { id: 'd', usage: { spendControlReached: true } },
    { id: 'e', usage: meter({ usedPercent: 1 }, { usedPercent: 98 }) },
    { id: 'f', usage: meter({ usedPercent: 50 }, { usedPercent: 100, resetsAt: 12 }) },
    { id: 'g', error: 'Account proxy is unreachable' },
  ]
  const events = []
  let active = 'a'
  const handler = createAccountFailover({ now: () => 100000, listAccounts: async () => entries,
    activeAccountId: async () => active, switchAccount: async id => { active = id },
    accountUsageReader: { readAll: async ({ force }) => { assert.equal(force, false); return entries } } })
  assert.deepEqual(await handler(poolRequest(events), assert.fail), { kind: 'retry' })
  assert.equal(active, 'f')
  assert.equal(events[0].data.maxRetries, 6)
})

test('large account pools have one bounded contiguous recovery policy even when quota is offline (#326)', async () => {
  const events = [], pool = Array.from({ length: 12 }, (_, i) => ({ id: String(i) }))
  let active = '0'
  const handler = createAccountFailover({ listAccounts: async () => pool,
    activeAccountId: async () => active, switchAccount: async id => { active = id },
    accountUsageReader: { readAll: async () => { throw new Error('offline') } } })
  for (let i = 0; i < 10; i++) await handler(poolRequest(events), assert.fail)
  const retries = events.filter(e => e.type === 'llm/retry').map(e => e.data)
  assert.deepEqual(retries.map(e => e.retry), [1,2,3,4,5,6,7,8])
  assert.ok(retries.every(e => e.maxRetries === 8 && e.policyKey === retries[0].policyKey))
})

for (const scenario of ['recovered','still exhausted','removed','disabled','cancelled']) {
  test('earlier account reset is revalidated before switching: ' + scenario + ' (#328)', async () => {
    const events = [], waits = [], controller = new AbortController()
    let clock = 1000000, active = 'a', enabled = true, accounts = [{id:'a'}, {id:'b'}]
    const empty = minutes => meter({ usedPercent: 100, resetsAt: 1000 + minutes * 60 })
    const handler = createAccountFailover({
      enabled: () => enabled, now: () => clock, listAccounts: async () => accounts,
      activeAccountId: async () => active, switchAccount: async id => { active = id },
      accountUsageReader: {
        readAll: async () => [],
        readAccount: async () => scenario === 'still exhausted' ? empty(200) : meter({ usedPercent: 0 }),
      },
    })
    const first = poolRequest(events)
    first.failure.message = USAGE_LIMIT.replace('42 min', '7 min')
    await handler(first, assert.fail)
    assert.equal(active, 'b')
    handler.clear('b')
    const retry = createCodexQuotaRetryHandler({
      usageReader: { read: async () => empty(160) }, now: () => clock,
      alternative: handler.alternative,
      wait: async ms => {
        waits.push(ms)
        clock += ms
        if (scenario === 'removed') accounts = [{id:'b'}]
        if (scenario === 'disabled') enabled = false
        if (scenario === 'cancelled') controller.abort()
        return true
      },
    })
    const input = { ...poolRequest(events, 2), signal: controller.signal }
    const result = await handler(input, () => retry(input, assert.fail))
    assert.equal(waits[0], 7 * 60000 + 10000)
    assert.equal(active, scenario === 'recovered' ? 'a' : 'b')
    assert.equal(result?.kind, scenario === 'cancelled' ? undefined : 'retry')
    if (!['recovered','cancelled'].includes(scenario)) assert.equal(waits.reduce((a,b) => a+b), 160 * 60000 + 10000)
  })
}

/** A harness whose switching is observable and whose clock the test owns. */
function harness({ accountsForTest = accounts, active = 'account-a', failure, enabled = true, now } = {}) {
  const events = []
  const switched = []
  const logged = []
  let current = active
  const clock = now ?? (() => 1_000_000)
  const agent = { session: { id: 'session-1', append: (type, data) => events.push({ type, data }) } }
  const failover = createAccountFailover({
    enabled: () => typeof enabled === 'function' ? enabled() : enabled,
    listAccounts: async () => accountsForTest,
    activeAccountId: async () => current,
    switchAccount: async id => { switched.push(id); current = id },
    modelsReady: async () => true,
    onSwitched: () => {},
    now: clock,
    log: { info: (...args) => logged.push(['info', ...args]), warn: (...args) => logged.push(['warn', ...args]) },
  })
  const run = (failure, { agentForTest = agent, sessionId = 'session-1', requestAccountId } = {}) => {
    agentForTest.session.id = sessionId
    return failover({ agent: agentForTest, turn: 1, step: 1, provider: 'openai-codex', failure, requestAccountId, signal: signal() }, async () => ({ kind: 'downstream' }))
  }
  return { failover, run, events, switched, logged, agent, current: () => current }
}

const payload = failure => ({ code: 'PI_AI_ERROR', ...failure })

test('external account switches cannot reuse failed accounts or bypass the step budget (#279)', async () => {
  let current = 'account-a'
  const switched = [], outcomes = []
  const agent = { session: { id: 'parallel', append() {} } }
  const handler = createAccountFailover({ listAccounts: async () => accounts.slice(0, 2), activeAccountId: async () => current,
    switchAccount: async id => { current = id; switched.push(id) }, modelReadyMs: 0 })
  for (let index = 0; index < 20; index++) {
    const requestAccountId = index % 2 === 0 ? 'account-a' : 'account-b'
    if (index > 0) current = requestAccountId === 'account-a' ? 'account-b' : 'account-a'
    outcomes.push((await handler({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), requestAccountId }, async () => ({ kind: 'downstream' })))?.kind ?? 'terminal')
  }
  assert.deepEqual(outcomes, ['retry', ...Array(19).fill('terminal')])
  assert.deepEqual(switched, ['account-b'])
})

test('manual resets and account-pool growth do not replenish the shared retry budget (#279)', async () => {
  const pool = Array.from({ length: 20 }, (_, index) => ({ id: `a${index}` }))
  let current = 'a0'
  const handler = createAccountFailover({ listAccounts: async () => pool, activeAccountId: async () => current,
    switchAccount: async id => { current = id }, modelReadyMs: 0 })
  const agent = { session: { id: 'bounded', append() {} } }, outcomes = []
  for (let index = 0; index < 12; index++) {
    outcomes.push((await handler({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: { code: 'QUOTA' } }, async () => ({ kind: 'downstream' })))?.kind ?? 'terminal')
    handler.clear()
  }
  assert.equal(outcomes.filter(value => value === 'retry').length, MAX_FAILOVER_RETRIES)
})

test('budget capacity fails closed and completed turns release it without evicting active steps (#279)', async () => {
  const handler = createAccountFailover({ listAccounts: async () => [accounts[0]], activeAccountId: async () => 'account-a', switchAccount: async () => {}, maxRecoveries: 2, modelReadyMs: 0 })
  const agent = { session: { id: 'bounded-store', append() {} } }
  const run = turn => handler({ agent, turn, step: 1, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }) }, async () => ({ kind: 'downstream' }))
  assert.equal((await run(1)).kind, 'retry')
  assert.equal((await run(2)).kind, 'retry')
  assert.equal(await run(3), undefined)
  assert.equal(await run(1), undefined)
  handler.endTurn({ sessionId: agent.session.id, turn: 2 })
  assert.equal((await run(3)).kind, 'retry')
  assert.equal(await run(1), undefined)
})

test('success and other failures break capacity streaks (#279)', async () => {
  const { failover, run, switched } = harness()
  assert.equal((await run(payload({ message: CAPACITY }))).kind, 'downstream')
  failover.succeeded({ sessionId: 'session-1', accountId: 'account-a' })
  assert.equal((await run(payload({ message: CAPACITY }))).kind, 'downstream')
  await run({ code: 'AUTH', message: 'sign in required' })
  assert.equal((await run(payload({ message: CAPACITY }))).kind, 'downstream')
  assert.deepEqual(switched, [])
})

test('concurrent refusals share one switch; duplicate delivery cannot spend the same step twice (#279)', async () => {
  let current = 'account-a', release
  const pending = new Promise(resolve => { release = resolve }), switched = []
  const handler = createAccountFailover({ listAccounts: async () => { await pending; return accounts }, activeAccountId: async () => current,
    switchAccount: async id => { switched.push(id); current = id }, modelReadyMs: 0 })
  const run = id => handler({ agent: { session: { id, append() {} } }, turn: 1, step: 1, provider: 'openai-codex', requestAccountId: 'account-a', failure: { code: 'QUOTA' } }, async () => ({ kind: 'downstream' }))
  const a = run('a'), b = run('b'), duplicate = run('a')
  release()
  assert.deepEqual((await Promise.all([a, b, duplicate])).map(value => value?.kind), ['retry', 'retry', undefined])
  assert.deepEqual(switched, ['account-b'])
})

test('turn cancellation and switching the feature off while queued cannot change accounts (#279)', async () => {
  for (const stop of ['abort', 'disable', 'manual-reset']) {
    let enabled = true, release, writes = 0
    const controller = new AbortController(), pending = new Promise(resolve => { release = resolve })
    const handler = createAccountFailover({ enabled: () => enabled, listAccounts: async () => { await pending; return accounts },
      activeAccountId: async () => 'account-a', switchAccount: async () => { writes++ }, modelReadyMs: 0 })
    const outcome = handler({ agent: { session: { id: stop, append() {} } }, turn: 1, step: 1, provider: 'openai-codex', failure: { code: 'QUOTA' }, signal: controller.signal }, async () => ({ kind: 'downstream' }))
    await new Promise(resolve => setImmediate(resolve))
    if (stop === 'abort') controller.abort(); else if (stop === 'disable') enabled = false; else handler.clear()
    release()
    assert.equal(await outcome, undefined)
    assert.equal(writes, 0)
  }
})

test('rotations and an in-place retry share one replayable policy chain (#313)', async () => {
  const { run, events, switched } = harness()
  const exhausted = payload({ message: USAGE_LIMIT, status: 429 })
  const invited = payload({ message: UPSTREAM_ASKED_RETRY })
  for (const failure of [exhausted, exhausted, invited]) {
    assert.deepEqual(await run(failure), { kind: 'retry' })
  }
  assert.equal(await run(invited), undefined)
  assert.deepEqual(switched, ['account-b', 'account-c'])
  const { retryId } = events[0].data
  assert.match(retryId, /^codex-account-/u)
  assert.deepEqual(events.map(event => event.data.retry), [1, 2, 3])
  for (const { data } of events) {
    assert.equal(data.retryId, retryId)
    assert.equal(data.policyKey, retryId)
    assert.equal(data.maxRetries, MAX_FAILOVER_RETRIES)
  }
})

test('unpublished retries spend budget but do not skip a policy attempt (#313)', async () => {
  for (const stop of ['abort', 'reject']) {
    const controller = new AbortController()
    const events = []
    const pool = Array.from({ length: 5 }, (_, i) => ({ id: `a${i}` }))
    let current = 'a0'
    const handler = createAccountFailover({
      listAccounts: async () => pool,
      activeAccountId: async () => current,
      switchAccount: async id => { current = id },
      modelsReady: async () => { if (stop === 'abort' && current === 'a2') controller.abort() },
    })
    const agent = { session: { id: 'unpublished', append(type, data) {
      if (stop === 'reject' && current === 'a2') throw new Error('rejected')
      events.push(data)
    } } }
    const run = signal => handler({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: { code: 'QUOTA' }, signal }, async () => assert.fail())
    assert.equal((await run()).kind, 'retry')
    assert.equal(await run(controller.signal), undefined)
    assert.equal((await run()).kind, 'retry')
    assert.equal(await run(), undefined)
    assert.deepEqual(events.map(event => event.retry), [1, 2])
    assert.equal(events[0].retryId, events[1].retryId)
  }
})

test('publishAccountRetry validates missing, empty, and exhausted slots safely (#313)', () => {
  const appended = []
  const agent = { session: { append: (_type, data) => appended.push(data) } }
  const base = { agent, turn: 1, step: 1, provider: 'openai-codex', failure: { code: 'QUOTA' }, family: 'quota' }
  assert.equal(publishAccountRetry(base), true)
  assert.equal(appended[0].retry, 1)
  const emptySlot = {}
  assert.equal(publishAccountRetry({ ...base, slot: emptySlot }), true)
  assert.equal(emptySlot.publishedRetries, 1)
  assert.equal(appended[1].retry, 1)
  assert.equal(publishAccountRetry({ ...base, slot: { retryId: 'codex-account-x', publishedRetries: MAX_FAILOVER_RETRIES } }), false)
  assert.equal(appended.length, 2)
})

test('a confirmed usage limit moves the turn to the next signed-in account', async () => {
  const { run, switched, events } = harness()
  assert.deepEqual(await run(payload({ message: USAGE_LIMIT })), { kind: 'retry' })
  assert.deepEqual(switched, ['account-b'])
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'llm/retry')
  assert.match(events[0].data.failure.message, /retrying on another signed-in account/u)
  assert.equal(events[0].data.delayMs, 0)
})

test('quota and account-quota codes also move the turn', async () => {
  for (const code of ['QUOTA', 'ACCOUNT_QUOTA', 'QUOTA_EXCEEDED']) {
    const { run, switched } = harness()
    assert.deepEqual(await run({ code, message: 'any' }), { kind: 'retry' })
    assert.deepEqual(switched, ['account-b'])
  }
})

test('a late error is attributed to the account that sent the request, not the current vault account', async () => {
  const { run, switched, current } = harness({ active: 'account-b', accountsForTest: accounts.slice(0, 2) })
  // The request was sent with account-a. Before its response arrived, another
  // turn/manual switch made account-b active. Reusing the current account here
  // would incorrectly rotate back to the account that actually failed.
  assert.deepEqual(await run(payload({ message: USAGE_LIMIT }), { requestAccountId: 'account-a' }), { kind: 'retry' })
  assert.deepEqual(switched, [], 'the already-active replacement account is reused')
  assert.equal(current(), 'account-b')
})

test('a single capacity failure keeps the account; the second in a row moves it', async () => {
  const { run, switched } = harness()
  const downstream = { kind: 'downstream' }
  assert.deepEqual(await run(payload({ message: CAPACITY })), downstream)
  assert.deepEqual(switched, [])
  assert.deepEqual(await run(payload({ message: CAPACITY })), { kind: 'retry' })
  assert.deepEqual(switched, ['account-b'])
})

test('the capacity streak is per session and per account', async () => {
  const { run, switched } = harness()
  assert.deepEqual(await run(payload({ message: CAPACITY }), { sessionId: 'session-1' }), { kind: 'downstream' })
  // A second conversation on the same account must not finish the first one's streak.
  assert.deepEqual(await run(payload({ message: CAPACITY }), { sessionId: 'session-2' }), { kind: 'downstream' })
  assert.deepEqual(switched, [])
  assert.deepEqual(await run(payload({ message: CAPACITY }), { sessionId: 'session-1' }), { kind: 'retry' })
  assert.deepEqual(switched, ['account-b'])
})

test('a capacity streak that spans more than the window restarts', async () => {
  const minute = 60_000
  let clock = 1_000_000
  const { run, switched } = harness({ now: () => clock })
  assert.deepEqual(await run(payload({ message: CAPACITY })), { kind: 'downstream' })
  clock += 6 * minute
  assert.deepEqual(await run(payload({ message: CAPACITY })), { kind: 'downstream' })
  assert.deepEqual(switched, [])
})

test('a single signed-in account never rotates', async () => {
  const { run, switched, events } = harness({ accountsForTest: [accounts[0]] })
  assert.deepEqual(await run(payload({ message: USAGE_LIMIT })), { kind: 'downstream' })
  assert.deepEqual(switched, [])
  assert.deepEqual(events, [])
})

test('a spent failover budget does not delegate a new retry chain to the host (#279)', async () => {
  let current = 'account-a', delegated = 0
  const handler = createAccountFailover({ listAccounts: async () => accounts, activeAccountId: async () => current, switchAccount: async id => { current = id }, modelReadyMs: 0 })
  const input = { agent: { session: { id: 'no-second-chain', append() {} } }, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }) }
  const decisions = []
  for (let index = 0; index < 8; index++) decisions.push(await handler(input, async () => { delegated++; return { kind: 'retry' } }))
  assert.equal(decisions.filter(value => value?.kind === 'retry').length, 3)
  assert.equal(delegated, 0)
  assert.ok(decisions.slice(3).every(value => value === undefined))
})

test('the disabled switch restores the previous behavior exactly', async () => {
  const { run, switched } = harness({ enabled: false })
  assert.deepEqual(await run(payload({ message: USAGE_LIMIT })), { kind: 'downstream' })
  assert.deepEqual(switched, [])
})

test('failures that another account cannot fix are left alone', async () => {
  const { run, switched } = harness()
  for (const failure of [
    { code: 'ABORTED', message: 'aborted' },
    { code: 'AUTH', message: 'ChatGPT sign-in needs to be renewed' },
    { code: 'INVALID_REQUEST', message: 'invalid' },
    { code: 'CONTEXT_WINDOW_EXCEEDED', message: 'context length exceeded' },
    { code: 'EMPTY_RESPONSE', message: 'empty' },
    { code: 'SERVER', message: 'internal failure' },
    { code: 'PI_AI_ERROR', message: 'something else entirely' },
  ]) {
    assert.deepEqual(await run(failure), { kind: 'downstream' }, failure.code)
  }
  assert.deepEqual(switched, [])
})

test('a parked account is skipped in favor of one that can still serve', async () => {
  const { run, switched } = harness()
  await run(payload({ message: USAGE_LIMIT })) // parks account-a, moves to account-b
  assert.deepEqual(switched, ['account-b'])
})

test('when every other account is parked the original failure stands', async () => {
  // Park account-b by exhausting it, then exhaust account-a: no account can serve.
  let clock = 1_000_000
  let current = 'account-b'
  const switched = []
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => current,
    switchAccount: async id => { switched.push(id); current = id },
    now: () => clock,
  })
  const agent = { session: { id: 'session-1', append() {} } }
  const run = () => failover(
    { agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  // account-b parks itself and moves to account-c.
  assert.deepEqual(await run(), { kind: 'retry' })
  assert.equal(current, 'account-c')
  // account-c parks itself; account-a is still usable, so it moves there.
  assert.deepEqual(await run(), { kind: 'retry' })
  assert.equal(current, 'account-a')
  // account-a is now the only unblocked account and just failed. Both others are
  // parked, so the turn keeps its original failure instead of burning the retry.
  assert.deepEqual(await run(), undefined)
  assert.equal(current, 'account-a')
  assert.deepEqual(switched, ['account-c', 'account-a'])
})

test('rotation picks the account after the failing one and wraps around', async () => {
  assert.deepEqual(
    orderAccountCandidates({ accounts, failingId: 'account-b', parked: new Map(), now: 0 }).map(candidate => candidate.id),
    ['account-c', 'account-a', 'account-b'],
  )
  assert.deepEqual(
    orderAccountCandidates({ accounts, failingId: 'account-a', parked: new Map(), now: 0 }).map(candidate => candidate.id),
    ['account-b', 'account-c', 'account-a'],
  )
})

test('parked accounts go last and never precede a usable one', async () => {
  const parked = new Map([['account-b', 5_000]])
  const order = orderAccountCandidates({ accounts, failingId: 'account-a', parked, now: 1_000 })
  assert.deepEqual(order.map(candidate => candidate.id), ['account-c', 'account-b', 'account-a'])
  assert.deepEqual(order.map(candidate => candidate.parked), [false, true, false])
  // The account that just failed is never offered back as a parked candidate.
  const onlyFailingUsable = orderAccountCandidates({ accounts: accounts.slice(0, 2), failingId: 'account-a', parked: new Map([['account-a', 5_000]]), now: 1_000 })
  assert.deepEqual(onlyFailingUsable.map(candidate => candidate.id), ['account-b', 'account-a'])
})

test('an account park ends when the provider said it would', async () => {
  assert.equal(usageLimitParkMs({ message: USAGE_LIMIT }), 42 * 60_000)
  assert.equal(usageLimitParkMs({ message: 'You have hit your ChatGPT usage limit.' }), 10 * 60_000)
  // A bogus advertised wait cannot park forever or for less than a minute.
  assert.equal(usageLimitParkMs({ message: 'Try again in ~999999 min.' }), 6 * 60 * 60_000)
  // A zero-minute hint is not a usable wait; fall back to the bounded default.
  assert.equal(usageLimitParkMs({ message: 'Try again in ~0 min.' }), 10 * 60_000)
})

test('two simultaneous failures agree on one replacement account', async () => {
  const switched = []
  let current = 'account-a'
  const agents = [1, 2].map(index => ({ session: { id: `session-${index}`, append: () => {} } }))
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => current,
    switchAccount: async id => {
      // Yield between reads so both turns really do enter the decision together.
      await new Promise(resolve => setTimeout(resolve, 0))
      switched.push(id)
      current = id
    },
    now: () => 1_000_000,
  })
  const run = agent => failover(
    { agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  const results = await Promise.all(agents.map(run))
  assert.deepEqual(results, [{ kind: 'retry' }, { kind: 'retry' }])
  // One switch, chosen once: the second turn reuses it instead of advancing again.
  assert.deepEqual(switched, ['account-b'])
  assert.equal(current, 'account-b')
})

test('a failed switch falls back to the original failure instead of retrying blind', async () => {
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => 'account-a',
    switchAccount: async () => { throw new Error('vault is locked') },
    now: () => 1_000_000,
  })
  const agent = { session: { id: 'session-1', append() {} } }
  assert.deepEqual(
    await failover({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: signal() }, async () => ({ kind: 'downstream' })),
    { kind: 'downstream' },
  )
})

test('a host that rejects the retry notice leaves the original failure', async () => {
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => 'account-a',
    switchAccount: async () => {},
    now: () => 1_000_000,
  })
  const agent = { session: { id: 'session-1', append() { throw new Error('host rejected the event') } } }
  assert.deepEqual(
    await failover({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: signal() }, async () => ({ kind: 'downstream' })),
    undefined,
  )
})

test('a slow catalogue barely delays the retry, which the adapter then gates itself', async () => {
  const switched = []
  const started = Date.now()
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => 'account-a',
    switchAccount: async id => { switched.push(id) },
    // Never resolves: the bounded wait has to be what ends it.
    modelsReady: () => new Promise(() => {}),
    modelReadyMs: 25,
    now: () => 1_000_000,
  })
  const agent = { session: { id: 'session-1', append() {} } }
  assert.deepEqual(
    await failover({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: signal() }, async () => ({ kind: 'downstream' })),
    { kind: 'retry' },
  )
  assert.deepEqual(switched, ['account-b'])
  assert.ok(Date.now() - started < 2_000, 'the wait is bounded, not open-ended')
})

test('a catalogue failure is not a reason to withhold the retry', async () => {
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => 'account-a',
    switchAccount: async () => {},
    modelsReady: async () => { throw new Error('catalogue read failed') },
    now: () => 1_000_000,
  })
  const agent = { session: { id: 'session-1', append() {} } }
  assert.deepEqual(
    await failover({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: signal() }, async () => ({ kind: 'downstream' })),
    { kind: 'retry' },
  )
})

test('another provider is never routed through the account pool', async () => {
  const { failover, switched } = harness()
  assert.deepEqual(
    await failover({ agent: { session: { id: 's', append() {} } }, turn: 1, step: 1, provider: 'deepseek-official', failure: payload({ message: USAGE_LIMIT }), signal: signal() }, async () => ({ kind: 'downstream' })),
    { kind: 'downstream' },
  )
  assert.deepEqual(switched, [])
})

test('cancellation before handling never switches', async () => {
  const { failover, switched } = harness()
  const aborted = new AbortController()
  aborted.abort()
  assert.deepEqual(
    await failover({ agent: { session: { id: 's', append() {} } }, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: aborted.signal }, async () => ({ kind: 'downstream' })),
    { kind: 'downstream' },
  )
  assert.deepEqual(switched, [])
})

test('a parked account returns to the pool once its advertised reset has passed', async () => {
  let clock = 1_000_000
  const switched = []
  let current = 'account-a'
  const failover = createAccountFailover({
    listAccounts: async () => [{ id: 'account-a' }, { id: 'account-b' }],
    activeAccountId: async () => current,
    switchAccount: async id => { switched.push(id); current = id },
    now: () => clock,
  })
  const agent = { session: { id: 'session-1', append() {} } }
  const run = step => failover(
    { agent, turn: 1, step, provider: 'openai-codex', failure: payload({ message: USAGE_LIMIT }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  // The account that just failed is parked, so the next failure moves across.
  assert.deepEqual(await run(1), { kind: 'retry' })
  assert.deepEqual(switched, ['account-b'])
  // The provider advertised ~42 minutes; before then the spent account is skipped.
  clock += 41 * 60_000
  assert.deepEqual(await run(2), { kind: 'downstream' }, 'a parked account is never spent a retry')
  // After the advertised reset it is a first-class candidate again.
  clock += 2 * 60_000
  assert.deepEqual(await run(3), { kind: 'retry' })
  assert.deepEqual(switched, ['account-b', 'account-a'])
})

test('the capacity streak store reports its own bookkeeping', () => {
  const streaks = createCapacityStreaks({ streak: 3 })
  assert.deepEqual(streaks.observe({ sessionId: 's', accountId: 'a', now: 0 }), { count: 1, escalate: false })
  assert.deepEqual(streaks.observe({ sessionId: 's', accountId: 'a', now: 1 }), { count: 2, escalate: false })
  assert.deepEqual(streaks.observe({ sessionId: 's', accountId: 'a', now: 2 }), { count: 3, escalate: true })
  streaks.clear({ sessionId: 's', accountId: 'a' })
  assert.deepEqual(streaks.observe({ sessionId: 's', accountId: 'a', now: 3 }), { count: 1, escalate: false })
})

test('classification reads the provider text the transports actually send', () => {
  assert.equal(classifyFailoverFailure({ code: 'PI_AI_ERROR', message: USAGE_LIMIT }), 'quota')
  assert.equal(classifyFailoverFailure({ code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit.' }), 'quota')
  assert.equal(classifyFailoverFailure({ code: 'RATE_LIMIT', message: 'usage_limit_reached' }), 'quota')
  assert.equal(classifyFailoverFailure({ code: 'PI_AI_ERROR', message: CAPACITY }), 'capacity')
  assert.equal(classifyFailoverFailure({ code: 'SERVER', message: 'Our servers are currently overloaded. Please try again later.' }), 'capacity')
  assert.equal(classifyFailoverFailure({ code: 'RATE_LIMIT', message: 'servers are currently busy' }), 'capacity')
  assert.equal(classifyFailoverFailure({ code: 'SERVER', message: 'model is at capacity' }), 'capacity')
  // Load wording inside a code the transport never uses for load is not enough.
  assert.equal(classifyFailoverFailure({ code: 'PI_AI_ERROR', message: 'not a load message' }), undefined)
  assert.equal(classifyFailoverFailure(undefined), undefined)
  assert.equal(classifyFailoverFailure({}), undefined)
})

// The real refusal users hit: OpenAI answers a 5xx with an explicit invitation to
// retry. model-retry-hint.js files it as PI_AI_ERROR because a status was received,
// so DSH's own retry policy stops the turn and a two-failure rule could never run.
const UPSTREAM_ASKED_RETRY = 'Codex error: An error occurred while processing your request. You can retry your request, or contact us through our help center at help.openai.com if the error persists. Please include the request ID 392b492c-6c02-42f6-8a41-ebdd131048c9 in your message.'

test('a provider-invited retry rotates on the first failure instead of needing a second', async () => {
  const { run, switched, events } = harness()
  assert.deepEqual(await run(payload({ message: UPSTREAM_ASKED_RETRY })), { kind: 'retry' })
  assert.deepEqual(switched, ['account-b'], 'the pool moved immediately')
  assert.equal(events.length, 1)
  assert.match(events[0].data.failure.message, /another signed-in account/u)
})

test('the provider-invited retry is only recognised when the provider invited it', async () => {
  const { isTerminalProviderFailure } = await import('../src/account-failover.js')
  const invited = { code: 'PI_AI_ERROR', message: UPSTREAM_ASKED_RETRY }
  assert.equal(isTerminalProviderFailure(invited), true)
  // Same non-retryable code, but no invitation: keep the two-failure escalation.
  assert.equal(isTerminalProviderFailure({ code: 'PI_AI_ERROR', message: 'Selected model is at capacity.' }), false)
  // Quota never repeats on the same spent account; it moves instead.
  assert.equal(isTerminalProviderFailure({ code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit.' }), false)
  assert.equal(isTerminalProviderFailure({ code: 'AUTH', message: UPSTREAM_ASKED_RETRY }), false)
})

test('with one account an invited retry is spent in place, exactly once', async () => {
  const one = [{ id: 'account-a', label: 'Account 1' }]
  const events = []
  const agent = { session: { id: 'session-1', append: (type, data) => events.push({ type, data }) } }
  let switched = 0
  const failover = createAccountFailover({
    listAccounts: async () => one,
    activeAccountId: async () => 'account-a',
    switchAccount: async () => { switched++ },
    now: () => 1_000_000,
  })
  const run = () => failover(
    { agent, turn: 4, step: 2, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  assert.equal(switched, 0)
  assert.deepEqual(await run(), { kind: 'retry' })
  assert.match(events[0].data.failure.message, /retrying on the current account/u)
  // The budget is one per turn+step: a repeat of the same failure is now terminal.
  assert.deepEqual(await run(), undefined)
  assert.equal(events.length, 1)
})

test('the in-place budget is per step, so the next step still gets its own retry', async () => {
  const events = []
  const agent = { session: { id: 'session-1', append: (type, data) => events.push(data) } }
  const failover = createAccountFailover({
    listAccounts: async () => [{ id: 'account-a' }],
    activeAccountId: async () => 'account-a',
    switchAccount: async () => {},
    now: () => 1_000_000,
  })
  const run = step => failover(
    { agent, turn: 4, step, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  assert.deepEqual(await run(1), { kind: 'retry' })
  assert.deepEqual(await run(1), undefined)
  assert.deepEqual(await run(2), { kind: 'retry' }, 'a new step is a new request boundary')
  agent.session.id = 'session-2'
  assert.deepEqual(await run(2), { kind: 'retry' })
  assert.deepEqual(events.map(event => event.retry), [1, 1, 1])
  assert.equal(new Set(events.map(event => event.retryId)).size, 3)
})

test('an invited retry with several accounts does not silently reuse the spent one', async () => {
  const events = []
  const agent = { session: { id: 'session-1', append: (type, data) => events.push({ type, data }) } }
  const switched = []
  let current = 'account-a'
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => current,
    switchAccount: async id => { switched.push(id); current = id },
    now: () => 1_000_000,
  })
  assert.deepEqual(
    await failover({ agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), signal: signal() }, async () => ({ kind: 'downstream' })),
    { kind: 'retry' },
  )
  assert.deepEqual(switched, ['account-b'])
  assert.equal(events.length, 1)
})

test('the in-place retry respects the off switch', async () => {
  const failover = createAccountFailover({
    enabled: () => false,
    listAccounts: async () => [{ id: 'account-a' }],
    activeAccountId: async () => 'account-a',
    switchAccount: async () => {},
    now: () => 1_000_000,
  })
  assert.deepEqual(
    await failover({ agent: { session: { id: 's', append() {} } }, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), signal: signal() }, async () => ({ kind: 'downstream' })),
    { kind: 'downstream' },
  )
})

test('an invited retry stays spent for its step across repeated failures, never alternating back to a retry', async () => {
  // One account: there is nothing to rotate to, so every attempt is an in-place one.
  const { run, events } = harness({ accountsForTest: [{ id: 'account-a', label: 'Account 1' }] })
  const outcomes = []
  for (let attempt = 0; attempt < 4; attempt++) outcomes.push((await run(payload({ message: UPSTREAM_ASKED_RETRY })))?.kind ?? 'terminal')
  // A single attempt per turn+step: the first failure retries, every later one of
  // the same step falls through. The old code re-armed the budget every other call.
  assert.deepEqual(outcomes, ['retry', 'terminal', 'terminal', 'terminal'])
  assert.equal(events.length, 1)
})

test('an invited retry still gets its in-place attempt when the rotation itself cannot switch', async () => {
  const events = []
  const agent = { session: { id: 'session-1', append: (type, data) => events.push({ type, data }) } }
  const failover = createAccountFailover({
    listAccounts: async () => [{ id: 'account-a' }, { id: 'account-b' }],
    activeAccountId: async () => 'account-a',
    switchAccount: async () => { throw new Error('vault is locked') },
    now: () => 1_000_000,
  })
  const outcome = await failover(
    { agent, turn: 9, step: 1, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  assert.deepEqual(outcome, { kind: 'retry' }, 'a failed switch must not strand an invited retry')
  assert.equal(events.length, 1)
  assert.match(events[0].data.failure.message, /retrying on the current account/u)
})

test('a provider outage cannot rotate the pool forever', async () => {
  // The host re-runs the step for every `{ kind: 'retry' }` and puts no cap on
  // those rounds, so a provider that keeps answering with an invited retry would
  // otherwise ping-pong a three-account pool without end. Each account is left
  // once, then the same-account attempt, then the original failure stands.
  const switched = []
  let current = 'account-a'
  const events = []
  const agent = { session: { id: 'session-1', append: (type, data) => events.push({ type, data }) } }
  const failover = createAccountFailover({
    listAccounts: async () => accounts,
    activeAccountId: async () => current,
    switchAccount: async id => { switched.push(id); current = id },
    now: () => 1_000_000,
  })
  const run = () => failover(
    { agent, turn: 1, step: 1, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  const outcomes = []
  for (let attempt = 0; attempt < 6; attempt++) outcomes.push((await run())?.kind ?? 'terminal')
  assert.deepEqual(outcomes, ['retry', 'retry', 'retry', 'terminal', 'terminal', 'terminal'])
  assert.deepEqual(switched, ['account-b', 'account-c'], 'each account is left at most once')
  assert.equal(events.length, 3, 'two rotations and one in-place attempt, no more notices')
})

test('the repeat budget is per conversation, so a parallel turn keeps its own', async () => {
  const events = []
  const failover = createAccountFailover({
    listAccounts: async () => [{ id: 'account-a' }],
    activeAccountId: async () => 'account-a',
    switchAccount: async () => {},
    now: () => 1_000_000,
  })
  const agentFor = id => ({ session: { id, append: () => events.push(id) } })
  const run = id => failover(
    { agent: agentFor(id), turn: 7, step: 3, provider: 'openai-codex', failure: payload({ message: UPSTREAM_ASKED_RETRY }), signal: signal() },
    async () => ({ kind: 'downstream' }),
  )
  // Turn numbers restart at 1 for every agent, so an agent-blind key would let one
  // conversation swallow the other's only attempt.
  assert.deepEqual(await run('session-1'), { kind: 'retry' })
  assert.deepEqual(await run('session-2'), { kind: 'retry' })
  // Each conversation still spends its attempt exactly once.
  assert.deepEqual(await run('session-1'), undefined)
  assert.deepEqual(await run('session-2'), undefined)
})
