import assert from 'node:assert/strict'
import { runtimeVersions } from '../src/pi-ai-compat.js'
import { RPC_ENDPOINTS } from '../src/rpc-contract.js'
import { IMAGE_FEATURE_DEFAULTS } from '../src/image-features.js'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai'
import * as dshLlm from '@deepseek-ai/dsh-llm'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { openaiCodexProvider } from '../src/pi-ai-runtime.js'
import { CODEX_USAGE_URL } from '../src/usage.js'

// The account pool now consults quota before switching. Never let the fake
// grants in this suite reach a live catalog, OAuth or quota endpoint.
const originalNoProxy = process.env.NO_PROXY
test.before(() => {
  // Keep the Windows system proxy transport from bypassing the fetch mock.
  process.env.NO_PROXY = 'chatgpt.com,auth.openai.com'
  test.mock.method(globalThis, 'fetch', async input => {
    if (String(input?.url ?? input) === CODEX_USAGE_URL) {
      return Response.json({ rate_limit: { allowed: true, primary_window: {
        used_percent: 15, limit_window_seconds: 18000, reset_at: Math.floor(Date.now() / 1000) + 3600,
      } } })
    }
    throw new Error('Network disabled for plugin integration tests')
  })
})
test.after(() => {
  test.mock.restoreAll()
  if (originalNoProxy === undefined) delete process.env.NO_PROXY
  else process.env.NO_PROXY = originalNoProxy
})

test('quota sign-in polling does not repeatedly fetch an available catalog, and explicit refresh still works', async () => {
  const { createSubscriptionRpcHandler } = await import('../src/subscription-rpc.js')
  let state = { source: 'online', refresh: 'ok' }, reads = 0
  const catalog = { status: () => state, async refresh() { reads++; state = { ...state, refresh: 'refreshing' } } }
  const handler = createSubscriptionRpcHandler({
    authHandler: async () => ({ ok: true, value: { authenticated: true } }),
    modelCatalog: catalog, preferences: { status: () => ({}) },
  })
  const signal = new AbortController().signal
  for (let n = 0; n < 3; n++) await handler('status', {}, signal)
  assert.equal(reads, 0)
  state = { source: 'unavailable', refresh: 'idle' }
  await handler('status', {}, signal)
  await handler('status', {}, signal)
  assert.equal(reads, 1)
  state = { source: 'cached', refresh: 'failed' }
  await handler('status', {}, signal)
  assert.equal(reads, 1)
  assert.equal((await handler('preferences/models', {}, signal)).ok, true)
  assert.equal(reads, 2)
})
import Schema from '@deepseek-ai/schemastery'

test('settings schema survives the native browser JSON round trip', () => {
  const schema = plugin.Config
  const plain = config => Object.fromEntries(Object.entries(config).map(([key, field]) => [key, typeof field?.get === 'function' ? field.get() : field]))
  const value = plain(schema({ composerSpeedBadge: 'off', imageSketch: true, imageSketchAgent: true, searchDomains: ['EXAMPLE.com', 'example.com'], disabledModels: ['gpt-5.5'] }))
  const browserSchema = new Schema(JSON.parse(JSON.stringify(schema)))
  assert.deepEqual(plain(browserSchema(JSON.parse(JSON.stringify(value)))), value)
  assert.equal(Object.hasOwn(browserSchema.dict, 'composerSpeedBadge'), false)
  assert.equal(value.autoQuotaRetry, false)
  assert.equal(value.accountFailover, false)
  assert.equal(value.skydive, 'off')
  assert.deepEqual(value.disabledModels, ['gpt-5.5'])
  assert.deepEqual(value.searchDomains, ['example.com'])
  assert.throws(() => browserSchema({ searchDomains: ['https://example.com/path'] }), /Invalid search domain/)
})

test('webpage order Config accepts only nonempty unique atomic source sequences', () => {
  const result = plugin.Config({ fetchProviderOrder: ['http', 'codex-subscription-fetch'] })
  const order = result.fetchProviderOrder?.get?.() ?? result.fetchProviderOrder
  assert.deepEqual(order, ['http', 'codex-subscription-fetch'])
  for (const value of [[], ['http', 'http'], ['__stop__'], ['codex-subscription-fetch-chain']]) {
    assert.throws(() => plugin.Config({ fetchProviderOrder: value }))
  }
})

test('every subscription preference remains editable on supported DSH settings hosts', () => {
  for (const [name, field] of Object.entries(plugin.Config.dict)) {
    assert.equal(field.meta.volatile, true, `${name} must be writable in DSH settings`)
  }
})

import * as plugin from '../src/index.js'
import { hostDshVersion } from '../src/subagent-runtime.js'
import { PACKAGE_VERSION } from '../src/version.js'
import {
  AUTO_QUOTA_RETRY_FIELD,
  CONTEXT_MODE_CUSTOM,
  CONTEXT_MODE_EXTENDED,
  CONTEXT_MODE_STANDARD,
  CUSTOM_CONTEXT_MODEL_DEFAULTS,
  contextModelGroups,
  CUSTOM_CONTEXT_WINDOW_FIELD,
  CONTEXT_MODE_FIELD,
  DATE_TIME_FORMATS,
  DISABLED_MODELS_FIELD,
  formatContextWindow,
  INPUT_IMAGE_DETAIL_FIELD,
  normalizeAutoQuotaRetry,
  normalizeQuickQuotaMode,
  normalizeSearchProvider,
  parseContextWindow,
  QUICK_QUOTA_MODE_BAR,
  QUICK_QUOTA_MODE_FORECAST,
  QUICK_QUOTA_MODE_OFF,
  QUICK_QUOTA_MODE_PERCENT,
  OUTPUT_VERBOSITY_DEFAULT,
  OUTPUT_VERBOSITY_FIELD,
  STREAM_IDLE_TIMEOUT_MINUTES_FIELD,
  SEARCH_PROVIDER_AUTO,
  SEARCH_PROVIDER_CODEX,
  SEARCH_PROVIDER_DSH,
  SPEED_MODE_FAST,
  SPEED_MODE_STANDARD,
} from '../src/settings-contract.js'

const { apply: applyPlugin } = plugin

test('composer quota mode normalizes formal values and legacy booleans', () => {
  assert.equal(normalizeAutoQuotaRetry(undefined), false)
  assert.equal(normalizeAutoQuotaRetry(false), false)
  assert.equal(normalizeAutoQuotaRetry('false'), false)
  assert.equal(normalizeQuickQuotaMode(QUICK_QUOTA_MODE_OFF), QUICK_QUOTA_MODE_OFF)
  assert.equal(normalizeQuickQuotaMode(QUICK_QUOTA_MODE_PERCENT), QUICK_QUOTA_MODE_PERCENT)
  assert.equal(normalizeQuickQuotaMode(QUICK_QUOTA_MODE_BAR), QUICK_QUOTA_MODE_BAR)
  assert.equal(normalizeQuickQuotaMode(QUICK_QUOTA_MODE_FORECAST), QUICK_QUOTA_MODE_FORECAST)
  assert.equal(normalizeQuickQuotaMode(undefined, true), QUICK_QUOTA_MODE_PERCENT)
  assert.equal(normalizeQuickQuotaMode(undefined, false), QUICK_QUOTA_MODE_OFF)
  assert.equal(normalizeQuickQuotaMode('invalid', true), QUICK_QUOTA_MODE_PERCENT)
})

test('context settings expose safe presets and bounded custom values', async () => {
  assert.equal(plugin.normalizeContextMode(CONTEXT_MODE_STANDARD), CONTEXT_MODE_STANDARD)
  assert.equal(plugin.normalizeContextMode(CONTEXT_MODE_EXTENDED), CONTEXT_MODE_EXTENDED)
  assert.equal(plugin.normalizeContextMode(CONTEXT_MODE_CUSTOM), CONTEXT_MODE_CUSTOM)
  assert.equal(plugin.normalizeContextMode('unknown'), CONTEXT_MODE_STANDARD)
  assert.equal(plugin.normalizeCustomContextWindow(500_000), 500_000)
  assert.equal(plugin.normalizeCustomContextWindow(99), 128_000)
  assert.equal(plugin.normalizeCustomContextWindow(2_000_000), 1_000_000)
})

test('custom context starts from the audited Codex default and accepts plain token counts', () => {
  assert.deepEqual(CUSTOM_CONTEXT_MODEL_DEFAULTS, {
    'gpt-5.4': 272_000,
    'gpt-5.4-mini': 272_000,
    'gpt-5.5': 272_000,
    'gpt-5.6': 272_000,
    'gpt-6-astra': 272_000,
  })
  assert.equal(formatContextWindow(1_000_000), '1M')
  assert.equal(formatContextWindow(400_000), '400K')
  assert.equal(parseContextWindow('750000'), 750_000)
  assert.equal(parseContextWindow('272000'), 272_000)
  assert.ok(Number.isNaN(parseContextWindow('750K')))
  assert.ok(Number.isNaN(parseContextWindow('0.5M')))
})

test('custom context rows follow the active upstream model catalog', () => {
  assert.deepEqual(contextModelGroups([
    { id: 'gpt-5.4', name: 'GPT-5.4' },
    { id: 'gpt-5.6-sol', name: 'GPT-5.6 Sol' },
    { id: 'gpt-5.6-terra', name: 'GPT-5.6 Terra' },
    { id: 'gpt-6-astra', name: 'GPT-6 Astra' },
    { id: 'gpt-5.3-codex-spark', name: 'GPT-5.3 Codex Spark' },
  ]), [
    { key: 'gpt-5.4', label: 'GPT-5.4', maximum: 1_000_000 },
    { key: 'gpt-5.6', label: 'GPT-5.6 Sol / Terra', maximum: 872_000 },
    { key: 'gpt-6-astra', label: 'GPT-6 Astra', maximum: 872_000 },
    { key: 'gpt-5.3-codex-spark', label: 'GPT-5.3 Codex Spark', maximum: 128_000, fixed: true },
  ])
})

