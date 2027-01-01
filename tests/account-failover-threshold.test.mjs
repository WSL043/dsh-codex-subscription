import assert from 'node:assert/strict'
import test from 'node:test'

import { createAccountFailover } from '../src/account-failover.js'
import { createPassiveQuotaStore, DEFAULT_PASSIVE_QUOTA_TTL_MS, parseQuotaHeaders } from '../src/passive-quota.js'
import { registerPluginFailoverWiring } from '../src/plugin-failover-wiring.js'
import { createCodexUsageReader } from '../src/usage.js'
import {
  ACCOUNT_FAILOVER_FIELD,
  ACCOUNT_FAILOVER_THRESHOLD_FIELD,
  normalizeAccountFailoverThreshold,
  validAccountFailoverThreshold,
} from '../src/settings-contract.js'

const usageSnapshot = (fetchedAt, windows, extra = {}) => ({
  fetchedAt,
  rateLimits: [{ id: 'codex', windows }],
  ...extra,
})

test('parseQuotaHeaders extracts primary/secondary Codex headers and ignores invalid values', () => {
  const now = Date.UTC(2027, 0, 1, 12, 0, 0)
  const headers = new Headers({
    'x-codex-primary-used-percent': '82.5',
    'x-codex-primary-window-minutes': '300',
    'x-codex-primary-reset-at': String(Math.floor(now / 1000) + 3600),
    'x-codex-secondary-used-percent': '40',
    'x-codex-secondary-window-minutes': '10080',
    'x-codex-secondary-reset-after-seconds': '7200',
  })
  const parsed = parseQuotaHeaders(headers, now)
  assert.equal(parsed.length, 2)
  assert.deepEqual(parsed[0], {
    slot: 'primary',
    windowSeconds: 18_000,
    usedPercent: 82.5,
    resetsAt: Math.floor(now / 1000) + 3600,
    observedAt: now,
  })
  assert.deepEqual(parsed[1], {
    slot: 'secondary',
    windowSeconds: 604_800,
    usedPercent: 40,
    resetsAt: Math.floor(now / 1000) + 7200,
    observedAt: now,
  })
  // Malformed or out-of-range values are safely dropped.
  assert.deepEqual(parseQuotaHeaders({
    'x-codex-primary-used-percent': '150',
    'x-codex-secondary-used-percent': 'NaN',
  }, now), [])
})

test('passive quota store preserves per-window freshness, rejects stale/partial target coverage, and survives switches', () => {
  let now = Date.UTC(2027, 0, 1, 12, 0, 0)
  const store = createPassiveQuotaStore({ now: () => now })

  // Full authoritative snapshot with 5h + weekly windows.
  store.observeUsage('acct-a', usageSnapshot(now, [
    { windowSeconds: 18_000, usedPercent: 25, resetsAt: now / 1000 + 3600 },
    { windowSeconds: 604_800, usedPercent: 91, resetsAt: now / 1000 + 86_400 },
  ]))
  // 4 minutes later, partial SSE header only carries 5h = 30%. Weekly 91% must NOT be wiped or renewed!
  now += 4 * 60_000
  store.observeHeaders('acct-a', {
    'x-codex-primary-used-percent': '30',
    'x-codex-primary-window-minutes': '300',
    'x-codex-primary-reset-at': String(now / 1000 + 3360),
  }, now)
  let health = store.health('acct-a', now)
  assert.equal(health.used, 91)
  assert.equal(health.complete, true)

  // 2 minutes later (6 min since original weekly observation): weekly is stale (> 5m), 5h is still fresh (2m).
  // Account is NO LONGER complete for target selection!
  now += 2 * 60_000
  health = store.health('acct-a', now)
  assert.equal(health.used, 30)
  assert.equal(health.complete, false)

  // Out-of-order delayed observation must not overwrite newer window reading.
  store.observeUsage('acct-a', usageSnapshot(now - 3 * 60_000, [
    { windowSeconds: 18_000, usedPercent: 10, resetsAt: now / 1000 + 3600 },
  ]))
  assert.equal(store.health('acct-a', now).used, 30)

  // Partial single-window header on an account with unknown plan shape is incomplete as a target.
  store.observeHeaders('acct-b', {
    'x-codex-primary-used-percent': '12',
    'x-codex-primary-window-minutes': '300',
  }, now)
  const partialB = store.health('acct-b', now)
  assert.equal(partialB.used, 12)
  assert.equal(partialB.complete, false)

  // Single-window plan established via authoritative /wham/usage IS complete.
  store.observeUsage('acct-c', usageSnapshot(now, [
    { windowSeconds: 604_800, usedPercent: 18, resetsAt: now / 1000 + 86_400 },
  ]))
  const singleC = store.health('acct-c', now)
  assert.equal(singleC.used, 18)
  assert.equal(singleC.complete, true)

  // Expired window drops out naturally after resetsAt.
  now += 90_000 * 1000
  assert.deepEqual(store.health('acct-c', now), {})

  // remove() and clear() clean up cleanly.
  store.observeUsage('acct-d', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 10, resetsAt: now / 1000 + 3600 }]))
  store.remove('acct-d')
  assert.deepEqual(store.health('acct-d', now), {})
  store.observeUsage('acct-e', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 10, resetsAt: now / 1000 + 3600 }]))
  store.clear()
  assert.deepEqual(store.health('acct-e', now), {})
})

