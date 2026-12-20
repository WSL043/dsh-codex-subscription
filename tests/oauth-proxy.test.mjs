import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { DshOAuthAccountVault, setProxyAccountVault } from '../src/account-vault.js'
import {
  buildProxyPlan,
  buildProxyPlanSync,
  codexAccountProxyFile,
  codexSubscriptionProxyFile,
  dedicatedProxySnapshot,
  fetchWithProxyChain,
  isExplicitProxyMode,
  markProxyFailure,
  markProxySuccess,
  normalizeProxy,
  readAccountProxyConfig,
  resolveAccountKeyForRequest,
  resolveCodexOAuthProxy,
  resolveWebSocketProxyCandidates,
  saveDedicatedProxy,
  writeAccountProxyConfig,
} from '../src/oauth-proxy.js'

const oauth = (suffix, extra = {}) => ({
  type: 'oauth',
  access: `access-${suffix}`,
  refresh: `refresh-${suffix}`,
  expires: 1_900_000_000_000,
  accountId: `account-${suffix}`,
  ...extra,
})

function memoryCredentials({ refs = {}, records = {} } = {}) {
  const refValues = new Map(Object.entries(refs))
  const recordValues = new Map(Object.entries(records))
  return {
    async resolve(ref) { return refValues.has(ref) ? { value: refValues.get(ref), source: 'file' } : undefined },
    async set(ref, value) { refValues.set(ref, value) },
    async unset(ref) { refValues.delete(ref) },
    async readRecord(key) { return structuredClone(recordValues.get(key)) },
    async modifyRecord(key, mutate) {
      const next = await mutate(structuredClone(recordValues.get(key)))
      if (next !== undefined) recordValues.set(key, structuredClone(next))
      return structuredClone(recordValues.get(key))
    },
    async deleteRecord(key) { recordValues.delete(key) },
    readRef(ref) { return refValues.get(ref) },
    readRecordRaw(key) { return structuredClone(recordValues.get(key)) },
  }
}

async function tempHome(t) {
  const home = await mkdtemp(join(tmpdir(), 'codex-proxy-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  return home
}

test('proxy files use explicit mode only when the user configured plugin proxies', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  assert.equal(isExplicitProxyMode(env), false)
  assert.equal(dedicatedProxySnapshot(env).source, 'none')
  assert.equal(normalizeProxy('proxy.example:8080'), 'http://proxy.example:8080/')

  await writeFile(codexSubscriptionProxyFile(env), '   \n')
  assert.equal(isExplicitProxyMode(env), false, 'an empty file keeps legacy environment routing')
  assert.equal(dedicatedProxySnapshot(env).source, 'none')

  await saveDedicatedProxy('proxy.example:8080', env)
  assert.equal(isExplicitProxyMode(env), true)
  const snapshot = dedicatedProxySnapshot(env)
  assert.equal(snapshot.url, 'http://proxy.example:8080/')
  assert.equal(snapshot.source, 'file')
  assert.equal(snapshot.valid, true)
  assert.equal((await stat(codexSubscriptionProxyFile(env))).mode & 0o777, 0o600)

  const envOverride = { ...env, DSH_CODEX_SUBSCRIPTION_PROXY: 'proxy.example:9000' }
  assert.equal(isExplicitProxyMode(envOverride), true)
  assert.equal(dedicatedProxySnapshot(envOverride).url, 'http://proxy.example:9000/')
  assert.equal(dedicatedProxySnapshot(envOverride).envOverride, true)
  assert.equal(dedicatedProxySnapshot({ DSH_CODEX_SUBSCRIPTION_PROXY: 'not a proxy' }).valid, false)

  const accountConfig = await tempHome(t)
  const accountEnv = { DSH_HOME: accountConfig, platform: 'linux' }
  assert.equal(isExplicitProxyMode(accountEnv), false)
  await writeAccountProxyConfig({ allowHostNetworkFallback: true, accounts: {} }, accountEnv)
  assert.equal(isExplicitProxyMode(accountEnv), true, 'host fallback alone is an explicit policy')
  assert.equal(readAccountProxyConfig(accountEnv).allowHostNetworkFallback, true)
})

test('account proxy configuration round-trips atomically with 0600 permissions', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home }
  const config = {
    allowHostNetworkFallback: true,
    accounts: {
      'acct-a': {
        primary: 'http://primary.example:8080',
        fallbacks: ['http://fallback.example:8080', 'http://fallback.example:8080', 'primary.example:8080'],
      },
      'acct-b': { fallbacks: ['https://fallback-b.example:8443'] },
    },
  }
  await writeAccountProxyConfig(config, env)
  const file = codexAccountProxyFile(env)
  assert.equal((await stat(file)).mode & 0o777, 0o600)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(stored.version, 1)
  assert.equal(stored.allowHostNetworkFallback, true)
  assert.deepEqual(stored.accounts['acct-a'].fallbacks, ['http://fallback.example:8080/', 'http://primary.example:8080/'])
  assert.equal(stored.accounts['acct-b'].primary, undefined)

  const read = readAccountProxyConfig(env)
  assert.equal(read.valid, true)
  assert.equal(read.exists, true)
  assert.equal(read.allowHostNetworkFallback, true)
  assert.equal(read.accounts['acct-a'].primary, 'http://primary.example:8080/')
  assert.deepEqual(read.accounts['acct-a'].fallbacks, ['http://fallback.example:8080/', 'http://primary.example:8080/'])
  assert.equal(read.accounts['acct-b'].primaryRaw, '')
  assert.equal(read.accounts['acct-b'].fallbacksRaw[0], 'https://fallback-b.example:8443/')

  await writeAccountProxyConfig({ allowHostNetworkFallback: false, accounts: { 'acct-a': { primary: 'primary.example:8080', fallbacks: [] } } }, env)
  assert.equal(readAccountProxyConfig(env).allowHostNetworkFallback, false)
  assert.equal(readAccountProxyConfig(env).accounts['acct-a'].primaryRaw, 'http://primary.example:8080/')

  await writeFile(file, '{broken')
  const broken = readAccountProxyConfig(env)
  assert.equal(broken.valid, false)
  assert.equal(broken.error, 'invalid JSON')
  assert.equal(isExplicitProxyMode(env), true)
})

