import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createForkCacheSessions } from '../src/fork-cache-session.js'
import { createCodexNetworkTransport } from '../src/oauth-network.js'
import { openaiCodexSubscriptionProvider } from '../src/pi-ai-runtime.js'
import { createSubscriptionConnection } from '../src/subscription-connection.js'

const session = (id, header = {}) => ({ id, header })
const fork = (id, parentSession) => session(id, { origin: 'subagent', isSeeded: true, parentSession })
function registry(...sessions) {
  const live = new Map(sessions.map(item => [item.id, item]))
  return { live, forks: createForkCacheSessions({ resolveSession: id => live.get(id) }) }
}

test('only forked subagents resolve to the conversation they replay', () => {
  const { forks } = registry(
    session('root', { isSeeded: false }), fork('child', 'root'), fork('grandchild', 'child'),
    session('fresh', { origin: 'subagent', isSeeded: false, parentSession: 'root' }), fork('fork-of-fresh', 'fresh'),
    session('branch', { isSeeded: true, parentSession: 'root' }),
  )
  assert.equal(forks.resolve('child'), 'root')
  assert.equal(forks.resolve('grandchild'), 'root')
  assert.equal(forks.resolve('fork-of-fresh'), 'fresh')
  for (const id of ['root', 'fresh', 'branch', 'unknown', undefined]) assert.equal(forks.resolve(id), undefined)
})

test('the answer survives unloading the ancestors and is dropped with the child', () => {
  const child = fork('child', 'root'), grandchild = fork('grandchild', 'child')
  const { live, forks } = registry(session('root'), child, grandchild)
  forks.created(child); forks.created(grandchild)
  live.delete('root'); live.delete('child'); forks.disposed(child)
  assert.equal(forks.resolve('grandchild'), 'root')
  forks.disposed(grandchild); live.delete('grandchild')
  assert.equal(forks.resolve('grandchild'), undefined)
})

test('a parent cycle ends safely, invalid header chars are rejected, and long IDs stay intact for WebSocket hashing', async () => {
  assert.equal(registry(fork('a', 'b'), fork('b', 'a')).forks.resolve('a'), undefined)
  assert.equal(registry(fork('a', 'b'), fork('b', 'a'), fork('c', 'a')).forks.resolve('c'), undefined)
  const long = 'x'.repeat(80)
  assert.equal(registry(session(long), fork('child', long)).forks.resolve('child'), long)
  for (const invalid of ['bad\r\nid', '   ', 'cafe\u00e9', '中文session']) {
    assert.equal(registry(session(invalid), fork('child', invalid)).forks.resolve('child'), undefined)
  }
  const throwing = createForkCacheSessions({ resolveSession() { throw new Error('boom') } })
  assert.equal(throwing.resolve('child'), undefined)
  const partialThrow = createForkCacheSessions({
    resolveSession(id) {
      if (id === 'child') return fork('child', 'mid')
      throw new Error('boom')
    },
  })
  assert.equal(partialThrow.resolve('child'), undefined)
  // SSE clamps the header to 64 chars while WebSocket hashes the full parent ID
  const connection = createSubscriptionConnection({ resolveMode: () => 'websocket', resolveProxy: async () => undefined })
  try {
    const parent = await connection.prepare({ sessionId: long, apiKey: 'token' })
    const child = await connection.prepare({ sessionId: 'child', apiKey: 'token' }, { cacheSession: long })
    assert.equal(child.network.cacheSession, parent.options.sessionId)
  } finally { connection.dispose() }
})

test('SSE cacheSession rewriting applies only to Codex responses, blocks redirects, and clamps to 64 chars', async () => {
  const seen = []
  const long = 'y'.repeat(80)
  await createCodexNetworkTransport({ env: {}, platform: 'linux' }).run('model', async fetch => {
    await fetch('https://chatgpt.com/backend-api/codex/responses', { headers: { 'session-id': 'child', 'x-client-request-id': 'child' } })
    await fetch('https://chatgpt.com/backend-api/other', { headers: { 'session-id': 'child' } })
  }, {
    requestFetch: true,
    standardHttps: false,
    cacheSession: long,
    fallbackFetch: async (url, init) => {
      seen.push([new URL(url).pathname, new Headers(init?.headers).get('session-id'), init?.redirect])
      return new Response('ok')
    },
  })
  assert.deepEqual(seen, [
    ['/backend-api/codex/responses', 'y'.repeat(64), 'error'],
    ['/backend-api/other', 'child', undefined],
  ])
})