function fakeContext({ connection = true, webServer = true, fetchRouting = true } = {}) {
  const registered = []
  const disposedAdapters = []
  const handled = []
  const listeners = []
  const searchProviders = []
  const tools = []
  const settings = []
  const webUpdates = []
  const disposers = new Map()
  const pendingEffects = []
  const provided = new Map()
  const preference = { autoQuotaRetry: false, quickQuotaVisible: false, searchProvider: SEARCH_PROVIDER_AUTO, outputVerbosity: OUTPUT_VERBOSITY_DEFAULT, streamIdleTimeoutMinutes: 10, speedMode: SPEED_MODE_STANDARD, contextMode: CONTEXT_MODE_STANDARD, customContextWindow: 272_000, customContextGpt54: 1_000_000, customContextGpt54Mini: 400_000, customContextGpt55: 1_000_000, customContextGpt56: 1_000_000 }
  let credential
  const records = new Map()
  // Mirrors the real loader: the entry keeps the raw config, the fiber holds resolved volatile references
  // and its update() takes a raw config.
  const webEntry = {
    options: { id: 'web', config: { searchProvider: 'deepseek-official', fetchProvider: 'local' } },
    fiber: {
      config: { searchProvider: { get: () => 'deepseek-official' }, fetchProvider: { get: () => 'local' } },
      async update(config, noSave) {
        webUpdates.push({ config, noSave })
        this.config = Object.fromEntries(Object.entries(config).map(([key, value]) => [key, { get: () => value }]))
      },
    },
  }
  const searchProviderMap = new Map([['deepseek-official', { id: 'deepseek-official', available: () => true, async search() { return { sources: [], truncated: false } } }]])
  const fetchProviderMap = new Map([['local', { id: 'local', available: () => true, async fetch(request) { return { native: true, url: request.url, statusCode: 200, body: { kind: 'text', content: 'Native page' }, truncated: false } } }]])
  const updateSettings = async patch => {
    Object.assign(preference, patch)
    await Promise.all(listeners.filter(entry => entry.event === 'loader/volatile-update').map(entry => entry.listener()))
  }
  const ctx = {
    credentials: {
      async resolve() { return credential === undefined ? undefined : { value: credential } },
      async set(_ref, value) { credential = value },
      async unset() { credential = undefined },
      async readRecord(key) { return records.get(key) },
      async modifyRecord(key, mutate) {
        const next = await mutate(records.get(key))
        if (next === undefined) records.delete(key)
        else records.set(key, next)
        return next
      },
      async deleteRecord(key) { records.delete(key) },
    },
    llm: {
      registerAdapter(providers, adapter) {
        registered.push({ providers, adapter })
        return () => { disposedAdapters.push(adapter) }
      },
    },
    attachments: {
      imageLimits: {
        maxImageBytes: 10 * 1024 * 1024,
        maxMessageImageBytes: 10 * 1024 * 1024,
        mediaTypes: ['image/png'],
      },
      async saveImage() { throw new Error('not used') },
    },
    tools: {
      register(tool) {
        tools.push(tool)
        return () => { const index=tools.indexOf(tool);if(index>=0)tools.splice(index,1) }
      },
    },
    web: {
      searchProviders: searchProviderMap,
      fetchProviders: fetchProviderMap,
      registerFetchProvider(provider) { fetchProviderMap.set(provider.id, provider); return () => fetchProviderMap.delete(provider.id) },
      registerSearchProvider(provider) {
        searchProviders.push(provider)
        searchProviderMap.set(provider.id, provider)
        return () => {}
      },
    },
    webServer: webServer ? {} : undefined,
    connection: connection ? {
      fetch: {
        register(route) {
          handled.push(route)
          return () => {}
        },
      },
    } : undefined,
    settings: {
      writable: true,
      configure(presentation) {
        settings.push(presentation)
        return () => {}
      },
      async update(id, patch) {
        assert.equal(id, 'codex-subscription')
        await updateSettings(patch)
      },
    },
    fiber: { entry: { options: { id: 'codex-subscription' } } },
    loader: {
      * entries() { yield webEntry },
    },
    inject(services, callback) {
      if (services.every(service => ctx[service] !== undefined)) callback(ctx)
    },
    on(event, listener, options = {}) {
      // The host runs a prepended listener before the ones already registered, so
      // mirroring that here is what makes the failover ordering assertion real.
      const entry = { event, listener, options }
      if (options === true || options?.prepend === true) listeners.unshift(entry)
      else listeners.push(entry)
      return () => {
        const index = listeners.indexOf(entry)
        if (index >= 0) listeners.splice(index, 1)
      }
    },
    get(name) { return provided.get(name) },
    provide(name, value) { provided.set(name, value) },
    effect(register, label) {
      const result = register()
      if (result && typeof result.then === 'function') {
        const pending = Promise.resolve(result).then(dispose => {
          if (typeof dispose === 'function') disposers.set(label, dispose)
        })
        pendingEffects.push(pending)
        return pending
      }
      if (typeof result === 'function') disposers.set(label, result)
      return result
    },
  }
  if (!fetchRouting) Object.defineProperty(ctx.web, 'fetchProviders', { get: () => fetchProviderMap })
  return {
    ctx, config: preference, registered, disposedAdapters, handled, listeners, provided, searchProviders, settings, tools, webUpdates, disposers, fetchProviderMap, records,
    async settleEffects() { await Promise.all(pendingEffects) },
    async request(endpoint, payload, signal) {
      const method = 'codex-subscription/' + endpoint
      const route = handled.find(route => route.path === '/api/' + method)
      const response = await route.fetch(new Request('http://localhost' + route.path, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({type:'client-request',rpcId:'test-rpc',method,payload}), signal}))
      return (await response.json()).result
    },
    updateSettings,
  }
}

// Recovery is registered on exactly one model-request event for the active
// host: request-finish on DSH 0.4+, request-error on older hosts. Tests that
// exercise the production wiring follow that choice so the same suite runs
// against both dependency cohorts.
function hostRequestEvent(host) {
  return host.listeners.some(listener => listener.event === 'agent/request-finish')
    ? 'agent/request-finish'
    : 'agent/request-error'
}

function requestRecoveryDispatch(host, input, downstream = { kind: 'downstream' }) {
  const event = hostRequestEvent(host)
  const { agent, turn, step, provider, failure, signal } = input
  const payload = event === 'agent/request-finish'
    ? { agent, turn, step, attemptId: 'test-attempt', config: { provider }, reason: { kind: 'error', failure }, startTime: 1, endTime: 2, retryPolicy: undefined, signal }
    : input
  const listeners = host.listeners.filter(listener => listener.event === event).map(listener => listener.listener)
  let index = 0
  const next = () => {
    const listener = listeners[index++]
    return listener === undefined ? Promise.resolve(downstream) : listener(payload, next)
  }
  return next()
}

test('authenticated composer preferences persist by session, including cold sessions and untouched defaults (#276)', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'codex-session-preferences-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const active = new Map(), stored = new Map()
  const boot = defaults => {
    const host = fakeContext()
    Object.assign(host.config, defaults)
    host.provided.set('profileContext', { dir })
    host.provided.set('sessions', active)
    host.provided.set('sessionPersistence', { stat: async id => stored.get(id) })
    applyPlugin(host.ctx, host.config)
    return host
  }
  const publish = (host, id) => {
    const header = { id, createdAt: Date.now() }
    const session = { id, header }
    stored.set(id, { header })
    active.set(id, session)
    host.listeners.find(entry => entry.event === 'session/created').listener(session)
    return session
  }
  const start = { speedMode: 'standard', outputVerbosity: 'default' }
  const next = { speedMode: 'fast', outputVerbosity: 'high' }
  const custom = { speedMode: 'fast', outputVerbosity: 'low' }
  const host = boot(start)
  const a = publish(host, 'session-a'), b = publish(host, 'session-b')
  stored.set('session-legacy', { header: { id: 'session-legacy', createdAt: 42 } })
  const assertSession = async (app, id, expected) => {
    const result = await app.request('preferences/status', { sessionId: id })
    assert.deepEqual(result, { ok: true, value: { ...expected, writable: true } })
  }
  const changeA = await host.request('preferences/update', { sessionId: a.id, ...custom })
  assert.deepEqual(changeA, { ok: true, value: { ...custom, writable: true } })
  assert.deepEqual((await host.request('preferences/update', { sessionId: a.id, speedMode: 'standard', reasoningSummary: 'none' })).error.code, 'invalid-input')
  assert.deepEqual((await host.request('preferences/update', { sessionId: 'missing', ...custom })).error.code, 'not-found')
  assert.equal((await host.request('preferences/status', {})).value.speedMode, start.speedMode)
  assert.equal((await host.request('preferences/update', next)).ok, true)
  const c = publish(host, 'session-c')
  await Promise.all([assertSession(host, a.id, custom), assertSession(host, b.id, start), assertSession(host, c.id, next)])

  active.clear() // A new Host can read cold headers without resuming them.
  const restarted = boot(next)
  await Promise.all([assertSession(restarted, a.id, custom), assertSession(restarted, b.id, start),
    assertSession(restarted, c.id, next), assertSession(restarted, 'session-legacy', start)])
  assert.equal(active.size, 0)
  const coldUpdate = await restarted.request('preferences/update', { sessionId: b.id, outputVerbosity: 'medium' })
  assert.equal(coldUpdate.ok, true, JSON.stringify(coldUpdate))
  await assertSession(restarted, b.id, { ...start, outputVerbosity: 'medium' })
  assert.equal((await restarted.request('preferences/update', { sessionId: b.id, speedMode: 'default' })).ok, true)
  await assertSession(restarted, b.id, { speedMode: 'default', outputVerbosity: 'medium' })
  assert.equal((await restarted.request('preferences/update', { speedMode: 'default' })).ok, false, 'follow-default cannot become a recursive profile default')
})

test('image execution uses the owning session provider even without a current initiator (refs #273)', async () => {
  const host = fakeContext()
  Object.assign(host.config, { otherModels: 'off' })
  let provider = 'custom-model', live = true
  host.provided.set('sessions', { get: id => live && id === 'owned' ? { id, requestContext: () => ({ provider }) } : undefined })
  applyPlugin(host.ctx, host.config)
  const image = host.tools.find(tool => tool.name === 'codex_image_generate')
  const exec = { agent: { id: 'owned' }, callId: 'guard', signal: new AbortController().signal }
  await assert.rejects(image.execute({ prompt: 'test' }, exec), /other models/)
  provider = undefined
  await assert.rejects(image.execute({ prompt: 'test' }, exec), /other models/)
  provider = 'openai-codex'
  await assert.rejects(image.execute({ prompt: 'test' }, exec), /not signed in/)
  live = false
  await assert.rejects(image.execute({ prompt: 'test' }, exec), /session-owned/)
  await host.updateSettings({ imageGeneration: false, imageEditing: false })
  assert.ok(!host.tools.some(tool => tool.name === 'codex_image_generate'))
  live = true
  await assert.rejects(image.execute({ prompt: 'test' }, exec), /disabled/)
  host.disposers.get('codex-subscription: image tool availability')()
})

test('codex_quota respects the current provider and the other-models switch and unregisters on disposal', async () => {
  const host = fakeContext()
  host.config.otherModels = 'off'
  let provider = 'custom-model'
  const session = { id: 'owned', requestContext: () => ({ provider }) }
  host.provided.set('sessions', new Map([[session.id, session]]))
  applyPlugin(host.ctx, host.config)
  const quota = host.tools.find(tool => tool.name === 'codex_quota')
  const exec = { agent: { session }, signal: new AbortController().signal }
  await assert.rejects(quota.execute({}, exec), /unavailable for this session/)
  provider = 'openai-codex'
  // Allowed, but this host has no signed-in account.
  await assert.rejects(quota.execute({}, exec), /Could not read Codex quota/)
  provider = 'custom-model'
  await host.updateSettings({ otherModels: 'on' })
  await assert.rejects(quota.execute({}, exec), /Could not read Codex quota/)
  host.disposers.get('codex-subscription: quota tool')()
  assert.ok(!host.tools.includes(quota))
})

for (const searchProvider of ['auto', 'dsh', 'codex']) {
  for (const legacy of [false, true]) {
    test(`other-models off bypasses subscription/account search in ${searchProvider}, legacy=${legacy}`, async () => {
      const host = fakeContext()
      Object.assign(host.config, { otherModels: 'off', searchProvider })
      const registry = host.ctx.web.searchProviders
      if (legacy) Object.defineProperty(host.ctx.web, 'searchProviders', { get: () => registry })
      let accountReads = 0, dshCalls = 0
      host.provided.set('agents', { currentInitiator: () => ({ session: { requestContext: () => ({ provider: 'custom-model' }) } }) })
      host.provided.set('deepseekAccount', { resolveToken: async () => { accountReads++; throw new Error('Account token must not be read') } })
      const missing = Object.assign(new Error('Configure the DSH search provider'), { code: 'WEB_PROVIDER_CREDENTIAL_MISSING' })
      registry.set('deepseek-official', { id: 'deepseek-official', available: () => true, search: async () => { dshCalls++; throw missing } })
      applyPlugin(host.ctx, host.config)
      await Promise.resolve()
      const configured = legacy ? host.webUpdates.at(-1).config.searchProvider : 'deepseek-official'
      const selected = host.ctx.web.searchProviders.get(configured)
      await assert.rejects(selected.search({ query: 'q' }), error => error === missing)
      assert.equal(dshCalls, 1)
      assert.equal(accountReads, 0, 'turning other models off must not read the account or reach its paid endpoint')
      // Cached/direct provider handles must enforce the same boundary as the configured route.
      for (const provider of host.searchProviders) {
        await assert.rejects(provider.search({ query: 'q' }), error => error === missing)
      }
      assert.equal(accountReads, 0)
      assert.equal(dshCalls, 4)
      assert.equal(host.config.searchProvider, searchProvider, 'saved choice stays intact')
    })
  }
}