test('proxy plans try account primary, account fallbacks, then global default', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  await saveDedicatedProxy('global.example:7000', env)
  await writeAccountProxyConfig({
    allowHostNetworkFallback: false,
    accounts: {
      'acct-a': {
        primary: 'primary.example:7001',
        fallbacks: ['fallback-1.example:7002', 'fallback-2.example:7003'],
      },
    },
  }, env)
  const plan = buildProxyPlanSync({ env }, 'acct-a')
  assert.equal(plan.accountId, 'acct-a')
  assert.equal(plan.error, undefined)
  assert.deepEqual(plan.candidates, [
    { type: 'proxy', url: 'http://primary.example:7001/', source: 'account-primary' },
    { type: 'proxy', url: 'http://fallback-1.example:7002/', source: 'account-fallback' },
    { type: 'proxy', url: 'http://fallback-2.example:7003/', source: 'account-fallback' },
    { type: 'proxy', url: 'http://global.example:7000/', source: 'global' },
  ])
  assert.equal(plan.allowHostNetworkFallback, false)

  const other = buildProxyPlanSync({ env }, 'acct-other')
  assert.deepEqual(other.candidates.map(candidate => candidate.url), ['http://global.example:7000/'])

  const override = buildProxyPlanSync({ env: { ...env, DSH_CODEX_SUBSCRIPTION_PROXY: 'override.example:7004' } }, 'acct-a')
  assert.deepEqual(override.candidates, [{ type: 'proxy', url: 'http://override.example:7004/', source: 'env' }])

  const invalidOverride = buildProxyPlanSync({
    env: { ...env, DSH_CODEX_SUBSCRIPTION_PROXY: 'not a proxy', DSH_HOME: await tempHome(t) },
  }, 'acct-a')
  assert.equal(invalidOverride.candidates.length, 0)
  assert.match(invalidOverride.error.message, /DSH_CODEX_SUBSCRIPTION_PROXY is invalid/u)

  await writeAccountProxyConfig({ allowHostNetworkFallback: true, accounts: {} }, env)
  const withHost = buildProxyPlanSync({ env }, null)
  assert.deepEqual(withHost.candidates, [{ type: 'proxy', url: 'http://global.example:7000/', source: 'global' }, { type: 'host', url: undefined, source: 'host' }])
  assert.equal(withHost.allowHostNetworkFallback, true)
})

test('an account without any configured proxy fails closed unless host fallback is enabled', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  await writeAccountProxyConfig({
    allowHostNetworkFallback: false,
    accounts: { 'acct-a': { primary: 'primary.example:7001' } },
  }, env)
  const plan = buildProxyPlanSync({ env }, 'acct-b')
  assert.equal(plan.candidates.length, 0)
  assert.match(plan.error.message, /No proxy available/u)
  const calls = []
  await assert.rejects(fetchWithProxyChain('https://chatgpt.com/test', {}, plan, {
    env,
    target: new URL('https://chatgpt.com/test'),
    proxyFetch: async (...args) => { calls.push(args); return new Response('nope') },
    directFetch: async () => { calls.push('direct'); return new Response('nope') },
  }), /No proxy available/u)
  assert.deepEqual(calls, [])

  const invalidEnv = { ...env, DSH_CODEX_SUBSCRIPTION_PROXY: 'not a proxy' }
  await writeAccountProxyConfig({ allowHostNetworkFallback: false, accounts: {} }, env)
  const invalidPlan = buildProxyPlanSync({ env: invalidEnv }, null)
  assert.equal(invalidPlan.candidates.length, 0)
  assert.match(invalidPlan.error.message, /DSH_CODEX_SUBSCRIPTION_PROXY is invalid/u)
})