test('usageReader onObserved fires only on real fetches, never on cache hits', async () => {
  let now = Date.UTC(2027, 0, 1, 12, 0, 0)
  const observed = []
  let fetchCount = 0
  const reader = createCodexUsageReader({
    getAuth: async () => ({ auth: { apiKey: 'tok-a' } }),
    readCredential: async () => ({ type: 'oauth', access: 'tok-a', accountId: 'chatgpt-acct-a' }),
    fetch: async () => {
      fetchCount += 1
      return new Response(JSON.stringify({
        rate_limit: { primary_window: { used_percent: 42, limit_window_seconds: 18_000, reset_at: Math.floor(now / 1000) + 3600 } },
      }), { status: 200 })
    },
    now: () => now,
    onObserved: entry => observed.push(entry),
  })
  const first = await reader.read()
  now += 10_000
  const second = await reader.read()
  assert.equal(fetchCount, 1)
  assert.equal(observed.length, 1)
  assert.equal(observed[0].access, 'tok-a')
  assert.equal(second.fetchedAt, first.fetchedAt, 'cache hit must preserve original fetchedAt')
})

test('threshold rebalance chooses lowest fresh complete target, never probes network, and never bounces', async () => {
  let now = Date.UTC(2027, 0, 1, 12, 0, 0)
  const passiveQuota = createPassiveQuotaStore({ now: () => now })
  let active = 'a'
  let threshold = 80
  let failoverEnabled = true
  let readerCalls = 0
  const switches = []
  const accounts = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  const failover = createAccountFailover({
    accountUsageReader: {
      readAll() { readerCalls += 1; throw new Error('must not be called') },
      readAccount() { readerCalls += 1; throw new Error('must not be called') },
    },
    passiveQuota,
    enabled: () => failoverEnabled,
    threshold: () => threshold,
    listAccounts: async () => accounts,
    activeAccountId: async () => active,
    switchAccount: async (id, options) => {
      if (options?.expectedActiveId && options.expectedActiveId !== active) return false
      active = id
      return true
    },
    onSwitched: (from, to, cause, meta) => switches.push({ from, to, cause, meta }),
    now: () => now,
  })

  // Active A at 79% < 80%: stay on A.
  passiveQuota.observeUsage('a', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 79, resetsAt: now / 1000 + 3600 }]))
  passiveQuota.observeUsage('b', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 20, resetsAt: now / 1000 + 3600 }]))
  assert.equal(await failover.rebalance({ accountId: 'a' }), false)
  assert.equal(active, 'a')

  // Active A reaches 82%, B is unknown/stale, C is 35%: pick C.
  passiveQuota.observeUsage('a', usageSnapshot(now + 1000, [{ windowSeconds: 18_000, usedPercent: 82, resetsAt: now / 1000 + 3600 }]))
  passiveQuota.remove('b')
  passiveQuota.observeUsage('c', usageSnapshot(now + 1000, [{ windowSeconds: 18_000, usedPercent: 35, resetsAt: now / 1000 + 3600 }]))
  now += 1000
  assert.equal(await failover.rebalance({ accountId: 'a' }), true)
  assert.equal(active, 'c')
  assert.deepEqual(switches, [{ from: 'a', to: 'c', cause: 'threshold', meta: { threshold: 80 } }])

  // Now C reaches 85%: A is still 82% (>= 80%), B is unknown -> MUST stay on C (zero bounce!).
  passiveQuota.observeUsage('c', usageSnapshot(now + 1000, [{ windowSeconds: 18_000, usedPercent: 85, resetsAt: now / 1000 + 3600 }]))
  now += 1000
  assert.equal(await failover.rebalance({ accountId: 'c' }), false)
  assert.equal(active, 'c')

  // Unknown targets alone cannot trigger a switch even when active is 90%.
  passiveQuota.remove('a')
  passiveQuota.observeUsage('c', usageSnapshot(now + 1000, [{ windowSeconds: 18_000, usedPercent: 90, resetsAt: now / 1000 + 3600 }]))
  now += 1000
  assert.equal(await failover.rebalance({ accountId: 'c' }), false)
  assert.equal(active, 'c')

  // Stale reading (> TTL) on target B cannot be chosen.
  passiveQuota.observeUsage('b', usageSnapshot(now - DEFAULT_PASSIVE_QUOTA_TTL_MS - 1000, [{ windowSeconds: 18_000, usedPercent: 5, resetsAt: now / 1000 + 3600 }]))
  assert.equal(await failover.rebalance({ accountId: 'c' }), false)

  // Disabled parent or threshold = 0 never switches.
  passiveQuota.observeUsage('b', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 5, resetsAt: now / 1000 + 3600 }]))
  failoverEnabled = false
  assert.equal(await failover.rebalance({ accountId: 'c' }), false)
  failoverEnabled = true
  threshold = 0
  assert.equal(await failover.rebalance({ accountId: 'c' }), false)
  assert.equal(readerCalls, 0, 'proactive threshold logic must never invoke usage readers')
})