const jwt = `e30.${Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'account-1' } })).toString('base64url')}.sig`
async function send(sessionId, extra = {}) {
  const { forks } = registry(session('root'), fork('child', 'root'))
  let headers
  const provider = openaiCodexSubscriptionProvider({ runNetwork: createCodexNetworkTransport({ env: {} }).run, resolveCacheSession: forks.resolve })
  const model = provider.getModels().find(item => item.reasoning)
  const events = [
    { type: 'response.created', response: { id: 'r1' } },
    { type: 'response.completed', response: { id: 'r1', status: 'completed', output: [], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } },
  ]
  for await (const _ of provider.streamSimple(model, { messages: [{ role: 'user', content: 'hello', timestamp: 1 }] }, {
    apiKey: jwt, sessionId, transport: 'sse', cacheRetention: 'short', maxRetries: 0, ...extra,
    async fetch(_url, init) {
      headers = new Headers(init.headers)
      return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
    },
  })) { /* drain */ }
  assert.ok(headers, 'request reached fetch')
  return headers
}

test('an SSE request from a fork names its parent in session-id only', async () => {
  const child = await send('child')
  assert.equal(child.get('session-id'), 'root')
  assert.equal(child.get('x-client-request-id'), 'child')
  assert.equal(child.get('authorization'), `Bearer ${jwt}`)
  assert.equal((await send('root')).get('session-id'), 'root')
})

test('auxiliary and uncached requests keep their own identity', async () => {
  assert.equal((await send('child', { purpose: 'session-title' })).get('session-id'), 'child')
  assert.notEqual((await send('child', { cacheRetention: 'none' })).get('session-id'), 'root')
})

test('a fork\'s model WebSocket names its parent; other sockets are untouched', async () => {
  const opened = []
  class FakeSocket extends EventEmitter { constructor(url, options) { super(); opened.push([new URL(url).pathname, options.headers]) } send() {} }
  await createCodexNetworkTransport({ env: {} }).run('model', async () => {
    const headers = { 'session-id': 'child', 'x-client-request-id': 'child' }
    new globalThis.WebSocket('wss://chatgpt.com/backend-api/codex/responses', { headers })
    new globalThis.WebSocket('wss://chatgpt.com/backend-api/other', { headers })
  }, { requestFetch: true, websocket: true, WebSocket: FakeSocket, cacheSession: 'root' })
  assert.deepEqual(opened, [
    ['/backend-api/codex/responses', { 'session-id': 'root', 'x-client-request-id': 'child' }],
    ['/backend-api/other', { 'session-id': 'child', 'x-client-request-id': 'child' }],
  ])
})

test('a WebSocket connection names the parent by its own scoped key, separates auxiliary sockets, and preserves cache key on forced-sse', async () => {
  let mode = 'websocket'
  const connection = createSubscriptionConnection({ resolveMode: () => mode, resolveProxy: async () => undefined, maxSessions: 3 })
  const prepare = (sessionId, cacheSession, apiKey = 'token', extra = {}) => connection.prepare({ sessionId, apiKey }, { cacheSession, ...extra })
  try {
    const parent = await prepare('root'), child = await prepare('child', 'root')
    const childAux = await prepare('child', undefined)
    assert.equal(parent.network.cacheSession, undefined)
    assert.equal(child.network.cacheSession, parent.options.sessionId)
    assert.notEqual(child.options.sessionId, parent.options.sessionId)
    assert.notEqual(child.options.sessionId, childAux.options.sessionId, 'auxiliary requests on the child must not share the fork parent-cache socket')
    assert.equal(childAux.network.cacheSession, undefined)
    // Forced SSE (e.g. compaction) in WebSocket mode still carries the parent's scoped cache key
    const forced = await prepare('child', 'root', 'token', { allowWebSocket: false })
    assert.equal(forced.options.transport, 'sse')
    assert.equal(forced.network.cacheSession, parent.options.sessionId)
    // Capacity fallback in WebSocket mode also keeps the parent's scoped cache key
    const overflow = await prepare('other-child', 'root')
    assert.equal(overflow.options.transport, 'sse')
    assert.equal(overflow.network.cacheSession, parent.options.sessionId)
    assert.notEqual((await prepare('child', 'root', 'other-account')).network.cacheSession, parent.options.sessionId)
    mode = 'sse'
    assert.equal((await prepare('child', 'root')).network, undefined)
  } finally { connection.dispose() }
})