test('request credentials and active account resolve to the vault account for proxy routing', async t => {
  const lazyBackend = memoryCredentials({ refs: { LEGACY: JSON.stringify(oauth('lazy', { email: 'lazy@example.com' })) } })
  const lazyVault = new DshOAuthAccountVault(lazyBackend, { key: 'accounts', legacyRef: 'LEGACY', createId: () => 'acct-lazy' })
  setProxyAccountVault(lazyVault)
  assert.equal(await resolveAccountKeyForRequest({ headers: { authorization: 'Bearer access-lazy' }, area: 'model' }), 'acct-lazy')
  assert.equal(lazyVault.accountForAccessToken, lazyVault.accountForAccessToken)

  const backend = memoryCredentials({ refs: { LEGACY: JSON.stringify(oauth('legacy')) } })
  const ids = ['acct-legacy', 'acct-one', 'acct-two']
  const vault = new DshOAuthAccountVault(backend, { key: 'accounts', legacyRef: 'LEGACY', createId: () => ids.shift() })
  setProxyAccountVault(vault)
  await vault.list()
  const first = await vault.add('One', oauth('one', { email: 'one@example.com' }))
  const second = await vault.add('Two', oauth('two', { email: 'two@example.com' }))
  assert.equal(first.id, 'acct-one')
  assert.equal(second.id, 'acct-two')
  assert.equal(await resolveAccountKeyForRequest({ headers: { authorization: 'Bearer access-legacy' } }), 'acct-legacy')
  assert.equal(await resolveAccountKeyForRequest({ headers: { authorization: 'Bearer access-one' } }), first.id)
  assert.equal(await resolveAccountKeyForRequest({ headers: { 'chatgpt-account-id': 'account-two' } }), second.id)
  assert.equal(await resolveAccountKeyForRequest({ apiKey: 'access-one' }), first.id)
  assert.equal(await resolveAccountKeyForRequest({}), 'acct-two', 'unauthenticated requests fall back to the active account')
  assert.equal(await resolveAccountKeyForRequest({ area: 'login' }), undefined, 'new sign-in uses the global default only')
  assert.equal(await resolveAccountKeyForRequest({ noAccountProxy: true }), undefined)
  assert.equal(await resolveAccountKeyForRequest({ accountId: 'explicit' }), 'explicit')
  assert.equal(await resolveAccountKeyForRequest({ accountId: null }), undefined)
  assert.equal(await resolveAccountKeyForRequest({ headers: { authorization: 'Bearer unknown-token' } }), 'acct-two')
})

