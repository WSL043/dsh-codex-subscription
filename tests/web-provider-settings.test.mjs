import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createWebProviderSettings } from '../src/web-provider-settings.js'
import { registerPluginWebWiring } from '../src/plugin-web-wiring.js'
import { FETCH_CHAIN_PROVIDER_ID, FETCH_ORDER_FIELD } from '../src/fetch-order.js'

function setup({ search = 'deepseek-search-api', fetch = 'deepseek-fetch-api', legacy = { searchProvider: 'codex', fetchProvider: 'codex' }, user = legacy } = {}) {
  const web = { ns: 'web', value: { searchProvider: search, fetchProvider: fetch }, base: { searchProvider: 'deepseek-search-api' }, revision: 2 }
  const plugin = { ns: 'subscription', user, revision: 4 }
  const config = { ...legacy }
  const writes = []
  const settings = {
    id: plugin.ns,
    get: () => config,
    watch: () => () => {},
    async update(patch, revision) {
      assert.equal(revision, plugin.revision)
      Object.assign(config, patch)
      plugin.revision += 1
    },
  }
  const ctx = {
    web: { listProviders() {} },
    settings: {
      describe: () => [web, plugin],
      writable: true,
      async update(ns, patch, revision) {
        assert.equal(ns, web.ns)
        assert.equal(revision, web.revision)
        writes.push(patch)
        Object.assign(web.value, patch)
        web.revision += 1
      },
    },
  }
  return { sync: createWebProviderSettings(ctx, settings), web, writes, ctx, config }
}

test('moves both legacy Codex routes in one Web update and respects future DSH choices', async () => {
  const { sync, web, writes } = setup()
  await sync.migrate()
  assert.deepEqual(writes, [{ searchProvider: 'codex-subscription', fetchProvider: 'codex-subscription-fetch' }])
  assert.equal(sync.managed(), true)
  web.value.searchProvider = 'custom-search'
  await sync.migrate()
  assert.equal(writes.length, 1)
  assert.equal(sync.nativeSearch(), 'custom-search')
})

test('Auto keeps the native third-party search it previously delegated to', async () => {
  const { sync, writes } = setup({ search: 'custom-search', legacy: { searchProvider: 'auto', fetchProvider: 'dsh' } })
  await sync.migrate()
  assert.deepEqual(writes, [{ searchProvider: 'codex-subscription-auto' }])
  assert.equal(sync.nativeSearch(), 'custom-search')
})

test('native provider, explicit DSH-page selection and fresh profiles keep their route', async () => {
  for (const input of [
    { legacy: { searchProvider: 'dsh', fetchProvider: 'dsh' } },
    { search: 'codex-subscription-auto', legacy: { searchProvider: 'codex', fetchProvider: 'dsh' } },
    { user: undefined, legacy: { searchProvider: 'auto', fetchProvider: 'dsh' } },
  ]) {
    const { sync, writes } = setup(Object.hasOwn(input, 'user') ? { ...input, user: {} } : input)
    await sync.migrate()
    assert.deepEqual(writes, [])
    assert.equal(sync.managed(), true)
  }
})

test('read-only host saves no migration marker', async () => {
  const { sync, writes, ctx } = setup()
  ctx.settings.writable = false
  await sync.migrate()
  assert.equal(sync.managed(), false)
  assert.deepEqual(writes, [])
})

test('remembers the last native search and fetch selections across subscription switches', async () => {
  const { sync, web, config } = setup({ search: 'third-party-search', fetch: 'third-party-fetch' })
  await sync.migrate()
  assert.equal(config.webSearchFallbackProvider, 'third-party-search')
  assert.equal(config.webFetchFallbackProvider, 'third-party-fetch')
  Object.assign(web.value, { searchProvider: 'deepseek-official', fetchProvider: 'http' })
  await sync.remember()
  Object.assign(web.value, { searchProvider: 'codex-subscription-auto', fetchProvider: 'codex-subscription-fetch' })
  await sync.remember()
  assert.equal(sync.nativeSearch(), 'deepseek-official')
  assert.equal(config.webFetchFallbackProvider, 'http')
  Object.assign(web.value, { fetchProvider: 'codex-subscription-fetch-fallback' })
  await sync.remember()
  assert.equal(sync.nativeFetch(), 'http')
  assert.equal(config.webFetchFallbackProvider, 'http', 'the composite provider must never become its own fallback')
})

