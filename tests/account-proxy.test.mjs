import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ProxyAgent } from 'undici'

import {
  createAccountProxyStore,
  maskProxyUrl,
  probeUpstreamProxy,
  validateProxyUrl,
} from '../src/account-proxy-store.js'
import { createAccountUsageReader } from '../src/account-usage.js'
import { createConnectorAccountRouter } from '../src/connectors.js'
import { createCodexAuthService } from '../src/credential-store.js'
import { createModelSseProxyPool } from '../src/model-sse-proxy-pool.js'
import { createCodexNetworkTransport, PROXY_UNAVAILABLE_CODE } from '../src/oauth-network.js'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const CERT = readFileSync(join(HERE, 'fixtures', 'model-sse-tls', 'loopback-cert.pem'), 'utf8')
const KEY = readFileSync(join(HERE, 'fixtures', 'model-sse-tls', 'loopback-key.pem'), 'utf8')

function tempProxyFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-codex-proxy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'account-proxies.json')
}

async function startConnectProxy(t, { requireAuth, rejectStatus } = {}) {
  const server = http.createServer()
  const hits = []
  const sockets = new Set()
  server.on('connect', (req, clientSocket, head) => {
    sockets.add(clientSocket)
    clientSocket.once('close', () => sockets.delete(clientSocket))
    hits.push({ url: req.url, auth: req.headers['proxy-authorization'] })
    if (rejectStatus) {
      clientSocket.end(`HTTP/1.1 ${rejectStatus} Rejected\r\n\r\n`)
      return
    }
    if (requireAuth && req.headers['proxy-authorization'] !== `Basic ${Buffer.from(requireAuth).toString('base64')}`) {
      clientSocket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n')
      return
    }
    const [host, rawPort] = req.url.split(':')
    const upstream = net.connect(Number(rawPort), host, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head?.length) upstream.write(head)
      upstream.pipe(clientSocket)
      clientSocket.pipe(upstream)
    })
    upstream.on('error', () => clientSocket.destroy())
    clientSocket.on('error', () => upstream.destroy())
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => {
    for (const s of sockets) s.destroy()
    server.closeAllConnections?.()
    server.close(resolve)
  }))
  return {
    port: server.address().port,
    url: `http://127.0.0.1:${server.address().port}/`,
    hits,
  }
}

async function startTlsTarget(t) {
  const server = http2.createSecureServer({ key: KEY, cert: CERT, allowHTTP1: true }, (req, res) => {
    req.resume()
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('ok')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => {
    server.closeAllConnections?.()
    server.close(resolve)
  }))
  return server.address().port
}

test('validateProxyUrl and maskProxyUrl enforce HTTP/HTTPS and never leak credentials', () => {
  assert.equal(validateProxyUrl(''), undefined)
  assert.equal(validateProxyUrl('   '), undefined)
  assert.equal(validateProxyUrl(undefined), undefined)
  assert.equal(validateProxyUrl('127.0.0.1:7890'), 'http://127.0.0.1:7890/')
  assert.equal(validateProxyUrl('http://user:s3cr3t@127.0.0.1:7890'), 'http://user:s3cr3t@127.0.0.1:7890/')
  assert.equal(validateProxyUrl('https://proxy.example:8443'), 'https://proxy.example:8443/')

  for (const invalid of ['socks5://127.0.0.1:1080', 'http://127.0.0.1:7890/path', 'http://127.0.0.1:7890?a=1', 'http://127.0.0.1:7890#x', 'http://bad\nproxy:7890', 'ftp://127.0.0.1:21']) {
    assert.throws(() => validateProxyUrl(invalid), { code: 'invalid-proxy' })
  }

  assert.equal(maskProxyUrl('http://alice:super-secret@127.0.0.1:7890/'), 'http://alice:****@127.0.0.1:7890')
  assert.equal(maskProxyUrl('http://127.0.0.1:7890/'), 'http://127.0.0.1:7890')
  assert.doesNotMatch(maskProxyUrl('http://alice:super-secret@127.0.0.1:7890/'), /super-secret/u)
})