test('concurrent completions and manual A -> B -> A selection cannot double-switch or supersede user intent', async () => {
  const now = Date.UTC(2027, 0, 1, 12, 0, 0)
  const passiveQuota = createPassiveQuotaStore({ now: () => now })
  passiveQuota.observeUsage('a', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 85, resetsAt: now / 1000 + 3600 }]))
  passiveQuota.observeUsage('b', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 10, resetsAt: now / 1000 + 3600 }]))
  passiveQuota.observeUsage('c', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 15, resetsAt: now / 1000 + 3600 }]))

  let active = 'a'
  let releaseFirst
  const firstSwitchStarted = new Promise(resolve => { releaseFirst = resolve })
  let unblockSwitch
  const switchGate = new Promise(resolve => { unblockSwitch = resolve })
  const switches = []

  const failover = createAccountFailover({
    passiveQuota,
    enabled: () => true,
    threshold: () => 80,
    listAccounts: async () => [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    activeAccountId: async () => active,
    switchAccount: async (id, options) => {
      if (options?.expectedActiveId && options.expectedActiveId !== active) return false
      releaseFirst()
      await switchGate
      active = id
      return true
    },
    onSwitched: (from, to, cause) => switches.push({ from, to, cause }),
    now: () => now,
  })

  const epoch = failover.generation()
  const p1 = failover.rebalance({ accountId: 'a', epoch })
  await firstSwitchStarted
  const p2 = failover.rebalance({ accountId: 'a', epoch })
  unblockSwitch()
  const [r1, r2] = await Promise.all([p1, p2])
  assert.equal(r1, true)
  assert.equal(r2, false)
  assert.equal(active, 'b')
  assert.equal(switches.length, 1)

  // Manual A -> B -> A selection bumps generation; stale epoch rebalance is rejected.
  const staleEpoch = failover.generation()
  failover.clear('a')
  active = 'a'
  assert.equal(await failover.rebalance({ accountId: 'a', epoch: staleEpoch }), false)
  assert.equal(active, 'a')
})