test('migrates an explicit fallback mode and preserves the previous native reader', async () => {
  const { sync, writes, config, web } = setup({ legacy: { searchProvider: 'dsh', fetchProvider: 'codex-fallback' }, fetch: 'http' })
  await sync.migrate()
  assert.deepEqual(writes, [{ fetchProvider: 'codex-subscription-fetch-fallback' }])
  assert.equal(config.webFetchFallbackProvider, 'http')
  assert.equal(sync.nativeFetch(), 'http')
  web.value.fetchProvider = 'custom-fetch'
  assert.equal(sync.nativeFetch(), 'custom-fetch')
})

test('first shared migration activates an existing new order instead of the stale legacy Codex choice', async () => {
  const { sync, writes, config, web } = setup({ fetch: 'http', legacy: { searchProvider: 'dsh', fetchProvider: 'codex', fetchProviderOrder: ['http'] } })
  await sync.migrate()
  assert.deepEqual(config.fetchProviderOrder, ['http'])
  assert.deepEqual(writes, [{ fetchProvider: 'codex-subscription-fetch-chain' }])
  assert.equal(sync.managed(), true)
  web.value.fetchProvider = 'deepseek-fetch-api'
  await sync.migrate()
  assert.equal(web.value.fetchProvider, 'deepseek-fetch-api', 'subsequent external shared choices remain authoritative')
})

test('native fallback lookup excludes both subscription providers and can use the host base', () => {
  const { sync, web, config } = setup({ fetch: 'codex-subscription-fetch-fallback' })
  config.webFetchFallbackProvider = 'codex-subscription-fetch'
  web.base.fetchProvider = 'http'
  assert.equal(sync.nativeFetch(), 'http')
  delete web.base.fetchProvider
  assert.equal(sync.nativeFetch(), undefined)
})

async function setupBundleRemoval(t, {
  bundles = ['other-bundle'],
  writePackageJson = true,
  fiberState = 2,
  writable = true,
  search = 'codex-subscription-auto',
  fetch = 'codex-subscription-fetch-chain',
  base = { searchProvider: 'deepseek-search-api', fetchProvider: 'http' },
  legacy = { webSearchFallbackProvider: 'deepseek-search-api', webFetchFallbackProvider: 'http' },
  registeredSearch = ['deepseek-search-api'],
  registeredFetch = ['http', 'deepseek-fetch-api'],
  failWrite = false,
} = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'codex-web-restore-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  if (writePackageJson) {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ dsh: { profile: { bundles } } }))
  }
  const web = { ns: 'web', value: { searchProvider: search, fetchProvider: fetch }, base, revision: 3 }
  const plugin = { ns: 'codex-subscription', user: {}, revision: 1 }
  const config = { ...legacy }
  const hmr = { executing: new AsyncLocalStorage() }
  const writes = []
  const warnings = []
  const settings = { id: plugin.ns, get: () => config, async update(patch) { Object.assign(config, patch) } }
  const ctx = {
    root: { fiber: { state: fiberState } },
    logger: { warn: (...args) => warnings.push(args) },
    web: {
      listProviders() {},
      searchProviders: new Map(registeredSearch.map(id => [id, { id }])),
      fetchProviders: new Map(registeredFetch.map(id => [id, { id }])),
    },
    get: name => name === 'profileContext' ? { dir } : name === 'hmr' ? hmr : undefined,
    settings: {
      writable,
      describe: () => [web, plugin],
      async update(ns, patch, revision) {
        assert.equal(ns, 'web')
        assert.equal(revision, web.revision)
        if (failWrite) throw new Error('settings write failed')
        writes.push({ op: 'update', patch: structuredClone(patch), inHmr: hmr.executing.getStore() })
        Object.assign(web.value, patch)
        web.revision += 1
      },
      async mutate(ns, ops, revision) {
        assert.equal(ns, 'web')
        assert.equal(revision, web.revision)
        if (failWrite) throw new Error('settings mutate failed')
        writes.push({ op: 'mutate', ops: structuredClone(ops), inHmr: hmr.executing.getStore() })
        for (const op of ops) {
          if (op.op === 'unset') {
            const key = op.path[0]
            if (web.base?.[key] !== undefined) web.value[key] = web.base[key]
            else delete web.value[key]
          }
        }
        web.revision += 1
      },
    },
  }
  return { sync: createWebProviderSettings(ctx, settings), ctx, web, writes, warnings, hmr, dir }
}