test('account routes register without directly accessing the web server', () => {
  const host = fakeContext({ webServer: false })
  assert.doesNotThrow(() => applyPlugin(host.ctx, host.config))
  assert.equal(host.handled.length, RPC_ENDPOINTS.length)
  assert.deepEqual(host.tools.map(tool => tool.name).sort(), ['codex_image_generate', 'codex_quota', 'codex_subscription_preferences'])
})

test('optional Codex fetch reports live routing support, fails closed signed out, and unload restores the native registry', async () => {
  const host = fakeContext()
  const original = host.ctx.web.fetchProviders
  applyPlugin(host.ctx, host.config)
  const signal = new AbortController().signal
  assert.equal((await host.request('preferences/status', {}, signal)).value.fetchRoutingAvailable, true)
  assert.equal((await host.request('preferences/status', {}, signal)).value.fetchProvider, 'dsh')
  assert.equal((await host.request('preferences/update', { fetchProvider: 'codex' }, signal)).ok, true)
  await assert.rejects(host.ctx.web.fetchProviders.get('local').fetch({ url: 'https://example.com/' }, signal), error => error.code === 'WEB_FETCH_CHAIN_FAILED' && error.message.includes('WEB_PROVIDER_CREDENTIAL_MISSING'))
  assert.deepEqual(host.webUpdates, [], 'does not rewrite the native provider')
  host.disposers.get('codex-subscription: fetch router')()
  assert.equal(host.ctx.web.fetchProviders, original)
  assert.equal((await original.get('local').fetch({ url: 'https://example.com/' })).native, true)
})

test('whole-order RPC saves drive the real registered router in the exact selected sequence', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  const signal = new AbortController().signal
  const first = await host.request('preferences/update', { fetchProviderOrder: ['codex-subscription-fetch', 'local'] }, signal)
  assert.equal(first.ok, true)
  assert.deepEqual(first.value.fetchProviderOrder, ['codex-subscription-fetch', 'local'])
  const fallback = await host.ctx.web.fetchProviders.get('local').fetch({ url: 'https://example.com/' }, signal)
  assert.equal(fallback.native, true)
  assert.match(fallback.body.content, /Reader fallback: codex-subscription-fetch/)
  const reordered = await host.request('preferences/update', { fetchProviderOrder: ['local', 'codex-subscription-fetch'] }, signal)
  assert.equal(reordered.ok, true)
  assert.deepEqual(reordered.value.fetchProviderOrder, ['local', 'codex-subscription-fetch'])
  const direct = await host.ctx.web.fetchProviders.get('local').fetch({ url: 'https://example.com/' }, signal)
  assert.equal(direct.body.content, 'Native page', 'native success stops before signed-out Codex')
  const truncated = await host.request('preferences/update', { fetchProviderOrder: ['local'] }, signal)
  assert.deepEqual(truncated.value.fetchProviderOrder, ['local'])
})

test('new webpage order writes are rejected on unsupported hosts before persistence', async () => {
  const host = fakeContext({ fetchRouting: false })
  applyPlugin(host.ctx, host.config)
  const result = await host.request('preferences/update', { fetchProviderOrder: ['local'] }, new AbortController().signal)
  assert.equal(result.ok, false)
  assert.equal(host.config.fetchProviderOrder, undefined)
})

test('explicit fallback preferences reach the configured native reader without changing the default mode', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  const signal = new AbortController().signal
  assert.equal((await host.request('preferences/update', { fetchProvider: 'codex-fallback' }, signal)).ok, true)
  assert.equal((await host.request('preferences/status', {}, signal)).value.fetchProvider, 'codex-fallback')
  assert.equal((await host.ctx.web.fetchProviders.get('local').fetch({ url: 'https://example.com/' }, signal)).native, true)
  assert.deepEqual(host.webUpdates, [])
})

test('fallback target preferences reject subscription loops and invalid provider ids', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  const signal = new AbortController().signal
  for (const webFetchFallbackProvider of ['', 'codex-subscription-fetch', 'codex-subscription-fetch-fallback', 'bad provider', 'x'.repeat(129), 12]) {
    const response = await host.request('preferences/update', { webFetchFallbackProvider }, signal)
    assert.equal(response.ok, false)
    assert.equal(host.config.webFetchFallbackProvider, undefined)
  }
})

test('fallback readiness honors the other-models policy rather than advertising a blocked route', async () => {
  const host = fakeContext()
  Object.assign(host.config, { otherModels: 'off', fetchProvider: 'codex-fallback' })
  host.provided.set('agents', { currentInitiator: () => ({ session: { requestContext: () => ({ provider: 'custom-model' }) } }) })
  applyPlugin(host.ctx, host.config)
  const selected = host.ctx.web.fetchProviders.get('local')
  assert.equal(await selected.ready('custom-model'), false)
  await assert.rejects(selected.fetch({ url: 'https://example.com/' }), error => error.code === 'WEB_PROVIDER_UNAVAILABLE')
})

test('shared Web fallback provider uses the remembered native reader and stops after selection change or unload', async () => {
  const host = fakeContext()
  let selected = 'codex-subscription-fetch-fallback'
  host.config.webProvidersManagedByDsh = true
  host.config.webFetchFallbackProvider = 'local'
  host.ctx.web.listProviders = () => ({ fetch: [] })
  host.ctx.settings.describe = () => [{ ns: 'web', value: { fetchProvider: selected }, base: { fetchProvider: 'local' } }]
  const entry = [...host.ctx.loader.entries()][0]
  entry.fiber.config.fetchProvider.get = () => selected
  applyPlugin(host.ctx, host.config)
  const provider = host.fetchProviderMap.get(selected)
  assert.equal(provider.available(), true)
  assert.equal((await provider.fetch({ url: 'https://example.com/' })).native, true)
  selected = 'local'
  await assert.rejects(provider.fetch({ url: 'https://example.com/' }), error => error.code === 'WEB_PROVIDER_UNAVAILABLE')
  selected = 'codex-subscription-fetch-fallback'
  host.disposers.get('codex-subscription: fetch lifetime')()
  await assert.rejects(provider.fetch({ url: 'https://example.com/' }), error => error.code === 'WEB_PROVIDER_UNAVAILABLE')
})

for (const mode of ['codex', 'codex-fallback']) test(`unsupported hosts reject ${mode} fetch preferences before persisting them`, async () => {
  const host = fakeContext({ fetchRouting: false })
  applyPlugin(host.ctx, host.config)
  const signal = new AbortController().signal
  const status = await host.request('preferences/status', {}, signal)
  assert.equal(status.value.fetchRoutingAvailable, false)
  const result = await host.request('preferences/update', { fetchProvider: mode }, signal)
  assert.equal(result.ok, false)
  assert.notEqual(host.config.fetchProvider, mode)
  assert.equal(host.ctx.web.fetchProviders, host.fetchProviderMap)
})

test('a saved Codex fetch choice on an unsupported host fails activation instead of silently keeping native dispatch', () => {
  const host = fakeContext({ fetchRouting: false })
  host.config.fetchProvider = 'codex'
  assert.throws(() => applyPlugin(host.ctx, host.config), /Configured Codex webpage reading could not be activated/)
})

test('unloading stops retained Codex handles even when a later registry wrapper must be preserved', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.updateSettings({ fetchProvider: 'codex' })
  const router = host.ctx.web.fetchProviders
  const retained = router.get('local')
  const outer = new Proxy(router, {})
  host.ctx.web.fetchProviders = outer
  host.disposers.get('codex-subscription: fetch router')()
  assert.equal(host.ctx.web.fetchProviders, outer, 'do not overwrite the later owner')
  assert.equal((await outer.get('local').fetch({ url: 'https://example.com/' })).native, true)
  assert.throws(() => retained.fetch({ url: 'https://example.com/' }), error => error.code === 'WEB_PROVIDER_UNAVAILABLE')
  await assert.rejects(host.fetchProviderMap.get('codex-subscription-fetch').fetch({ url: 'https://example.com/' }), error => error.code === 'WEB_PROVIDER_UNAVAILABLE')
})

test('plugin activates without the web connection service in Headless mode', async () => {
  const host = fakeContext({ connection: false })

  assert.doesNotThrow(() => applyPlugin(host.ctx, host.config))
  await host.settleEffects()
  assert.deepEqual(host.registered.map(item => item.providers), [['openai-codex']])
  assert.equal(host.handled.length, 0)
})

test('a credential read failure does not prevent adapter registration', async () => {
  const host = fakeContext()
  host.ctx.credentials.resolve = async () => { throw new Error('credential store unavailable') }
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  assert.deepEqual(host.registered.map(item => item.providers), [['openai-codex']])
})

test('adapter is registered immediately and disposal cannot wait for or register after a stuck vault read', async () => {
  const host = fakeContext()
  let release
  const vault = new Promise(resolve => { release = resolve })
  host.ctx.credentials.resolve = () => vault
  applyPlugin(host.ctx, host.config)
  assert.equal(host.registered.length, 1, 'no provider-missing startup window')
  await new Promise(resolve => setImmediate(resolve))
  const result = host.disposers.get('codex-subscription: official model catalog')()
  assert.equal(result, undefined, 'disposal does not await asynchronous initialization')
  assert.equal(host.disposedAdapters.length, 1)
  await assert.rejects(host.registered[0].adapter.resolveModel('openai-codex', 'gpt-6-luna'), error => error.name === 'AbortError')
  release(undefined)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(host.registered.length, 1, 'late initialization cannot register an adapter again')
})

test('signed out, the account advertises no models and model metadata needs no credentials', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  // DSH 0.2.1-alpha.3 and later resolve the route's key while listing models, so signed out must answer
  // "no credential" (an empty list) rather than an authorization failure.
  host.ctx.credentials.resolve = async () => undefined
  const adapter = host.registered[0].adapter
  assert.deepEqual(await adapter.listModels('openai-codex'), [], 'no bundled list stands in for the account catalog')
  await assert.rejects(adapter.resolveModel('openai-codex', 'gpt-5.5'))
})

test('hiding a model only changes the saved display list, not what the adapter advertises', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const adapter = host.registered[0].adapter
  const signal = new AbortController().signal
  const updated = await host.request('preferences/update', { [DISABLED_MODELS_FIELD]: ['gpt-5.5'] }, signal)
  assert.equal(updated.ok, true)
  assert.deepEqual(updated.value.disabledModels, ['gpt-5.5'])
  assert.deepEqual(updated.value.availableModels, [])
  assert.deepEqual(await adapter.listModels('openai-codex'), [])
  await host.request('preferences/update', { [DISABLED_MODELS_FIELD]: [] }, signal)
})