test('accountProxyStore persists atomically, masks credentials, enforces read-only, and isolates plans fail-closed', async t => {
  const file = tempProxyFile(t)
  let changed = 0
  const store = createAccountProxyStore({ file, onChanged: () => { changed += 1 } })

  assert.deepEqual(store.planFor('acc-a'), { isolated: false, source: 'legacy', candidates: [] })
  await store.saveDefault('http://defuser:defpass@127.0.0.1:7890')
  assert.equal(changed, 1)
  assert.deepEqual(store.planFor('acc-a'), { isolated: true, source: 'plugin-proxy', candidates: ['http://defuser:defpass@127.0.0.1:7890/'] })
  assert.deepEqual(store.planFor(null), { isolated: true, source: 'plugin-proxy', candidates: ['http://defuser:defpass@127.0.0.1:7890/'] })

  await store.saveAccount('acc-a', { primary: 'http://auser:apass@127.0.0.1:7891', backup: 'http://127.0.0.1:7892' })
  assert.deepEqual(store.planFor('acc-a'), {
    isolated: true,
    source: 'account-proxy',
    candidates: ['http://auser:apass@127.0.0.1:7891/', 'http://127.0.0.1:7892/'],
  })
  // Brand-new sign-in (null) uses defaultProxy, never Account A's isolated proxy.
  assert.deepEqual(store.planFor(null), {
    isolated: true,
    source: 'plugin-proxy',
    candidates: ['http://defuser:defpass@127.0.0.1:7890/'],
  })

  // Reload from disk in a fresh store instance.
  const reloaded = createAccountProxyStore({ file })
  const view = reloaded.status([{ id: 'acc-a', label: 'Account 1', email: 'a@example.com', active: true }])
  assert.equal(view.writable, true)
  assert.equal(view.defaultProxy.display, 'http://defuser:****@127.0.0.1:7890')
  assert.equal(view.defaultProxy.hasAuth, true)
  assert.equal(view.accounts[0].primary.display, 'http://auser:****@127.0.0.1:7891')
  assert.equal(view.accounts[0].backup.display, 'http://127.0.0.1:7892')
  assert.doesNotMatch(JSON.stringify(view), /defpass|apass/u)

  // Updating only backup preserves primary's saved credentials.
  await reloaded.saveAccount('acc-a', { backup: 'http://127.0.0.1:7893' })
  assert.deepEqual(reloaded.planFor('acc-a').candidates, ['http://auser:apass@127.0.0.1:7891/', 'http://127.0.0.1:7893/'])

  // Removing an account cleans up its binding.
  await reloaded.removeAccount('acc-a')
  assert.deepEqual(reloaded.planFor('acc-a'), { isolated: true, source: 'plugin-proxy', candidates: ['http://defuser:defpass@127.0.0.1:7890/'] })

  // Read-only store refuses writes cleanly.
  const readOnlyStore = createAccountProxyStore({ file, writable: () => false })
  await assert.rejects(readOnlyStore.saveDefault('http://127.0.0.1:7899'), { code: 'read-only' })
})