test('restoreOnBundleRemoval unsets subscription providers when native fallback matches base and exits hmr.executing (#286)', async t => {
  const { sync, web, writes, hmr } = await setupBundleRemoval(t)
  const restored = await hmr.executing.run(true, () => sync.restoreOnBundleRemoval())
  assert.equal(restored, true)
  assert.deepEqual(writes, [{
    op: 'mutate',
    ops: [{ op: 'unset', path: ['fetchProvider'] }, { op: 'unset', path: ['searchProvider'] }],
    inHmr: undefined,
  }])
  assert.equal(web.value.fetchProvider, 'http')
  assert.equal(web.value.searchProvider, 'deepseek-search-api')
})

test('restoreOnBundleRemoval updates to registered native fallback or unsets when unavailable (#286)', async t => {
  const custom = await setupBundleRemoval(t, {
    search: 'codex-subscription',
    fetch: 'codex-subscription-fetch-fallback',
    legacy: { webSearchFallbackProvider: 'deepseek-search-api', webFetchFallbackProvider: 'deepseek-fetch-api' },
  })
  assert.equal(await custom.sync.restoreOnBundleRemoval(), true)
  assert.deepEqual(custom.writes, [
    { op: 'update', patch: { fetchProvider: 'deepseek-fetch-api' }, inHmr: undefined },
    { op: 'mutate', ops: [{ op: 'unset', path: ['searchProvider'] }], inHmr: undefined },
  ])
  assert.equal(custom.web.value.fetchProvider, 'deepseek-fetch-api')
  assert.equal(custom.web.value.searchProvider, 'deepseek-search-api')

  const unavailable = await setupBundleRemoval(t, {
    search: 'codex-subscription-dsh',
    fetch: 'codex-subscription-fetch',
    legacy: { webFetchFallbackProvider: 'removed-fetch' },
    base: { fetchProvider: 'http' },
  })
  assert.equal(await unavailable.sync.restoreOnBundleRemoval(), true)
  assert.deepEqual(unavailable.writes, [{
    op: 'mutate',
    ops: [{ op: 'unset', path: ['fetchProvider'] }, { op: 'unset', path: ['searchProvider'] }],
    inHmr: undefined,
  }])
})

test('restoreOnBundleRemoval is a no-op for intact bundles, shutdown, read-only hosts, missing manifests, and native providers (#286)', async t => {
  for (const overrides of [
    { bundles: ['dsh-codex-subscription', 'other'] },
    { fiberState: 3 },
    { writable: false },
    { writePackageJson: false },
    { bundles: null },
    { search: 'deepseek-search-api', fetch: 'http' },
  ]) {
    const { sync, writes } = await setupBundleRemoval(t, overrides)
    assert.equal(await sync.restoreOnBundleRemoval(), false)
    assert.deepEqual(writes, [])
  }
})

test('restoreOnBundleRemoval logs and never throws when settings restoration fails (#286)', async t => {
  const { sync, warnings } = await setupBundleRemoval(t, { failWrite: true })
  assert.equal(await sync.restoreOnBundleRemoval(), false)
  assert.equal(warnings.length, 1)
})

