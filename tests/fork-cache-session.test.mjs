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

test('a parent cycle ends, and a long ID is clamped like the parent\'s own header', () => {
  registry(fork('a', 'b'), fork('b', 'a')).forks.resolve('a')
  const long = 'x'.repeat(80)
  assert.equal(registry(session(long), fork('child', long)).forks.resolve('child'), 'x'.repeat(64))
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

test('a WebSocket connection names the parent by its own scoped key', async () => {
  let mode = 'websocket'
  const connection = createSubscriptionConnection({ resolveMode: () => mode, resolveProxy: async () => undefined })
  const prepare = (sessionId, cacheSession, apiKey = 'token') => connection.prepare({ sessionId, apiKey }, { cacheSession })
  try {
    const parent = await prepare('root'), child = await prepare('child', 'root')
    assert.equal(parent.network.cacheSession, undefined)
    assert.equal(child.network.cacheSession, parent.options.sessionId)
    assert.notEqual(child.options.sessionId, parent.options.sessionId)
    assert.notEqual((await prepare('child', 'root', 'other-account')).network.cacheSession, parent.options.sessionId)
    mode = 'sse'
    assert.equal((await prepare('child', 'root')).network, undefined)
  } finally { connection.dispose() }
})