test('plugin failover wiring triggers threshold rebalance after unpinned Codex turns only, never for pinned or failed-over turns', async () => {
  const now = Date.now()
  const passiveQuota = createPassiveQuotaStore({ now: () => now })
  passiveQuota.observeUsage('a', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 85, resetsAt: now / 1000 + 3600 }]))
  passiveQuota.observeUsage('b', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 10, resetsAt: now / 1000 + 3600 }]))

  const listeners = new Map()
  const emit = async (name, ...args) => {
    for (const fn of listeners.get(name) ?? []) await fn(...args)
  }
  const ctx = {
    get: () => ({ runtimeVersion: '0.4.0-rc.2' }),
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(fn)
      return () => {}
    },
    effect: () => {},
  }
  let active = 'a'
  const autoSwitches = []
  const requestAccountBySession = new Map()
  registerPluginFailoverWiring({
    ctx,
    settings: {
      get: () => ({ [ACCOUNT_FAILOVER_FIELD]: true, [ACCOUNT_FAILOVER_THRESHOLD_FIELD]: 80 }),
      watch: () => () => {},
    },
    accountVault: {
      list: async () => [{ id: 'a', active: active === 'a' }, { id: 'b', active: active === 'b' }],
      activeId: async () => active,
      select: async (id, options) => {
        if (options?.expectedActiveId && options.expectedActiveId !== active) return false
        active = id
        return true
      },
    },
    modelCatalog: { revision: () => 1, getModels: () => [{ id: 'gpt-6-astra' }], clear: () => {}, refresh: async () => {} },
    passiveQuota,
    requestAccountBySession,
    onAutoSwitch: (from, to, cause, meta) => autoSwitches.push({ from, to, cause, meta }),
    diagnosticLog: { info: () => {}, warn: () => {} },
  })

  // 1. Pinned session must NOT switch globally.
  const pinnedSession = { id: 'sess-pin' }
  const pinnedAgent = { session: pinnedSession }
  await emit('agent/request', { agent: pinnedAgent, turn: 1, step: 0 }, async () => {})
  requestAccountBySession.get('sess-pin').pin = 'a'
  await emit('session/event', pinnedSession, { type: 'assistant/message', data: { turn: 1, step: 0, message: { source: { provider: 'openai-codex' } } } })
  await emit('agent/turn-stopping', { agent: pinnedAgent, turn: 1 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(active, 'a')
  assert.equal(autoSwitches.length, 0)

  // 2. Unrelated provider turn must NOT switch.
  const otherSession = { id: 'sess-other' }
  const otherAgent = { session: otherSession }
  await emit('agent/request', { agent: otherAgent, turn: 1, step: 0 }, async () => {})
  await emit('session/event', otherSession, { type: 'assistant/message', data: { turn: 1, step: 0, message: { source: { provider: 'deepseek' } } } })
  await emit('agent/turn-stopping', { agent: otherAgent, turn: 1 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(active, 'a')
  assert.equal(autoSwitches.length, 0)

  // 3. Unpinned Codex turn finishes cleanly -> triggers threshold switch A -> B!
  const normalSession = { id: 'sess-ok' }
  const normalAgent = { session: normalSession }
  await emit('agent/request', { agent: normalAgent, turn: 1, step: 0 }, async () => {})
  await emit('session/event', normalSession, { type: 'assistant/message', data: { turn: 1, step: 0, message: { source: { provider: 'openai-codex' } } } })
  await emit('agent/turn-stopping', { agent: normalAgent, turn: 1 })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(active, 'b')
  assert.deepEqual(autoSwitches, [{ from: 'a', to: 'b', cause: 'threshold', meta: { threshold: 80 } }])
})

test('settings contract validates accountFailoverThreshold strictly as 0..99 integer', () => {
  assert.equal(validAccountFailoverThreshold(0), true)
  assert.equal(validAccountFailoverThreshold(80), true)
  assert.equal(validAccountFailoverThreshold(99), true)
  for (const bad of [-1, 100, 80.5, '80', null, undefined, NaN, Infinity]) {
    assert.equal(validAccountFailoverThreshold(bad), false)
    assert.equal(normalizeAccountFailoverThreshold(bad), 0)
  }
})

test('passive quota store reconciles duration/durationless primary aliases, preserves higher unexpired windows, and records definitive read errors', () => {
  let now = Date.UTC(2027, 0, 1, 12, 0, 0)
  const store = createPassiveQuotaStore({ now: () => now })

  // Same primary window observed first with duration, then without: MUST NOT become complete without secondary!
  store.observeHeaders('acct-dup', { 'x-codex-primary-used-percent': '20', 'x-codex-primary-window-minutes': '300' }, now)
  store.observeHeaders('acct-dup', { 'x-codex-primary-used-percent': '25' }, now + 1000)
  const dupHealth = store.health('acct-dup', now + 1000)
  assert.equal(dupHealth.used, 25)
  assert.equal(dupHealth.complete, false)

  // Adding a distinct secondary header establishes complete coverage for unknown plan shape.
  store.observeHeaders('acct-dup', { 'x-codex-secondary-used-percent': '10', 'x-codex-secondary-window-minutes': '10080' }, now + 2000)
  assert.equal(store.health('acct-dup', now + 2000).complete, true)

  // A partial /wham/usage omitting weekly must NOT erase a fresh 91% weekly reading.
  store.observeUsage('acct-part', usageSnapshot(now, [
    { windowSeconds: 18_000, usedPercent: 20, resetsAt: now / 1000 + 3600 },
    { windowSeconds: 604_800, usedPercent: 91, resetsAt: now / 1000 + 86_400 },
  ]))
  now += 5000
  store.observeUsage('acct-part', usageSnapshot(now, [
    { windowSeconds: 18_000, usedPercent: 25, resetsAt: now / 1000 + 3600 },
  ]))
  assert.equal(store.health('acct-part', now).used, 91)

  // Definitive proxy/access error immediately blocks a previously low-usage account.
  store.observeUsage('acct-err', usageSnapshot(now, [{ windowSeconds: 18_000, usedPercent: 5, resetsAt: now / 1000 + 3600 }]))
  assert.equal(store.health('acct-err', now).blocked, false)
  store.observeError('acct-err', 'Account proxy is unreachable', now + 1000)
  assert.equal(store.health('acct-err', now + 1000).blocked, true)
})