test('proxy chain fails over on transport errors and keeps target HTTP failures', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  await saveDedicatedProxy('global.example:7100', env)
  await writeAccountProxyConfig({
    allowHostNetworkFallback: false,
    accounts: { 'acct-a': { primary: 'primary.example:7101', fallbacks: ['fallback.example:7102'] } },
  }, env)
  const target = new URL('https://chatgpt.com/backend-api/test')
  const plan = await buildProxyPlan({ env, target, accountId: 'acct-a' })
  const calls = []
  const result = await fetchWithProxyChain('https://chatgpt.com/backend-api/test', {}, plan, {
    env,
    target,
    proxyFetch: async (_input, _init, proxy) => {
      calls.push(proxy)
      if (proxy === 'http://primary.example:7101/') throw Object.assign(new Error('Proxy CONNECT failed with HTTP 502'), { code: 'ERR_PROXY_CONNECT' })
      return new Response('ok', { status: 200 })
    },
    directFetch: async () => { throw new Error('direct must not be used') },
  })
  assert.equal(await result.response.text(), 'ok')
  assert.equal(result.route.url, 'http://fallback.example:7102/')
  assert.deepEqual(calls, ['http://primary.example:7101/', 'http://fallback.example:7102/'])

  // The failed primary is cooling down and moves behind healthy proxies and host fallback.
  markProxyFailure('http://global.example:7100/')
  const ordered = []
  const second = await fetchWithProxyChain('https://chatgpt.com/backend-api/test', {}, plan, {
    env,
    target,
    proxyFetch: async (_input, _init, proxy) => {
      ordered.push(proxy)
      return new Response('bad', { status: 404 })
    },
    directFetch: async () => { throw new Error('direct must not be used') },
  })
  assert.equal(second.response.status, 404)
  assert.deepEqual(ordered, ['http://fallback.example:7102/'], 'a target HTTP error is returned without switching proxies')
  markProxySuccess('http://global.example:7100/')
  markProxySuccess('http://primary.example:7101/')

  // Host fallback is opt-in and materializes the host environment proxy only when selected.
  const hostHome = await tempHome(t)
  const hostEnv = { DSH_HOME: hostHome, platform: 'linux', HTTPS_PROXY: 'http://host-proxy.example:7103' }
  await writeAccountProxyConfig({ allowHostNetworkFallback: true, accounts: {} }, hostEnv)
  const hostPlan = await buildProxyPlan({ env: hostEnv, target, accountId: null })
  const hostCalls = []
  const hostResult = await fetchWithProxyChain('https://chatgpt.com/backend-api/test', {}, hostPlan, {
    env: hostEnv,
    target,
    proxyFetch: async (_input, _init, proxy) => { hostCalls.push(proxy); return new Response('via-host', { status: 200 }) },
    directFetch: async () => { throw new Error('host environment proxy should be used first') },
  })
  assert.equal(await hostResult.response.text(), 'via-host')
  assert.deepEqual(hostCalls, ['http://host-proxy.example:7103/'])

  // Host fallback without an environment/system proxy connects directly.
  const directHome = await tempHome(t)
  const directEnv = { DSH_HOME: directHome, platform: 'linux' }
  await writeAccountProxyConfig({ allowHostNetworkFallback: true, accounts: {} }, directEnv)
  const directPlan = await buildProxyPlan({ env: directEnv, target, accountId: null })
  const directResult = await fetchWithProxyChain('https://chatgpt.com/backend-api/test', {}, directPlan, {
    env: directEnv,
    target,
    proxyFetch: async () => { throw new Error('no proxy is configured') },
    directFetch: async () => new Response('direct', { status: 200 }),
  })
  assert.equal(directResult.route.type, 'direct')
  assert.equal(await directResult.response.text(), 'direct')
})

test('explicit proxy resolution overrides legacy environment routing', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux', HTTPS_PROXY: 'http://env.example:7200' }
  assert.equal(await resolveCodexOAuthProxy({ env, target: new URL('https://chatgpt.com/') }), 'http://env.example:7200/')
  assert.equal(await resolveCodexOAuthProxy({ env: { ...env, NO_PROXY: 'chatgpt.com' }, target: new URL('https://chatgpt.com/') }), undefined)

  await saveDedicatedProxy('global.example:7201', env)
  assert.equal(await resolveCodexOAuthProxy({ env, target: new URL('https://chatgpt.com/') }), 'http://global.example:7201/', 'configured global proxy replaces environment routing')

  markProxyFailure('http://global.example:7201/')
  const fallbackEnv = { ...env, DSH_HOME: await tempHome(t) }
  await writeAccountProxyConfig({ allowHostNetworkFallback: true, accounts: {} }, fallbackEnv)
  assert.equal(await resolveCodexOAuthProxy({ env: fallbackEnv, target: new URL('https://chatgpt.com/') }), 'http://env.example:7200/')
  markProxySuccess('http://global.example:7201/')

  const ws = await resolveWebSocketProxyCandidates({ env, target: new URL('wss://chatgpt.com/backend-api/ws') })
  assert.deepEqual(ws, [{ type: 'proxy', url: 'http://global.example:7201/', source: 'global' }])
  const legacyWs = await resolveWebSocketProxyCandidates({
    env: { DSH_HOME: await tempHome(t), platform: 'linux', HTTPS_PROXY: 'http://env.example:7200' },
    target: new URL('wss://chatgpt.com/backend-api/ws'),
  })
  assert.deepEqual(legacyWs, [{ type: 'proxy', url: 'http://env.example:7200/', source: 'environment' }])
  const bypassWs = await resolveWebSocketProxyCandidates({
    env: { DSH_HOME: await tempHome(t), platform: 'linux', HTTPS_PROXY: 'http://env.example:7200', NO_PROXY: 'chatgpt.com' },
    target: new URL('wss://chatgpt.com/backend-api/ws'),
  })
  assert.deepEqual(bypassWs, [{ type: 'direct', url: undefined, source: 'direct' }])
  await assert.rejects(resolveWebSocketProxyCandidates({ env, target: new URL('https://chatgpt.com/') }), /only allows secure WebSocket/u)
})
