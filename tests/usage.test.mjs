import assert from 'node:assert/strict'
import test from 'node:test'

import { createCodexUsageReader, parseCodexUsage } from '../src/usage.js'

test('usage parser retains disclosed fractional percentage precision', () => {
  const parsed = parseCodexUsage({ rate_limit: { primary_window: { used_percent: 12.3456, limit_window_seconds: 18000 } } })
  assert.equal(parsed.rateLimits[0].windows[0].usedPercent, 12.3456)
  assert.ok(Math.abs(parsed.rateLimits[0].windows[0].remainingPercent - 87.6544) < 1e-10)
})

test('usage parser returns secret-free remaining quota windows and exact disclosed balances', () => {
  const parsed = parseCodexUsage({
    rate_limit: {
      primary_window: {
        used_percent: 25,
        limit_window_seconds: 18_000,
        reset_after_seconds: 3_600,
        reset_at: 1_800_003_600,
      },
      secondary_window: {
        used_percent: 80,
        limit_window_seconds: 604_800,
        reset_after_seconds: 86_400,
        reset_at: 1_800_086_400,
      },
    },
    additional_rate_limits: [{
      metered_feature: 'code_review',
      limit_name: 'Code review',
      rate_limit: {
        primary_window: {
          used_percent: 10,
          limit_window_seconds: 86_400,
          reset_after_seconds: 7_200,
          reset_at: 1_800_007_200,
        },
      },
    }],
    credits: { has_credits: true, unlimited: false, balance: '12.50' },
    spend_control: {
      reached: false,
      individual_limit: {
        limit: '100',
        used: '35',
        remaining: '65',
        remaining_percent: 65,
        reset_at: 1_802_592_000,
      },
    },
    rate_limit_reset_credits: {
      available_count: 2,
      credits: [
        { id: 'later-secret', status: 'available', expires_at: 1_800_007_200 },
        { id: 'earlier-secret', status: 'available', expires_at: 1_800_003_600 },
      ],
    },
    access_token: 'must-not-leak',
  })
  assert.deepEqual(parsed.rateLimits[0].windows, [
    {
      usedPercent: 25,
      remainingPercent: 75,
      windowSeconds: 18_000,
      resetsAt: 1_800_003_600,
    },
    {
      usedPercent: 80,
      remainingPercent: 20,
      windowSeconds: 604_800,
      resetsAt: 1_800_086_400,
    },
  ])
  assert.equal(parsed.rateLimits[1].id, 'code_review')
  assert.deepEqual(parsed.credits, { unlimited: false, balance: '12.50' })
  assert.deepEqual(parsed.individualLimit, {
    limit: '100',
    used: '35',
    remainingPercent: 65,
    resetsAt: 1_802_592_000,
  })
  assert.equal(parsed.spendControlReached, false)
  assert.deepEqual(parsed.resetCredits, {
    availableCount: 2,
    credits: [{ expiresAt: 1_800_007_200_000 }, { expiresAt: 1_800_003_600_000 }],
    nextExpiresAt: 1_800_003_600_000,
  })
  assert.doesNotMatch(JSON.stringify(parsed), /must-not-leak|access_token/)
})

test('usage parser preserves the legacy standalone code-review bucket', () => {
  const parsed = parseCodexUsage({
    code_review_rate_limit: {
      primary_window: { used_percent: 20, limit_window_seconds: 604_800 },
    },
  })
  assert.deepEqual(parsed.rateLimits, [{
    id: 'code_review',
    name: 'Code review',
    windows: [{ usedPercent: 20, remainingPercent: 80, windowSeconds: 604_800 }],
  }])
})

test('usage parser keeps current weekly-only Codex and Spark buckets without inventing a short window', () => {
  const parsed = parseCodexUsage({
    rate_limit: {
      primary_window: {
        used_percent: 34,
        limit_window_seconds: 604_800,
        reset_at: 1_800_086_400,
      },
    },
    additional_rate_limits: [{
      metered_feature: 'codex_bengalfox',
      limit_name: 'GPT-5.3-Codex-Spark',
      rate_limit: {
        primary_window: {
          used_percent: 12,
          limit_window_seconds: 604_800,
          reset_at: 1_800_172_800,
        },
      },
    }],
  })

  assert.deepEqual(parsed.rateLimits, [
    {
      id: 'codex',
      name: 'Codex',
      windows: [{
        usedPercent: 34,
        remainingPercent: 66,
        windowSeconds: 604_800,
        resetsAt: 1_800_086_400,
      }],
    },
    {
      id: 'codex_bengalfox',
      name: 'GPT-5.3-Codex-Spark',
      windows: [{
        usedPercent: 12,
        remainingPercent: 88,
        windowSeconds: 604_800,
        resetsAt: 1_800_172_800,
      }],
    },
  ])
})