test('the custom picker switch preserves the subscription speed', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  for (const patch of [{ speedMode: 'fast' }, { composerModelPicker: 'dsh' }]) {
    const result = await host.request('preferences/update', patch, signal)
    assert.equal(result.ok, true)
  }
  const status = (await host.request('preferences/status', {}, signal)).value
  assert.equal(status.speedMode, 'fast')
  assert.equal(Object.hasOwn(status, 'composerSpeedBadge'), false)
  assert.equal(status.composerModelPicker, 'dsh')
})

test('quota countdown and date format persist independently of composer quota and alerts', async () => {
  const host = fakeContext()
  Object.assign(host.config, { quotaAlerts: 'off', showQuotaCountdown: 'false', dateTimeFormat: 'unknown' })
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  const status = async () => (await host.request('preferences/status', {}, signal)).value
  const update = patch => host.request('preferences/update', patch, signal)
  const unchanged = { quickQuotaMode: QUICK_QUOTA_MODE_OFF, quotaAlerts: 'off' }
  assert.partialDeepStrictEqual(await status(), { ...unchanged, showQuotaCountdown: true, dateTimeFormat: 'auto' })
  assert.equal((await update({ showQuotaCountdown: false })).ok, true)
  assert.deepEqual(DATE_TIME_FORMATS, ['auto', 'eu', 'us', 'iso', 'shortMonth'])
  for (const dateTimeFormat of DATE_TIME_FORMATS) {
    assert.equal((await update({ dateTimeFormat })).ok, true)
    assert.partialDeepStrictEqual(await status(), { ...unchanged, showQuotaCountdown: false, dateTimeFormat })
  }
  assert.equal((await update({ showQuotaCountdown: 'false', dateTimeFormat: 'eu' })).ok, false)
  assert.equal((await update({ showQuotaCountdown: true, dateTimeFormat: 'unknown' })).ok, false)
  assert.partialDeepStrictEqual(await status(), { ...unchanged, showQuotaCountdown: false, dateTimeFormat: 'shortMonth' })
  assert.equal((await update({ showQuotaCountdown: true })).ok, true)
  assert.partialDeepStrictEqual(await status(), { ...unchanged, showQuotaCountdown: true, dateTimeFormat: 'shortMonth' })
})

test('changing time display does not request another quota reading with Runway enabled', async t => {
  const host = fakeContext()
  host.records.set('codex-subscription/accounts', failoverVault())
  let now = Date.UTC(2026, 11, 31), reads = 0
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async input => {
    if (String(input?.url ?? input) === CODEX_USAGE_URL) reads++
    throw new Error('Offline')
  })
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  for (const patch of [{ quickQuotaMode: QUICK_QUOTA_MODE_FORECAST }, { dateTimeFormat: 'iso' }, { showQuotaCountdown: false }]) {
    now += 60_000 // Longer than the failed reading's retry delay.
    assert.equal((await host.request('preferences/update', patch, new AbortController().signal)).ok, true)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(reads, 1, JSON.stringify(patch))
  }
})

test('the registered image profile produces a finite native request budget', async t => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const profile = host.registered[0].adapter.current().profiles.get('openai-codex')
  const provider = openaiCodexProvider()
  const model = provider.getModels().find(model => model.input.includes('image'))
  assert.ok(model)
  const adapter = new PiAiAdapter({
    profiles: () => new Map([['openai-codex', { ...profile, piProvider: provider }]]),
    resolveApiKey: async () => undefined,
  })
  if (typeof adapter.imageRequestTarget !== 'function') {
    t.skip('This host predates the request-image budget API')
    return
  }
  const target = adapter.imageRequestTarget('openai-codex', model.id, { width: 8192, height: 4096 })
  const maxBytes = target.maxImageBytes ?? target.maxBytes
  assert.ok(Number.isSafeInteger(maxBytes) && maxBytes > 0 && maxBytes <= 1024 * 1024)
})

