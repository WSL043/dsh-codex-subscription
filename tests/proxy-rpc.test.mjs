import assert from 'node:assert/strict'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { codexAccountProxyFile, codexSubscriptionProxyFile } from '../src/oauth-proxy.js'
import { CHANNEL, RPC_ENDPOINTS, createSubscriptionRpcClient } from '../src/rpc-contract.js'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'

const ACCOUNT = { id: 'account-1', label: 'Work', email: 'work@example.com', active: true }

async function proxyFixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'codex-proxy-rpc-'))
  const previous = {
    DSH_HOME: process.env.DSH_HOME,
    DSH_CODEX_SUBSCRIPTION_PROXY: process.env.DSH_CODEX_SUBSCRIPTION_PROXY,
    DSH_CODEX_SUBSCRIPTION_PROXY_FILE: process.env.DSH_CODEX_SUBSCRIPTION_PROXY_FILE,
    DSH_CODEX_SUBSCRIPTION_ACCOUNT_PROXIES_FILE: process.env.DSH_CODEX_SUBSCRIPTION_ACCOUNT_PROXIES_FILE,
  }
  process.env.DSH_HOME = home
  delete process.env.DSH_CODEX_SUBSCRIPTION_PROXY
  delete process.env.DSH_CODEX_SUBSCRIPTION_PROXY_FILE
  delete process.env.DSH_CODEX_SUBSCRIPTION_ACCOUNT_PROXIES_FILE
  t.after(async () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await rm(home, { recursive: true, force: true })
  })
  const handler = createSubscriptionRpcHandler({ listAccounts: async () => [ACCOUNT] })
  return { home, handler }
}

test('proxy RPC endpoints are allowed by the client contract', async () => {
  for (const endpoint of ['proxy/status', 'proxy/save', 'proxy/test', 'proxy/account/save', 'proxy/account/test', 'proxy/policy/save']) {
    assert.ok(RPC_ENDPOINTS.includes(endpoint), endpoint)
  }
  const calls = []
  const client = createSubscriptionRpcClient({ async call(...args) { calls.push(args); return { ok: true, value: {} } } })
  await client.call(CHANNEL, 'proxy/status', {})
  assert.deepEqual(calls, [['/api', 'codex-subscription/proxy/status', {}, undefined]])
  assert.throws(() => client.call(CHANNEL, 'proxy/unknown', {}), /Invalid subscription RPC target/u)
})

test('proxy status and global save validate input and persist atomically', async t => {
  const { home, handler } = await proxyFixture(t)
  const status = await handler('proxy/status', {}, undefined)
  assert.equal(status.ok, true)
  assert.equal(status.value.url, null)
  assert.equal(status.value.source, 'none')
  assert.equal(status.value.envOverride, false)
  assert.equal(status.value.accountProxyFile, codexAccountProxyFile())
  assert.equal(status.value.allowHostNetworkFallback, false)
  assert.deepEqual(status.value.accounts, [{
    id: ACCOUNT.id, label: ACCOUNT.label, email: ACCOUNT.email, active: true, primary: '', fallbacks: [], valid: true,
  }])

  const invalid = await handler('proxy/save', { url: 'ftp://proxy.example' }, undefined)
  assert.equal(invalid.ok, false)
  assert.equal(invalid.error.code, 'invalid-input')

  const saved = await handler('proxy/save', { url: 'proxy.example:8080' }, undefined)
  assert.equal(saved.ok, true)
  assert.equal(saved.value.url, 'http://proxy.example:8080/')
  assert.equal(saved.value.source, 'file')
  assert.equal(saved.value.fileExists, true)
  assert.equal(saved.value.valid, true)
  assert.equal((await stat(codexSubscriptionProxyFile())).mode & 0o777, 0o600)
  assert.equal(join(home, 'codex-subscription.proxy'), codexSubscriptionProxyFile())
})