test('usage parser automatically exposes a short window when the backend returns it again', () => {
  const parsed = parseCodexUsage({
    rate_limit: {
      primary_window: { used_percent: 5, limit_window_seconds: 18_000 },
      secondary_window: { used_percent: 20, limit_window_seconds: 604_800 },
    },
  })
  assert.deepEqual(parsed.rateLimits[0].windows.map(window => window.windowSeconds), [18_000, 604_800])
})

test('usage parser fails closed on malformed provider values', () => {
  assert.throws(() => parseCodexUsage({ rate_limit: { primary_window: { used_percent: 101, limit_window_seconds: 1 } } }), /percentage/i)
  assert.throws(() => parseCodexUsage({ rate_limit: { primary_window: { used_percent: 1, limit_window_seconds: 1, reset_at: 'soon' } } }), /reset time/i)
  assert.throws(() => parseCodexUsage({ additional_rate_limits: {} }), /additional/i)
  assert.throws(() => parseCodexUsage({ credits: { has_credits: true, unlimited: false, balance: 'NaN' } }), /balance/i)
  assert.throws(() => parseCodexUsage({ spend_control: { reached: 'yes' } }), /spend-control/i)
  assert.throws(() => parseCodexUsage({ rate_limit_reset_credits: { available_count: -1 } }), /reset credit/i)
})

test('usage reader is single-flight, short cached, and never exposes bearer or account id', async () => {
  let now = 1_000
  let requests = 0
  let release
  const pending = new Promise(resolve => { release = resolve })
  const seen = []
  const reader = createCodexUsageReader({
    now: () => now,
    ttlMs: 60_000,
    async getAuth() { return { auth: { apiKey: 'bearer-secret' } } },
    async readCredential() { return { type: 'oauth', access: 'bearer-secret', accountId: 'account-secret' } },
    async fetch(url, init) {
      requests += 1
      seen.push({ url, init })
      await pending
      return {
        ok: true,
        async json() {
          return {
            rate_limit: {
              primary_window: { used_percent: 25, limit_window_seconds: 18_000 },
            },
          }
        },
      }
    },
  })

  const first = reader.read()
  const concurrent = reader.read()
  release()
  const [a, b] = await Promise.all([first, concurrent])
  assert.deepEqual(a, b)
  assert.equal(requests, 1)
  assert.equal(seen[0].url, 'https://chatgpt.com/backend-api/wham/usage')
  assert.equal(seen[0].init.redirect, 'error')
  assert.equal(seen[0].init.headers.authorization, 'Bearer bearer-secret')
  assert.equal(seen[0].init.headers['chatgpt-account-id'], 'account-secret')
  assert.doesNotMatch(JSON.stringify(a), /bearer-secret|account-secret/)

  now += 59_000
  assert.deepEqual(await reader.read(), a)
  assert.equal(requests, 1)
})

test('clearing usage invalidates an older in-flight account request', async () => {
  let requests = 0
  let releaseFirst
  let signalFirst
  const firstStarted = new Promise(resolve => { signalFirst = resolve })
  const firstGate = new Promise(resolve => { releaseFirst = resolve })
  const response = usedPercent => ({
    ok: true,
    async json() {
      return { rate_limit: { primary_window: { used_percent: usedPercent, limit_window_seconds: 604_800 } } }
    },
  })
  const reader = createCodexUsageReader({
    async getAuth() { return { auth: { apiKey: 'account-token' } } },
    async readCredential() { return { type: 'oauth', access: 'account-token', accountId: 'account-id' } },
    async fetch() {
      requests += 1
      if (requests === 1) {
        signalFirst()
        await firstGate
        return response(10)
      }
      return response(50)
    },
  })

  const stale = reader.read()
  const staleCancelled = assert.rejects(stale, error => error.name === 'AbortError')
  await firstStarted
  reader.clear()
  const fresh = reader.read()
  releaseFirst()
  assert.equal((await fresh).rateLimits[0].windows[0].remainingPercent, 50)
  await staleCancelled
  assert.equal((await reader.read()).rateLimits[0].windows[0].remainingPercent, 50)
  assert.equal(requests, 2)
})

test('usage reader cools down repeated failures and honors bounded retry-after on 429', async () => {
  let now = 1_000
  let requests = 0
  const reader = createCodexUsageReader({
    now: () => now,
    failureTtlMs: 5_000,
    maxRetryAfterMs: 60_000,
    async getAuth() { return { auth: { apiKey: 'account-token' } } },
    async readCredential() { return { type: 'oauth', access: 'account-token', accountId: 'account-id' } },
    async fetch() {
      requests += 1
      if (requests === 1) {
        return {
          ok: false,
          status: 429,
          headers: new Headers({ 'retry-after': '120' }),
        }
      }
      return {
        ok: true,
        async json() {
          return { rate_limit: { primary_window: { used_percent: 50, limit_window_seconds: 604_800 } } }
        },
      }
    },
  })

  await assert.rejects(reader.read(), /HTTP 429/u)
  await assert.rejects(reader.read({ force: true }), /HTTP 429/u)
  assert.equal(requests, 1, 'manual refresh must not hammer an active provider cooldown')

  now += 59_999
  await assert.rejects(reader.read(), /HTTP 429/u)
  assert.equal(requests, 1)

  now += 1
  assert.equal((await reader.read()).rateLimits[0].windows[0].remainingPercent, 50)
  assert.equal(requests, 2)
})