test('plugin registers one Codex route, subscription image tool, and DSH-trusted redacted RPC', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()

  assert.equal('CODEX_PROVIDER_POLICY' in plugin, false, 'do not replace the removed boundary with cosmetic metadata')
  assert.deepEqual(host.registered.map(item => item.providers), [['openai-codex']])
  const profile = host.registered[0].adapter.current().profiles.get('openai-codex')
  assert.equal(profile.streamIdleTimeoutMs, 10 * 60 * 1000)
  assert.deepEqual({
    maxRequestImageBytes: profile.maxRequestImageBytes,
    maxRequestImages: profile.maxRequestImages,
    imageOffloadCountQuantum: profile.imageOffloadCountQuantum,
    requestImagePixelBudget: profile.requestImagePixelBudget,
    requestImageMaxBytes: profile.requestImageMaxBytes,
    maxImageBytes: profile.maxImageBytes,
    requestImageBudgetCount: profile.requestImageBudgetCount,
  }, {
    maxRequestImageBytes: 20 * 1024 * 1024,
    maxRequestImages: 20,
    imageOffloadCountQuantum: 5,
    requestImagePixelBudget: 2048 * 2048,
    requestImageMaxBytes: 1024 * 1024,
    maxImageBytes: 1024 * 1024,
    requestImageBudgetCount: 20,
  })
  // Regression (#338): with maxRequestImages (20) and imageOffloadCountQuantum (5) aligned with
  // 20 MiB / 1 MiB base64, real dsh-llm requiredImageOffload batches 5-image offloads with
  // zero 1-image-per-step thrashing across 600 screenshot turns.
  assert.equal(typeof dshLlm.requiredImageOffload, 'function')
  {
    const budget = {
      representation: 'base64',
      maxBytes: profile.maxRequestImageBytes,
      maxImages: profile.maxRequestImages,
      countQuantum: profile.imageOffloadCountQuantum,
    }
    const maxRawBytes = Math.floor(profile.maxRequestImageBytes / profile.requestImageBudgetCount / 4) * 3
    const messages = []
    let offloads = 0
    let singleImageOffloads = 0
    for (let step = 0; step < 600; step++) {
      messages.push({ role: 'user', content: [{ type: 'image', bytes: maxRawBytes }] })
      const n = dshLlm.requiredImageOffload(messages, budget, block => block.bytes)
      if (n > 0) {
        offloads += 1
        if (n === 1) singleImageOffloads += 1
        let remaining = n
        for (const msg of messages) {
          for (const block of msg.content) {
            if (remaining > 0 && block.type === 'image' && block.offloaded !== true) {
              block.offloaded = true
              remaining -= 1
            }
          }
        }
        assert.equal(dshLlm.requiredImageOffload(messages, budget, block => block.bytes), 0, 'batch offload must immediately satisfy both count and byte budgets')
      }
    }
    assert.equal(singleImageOffloads, 0, 'must never thrash with 1-image-per-step offloads (#338)')
    assert.equal(offloads, 116, '600 screenshots at maxImages=20, countQuantum=5 trigger 116 batch offloads of 5')
  }
  assert.ok(profile.modelErrors instanceof Map, 'the host adapter reads model diagnostics from the profile on resolution')
  assert.equal(profile.modelErrors.get('gpt-5.5'), undefined, 'a serviceable model records no diagnostic')
  assert.deepEqual(host.searchProviders.map(provider => provider.id), ['codex-subscription', 'codex-subscription-dsh', 'codex-subscription-auto'])
  assert.deepEqual(host.tools.map(tool => tool.name).sort(), ['codex_image_generate', 'codex_quota', 'codex_subscription_preferences'])
  // One request snapshot listener plus two recovery listeners: account failover
  // (prepended) and the quota-reset wait.
  assert.equal(host.listeners.filter(listener => listener.event === 'agent/request').length, 1)
  const recoveryEvent = hostRequestEvent(host)
  const otherRecoveryEvent = recoveryEvent === 'agent/request-finish' ? 'agent/request-error' : 'agent/request-finish'
  assert.equal(host.listeners.filter(listener => listener.event === recoveryEvent).length, 2)
  assert.equal(host.listeners.filter(listener => listener.event === otherRecoveryEvent).length, 0, 'a host registers only its own recovery event')
  assert.equal(host.registered[0].adapter.providerRetryPolicy(), undefined)
  const models = await host.registered[0].adapter.listModels('openai-codex')
  assert.deepEqual(models, [], 'signed out there is no account catalog to advertise')
  assert.equal(host.handled.length, RPC_ENDPOINTS.length)
  assert.equal(host.handled[0].path, '/api/codex-subscription/status')
  assert.ok(host.handled.every(route => route.methods.length === 1 && route.methods[0] === 'POST'))
  assert.equal(host.settings.length, 1)
  assert.deepEqual([...host.provided.keys()], [], 'transport follows the host fetch chain without a parallel coordination service')
  assert.equal('CodexCacheTelemetry' in plugin, false, 'cache diagnostics are outside the subscription route boundary')

  const signal = new AbortController().signal
  const status = await host.request('status', {}, signal)
  assert.deepEqual(status, {
    ok: true,
    value: { authenticated: false, provider: 'openai-codex', accounts: [] },
  })
  assert.doesNotMatch(JSON.stringify(status), /access|refresh|accountId/)

  const diagnostics = await host.request('diagnostics', {}, signal)
  assert.equal(diagnostics.value.catalog.source, 'unavailable')
  assert.ok(['idle', 'refreshing'].includes(diagnostics.value.catalog.refresh))
  assert.ok(Number.isFinite(Date.parse(diagnostics.value.generatedAt)))
  assert.equal(diagnostics.value.inspection.meaning, 'collection-success-is-not-feature-success')
  assert.ok(diagnostics.value.inspection.capabilities.every(item => item.execution === 'not-verified'))
  assert.deepEqual(diagnostics, {
    ok: true,
    value: {
      schemaVersion: 3,
      generatedAt: diagnostics.value.generatedAt,
      inspection: diagnostics.value.inspection,
      ...(diagnostics.value.timeline ? { timeline:diagnostics.value.timeline } : {}),
      ...(diagnostics.value.activity ? { activity: diagnostics.value.activity } : {}),
      log: diagnostics.value.log,
      requestHistory: { scope: 'plugin-process', capacity: 32, dropped: 0, events: [] },
      operations: { scope: 'plugin-process', capacity: 32, dropped: 0, events: [] },
      package: 'dsh-codex-subscription',
      version: PACKAGE_VERSION,
      runtime: { node: process.version, platform: process.platform, arch: process.arch, dsh: hostDshVersion(), ...Object.fromEntries(Object.entries(runtimeVersions()).filter(([, version]) => typeof version === 'string')) },
      account: { status: 'signed-out' },
      login: { phase: 'idle' },
      requests: {},
      websocket: { requests: 0, connectionsCreated: 0, connectionsReused: 0, deltaRequests: 0, websocketFailures: 0, sseFallbacks: 0, recoveryAttempts: 0, recoverySuccesses: 0, recoveryDeferrals: 0, cooldownRequests: 0 },
      transportRecovery: { scope: 'plugin-process', capacity: 32, dropped: 0, sessions: [] },
      compaction: { requests: 0, checkpointsReceived: 0, checkpointsSaved: 0, checkpointsReused: 0 },
      review: { requests: 0, routed: 0, sessionModel: 0, retries: 0 },
      streamFailure: { count: 0 },
      catalog: diagnostics.value.catalog,
      configuration: {
        autoQuotaRetry: false,
        accountFailover: false,
        compactionMode: 'dsh',
        composerModelPicker: 'auto',
        connectionMode: 'sse',
        contextMode: CONTEXT_MODE_STANDARD,
        quickQuotaMode: QUICK_QUOTA_MODE_OFF,
        outputVerbosity: OUTPUT_VERBOSITY_DEFAULT,
        searchProvider: SEARCH_PROVIDER_AUTO,
        speedMode: SPEED_MODE_STANDARD,
        writable: true,
      },
      issues: [],
    },
  })
  assert.doesNotMatch(JSON.stringify(diagnostics), /access_token|refresh_token|accountId|expiresAt/)

  await host.updateSettings({ quickQuotaVisible: true })
  // Search is routed when the configured provider is looked up: DSH's web configuration is never rewritten.
  assert.deepEqual(host.webUpdates, [], 'selecting a search source must not touch the configured web provider')
  const routed = host.ctx.web.searchProviders.get('deepseek-official')
  assert.equal(routed.id, 'deepseek-official', 'the configured provider keeps its id')
  assert.equal(routed.available(), true)
  await host.updateSettings({ quickQuotaVisible: true })
  await host.updateSettings({ searchProvider: 'codex' })
  assert.deepEqual(host.webUpdates, [])

  const preferenceStatus = await host.request('preferences/status', {}, signal)
  const activeContextModels = preferenceStatus.value.contextModels
  assert.deepEqual(activeContextModels, [], 'signed out there are no per-model context rows')
  assert.deepEqual(preferenceStatus.value.availableModels, [])
  const verbosityModels = preferenceStatus.value.verbosityModels
  assert.deepEqual(verbosityModels, [])
  assert.equal(verbosityModels.includes('gpt-5.3-codex-spark'), false)
  assert.equal(typeof preferenceStatus.value.subagentRuntimeInstalled, 'boolean')
  const fetchOrderStatus = { fetchProviderOrder: ['local'], fetchOrderAvailable: true, fetchSources: [
    { id: 'local', title: 'local', available: true },
    { id: 'codex-subscription-fetch', title: 'Codex Subscription', available: true },
  ] }
  assert.deepEqual(preferenceStatus, {
    ok: true,
    value: { hiddenEfforts: [], disabledModels: [], autoQuotaRetry: false, accountFailover: false, accountFailoverThreshold: 0, compactionMode: 'dsh', reasoningCache: 'on', defaultReasoningEffort: 'auto', connectionMode: 'sse', connectors: 'off', connectorAccount: '', sessionConnectors: false, childConnectors: false, childConnectorSource: 'global', childConnectorMode: 'read', reviewModel: 'session', remoteControl: 'off', skydiveAvailable: ['win32','darwin'].includes(process.platform), skydiveWindows: process.platform === 'win32', skydiveWindowsMode: 'status', skydive: 'off', composerPredictions: 'off', composerModelPicker: 'auto', otherModels: 'on', subagentBackend: 'dsh', subagentNativeFallback: true, subagentDefaultModel: '', subagentDefaultEffort: 'auto', subagentModels: [], subagentBackendAvailable: false, subagentRuntimeInstalled: preferenceStatus.value.subagentRuntimeInstalled, subagentAutoAdapter: process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER === '1', subagentPreferGlobal: Boolean(process.env.DSH_CODEX_GLOBAL_CLI), subagentGlobalPath: process.env.DSH_CODEX_GLOBAL_CLI || '', subagentRuntimeInherited: true, ...IMAGE_FEATURE_DEFAULTS, reasoningSummary: 'auto', voiceCall: 'off', voiceVoice: 'cove', voiceLanguage: 'auto', retryPolicy: 'default', imageModel: 'gpt-image-2', imageQuality: 'auto', showQuotaCountdown: true, dateTimeFormat: 'auto', quickQuotaMode: QUICK_QUOTA_MODE_PERCENT, searchProvider: 'codex', fetchProvider: 'dsh', fetchRoutingAvailable: true, ...fetchOrderStatus, speedMode: SPEED_MODE_STANDARD, speedShortcut: 'off', customInstructions: '', outputVerbosity: OUTPUT_VERBOSITY_DEFAULT, inputImageDetail: 'auto', streamIdleTimeoutMinutes: 10, contextMode: CONTEXT_MODE_STANDARD, customContextWindow: 272_000, customContextGpt54: 1_000_000, customContextGpt54Mini: 400_000, customContextGpt55: 272_000, customContextGpt56: 872_000, customContextGpt6Astra: 272_000, contextModels: activeContextModels, availableModels: preferenceStatus.value.availableModels, verbosityModels, fastModels: preferenceStatus.value.fastModels, ultrafastModels: preferenceStatus.value.ultrafastModels, ultraModels: preferenceStatus.value.ultraModels, catalogStatus: preferenceStatus.value.catalogStatus, customContextModels: {}, searchMode: 'live', searchDomains: [], quotaAlerts: 'important', quotaShortThreshold: 20, quotaLongThreshold: 20, writable: true },
  })
  const missingConnectorAccount = await host.request('preferences/update', { connectorAccount: 'not-in-the-vault' }, signal)
  assert.equal(missingConnectorAccount.ok, false)
  assert.equal(missingConnectorAccount.error.message, 'The selected ChatGPT connector account is not signed in')
  assert.equal((await host.request('preferences/status', {}, signal)).value.connectorAccount, '')
  const preferenceUpdate = await host.request('preferences/update', {
    [AUTO_QUOTA_RETRY_FIELD]: false,
    quickQuotaMode: QUICK_QUOTA_MODE_BAR,
    searchProvider: 'dsh',
    speedMode: SPEED_MODE_FAST,
    [INPUT_IMAGE_DETAIL_FIELD]: 'high',
    [STREAM_IDLE_TIMEOUT_MINUTES_FIELD]: 5,
    contextMode: CONTEXT_MODE_EXTENDED,
    customContextWindow: 500_000,
    customContextGpt54Mini: 400_000,
  }, signal)
  assert.deepEqual(preferenceUpdate, {
    ok: true,
    value: { hiddenEfforts: [], disabledModels: [], autoQuotaRetry: false, accountFailover: false, accountFailoverThreshold: 0, compactionMode: 'dsh', reasoningCache: 'on', defaultReasoningEffort: 'auto', connectionMode: 'sse', connectors: 'off', connectorAccount: '', sessionConnectors: false, childConnectors: false, childConnectorSource: 'global', childConnectorMode: 'read', reviewModel: 'session', remoteControl: 'off', skydiveAvailable: ['win32','darwin'].includes(process.platform), skydiveWindows: process.platform === 'win32', skydiveWindowsMode: 'status', skydive: 'off', composerPredictions: 'off', composerModelPicker: 'auto', otherModels: 'on', subagentBackend: 'dsh', subagentNativeFallback: true, subagentDefaultModel: '', subagentDefaultEffort: 'auto', subagentModels: [], subagentBackendAvailable: false, subagentRuntimeInstalled: preferenceStatus.value.subagentRuntimeInstalled, subagentAutoAdapter: process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER === '1', subagentPreferGlobal: Boolean(process.env.DSH_CODEX_GLOBAL_CLI), subagentGlobalPath: process.env.DSH_CODEX_GLOBAL_CLI || '', subagentRuntimeInherited: true, ...IMAGE_FEATURE_DEFAULTS, reasoningSummary: 'auto', voiceCall: 'off', voiceVoice: 'cove', voiceLanguage: 'auto', retryPolicy: 'default', imageModel: 'gpt-image-2', imageQuality: 'auto', showQuotaCountdown: true, dateTimeFormat: 'auto', quickQuotaMode: QUICK_QUOTA_MODE_BAR, searchProvider: 'dsh', fetchProvider: 'dsh', fetchRoutingAvailable: true, ...fetchOrderStatus, speedMode: SPEED_MODE_FAST, speedShortcut: 'off', customInstructions: '', outputVerbosity: OUTPUT_VERBOSITY_DEFAULT, inputImageDetail: 'high', streamIdleTimeoutMinutes: 5, contextMode: CONTEXT_MODE_EXTENDED, customContextWindow: 500_000, customContextGpt54: 1_000_000, customContextGpt54Mini: 400_000, customContextGpt55: 272_000, customContextGpt56: 872_000, customContextGpt6Astra: 272_000, contextModels: activeContextModels, availableModels: preferenceStatus.value.availableModels, verbosityModels, fastModels: preferenceStatus.value.fastModels, ultrafastModels: preferenceStatus.value.ultrafastModels, ultraModels: preferenceStatus.value.ultraModels, catalogStatus: preferenceStatus.value.catalogStatus, customContextModels: {}, searchMode: 'live', searchDomains: [], quotaAlerts: 'important', quotaShortThreshold: 20, quotaLongThreshold: 20, writable: true },
  })
  assert.equal(host.registered[0].adapter.current().profiles.get('openai-codex').streamIdleTimeoutMs, 5 * 60 * 1000)
  await host.request('preferences/update', { [STREAM_IDLE_TIMEOUT_MINUTES_FIELD]: 10 }, signal)
  assert.equal(host.registered[0].adapter.current().profiles.get('openai-codex').streamIdleTimeoutMs, 10 * 60 * 1000)
  const downstream = { kind: 'downstream' }
  assert.equal(await requestRecoveryDispatch(host, {
    provider: 'openai-codex',
    failure: { code: 'RATE_LIMIT', message: 'quota reached' },
    signal,
  }, downstream), downstream)
  assert.deepEqual(host.webUpdates, [], 'the DSH source does not rewrite the configured web provider either')
  const invalidQuotaMode = await host.request('preferences/update', {
    quickQuotaMode: 'card',
  }, signal)
  assert.deepEqual(invalidQuotaMode, {
    ok: false,
    error: { code: 'internal', message: 'Invalid quick quota preference', details: { issues: [] } },
  })
  assert.deepEqual(await host.request('preferences/update', { [AUTO_QUOTA_RETRY_FIELD]: 'yes' }, signal), {
    ok: false,
    error: { code: 'internal', message: 'Invalid automatic quota retry preference', details: { issues: [] } },
  })
})

test('Skydive is off by default and only a Mac or Windows host can enable its desktop tool', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  const registered = () => host.tools.filter(tool => tool.name === 'chatgpt_skydive').length
  const update = skydive => host.request('preferences/update', { skydive }, signal)
  assert.equal(registered(), 0)
  assert.equal((await update('direct')).ok, false)
  const enabled = await update('on')
  assert.equal(enabled.ok, ['win32','darwin'].includes(process.platform))
  assert.equal(registered(), ['win32','darwin'].includes(process.platform) ? 1 : 0)
  assert.equal((await update('off')).ok, true)
  assert.equal(registered(), 0)
  host.disposers.get('codex-subscription: Skydive')()
})