test('strict fail-closed isolation blocks host fallback and fails over to backup only on transport errors', async t => {
  const file = tempProxyFile(t)
  const store = createAccountProxyStore({ file })
  await store.saveDefault('http://127.0.0.1:7900')
  await store.saveAccount('acc-a', { primary: 'http://127.0.0.1:7901', backup: 'http://127.0.0.1:7902' })
  await store.saveAccount('acc-b', { primary: 'http://127.0.0.1:7903' })

  const seen = []
  let failPrimary = true
  let failBackup = false
  let primaryHttp429 = false
  const network = createCodexNetworkTransport({
    env: { HTTPS_PROXY: 'http://127.0.0.1:7890' },
    platform: 'linux',
    resolveAccountProxy: id => store.planFor(id),
    resolveActiveAccountId: async () => 'acc-a',
    fetchThroughProxy: async (input, _init, proxyUrl) => {
      seen.push(proxyUrl)
      if (proxyUrl === 'http://127.0.0.1:7901/') {
        if (primaryHttp429) return new Response('rate limited', { status: 429 })
        if (failPrimary) throw Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' })
      }
      if (proxyUrl === 'http://127.0.0.1:7902/' && failBackup) {
        throw Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' })
      }
      if (proxyUrl === 'http://127.0.0.1:7903/') {
        throw Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' })
      }
      return new Response(`via:${proxyUrl}`)
    },
  })

  // 1) Primary transport error -> fails over to backup (never defaultProxy or HTTPS_PROXY).
  const res1 = await network.fetch('quota', 'https://chatgpt.com/backend-api/wham/usage')
  assert.equal(await res1.text(), 'via:http://127.0.0.1:7902/')
  assert.deepEqual(seen, ['http://127.0.0.1:7901/', 'http://127.0.0.1:7902/'])

  // 2) OpenAI HTTP 429 on primary -> does NOT switch to backup!
  seen.length = 0
  primaryHttp429 = true
  const res2 = await network.fetch('quota', 'https://chatgpt.com/backend-api/wham/usage')
  assert.equal(res2.status, 429)
  assert.deepEqual(seen, ['http://127.0.0.1:7901/'])

  // 3) Both primary and backup down -> strictly fail closed (ERR_PROXY_UNAVAILABLE), NEVER touches defaultProxy/HTTPS_PROXY/host.
  seen.length = 0
  primaryHttp429 = false
  failBackup = true
  await assert.rejects(
    network.fetch('quota', 'https://chatgpt.com/backend-api/wham/usage'),
    { code: PROXY_UNAVAILABLE_CODE },
  )
  assert.deepEqual(seen, ['http://127.0.0.1:7901/', 'http://127.0.0.1:7902/'])

  // 4) Account B with only primary down -> strictly fail closed, never touches defaultProxy or Account A's proxy.
  seen.length = 0
  await assert.rejects(
    network.withAccount('acc-b', () => network.fetch('quota', 'https://chatgpt.com/backend-api/wham/usage')),
    { code: PROXY_UNAVAILABLE_CODE },
  )
  assert.deepEqual(seen, ['http://127.0.0.1:7903/'])
})