test('usage reader briefly negative-caches transport failures and clear removes the cooldown', async () => {
  let requests = 0
  const reader = createCodexUsageReader({
    failureTtlMs: 5_000,
    async getAuth() { return { auth: { apiKey: 'account-token' } } },
    async readCredential() { return { type: 'oauth', access: 'account-token', accountId: 'account-id' } },
    async fetch() {
      requests += 1
      throw new Error('private proxy address')
    },
  })

  await assert.rejects(reader.read(), /private proxy address/u)
  await assert.rejects(reader.read({ force: true }), /private proxy address/u)
  assert.equal(requests, 1)
  reader.clear()
  await assert.rejects(reader.read(), /private proxy address/u)
  assert.equal(requests, 2)
})

test('a rejected sign-in cannot revert to a cached success after the retry delay', async () => {
  let now = Date.now()
  let status = 200
  let requests = 0
  const reader = createCodexUsageReader({
    now: () => now,
    ttlMs: 60_000,
    failureTtlMs: 5_000,
    async getAuth() { return { auth: { apiKey: 'account-token' } } },
    async readCredential() { return { type: 'oauth', access: 'account-token', accountId: 'account-id' } },
    async fetch() {
      requests++
      return Response.json({}, { status })
    },
  })
  await reader.read()
  status = 401
  await assert.rejects(reader.read({ force: true }), /sign-in needs to be renewed/)
  now += 5_001
  await assert.rejects(reader.read(), /sign-in needs to be renewed/)
  assert.equal(requests, 3)
})

test('usage reader fails closed with bounded public errors', async () => {
  const signedOut = createCodexUsageReader({
    async getAuth() { return { auth: {} } },
    async readCredential() { return undefined },
    async fetch() { throw new Error('must not fetch') },
  })
  await assert.rejects(signedOut.read(), /^Error: ChatGPT subscription is not signed in$/)

  const failed = createCodexUsageReader({
    async getAuth() { return { auth: { apiKey: 'access-secret' } } },
    async readCredential() { return { type: 'oauth', access: 'access-secret', accountId: 'account-secret' } },
    async fetch() { return { ok: false, status: 503 } },
  })
  await assert.rejects(failed.read(), error => {
    assert.equal(error.message, 'ChatGPT usage request failed (HTTP 503)')
    assert.doesNotMatch(error.message, /access-secret|account-secret/)
    return true
  })
})

test('usage parser supports official ent26/k12 plan types, rate_limit_reached_type.kind, USD spend caps, ordinary_usage_allowed, and normal_model_slug', () => {
  for (const plan of ['ent26', 'k12', 'self_serve_business_prolite', 'enterprise_cbp_usage_based', 'prolite', 'promax']) {
    const parsed = parseCodexUsage({
      plan_type: plan,
      rate_limit: {
        allowed: false,
        primary_window: { used_percent: 100, limit_window_seconds: 18_000, reset_at: 1_800_003_600 },
      },
      additional_rate_limits: [{
        metered_feature: 'codex_bengalfox',
        limit_name: 'Spark',
        normal_model_slug: 'gpt-6-luna',
        rate_limit: { primary_window: { used_percent: 10, limit_window_seconds: 604_800 } },
      }],
      spend_control: {
        reached: true,
        individual_limit: {
          unit: 'usd',
          limit: '25000',
          used: '8000',
          remaining_percent: 68,
          reset_at: 1_802_592_000,
        },
      },
      rate_limit_reached_type: { kind: 'workspace_member_credits_depleted' },
    })
    assert.equal(parsed.planType, plan)
    assert.equal(parsed.ordinaryUsageAllowed, false)
    assert.equal(parsed.rateLimitReachedType, 'workspace_member_credits_depleted')
    assert.equal(parsed.rateLimits[1].normalModelSlug, 'gpt-6-luna')
    assert.deepEqual(parsed.individualLimit, {
      unit: 'usd',
      limit: '25000',
      used: '8000',
      remainingPercent: 68,
      resetsAt: 1_802_592_000,
    })
  }
  const unknownUnit = parseCodexUsage({
    spend_control: {
      reached: false,
      individual_limit: { unit: 'tokens_v9', limit: '100', used: '10', remaining_percent: 90 },
    },
  })
  assert.equal(unknownUnit.individualLimit, undefined)
})