test('connector menu is opt-in, distinct from inference and applies the host ceiling (#324)', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'connector-session-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const host = fakeContext()
  const session = { id: 'chat', header: { createdAt: Date.now() }, requestContext: () => ({ provider: 'openai-codex' }) }
  host.provided.set('sessions', new Map([[session.id, session]]))
  host.provided.set('profileContext', { dir })
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const record = failoverVault()
  host.records.set('codex-subscription/accounts', record)
  const signal = new AbortController().signal
  const menu = (input = {}) => host.request('connectors/routing', { sessionId: 'chat', ...input }, signal)
  const save = input => host.request('preferences/update', input, signal)
  assert.equal((await menu()).ok, false)
  assert.equal((await save({ childConnectorSource: 'id:unknown' })).ok, false)
  assert.equal((await save({ sessionConnectors: 'true' })).ok, false)
  assert.equal((await save({ connectors: 'ask', sessionConnectors: true })).ok, true)
  const { value } = await menu()
  assert.equal(value.access, 'ask')
  assert.equal(value.source, 'global')
  const expected = value.revision
  assert.equal((await menu({ expected, change: { mode: 'write' } })).ok, false)
  const pin = record.payload.accounts[1].id
  assert.equal((await host.request('account/routing', { sessionId: 'chat', account: pin }, signal)).ok, true)
  const changed = await menu({ expected, change: { source: 'inference' } })
  assert.equal(changed.value.effectiveId, value.accounts[1].id)
  const alias = await host.request('account/alias', { id: pin, alias: 'Research', expected: '' }, signal)
  assert.equal(alias.ok, true)
  const renamed = (await menu()).value
  assert.equal(renamed.accounts[1].alias, 'Research')
  assert.equal(renamed.accounts[1].email, 'account2@example.com')
  assert.equal(renamed.effectiveId, pin)
  assert.equal(renamed.revision, changed.value.revision, 'renaming does not retarget connectors')
  assert.equal((await menu({ expected, change: { source: 'global' } })).ok, false)
  assert.equal((await save({ sessionConnectors: false })).ok, true)
  assert.equal((await menu()).ok, false)
  assert.equal((await save({ sessionConnectors: true })).ok, true)
  assert.equal((await menu()).value.source, 'inference')
  assert.equal(host.records.get('codex-subscription/accounts').payload.activeId, record.payload.activeId)
})

test('Sound approval names the inference pin, never the global connector, and a pin change invalidates it (#331)', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sound-session-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const host = fakeContext()
  const session = { id: 'audio', header: { createdAt: Date.now() }, requestContext: () => ({ provider: 'openai-codex' }) }
  host.provided.set('sessions', new Map([[session.id, session]]))
  host.provided.set('profileContext', { dir })
  host.provided.set('fs', { resolve: async name => ({ displayPath: name }), writeBytes: () => assert.fail() })
  host.provided.set('workingDirectory', { ensure: async () => dir })
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const record = failoverVault()
  host.records.set('codex-subscription/accounts', record)
  const signal = new AbortController().signal
  const pin = account => host.request('account/routing', { sessionId: session.id, account }, signal)
  assert.equal((await host.request('preferences/update', { connectors:'ask' }, signal)).ok, true)
  assert.equal((await pin(record.payload.accounts[1].id)).ok, true)
  let asked = 0
  host.provided.set('approval', { request: async ({reason}) => {
    asked++
    assert.match(reason, /Account 2/)
    assert.equal((await pin('')).ok, true)
    return 'allowed-once'
  } })
  const sound = host.tools.find(t => t.name === 'codex_sound')
  await assert.rejects(sound.execute({description:'rain', seconds:1}, {agent:{session},signal}), /changed/)
  assert.equal(asked, 1)
  assert.equal(record.payload.activeId, record.payload.accounts[0].id)
})

test('saving a connector account through the plugin never switches the active login', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const vaultKey = credentialKey('codex-subscription', 'accounts')
  const credential = id => ({ type: 'oauth', access: `access-${id}`, refresh: `refresh-${id}`, accountId: `workspace-${id}`, expires: Date.now() + 3600000 })
  await host.ctx.credentials.modifyRecord(vaultKey, () => ({
    kind: 'grant', payload: { version: 1, activeId: 'b', accounts: ['a', 'b'].map(id => ({ id, label: `Account ${id}`, credential: credential(id) })) },
  }))
  const signal = new AbortController().signal
  const result = await host.request('preferences/update', { connectorAccount: 'a', connectors: 'ask' }, signal)
  assert.equal(result.ok, true)
  assert.equal(result.value.connectorAccount, 'a')
  assert.equal(result.value.connectors, 'ask', 'pinning must not rewrite the follow-mode preference')
  assert.equal((await host.ctx.credentials.readRecord(vaultKey)).payload.activeId, 'b')
  assert.equal((await host.request('preferences/status', {}, signal)).value.connectorAccount, 'a')
  assert.ok(host.tools.some(tool => tool.name === 'chatgpt_connectors_call'))
  assert.ok(host.tools.some(tool => tool.name === 'codex_sound'))
  host.disposers.get('codex-subscription: ChatGPT connectors')()
  assert.ok(!host.tools.some(tool => tool.name === 'codex_sound'))
  assert.ok(!host.tools.some(tool => tool.name === 'chatgpt_connectors_call'))
})

test('successful account changes wake parked quota recovery while failed changes do not', async () => {
  let succeeds = true
  let wakes = 0
  const handler = plugin.createSubscriptionRpcHandler({
    authHandler: async endpoint => succeeds
      ? { ok: true, value: { authenticated: endpoint !== 'logout' } }
      : { ok: false, error: { code: 'internal', message: 'account change failed', details: { issues: [] } } },
    usageReader: { clearCache() {}, clearScope() {}, clear() {} },
    resetCreditService: { clear() {} },
    onAccountChanged: () => { wakes += 1 },
  })
  const signal = new AbortController().signal

  assert.equal((await handler('account/select', { id: 'account-b' }, signal)).ok, true)
  assert.equal((await handler('account/remove', { id: 'account-a' }, signal)).ok, true)
  assert.equal((await handler('login/status', {}, signal)).ok, true)
  assert.equal((await handler('logout', {}, signal)).ok, true)
  assert.equal(wakes, 4)
  succeeds = false
  assert.equal((await handler('account/select', { id: 'missing' }, signal)).ok, false)
  assert.equal(wakes, 4)
})

test('Astra custom context is persisted through settings RPC with its audited bounds', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  const rpc = (method, payload = {}) => host.request(method, payload, new AbortController().signal)
  assert.equal((await rpc('preferences/status')).value.customContextGpt6Astra, 272_000)
  for (const value of [128_000, 500_000, 872_000]) {
    const result = await rpc('preferences/update', { contextMode: 'custom', customContextGpt6Astra: value })
    assert.equal(result.ok, true)
    assert.equal(result.value.customContextGpt6Astra, value)
    assert.equal((await rpc('preferences/status')).value.customContextGpt6Astra, value)
  }
  for (const value of [127_999, 872_001, 1_000_000, 500_000.5, '500000']) {
    const result = await rpc('preferences/update', { customContextGpt6Astra: value })
    assert.equal(result.ok, false)
    assert.equal(result.error.message, 'Invalid custom model context window')
    assert.equal((await rpc('preferences/status')).value.customContextGpt6Astra, 872_000)
  }
})

test('forecast cache management exposes only its size and delegates serialized clearing', async () => {
  let clears = 0
  const handler = plugin.createSubscriptionRpcHandler({ usageReader: {
    clear: async () => { clears++ },
    storage: async () => ({ bytes: clears ? 0 : 128, limit: 262144 }),
  } })
  assert.deepEqual(await handler('storage/status', {}, new AbortController().signal), { ok: true, value: { bytes: 128, limit: 262144 } })
  assert.equal(clears, 0)
  assert.deepEqual(await handler('storage/clear-forecast', { path: 'ignored' }, new AbortController().signal), { ok: true, value: { bytes: 0, limit: 262144 } })
  assert.equal(clears, 1)
  const aborted = AbortSignal.abort()
  await assert.rejects(handler('storage/clear-forecast', {}, aborted))
  assert.equal(clears, 1)
})

test('preferences/models refreshes the catalog before returning the current model surfaces', async () => {
  const calls = []
  let fail = false
  const handler = plugin.createSubscriptionRpcHandler({
    modelCatalog: {
      async refresh() {
        calls.push('refresh')
        if (fail) throw new Error('credential details must stay private')
      },
    },
    preferences: {
      status() {
        calls.push('status')
        return { contextModels: [{ key: 'gpt-6-astra' }], verbosityModels: ['gpt-6-astra'] }
      },
    },
  })
  const signal = new AbortController().signal
  assert.deepEqual(await handler('preferences/models', {}, signal), {
    ok: true,
    value: { availableModels: [], subagentModels: [], contextModels: [{ key: 'gpt-6-astra' }], verbosityModels: ['gpt-6-astra'], fastModels: [], ultrafastModels: [], ultraModels: [], catalogStatus: undefined },
  })
  assert.deepEqual(calls, ['refresh', 'status'])

  fail = true
  const failed = await handler('preferences/models', {}, signal)
  assert.deepEqual(failed, {
    ok: false,
    error: { code: 'internal', message: 'Could not refresh Codex model catalog', details: { issues: [] } },
  })
  assert.doesNotMatch(JSON.stringify(failed), /credential details/)
})

test('usage failures use a DSH-supported bounded RPC error', async () => {
  const handler = plugin.createSubscriptionRpcHandler({
    async authHandler() { throw new Error('not used') },
    usageReader: { async read() { throw new Error('host secret') }, clear() {} },
    resetCreditService: { async inspect() {}, async prepare() {}, async consume() {}, clear() {} },
  })
  const result = await handler('usage', {}, new AbortController().signal)
  assert.deepEqual(result, {
    ok: false,
    error: { code: 'internal', message: 'Could not read ChatGPT usage', details: { issues: [] } },
  })
  assert.doesNotMatch(JSON.stringify(result), /host secret/)
})

test('original image RPC delegates only a bounded session-owned chunk request', async () => {
  const calls = []
  const inherited = { assetId: 'img_0123456789abcdef0123456789abcdef', sha256: 'a'.repeat(64) }
  const handler = plugin.createSubscriptionRpcHandler({
    originalImages: {
      async chunk(sessionId, assetId, offset, access) {
        calls.push({ sessionId, assetId, offset, access })
        return sessionId === 'session-a' ? { ref: { assetId }, offset, encoded: 'AA==', done: true } : undefined
      },
    },
    resolveInheritedOriginal(sessionId, assetId) {
      return sessionId === 'session-a' && assetId === inherited.assetId ? inherited : undefined
    },
  })
  const signal = new AbortController().signal
  assert.deepEqual(await handler('image/original/chunk', {
    sessionId: 'session-a', assetId: 'img_0123456789abcdef0123456789abcdef', offset: 0,
  }, signal), {
    ok: true,
    value: { ref: { assetId: 'img_0123456789abcdef0123456789abcdef' }, offset: 0, encoded: 'AA==', done: true },
  })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], {
    sessionId: 'session-a', assetId: inherited.assetId, offset: 0, access: inherited,
  })
  assert.deepEqual(await handler('image/original/chunk', { sessionId: 'session-b', assetId: 'img_0123456789abcdef0123456789abcdef', offset: 0 }, signal), {
    ok: false, error: { code: 'not-found', message: 'Original image is unavailable', details: { issues: [] } },
  })
  assert.deepEqual(await handler('image/original/chunk', { sessionId: 'session-a', assetId: 'same', offset: -1 }, signal), {
    ok: false, error: { code: 'invalid-input', message: 'Invalid original image request', details: { issues: [] } },
  })
})

test('quota reset RPC exposes bounded inspection, prepare, and consume results', async () => {
  const calls = []
  const handler = plugin.createSubscriptionRpcHandler({
    async authHandler() { throw new Error('not used') },
    usageReader: { async read() {}, clear() {} },
    resetCreditService: {
      async inspect(value) { calls.push(['inspect', value]); return { availableCount: 1, nextExpiresAt: 9 } },
      async prepare(value) { calls.push(['prepare', value]); return { challengeId: 'opaque', readyAt: 5 } },
      async consume(value) { calls.push(['consume', value]); return { code: 'reset', windowsReset: ['primary'] } },
      clear() {},
    },
  })
  const controller = new AbortController()
  assert.deepEqual(await handler('reset-credit/inspect', {}, controller.signal), {
    ok: true,
    value: { availableCount: 1, nextExpiresAt: 9 },
  })
  assert.deepEqual(await handler('reset-credit/prepare', {}, controller.signal), {
    ok: true,
    value: { challengeId: 'opaque', readyAt: 5 },
  })
  assert.deepEqual(await handler('reset-credit/consume', { challengeId: 'opaque', acknowledged: true }, controller.signal), {
    ok: true,
    value: { code: 'reset', windowsReset: ['primary'] },
  })
  assert.equal(calls.length, 3)
})