test('concurrent multi-account usage, connectors, and login keep strict proxy isolation with zero cross-leak', async t => {
  const file = tempProxyFile(t)
  const store = createAccountProxyStore({ file })
  await store.saveDefault('http://127.0.0.1:8100')
  await store.saveAccount('acc-a', { primary: 'http://127.0.0.1:8101' })
  await store.saveAccount('acc-b', { primary: 'http://127.0.0.1:8102' })

  const routes = []
  const network = createCodexNetworkTransport({
    env: {},
    platform: 'linux',
    resolveAccountProxy: id => store.planFor(id),
    resolveActiveAccountId: async () => 'acc-a',
    fetchThroughProxy: async (input, init, proxyUrl) => {
      const url = String(input)
      const auth = new Headers(init?.headers).get('authorization') ?? ''
      routes.push({ url, auth, proxyUrl })
      if (url.includes('/oauth/token')) return new Response(JSON.stringify({ access_token: 'refreshed' }))
      if (url.includes('/wham/usage')) {
        return new Response(JSON.stringify({ plan_type: 'plus', rate_limit: { primary_window: { used_percent: 10, limit_window_seconds: 18000, reset_after_seconds: 1000 } } }), {
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [] } }), {
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  // Concurrent usage + OAuth refresh for Account A and Account B.
  const creds = {
    'acc-a': { type: 'oauth', access: 'tok-a', refresh: 'ref-a', expires: Date.now() + 60_000, accountId: 'acct-a' },
    'acc-b': { type: 'oauth', access: 'tok-b', refresh: 'ref-b', expires: Date.now() + 60_000, accountId: 'acct-b' },
  }
  const vault = {
    list: async () => [
      { id: 'acc-a', label: 'A', active: true },
      { id: 'acc-b', label: 'B', active: false },
    ],
    activeId: async () => 'acc-a',
    readAccount: async id => creds[id],
    modifyAccount: async (id, fn) => fn(creds[id]),
  }
  const usageReader = createAccountUsageReader({
    vault,
    createModels: credStore => ({
      getAuth: async provider => {
        const current = await credStore.read(provider)
        await network.refreshOAuth(() => globalThis.fetch('https://auth.openai.com/oauth/token', {
          method: 'POST',
          headers: { authorization: `Bearer ${current.access}` },
        }))
        return { auth: { apiKey: current.access } }
      },
    }),
    fetch: (input, init) => network.fetch('quota', input, init),
    runForAccount: network.withAccount,
  })

  const readings = await usageReader.readAll({ force: true })
  assert.equal(readings.length, 2)
  assert.ok(readings.every(r => r.usage && !r.error))
  for (const r of routes.filter(r => r.auth === 'Bearer tok-a')) assert.equal(r.proxyUrl, 'http://127.0.0.1:8101/')
  for (const r of routes.filter(r => r.auth === 'Bearer tok-b')) assert.equal(r.proxyUrl, 'http://127.0.0.1:8102/')

  // Pinned connector on Account B while Account A is active -> routes through Account B's proxy!
  routes.length = 0
  const connectorRouter = createConnectorAccountRouter({
    vault,
    getSelection: () => ({ account: 'acc-b', mode: 'read' }),
    runForAccount: network.withAccount,
    createAuth: id => async () => network.withAccount(id, async () => {
      await network.refreshOAuth(() => globalThis.fetch('https://auth.openai.com/oauth/token', {
        method: 'POST',
        headers: { authorization: `Bearer ${creds[id].access}` },
      }))
      return { auth: { apiKey: creds[id].access } }
    }),
    fetch: (input, init) => network.fetch('connectors', input, init),
  })
  const { client } = await connectorRouter.open()
  await client.listTools()
  assert.ok(routes.length >= 2)
  assert.ok(routes.every(r => r.proxyUrl === 'http://127.0.0.1:8102/'))

  // Brand-new login (accountId: null) uses defaultProxy (8100), while renewId: 'acc-b' uses Account B's proxy (8102).
  routes.length = 0
  const authService = createCodexAuthService(
    { login: async () => { await globalThis.fetch('https://auth.openai.com/oauth/token') } },
    { read: async () => undefined },
    {
      runLogin: (op, ctx) => network.run('login', op, { accountId: ctx?.renewId ?? null }),
      accountVault: { ...vault, renew: async () => {}, add: async () => {} },
      createLoginModels: pending => ({
        login: async () => {
          await globalThis.fetch('https://auth.openai.com/oauth/token')
          await pending.modify('openai-codex', () => creds['acc-b'])
        },
      }),
    },
  )
  await authService.login({}, {})
  await authService.login({}, { label: 'Account 3' })
  await authService.login({}, { renewId: 'acc-b' })
  assert.deepEqual(routes.map(r => r.proxyUrl), [
    'http://127.0.0.1:8100/',
    'http://127.0.0.1:8100/',
    'http://127.0.0.1:8102/',
  ])
})

test('model SSE proxy pool isolates TCP/TLS/HTTP2 sockets per account even on the same proxy URI', { timeout: 10_000 }, async t => {
  const targetPort = await startTlsTarget(t)
  const proxy = await startConnectProxy(t)
  const pool = createModelSseProxyPool({
    createProxyAgent: uri => new ProxyAgent({
      uri,
      requestTls: { allowH2: true, ca: CERT },
      connections: 4,
      keepAliveTimeout: 60_000,
      keepAliveMaxTimeout: 60_000,
    }),
  })
  t.after(() => pool.destroy())

  const url = `https://127.0.0.1:${targetPort}/backend-api/codex/responses`
  const sendAs = async accountKey => {
    const res = await globalThis.fetch(url, {
      method: 'POST',
      body: '{}',
      dispatcher: { dispatch: (opts, handler) => pool.dispatch(proxy.url, opts, handler, undefined, accountKey) },
    })
    await res.text()
    return res
  }

  assert.equal((await sendAs('acct:a')).status, 200)
  assert.equal((await sendAs('acct:a')).status, 200)
  assert.equal(proxy.hits.length, 1, 'same account reuses its own tunnel')

  assert.equal((await sendAs('acct:b')).status, 200)
  assert.equal(proxy.hits.length, 2, 'different account opens a separate isolated tunnel even for the same proxy URI')
})

test('real local CONNECT proxies verify probeUpstreamProxy and proxy/* RPC endpoints', { timeout: 10_000 }, async t => {
  const targetPort = await startTlsTarget(t)
  const proxyOk = await startConnectProxy(t, { requireAuth: 'u1:secret-pw' })
  const proxyDeny = await startConnectProxy(t, { rejectStatus: 502 })

  const target = new URL(`https://127.0.0.1:${targetPort}/`)
  // Note: loopback TLS cert is self-signed so probeUpstreamProxy against loopback returns tls-error or connect-failed
  // unless CA matches; verify auth rejection (407) and bad-gateway (502) directly over real TCP sockets!
  const authFail = await probeUpstreamProxy(`http://u1:wrong-pw@127.0.0.1:${proxyOk.port}`, { target, timeoutMs: 3000 })
  assert.deepEqual(authFail, { ok: false, code: 'proxy-auth' })
  const badGw = await probeUpstreamProxy(`http://127.0.0.1:${proxyDeny.port}`, { target, timeoutMs: 3000 })
  assert.deepEqual(badGw, { ok: false, code: 'connect-failed' })

  const file = tempProxyFile(t)
  const probedUrls = []
  const store = createAccountProxyStore({
    file,
    probe: async url => { probedUrls.push(url); return { ok: true, latencyMs: 42 } },
  })
  let accounts = [
    { id: 'acc-1', label: 'Account 1', email: 'one@example.com', active: true },
    { id: 'acc-2', label: 'Account 2', email: 'two@example.com', active: false },
  ]
  const rpc = createSubscriptionRpcHandler({
    accountProxyStore: store,
    accountVault: { list: async () => accounts },
    authHandler: async endpoint => {
      if (endpoint === 'account/remove') accounts = accounts.filter(a => a.id !== 'acc-2')
      return { ok: true, value: { authenticated: true, accounts } }
    },
    onAccountChanged: (endpoint, id) => {
      if (endpoint === 'account/remove' && id) void store.removeAccount(id)
    },
  })

  const saved = await rpc('proxy/save', { scope: 'account', accountId: 'acc-2', primary: 'http://u1:secret-pw@127.0.0.1:7891' })
  assert.equal(saved.ok, true)
  assert.equal(saved.value.accounts[1].primary.display, 'http://u1:****@127.0.0.1:7891')
  assert.doesNotMatch(JSON.stringify(saved), /secret-pw/u)

  // Test saved masked slot server-side without revealing credentials to the client.
  const tested = await rpc('proxy/test', { scope: 'account', accountId: 'acc-2', slot: 'primary' })
  assert.deepEqual(tested, { ok: true, value: { ok: true, latencyMs: 42 } })
  assert.deepEqual(probedUrls, ['http://u1:secret-pw@127.0.0.1:7891/'])

  // Invalid proxy URL is rejected cleanly.
  const bad = await rpc('proxy/save', { scope: 'default', url: 'socks5://127.0.0.1:1080' })
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'invalid-proxy')

  // Removing account-2 cleans up its stored proxy.
  await rpc('account/remove', { id: 'acc-2' })
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.deepEqual(store.planFor('acc-2'), { isolated: false, source: 'legacy', candidates: [] })
})
