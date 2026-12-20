import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { DshOAuthAccountVault, setProxyAccountVault } from '../src/account-vault.js'
import { createCodexNetworkTransport, withCodexNetwork } from '../src/oauth-network.js'
import { saveDedicatedProxy, writeAccountProxyConfig } from '../src/oauth-proxy.js'
import { openaiCodexSubscriptionProvider } from '../src/pi-ai-runtime.js'

const oauth = suffix => ({
  type: 'oauth',
  access: `access-${suffix}`,
  refresh: `refresh-${suffix}`,
  expires: 1_900_000_000_000,
  accountId: `account-${suffix}`,
})

function memoryCredentials(refs = {}) {
  const refValues = new Map(Object.entries(refs))
  const recordValues = new Map()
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
  }
}

async function tempHome(t) {
  const home = await mkdtemp(join(tmpdir(), 'codex-proxy-network-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  return home
}

async function vaultFixture(ids, accounts = []) {
  const backend = memoryCredentials({ LEGACY: JSON.stringify(oauth('legacy')) })
  const vault = new DshOAuthAccountVault(backend, { key: 'accounts', legacyRef: 'LEGACY', createId: () => ids.shift() })
  setProxyAccountVault(vault)
  await vault.list()
  const added = []
  for (const [label, suffix] of accounts) added.push(await vault.add(label, oauth(suffix)))
  return { vault, added }
}

test('network fetches use account proxies and fail over without changing target HTTP responses', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  const { added: [work] } = await vaultFixture(['acct-legacy', 'acct-work'], [['Work', 'work']])
  await saveDedicatedProxy('global.example:8003', env)
  await writeAccountProxyConfig({
    allowHostNetworkFallback: false,
    accounts: { [work.id]: { primary: 'primary.example:8001', fallbacks: ['fallback.example:8002'] } },
  }, env)
  const calls = []
  const network = createCodexNetworkTransport({
    env,
    fetchThroughProxy: async (input, _init, proxy) => {
      calls.push({ proxy, url: String(input) })
      if (proxy === 'http://primary.example:8001/') {
        throw Object.assign(new Error('Proxy CONNECT failed with HTTP 502'), { code: 'ERR_PROXY_CONNECT' })
      }
      return new Response(`via-${proxy}`, { status: 200 })
    },
  })
  try {
    const url = 'https://chatgpt.com/backend-api/wham/usage'
    const first = await network.fetch('quota', url, { headers: { authorization: 'Bearer access-work' } })
    assert.equal(await first.text(), 'via-http://fallback.example:8002/')
    assert.deepEqual(calls.map(call => call.proxy), ['http://primary.example:8001/', 'http://fallback.example:8002/'])
    assert.equal(network.snapshot().quota.route, 'proxy')

    calls.length = 0
    const second = await network.fetch('quota', url, { headers: { authorization: 'Bearer access-work' } })
    assert.equal(await second.text(), 'via-http://fallback.example:8002/')
    assert.deepEqual(calls.map(call => call.proxy), ['http://fallback.example:8002/'], 'the failed primary is cooling down and moved after healthy proxies')
  } finally { network.dispose() }

  const targetHome = await tempHome(t)
  const targetEnv = { DSH_HOME: targetHome, platform: 'linux' }
  await saveDedicatedProxy('global.example:8004', targetEnv)
  const targetCalls = []
  const targetNetwork = createCodexNetworkTransport({
    env: targetEnv,
    fetchThroughProxy: async (input, _init, proxy) => {
      targetCalls.push(proxy)
      return new Response('not found', { status: 404 })
    },
  })
  try {
    const response = await targetNetwork.fetch('quota', 'https://chatgpt.com/backend-api/wham/usage', { headers: { authorization: 'Bearer access-unknown' } })
    assert.equal(response.status, 404)
    assert.deepEqual(targetCalls, ['http://global.example:8004/'])
  } finally { targetNetwork.dispose() }
})

test('network fetch fails closed for an unconfigured account when host fallback is off', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  const { added: [, other] } = await vaultFixture(['acct-legacy', 'acct-work', 'acct-other'], [['Work', 'work'], ['Other', 'other']])
  await writeAccountProxyConfig({
    allowHostNetworkFallback: false,
    accounts: { 'acct-work': { primary: 'primary.example:8011' } },
  }, env)
  const proxyCalls = []
  const directCalls = []
  const network = createCodexNetworkTransport({
    env,
    fetchThroughProxy: async (...args) => { proxyCalls.push(args); return new Response('proxied') },
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async input => { directCalls.push(String(input)); return new Response('direct') }
  try {
    await assert.rejects(
      network.fetch('quota', 'https://chatgpt.com/backend-api/wham/usage', { headers: { authorization: `Bearer access-${other.id}` } }),
      /No proxy available/u,
    )
    assert.deepEqual(proxyCalls, [])
    assert.deepEqual(directCalls, [])
  } finally {
    network.dispose()
    globalThis.fetch = originalFetch
  }
})

test('network fetch uses direct host fallback only when the policy allows it', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  await writeAccountProxyConfig({ allowHostNetworkFallback: true, accounts: {} }, env)
  const proxyCalls = []
  const directCalls = []
  const network = createCodexNetworkTransport({
    env,
    fetchThroughProxy: async (...args) => { proxyCalls.push(args); return new Response('proxied') },
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async input => { directCalls.push(String(input)); return new Response('direct-ok') }
  try {
    const response = await network.fetch('quota', 'https://chatgpt.com/backend-api/wham/usage')
    assert.equal(await response.text(), 'direct-ok')
    assert.deepEqual(proxyCalls, [])
    assert.deepEqual(directCalls, ['https://chatgpt.com/backend-api/wham/usage'])
    assert.equal(network.snapshot().quota.route, 'host')
  } finally {
    network.dispose()
    globalThis.fetch = originalFetch
  }
})

test('model WebSocket scopes ignore caller-supplied agents and use the selected proxy', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  await saveDedicatedProxy('proxy.example:8020', env)
  const seen = []
  const callerAgent = { marker: 'caller-agent' }
  class FakeSocket {
    constructor(url, options) { seen.push({ url, options }); this.handlers = {} }
    once(event, handler) { (this.handlers[event] ??= []).push(handler) }
    send() {}
  }
  await withCodexNetwork(() => {
    new WebSocket('wss://chatgpt.com/backend-api/ws', { agent: callerAgent, headers: { authorization: 'Bearer test' } })
  }, {
    hosts: new Set(['chatgpt.com']),
    websocket: true,
    WebSocket: FakeSocket,
    websocketProxy: 'http://proxy.example:8020/',
    env,
  })
  assert.equal(seen.length, 1)
  assert.notEqual(seen[0].options.agent, callerAgent)
  assert.equal(seen[0].options.agent?.proxy?.href, 'http://proxy.example:8020/')
  assert.equal(seen[0].options.headers.authorization, 'Bearer test')
})


test('explicit model requests keep the host fetch middleware in the chain', async t => {
  const home = await tempHome(t)
  const env = { DSH_HOME: home, platform: 'linux' }
  await saveDedicatedProxy('proxy.example:8030', env)
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch')
  const url = 'https://chatgpt.com/backend-api/codex/responses'
  const body = 'data: {"type":"response.created","response":{"id":"fixture"}}\n\ndata: {"type":"response.done","response":{"id":"fixture","status":"completed","output":[],"usage":{"input_tokens":1,"output_tokens":0,"total_tokens":1}}}\n\n'
  const direct = []
  let assignments = 0
  const intercept = async (input, init) => {
    direct.push({ url: String(input), dispatcher: !!init?.dispatcher })
    return new Response(body)
  }
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    get: () => intercept,
    set: () => { assignments++ },
  })
  const transport = createCodexNetworkTransport({
    env,
    fetchThroughProxy: async () => { throw new Error('model SSE must keep host middleware instead of using the dedicated proxy fetch') },
  })
  const provider = openaiCodexSubscriptionProvider({ runNetwork: transport.run, beginModelAttempt: transport.beginModelAttempt })
  const model = provider.getModels().find(value => value.id === 'gpt-5.6-luna')
  const apiKey = 'e30.' + Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'fixture' } })).toString('base64url') + '.fixture'
  const context = { messages: [{ role: 'user', content: 'fixture', timestamp: Date.now() }] }
  try {
    const events = []
    for await (const event of provider.streamSimple(model, context, { apiKey, transport: 'sse' })) events.push(event.type)
    assert.ok(events.includes('done'), events.join(','))
    assert.deepEqual(direct, [{ url, dispatcher: true }])
    assert.equal(assignments, 0)
  } finally {
    if (descriptor === undefined) delete globalThis.fetch
    else Object.defineProperty(globalThis, 'fetch', descriptor)
    transport.dispose()
  }
})