test('quota reset RPC forwards only the opaque credit reference to host prepare', async () => {
  let prepared
  const handler = plugin.createSubscriptionRpcHandler({
    async authHandler() { throw new Error('not used') },
    usageReader: { async read() {}, clear() {} },
    resetCreditService: {
      async inspect() { return { availableCount: 2, credits: [] } },
      async prepare(value) { prepared = value; return { challengeId: 'opaque', readyAt: 5 } },
      async consume() { return { code: 'reset', windowsReset: [] } },
      clear() {},
    },
  })
  const controller = new AbortController()
  await handler('reset-credit/prepare', { creditRef: 'opaque-ref' }, controller.signal)
  assert.equal(prepared.creditRef, 'opaque-ref')
  assert.equal(prepared.creditId, undefined)
})

test('quota reset RPC bounds host failures and logout invalidates pending challenges', async () => {
  let cleared = 0
  const handler = plugin.createSubscriptionRpcHandler({
    async authHandler(endpoint) { return endpoint === 'logout' ? { ok: true, value: {} } : { ok: false } },
    usageReader: { async read() {}, clear() { cleared += 1 } },
    resetCreditService: {
      async inspect() { throw new Error('provider-secret credit-secret') },
      async prepare() { throw new Error('provider-secret credit-secret') },
      async consume() { throw new Error('provider-secret credit-secret') },
      clear() { cleared += 1 },
    },
  })
  const controller = new AbortController()
  const failed = await handler('reset-credit/prepare', {}, controller.signal)
  assert.deepEqual(failed, {
    ok: false,
    error: { code: 'internal', message: 'Could not prepare a quota reset', details: { issues: [] } },
  })
  assert.doesNotMatch(JSON.stringify(failed), /provider-secret|credit-secret/)
  await handler('logout', {}, controller.signal)
  assert.equal(cleared, 2)
})

test('diagnostics converts credential failures to a fixed public issue without leaking host errors', async () => {
  const report = await plugin.createSubscriptionDiagnostics({
    auth: { async status() { throw new Error('refresh-secret account-local') } },
    preferences: { status: () => ({ quickQuotaVisible: false, searchProvider: 'dsh', fetchProvider: 'dsh', fetchRoutingAvailable: true, speedMode: 'standard', writable: true }) },
  })

  assert.deepEqual(report.account, { status: 'unknown' })
  assert.deepEqual(report.issues, [{ code: 'account-status-unavailable' }])
  assert.doesNotMatch(JSON.stringify(report), /refresh-secret|account-local/)
})

test('diagnostics includes bounded request failures and excludes proxy or credential details', async () => {
  const report = await plugin.createSubscriptionDiagnostics({
    auth: { async status() { return { authenticated: false } } },
    preferences: { status: () => ({ contextMode: 'standard', quickQuotaMode: 'off', searchProvider: 'dsh', fetchProvider: 'dsh', fetchRoutingAvailable: true, speedMode: 'standard', writable: true, ignored: 'noise' }) },
    network: { snapshot: () => ({ login: { status: 'failed', stage: 'transport', code: 'dns', route: 'environment', elapsed: '1-5s' } }) },
  })
  assert.deepEqual(report.requests, { login: { status: 'failed', stage: 'transport', code: 'dns', route: 'environment', elapsed: '1-5s' } })
  assert.equal('ignored' in report.configuration, false)
  assert.doesNotMatch(JSON.stringify(report), /proxy|bearer|token|accountId/iu)
})

test('unknown browser search preferences fail safe to automatic routing', () => {
  assert.equal(normalizeSearchProvider(SEARCH_PROVIDER_AUTO), SEARCH_PROVIDER_AUTO)
  assert.equal(normalizeSearchProvider(SEARCH_PROVIDER_DSH), SEARCH_PROVIDER_DSH)
  assert.equal(normalizeSearchProvider(SEARCH_PROVIDER_CODEX), SEARCH_PROVIDER_CODEX)
  assert.equal(normalizeSearchProvider(undefined), SEARCH_PROVIDER_AUTO)
  assert.equal(normalizeSearchProvider('unexpected-provider'), SEARCH_PROVIDER_AUTO)
})

test('catalog diagnostics includes refresh failures without copying private metadata', async () => {
  const report = await plugin.createSubscriptionDiagnostics({
    auth: { status: async () => ({ authenticated: false }) },
    preferences: { status: () => ({}) },
    network: { snapshot: () => ({ catalog: { status: 'failed', stage: 'http', code: 'http-error', httpStatus: 403, route: 'direct', elapsed: 'under-1s', url: 'private-url' } }) },
    modelCatalog: { status: () => ({ source: 'unavailable', refresh: 'failed', accountId: 'private-account' }) },
  })
  assert.equal(report.requests.catalog.httpStatus, 403)
  assert.deepEqual(report.catalog, { source: 'unavailable', refresh: 'failed' })
  assert.doesNotMatch(JSON.stringify(report), /private-|accountId|url/)
})

test('sketch tool is absent until both Beta switches are enabled and removed when disabled',async()=>{
 const host=fakeContext();applyPlugin(host.ctx, host.config)
 const registered=()=>host.tools.some(tool=>tool.name==='codex_sketch')
 assert.equal(registered(),false)
 await host.updateSettings({imageSketch:true,imageEditing:true})
 assert.equal(registered(),false)
 await host.updateSettings({imageSketchAgent:true})
 assert.equal(registered(),true)
 await host.updateSettings({imageSketchAgent:false})
 assert.equal(registered(),false)
})