test('registerPluginWebWiring does not hijack cordis.patch.yml when plugin fiber is initially unready and serializes startup sync (#286)', async () => {
  let fiberState = 1
  const web = { ns: 'web', value: { searchProvider: 'deepseek-search-api', fetchProvider: 'http' }, base: { searchProvider: 'deepseek-search-api', fetchProvider: 'http' }, revision: 1 }
  const plugin = { ns: 'codex-subscription', user: {}, revision: 1 }
  const config = {}
  const readyListeners = []
  const disposers = []
  const writes = []
  const fetchProviders = new Map([['http', { id: 'http', title: 'HTTP', available: () => true }]])
  const searchProviders = new Map([['deepseek-search-api', { id: 'deepseek-search-api', available: () => true }]])
  const settings = {
    id: plugin.ns,
    get: () => config,
    watch: () => () => {},
    async update(patch, revision) {
      if (revision !== undefined) assert.equal(revision, plugin.revision)
      writes.push({ ns: plugin.ns, patch: structuredClone(patch) })
      Object.assign(config, patch)
      plugin.revision += 1
    },
  }
  const webEntry = {
    options: { id: 'web', config: { searchProvider: 'deepseek-search-api', fetchProvider: 'http' } },
    fiber: { effectiveConfig: { searchProvider: { get: () => web.value.searchProvider }, fetchProvider: { get: () => web.value.fetchProvider } } },
  }
  const ctx = {
    fiber: { get state() { return fiberState } },
    logger: { warn: (...args) => assert.fail(`unexpected warning: ${args.join(' ')}`) },
    loader: { entries: () => [webEntry] },
    web: {
      listProviders() {},
      fetchProviders,
      searchProviders,
      registerFetchProvider(provider) { fetchProviders.set(provider.id, provider); return () => fetchProviders.delete(provider.id) },
      registerSearchProvider(provider) { searchProviders.set(provider.id, provider); return () => searchProviders.delete(provider.id) },
    },
    on(event, listener) {
      if (event === 'ready') readyListeners.push(listener)
      return () => {}
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    settings: {
      writable: true,
      describe: () => fiberState === 2 ? [web, plugin] : [web],
      async update(ns, patch, revision) {
        assert.equal(ns, 'web')
        assert.equal(revision, web.revision)
        writes.push({ ns, patch: structuredClone(patch) })
        Object.assign(web.value, patch)
        web.revision += 1
      },
      async mutate() {
        assert.fail('unexpected mutate')
      },
    },
  }

  const wiring = registerPluginWebWiring({
    ctx,
    settings,
    store: { read: async () => undefined },
    resolveAuth: async () => undefined,
    network: { fetch: async () => { throw new Error('unexpected network') } },
    resolveWebModel: () => 'gpt-5.6-luna',
    currentAgent: () => undefined,
    diagnosticLog: { info() {}, warn() {}, error() {} },
  })

  try {
    // Wait past initial microtasks while fiberState !== 2: nothing must be persisted.
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(writes, [])
    assert.equal(config[FETCH_ORDER_FIELD], undefined)
    assert.equal(web.value.fetchProvider, 'http')

    // Fiber reaches state === 2 and fires ready: migration marks managed without hijacking web.fetchProvider.
    fiberState = 2
    for (const listener of readyListeners) listener()
    await wiring.ensureWebSettingsReady()
    assert.equal(config.webProvidersManagedByDsh, true)
    assert.equal(config[FETCH_ORDER_FIELD], undefined)
    assert.equal(web.value.fetchProvider, 'http')
    assert.equal(writes.some(write => write.ns === 'web'), false)

    // Wait past the 75ms fallback timer and concurrently run preferences/update inside runWithWebSyncLock.
    await Promise.all([
      new Promise(resolve => setTimeout(resolve, 100)),
      wiring.runWithWebSyncLock(async () => {
        await wiring.fetchOrderSettings.update(['codex-subscription-fetch', 'http'])
      }),
    ])
    assert.deepEqual(config[FETCH_ORDER_FIELD], ['codex-subscription-fetch', 'http'])
    assert.equal(web.value.fetchProvider, FETCH_CHAIN_PROVIDER_ID)
  } finally {
    for (const dispose of disposers.reverse()) dispose()
  }
})