test('per-account proxy RPC saves, clears, tests, and updates host fallback policy', async t => {
  const { handler } = await proxyFixture(t)
  const unknown = await handler('proxy/account/save', { id: 'missing', primary: 'proxy.example:8080' }, undefined)
  assert.equal(unknown.ok, false)
  assert.equal(unknown.error.code, 'invalid-input')

  const badProxy = await handler('proxy/account/save', { id: ACCOUNT.id, primary: 'not a proxy' }, undefined)
  assert.equal(badProxy.ok, false)
  assert.equal(badProxy.error.code, 'invalid-input')

  const badList = await handler('proxy/account/save', { id: ACCOUNT.id, fallbacks: Array.from({ length: 17 }, (_, index) => `proxy-${index}.example:8080`) }, undefined)
  assert.equal(badList.ok, false)
  assert.equal(badList.error.code, 'invalid-input')

  const saved = await handler('proxy/account/save', {
    id: ACCOUNT.id,
    primary: 'primary.example:8081',
    fallbacks: ['fallback.example:8082', 'fallback.example:8082'],
  }, undefined)
  assert.equal(saved.ok, true)
  assert.equal(saved.value.accounts[0].primary, 'http://primary.example:8081/')
  assert.deepEqual(saved.value.accounts[0].fallbacks, ['http://fallback.example:8082/'])
  assert.equal(saved.value.accountProxyValid, true)
  assert.equal((await stat(codexAccountProxyFile())).mode & 0o777, 0o600)

  const policy = await handler('proxy/policy/save', { allowHostNetworkFallback: true }, undefined)
  assert.equal(policy.ok, true)
  assert.equal(policy.value.allowHostNetworkFallback, true)
  const badPolicy = await handler('proxy/policy/save', { allowHostNetworkFallback: 'yes' }, undefined)
  assert.equal(badPolicy.ok, false)
  assert.equal(badPolicy.error.code, 'invalid-input')

  const tested = await handler('proxy/account/test', { urls: ['not a proxy'] }, undefined)
  assert.equal(tested.ok, true)
  assert.deepEqual(tested.value.results, [{ url: 'not a proxy', ok: false, error: 'invalid-proxy' }])
  const tooMany = await handler('proxy/account/test', { urls: Array.from({ length: 17 }, (_, index) => `proxy-${index}.example:8080`) }, undefined)
  assert.equal(tooMany.ok, false)
  assert.equal(tooMany.error.code, 'invalid-input')

  const cleared = await handler('proxy/account/save', { id: ACCOUNT.id, primary: '', fallbacks: [] }, undefined)
  assert.equal(cleared.ok, true)
  assert.equal(cleared.value.accounts[0].primary, '')
  assert.deepEqual(cleared.value.accounts[0].fallbacks, [])
  assert.equal(cleared.value.accountProxyValid, true)

  const invalidTest = await handler('proxy/test', { url: 'not a proxy' }, undefined)
  assert.equal(invalidTest.ok, false)
  assert.equal(invalidTest.error.code, 'invalid-input')
})

test('DSH_CODEX_SUBSCRIPTION_PROXY locks proxy settings through RPC', async t => {
  const { handler } = await proxyFixture(t)
  process.env.DSH_CODEX_SUBSCRIPTION_PROXY = 'env-proxy.example:8080'
  const status = await handler('proxy/status', {}, undefined)
  assert.equal(status.ok, true)
  assert.equal(status.value.envOverride, true)
  assert.equal(status.value.source, 'env')
  assert.equal(status.value.url, 'http://env-proxy.example:8080/')
  const blocked = await handler('proxy/save', { url: 'other.example:8080' }, undefined)
  assert.equal(blocked.ok, false)
  assert.equal(blocked.error.code, 'unavailable')
  const accountBlocked = await handler('proxy/account/save', { id: ACCOUNT.id, primary: 'proxy.example:8080' }, undefined)
  assert.equal(accountBlocked.ok, false)
  assert.equal(accountBlocked.error.code, 'unavailable')
  const policy = await handler('proxy/policy/save', { allowHostNetworkFallback: true }, undefined)
  assert.equal(policy.ok, true)
  assert.equal(policy.value.allowHostNetworkFallback, true)
})