test('the settings default model writes the DSH default a new conversation starts on', async () => {
  const host = fakeContext()
  applyPlugin(host.ctx, host.config)
  const signal = new AbortController().signal
  // The default-model service may mount after this plugin, so a missing service
  // is reported instead of cached.
  assert.deepEqual(await host.request('default-model/status', {}, signal), {
    ok: true,
    value: { available: false, managed: false },
  })
  assert.deepEqual(await host.request('default-model/select', { model: 'gpt-5.6-terra' }, signal), {
    ok: false,
    error: { code: 'unavailable', message: 'Could not save the default model', details: { issues: [] } },
  })

  let selection = { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' }
  const writes = []
  host.ctx.provide('agentDefaultModel', {
    currentSelection: () => ({ ...selection }),
    async saveSelection(next) {
      writes.push({ ...next })
      selection = { ...next }
    },
  })
  assert.deepEqual(await host.request('default-model/status', {}, signal), {
    ok: true,
    value: { available: true, managed: false, provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' },
  })
  assert.deepEqual(await host.request('default-model/select', { model: 'gpt-5.6-terra' }, signal), {
    ok: true,
    value: { available: true, managed: true, provider: 'openai-codex', model: 'gpt-5.6-terra' },
  })
  assert.deepEqual(writes, [{ provider: 'openai-codex', model: 'gpt-5.6-terra' }])
  assert.deepEqual(await host.request('default-model/select', { model: 'gpt 5.6' }, signal), {
    ok: false,
    error: { code: 'invalid-input', message: 'Invalid default model', details: { issues: [] } },
  })
  assert.deepEqual(await host.request('default-model/select', {}, signal), {
    ok: false,
    error: { code: 'invalid-input', message: 'Invalid default model', details: { issues: [] } },
  })
  assert.equal(writes.length, 1, 'a rejected selection never reaches the host service')
})

// The account pool is only useful when it works through the real host wiring:
// one failing turn, two signed-in accounts, and the same durable retry surface
// the host's own recovery uses.
const failoverVault = () => {
  const id = suffix => `0000000${suffix}-0000-4000-8000-00000000000${suffix}`
  return {
    kind: 'grant',
    payload: {
      version: 1,
      activeId: id(1),
      legacyAccountId: id(1),
      accounts: [1, 2].map(suffix => ({
        id: id(suffix),
        label: `Account ${suffix}`,
        credential: {
          type: 'oauth',
          access: `access-${suffix}`,
          refresh: `refresh-${suffix}`,
          expires: 1_900_000_000_000,
          accountId: `account-${suffix}`,
          email: `account${suffix}@example.com`,
        },
      })),
    },
  }
}

test('a fixed attempt cannot rotate the vault even when global failover is enabled', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'codex-account-pin-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const host = fakeContext()
  const grant = failoverVault()
  const session = { id: 'fixed-b', header: { createdAt: Date.now() }, append() {} }
  const agent = { session }
  host.records.set('codex-subscription/accounts', grant)
  host.provided.set('profileContext', { dir })
  host.provided.set('sessions', new Map([[session.id, session]]))
  host.config.accountFailover = true
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  const saved = await host.request('account/routing', { sessionId: session.id, account: grant.payload.accounts[1].id }, signal)
  assert.equal(saved.ok, true)
  assert.equal(saved.value.accounts[1].email, 'account2@example.com')
  assert.ok(saved.value.accounts.every(a => Object.keys(a).every(k => ['id','label','active','number','alias','email'].includes(k))))
  const event = { agent, turn: 1, step: 1, provider: 'openai-codex', signal }
  await host.listeners.find(l => l.event === 'agent/request').listener(event, async () => {})
  // Revoking the pin after selection must fail before dispatch, not use active A.
  host.records.set('codex-subscription/accounts', { ...grant, payload: { ...grant.payload, accounts: grant.payload.accounts.slice(0, 1) } })
  const stream = host.registered[0].adapter.stream({ sessionId: session.id, provider: event.provider, model: 'gpt-6-luna', signal })
  await assert.rejects(stream[Symbol.asyncIterator]().next(), /removed/)
  host.records.set('codex-subscription/accounts', grant)
  const outcome = await requestRecoveryDispatch(host, { ...event, failure: { code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit.' } })
  assert.deepEqual(outcome, { kind: 'downstream' })
  assert.equal(host.records.get('codex-subscription/accounts').payload.activeId, grant.payload.activeId)
})

test('an exhausted account moves the live turn to the other signed-in account', async () => {
  const host = fakeContext()
  host.records.set('codex-subscription/accounts', failoverVault())
  host.config.accountFailover = true
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  const accountBefore = await host.request('status', {}, signal)
  assert.equal(accountBefore.value.accounts.length, 2)
  const activeBefore = accountBefore.value.accounts.find(account => account.active)

  const retries = []
  const agent = { session: { id: 'session-1', append: (type, data) => retries.push({ type, data }) } }
  // The failover listener is prepended, exactly like the host runs it, so walking
  // this list in order is walking the production order for the active host event.
  const result = await requestRecoveryDispatch(host, {
    agent, turn: 1, step: 1, provider: 'openai-codex', signal,
    failure: { code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit (plus plan). Try again in ~51 min.' },
  })
  assert.deepEqual(result, { kind: 'retry' })
  assert.equal(retries.length, 1)
  assert.equal(retries[0].type, 'llm/retry')
  assert.match(retries[0].data.failure.message, /retrying on another signed-in account/u)

  const accountAfter = await host.request('status', {}, signal)
  const activeAfter = accountAfter.value.accounts.find(account => account.active)
  assert.notEqual(activeAfter.id, activeBefore.id, 'the turn really moved to the other account')
})

test('late account errors keep the request snapshot through a real host account switch', async () => {
  const host = fakeContext()
  host.records.set('codex-subscription/accounts', failoverVault())
  host.config.accountFailover = true
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  const before = await host.request('status', {}, signal)
  const activeBefore = before.value.accounts.find(account => account.active)
  const replacement = before.value.accounts.find(account => !account.active)
  const agent = { session: { id: 'late-error-session', append() {} } }
  const requestListener = host.listeners.find(listener => listener.event === 'agent/request').listener
  await requestListener({ agent, turn: 1, step: 1, signal }, async () => ({ provider: 'openai-codex' }))
  assert.equal((await host.request('account/select', { id: replacement.id }, signal)).ok, true)

  assert.deepEqual(await requestRecoveryDispatch(host, {
    agent, turn: 1, step: 1, provider: 'openai-codex', signal,
    failure: { code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit.' },
  }), { kind: 'retry' })
  const after = await host.request('status', {}, signal)
  assert.equal(after.value.accounts.find(account => account.active).id, replacement.id)
  assert.notEqual(replacement.id, activeBefore.id)
})

test('the account failover switch turns the pool off and back on through the settings RPC', async () => {
  const host = fakeContext()
  host.records.set('codex-subscription/accounts', failoverVault())
  host.config.accountFailover = true
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  assert.equal((await host.request('preferences/status', {}, signal)).value.accountFailover, true, 'explicitly enabled for this fixture')

  const failure = { code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit.' }
  const dispatch = payload => requestRecoveryDispatch(host, payload)

  assert.equal((await host.request('preferences/update', { accountFailover: false }, signal)).ok, true)
  assert.equal((await dispatch({ agent: { session: { id: 's', append() {} } }, turn: 1, step: 1, provider: 'openai-codex', signal, failure })).kind, 'downstream')
  assert.deepEqual(await host.request('preferences/update', { accountFailover: 'yes' }, signal), {
    ok: false,
    error: { code: 'internal', message: 'Invalid account failover preference', details: { issues: [] } },
  })
  assert.equal((await host.request('preferences/update', { accountFailover: true }, signal)).ok, true)
  assert.equal((await dispatch({ agent: { session: { id: 's', append() {} } }, turn: 1, step: 1, provider: 'openai-codex', signal, failure })).kind, 'retry')
})

test('committed native assistant success clears the actual account capacity streak (#279)', async () => {
  const host = fakeContext()
  host.records.set('codex-subscription/accounts', failoverVault())
  host.config.accountFailover = true
  applyPlugin(host.ctx, host.config); await host.settleEffects()
  const agent = { session: { id: 'capacity-success', append() {} } }
  const prepare = host.listeners.find(value => value.event === 'agent/request').listener
  const success = host.listeners.filter(value => value.event === 'session/event').at(-1).listener
  let turn = 0
  const fail = async () => {
    const payload = { agent, turn: ++turn, step: 1, provider: 'openai-codex', failure: { code: 'PI_AI_ERROR', message: 'Selected model is at capacity.' } }
    await prepare(payload, async () => ({ provider: 'openai-codex' }))
    return requestRecoveryDispatch(host, payload)
  }
  assert.equal((await fail()).kind, 'downstream')
  await prepare({ agent, turn: ++turn, step: 1 }, async () => ({ provider: 'openai-codex' }))
  success(agent.session, { type: 'assistant/message', data: { turn, step: 1, message: { source: { kind: 'model', provider: 'openai-codex' } } } })
  assert.equal((await fail()).kind, 'downstream')
  assert.equal((await fail()).kind, 'retry')
})

for (const runtimeVersion of ['0.4.0-alpha.1', '0.4.0-rc.1']) test(`DSH ${runtimeVersion} request-finish drives failover and never retries success or cancellation`, async () => {
  const host = fakeContext()
  host.ctx.provide('profileContext', { runtimeVersion })
  host.records.set('codex-subscription/accounts', failoverVault())
  host.config.accountFailover = true
  host.config.autoQuotaRetry = true
  let sentinelCalls = 0
  const sentinel = (_payload, next) => { sentinelCalls += 1; return next() }
  host.ctx.on('agent/request-finish', sentinel)
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()

  const legacy = host.listeners.filter(entry => entry.event === 'agent/request-error')
  const finish = host.listeners.filter(entry => entry.event === 'agent/request-finish')
  assert.equal(legacy.length, 0, 'a 0.4 host registers only its own recovery event, never both')
  assert.equal(finish.length, 3, 'failover, quota retry, and the earlier sentinel')
  for (const entry of finish.slice(0, 2)) assert.deepEqual(entry.options, { prepend: true }, 'Cordis 4.2.2 requires the EventOptions object; booleans no longer prepend')
  assert.equal(finish.at(-1).listener, sentinel, 'prepended recovery runs ahead of listeners installed before the plugin')

  const signal = new AbortController().signal
  const accountBefore = await host.request('status', {}, signal)
  const activeBefore = accountBefore.value.accounts.find(account => account.active)
  const appended = []
  const agent = { session: { id: 'finish-session', append: (type, data) => appended.push({ type, data }) } }
  const prepare = host.listeners.find(entry => entry.event === 'agent/request').listener
  await prepare({ agent, turn: 1, step: 1, signal }, async () => ({ provider: 'openai-codex' }))

  const dispatch = async (reason, dispatchSignal = signal) => {
    const payload = { agent, turn: 1, step: 1, attemptId: 'attempt-1', config: { provider: 'openai-codex', model: 'gpt-6' }, reason, startTime: 1, endTime: 2, retryPolicy: undefined, signal: dispatchSignal }
    const listeners = host.listeners.filter(entry => entry.event === 'agent/request-finish').map(entry => entry.listener)
    let index = 0
    const next = () => {
      const listener = listeners[index++]
      return listener === undefined ? Promise.resolve({ kind: 'downstream' }) : listener(payload, next)
    }
    return next()
  }

  for (const reason of [{ kind: 'stop' }, { kind: 'tool-calls' }, { kind: 'max-tokens', maxTokens: 4096 }]) {
    assert.deepEqual(await dispatch(reason), { kind: 'downstream' })
  }
  assert.deepEqual(await dispatch({ kind: 'aborted', failure: { code: 'ABORTED', message: 'cancelled' } }), { kind: 'downstream' })
  assert.deepEqual(await dispatch({ kind: 'aborted', failure: { code: 'RATE_LIMIT', message: 'rate limited' } }), { kind: 'downstream' })
  const cancelled = AbortSignal.abort()
  assert.notEqual((await dispatch({ kind: 'error', failure: { code: 'RATE_LIMIT', message: 'rate limited' } }, cancelled))?.kind, 'retry')
  assert.ok(sentinelCalls >= 5, 'non-failing finishes continue through the rest of the waterfall')
  assert.deepEqual(appended, [], 'no retry surface event was published for successful or cancelled attempts')
  assert.equal((await host.request('status', {}, signal)).value.accounts.find(account => account.active).id, activeBefore.id, 'a successful or cancelled attempt never switches accounts')

  const sentinelBeforeFailure = sentinelCalls
  await prepare({ agent, turn: 1, step: 1, signal }, async () => ({ provider: 'openai-codex' }))
  const failed = await dispatch({ kind: 'error', failure: { code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit (plus plan). Try again in ~51 min.' } })
  assert.deepEqual(failed, { kind: 'retry' })
  assert.equal(sentinelCalls, sentinelBeforeFailure, 'a handled failure completes the recovery before downstream retry handlers')
  assert.equal(appended.length, 1)
  assert.equal(appended[0].type, 'llm/retry')
  assert.match(appended[0].data.failure.message, /retrying on another signed-in account/u)
  const activeAfter = (await host.request('status', {}, signal)).value.accounts.find(account => account.active)
  assert.notEqual(activeAfter.id, activeBefore.id, 'the turn really moved to the other account')
})

test('request-finish recovery only handles failures of the configured provider', async () => {
  const host = fakeContext()
  host.ctx.provide('profileContext', { runtimeVersion: '0.4.0-alpha.1' })
  host.records.set('codex-subscription/accounts', failoverVault())
  host.config.accountFailover = true
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()
  const signal = new AbortController().signal
  const before = (await host.request('status', {}, signal)).value.accounts.find(account => account.active)
  const appended = []
  const agent = { session: { id: 'other-provider-session', append: (type, data) => appended.push({ type, data }) } }
  const listeners = host.listeners.filter(entry => entry.event === 'agent/request-finish').map(entry => entry.listener)
  const payload = { agent, turn: 1, step: 1, config: { provider: 'deepseek-official' }, reason: { kind: 'error', failure: { code: 'PI_AI_ERROR', message: 'You have hit your ChatGPT usage limit.' } }, signal }
  let index = 0
  const next = () => { const listener = listeners[index++]; return listener === undefined ? Promise.resolve({ kind: 'downstream' }) : listener(payload, next) }
  assert.deepEqual(await next(), { kind: 'downstream' })
  assert.deepEqual(appended, [])
  assert.equal((await host.request('status', {}, signal)).value.accounts.find(account => account.active).id, before.id)
})

test('plugin wires SSE proxy pool disposal and account-transition draining cleanly', async () => {
  const host = fakeContext()
  host.records.set('codex-subscription/accounts', failoverVault())
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()

  for (const label of [
    'codex-subscription: model SSE proxy pool',
    'codex-subscription: abort and drain quota recovery',
    'codex-subscription: abort and drain account failover',
    'codex-subscription: fetch router',
    'codex-subscription: fetch lifetime',
    'codex-subscription: image tool availability',
    'codex-subscription: ChatGPT connectors',
    'codex-subscription: official model catalog',
  ]) {
    assert.equal(typeof host.disposers.get(label), 'function', `expected disposer for ${label}`)
  }

  const signal = new AbortController().signal
  const status = await host.request('status', {}, signal)
  const replacement = status.value.accounts.find(account => !account.active)
  assert.equal((await host.request('account/select', { id: replacement.id }, signal)).ok, true)
  assert.equal((await host.request('logout', {}, signal)).ok, true)

  await host.disposers.get('codex-subscription: model SSE proxy pool')()
})

test('combined preferences/update writes volatile fields before web fetchProvider HMR reload', async () => {
  const host = fakeContext()
  let webFetch = 'local'
  let reloaded = false
  host.config.webProvidersManagedByDsh = true
  host.ctx.web.listProviders = () => ({ fetch: [{ id: 'local' }] })
  host.ctx.settings.describe = () => [
    { ns: 'web', revision: 1, value: { fetchProvider: webFetch }, base: { fetchProvider: 'local' }, user: {} },
    { ns: 'codex-subscription', revision: 1, value: { ...host.config }, user: {} },
  ]
  const originalUpdate = host.ctx.settings.update
  host.ctx.settings.update = async (id, patch) => {
    if (id === 'web') {
      webFetch = patch.fetchProvider
      reloaded = true
      return
    }
    if (reloaded) throw new Error('Plugin entry "codex-subscription" is no longer configurable')
    return originalUpdate(id, patch)
  }
  const entry = [...host.ctx.loader.entries()][0]
  entry.fiber.config.fetchProvider.get = () => webFetch
  applyPlugin(host.ctx, host.config)
  await host.settleEffects()

  const signal = new AbortController().signal
  const res = await host.request('preferences/update', {
    otherModels: 'off',
    fetchProviderOrder: ['codex-subscription-fetch', 'local'],
  }, signal)
  assert.equal(res.ok, true)
  assert.equal(res.value.otherModels, 'off')
  assert.deepEqual(res.value.fetchProviderOrder, ['codex-subscription-fetch', 'local'])
  assert.equal(webFetch, 'codex-subscription-fetch-chain')
})
