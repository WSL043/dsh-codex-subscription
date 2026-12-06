import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import diagnosticsChannel from 'node:diagnostics_channel'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ProxyAgent } from 'undici'

import { createModelSseProxyPool } from '../src/model-sse-proxy-pool.js'
import { createCodexNetworkTransport, withCodexNetwork } from '../src/oauth-network.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const CERT_PATH = join(HERE, 'fixtures', 'model-sse-tls', 'loopback-cert.pem')
const KEY_PATH = join(HERE, 'fixtures', 'model-sse-tls', 'loopback-key.pem')
const CERT = readFileSync(CERT_PATH, 'utf8')
const KEY = readFileSync(KEY_PATH, 'utf8')
const CHANNEL_NAME = 'undici:client:sendHeaders'

async function startTlsServer(t, { useHttp2 = true, handler }) {
  const server = useHttp2
    ? http2.createSecureServer({ key: KEY, cert: CERT, allowHTTP1: true }, handler)
    : https.createServer({ key: KEY, cert: CERT }, handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => {
    server.closeAllConnections?.()
    server.close(resolve)
  }))
  return server.address().port
}

async function startConnectProxy(t, { onConnect } = {}) {
  const server = http.createServer()
  const sockets = new Set()
  let tunnels = 0
  server.on('connect', (request, clientSocket, head) => {
    tunnels += 1
    sockets.add(clientSocket)
    clientSocket.once('close', () => sockets.delete(clientSocket))
    if (onConnect) {
      onConnect(request, clientSocket, head, tunnels)
      return
    }
    const [host, rawPort] = request.url.split(':')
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
    for (const socket of sockets) socket.destroy()
    server.closeAllConnections?.()
    server.close(resolve)
  }))
  return {
    port: server.address().port,
    get tunnels() { return tunnels },
    sockets,
  }
}

function createLoopbackAgent(uri) {
  return new ProxyAgent({
    uri,
    requestTls: { allowH2: true, ca: CERT },
    connections: 4,
    keepAliveTimeout: 60_000,
    keepAliveMaxTimeout: 60_000,
  })
}

function dispatchFetch(pool, proxyUri, url, init = {}) {
  const dispatcher = {
    dispatch(options, handler) {
      return pool.dispatch(proxyUri, options, handler, init.signal)
    },
  }
  return globalThis.fetch(url, { ...init, dispatcher })
}

test('default ProxyAgent config negotiates HTTP/2 ALPN inside CONNECT tunnel and reuses it', { timeout: 10_000 }, async t => {
  const targetPort = await startTlsServer(t, {
    useHttp2: true,
    handler: (req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(`data: ${req.httpVersion}\n\n`)
    },
  })
  const proxy = await startConnectProxy(t)
  const script = `
    import { createModelSseProxyPool } from './src/model-sse-proxy-pool.js';
    const events = [];
    const pool = createModelSseProxyPool({ onProtocol: event => events.push(event) });
    const proxyUri = 'http://127.0.0.1:${proxy.port}';
    const url = 'https://127.0.0.1:${targetPort}/backend-api/codex/responses';
    const dispatcher = { dispatch: (opts, handler) => pool.dispatch(proxyUri, opts, handler) };
    const bodies = [];
    for (let i = 0; i < 3; i++) {
      const res = await fetch(url, { method: 'POST', body: '{}', dispatcher });
      bodies.push((await res.text()).trim());
    }
    await pool.destroy();
    console.log(JSON.stringify({ bodies, events }));
  `
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    cwd: join(HERE, '..'),
    env: { ...process.env, NODE_EXTRA_CA_CERTS: CERT_PATH },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  const [code] = await once(child, 'exit')
  assert.equal(code, 0, stderr)
  const result = JSON.parse(stdout.trim())
  assert.deepEqual(result.bodies, ['data: 2.0', 'data: 2.0', 'data: 2.0'])
  assert.equal(proxy.tunnels, 1)
  assert.deepEqual(result.events, [
    { socketId: 1, protocol: 'h2', requestNumber: 1 },
    { socketId: 1, protocol: 'h2', requestNumber: 2 },
    { socketId: 1, protocol: 'h2', requestNumber: 3 },
  ])
})

test('H2 tunnel reuse caps protocol telemetry at 12 POST logs per socket with zero secret leakage', { timeout: 10_000 }, async t => {
  const targetPort = await startTlsServer(t, {
    useHttp2: true,
    handler: (req, res) => {
      req.resume()
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: ok\n\n')
    },
  })
  const proxy = await startConnectProxy(t)
  const telemetry = []
  const pool = createModelSseProxyPool({
    createProxyAgent: createLoopbackAgent,
    onProtocol: event => telemetry.push(event),
  })
  t.after(() => pool.destroy())

  const proxyUri = `http://proxy-user:proxy-secret@127.0.0.1:${proxy.port}`
  const url = `https://127.0.0.1:${targetPort}/backend-api/codex/responses`

  const getRes = await dispatchFetch(pool, proxyUri, url, { method: 'GET' })
  assert.equal(await getRes.text(), 'data: ok\n\n')

  for (let i = 0; i < 15; i++) {
    const res = await dispatchFetch(pool, proxyUri, url, {
      method: 'POST',
      headers: {
        authorization: 'Bearer oauth-secret-token',
        'x-api-key': 'private-api-key',
      },
      body: JSON.stringify({ prompt: 'private-user-prompt' }),
    })
    assert.equal(res.status, 200)
    await res.text()
  }

  assert.equal(proxy.tunnels, 1)
  assert.equal(telemetry.length, 12)
  assert.deepEqual(
    telemetry,
    Array.from({ length: 12 }, (_, index) => ({
      socketId: 1,
      protocol: 'h2',
      requestNumber: index + 1,
    })),
  )
  const serialized = JSON.stringify(telemetry)
  assert.doesNotMatch(serialized, /oauth-secret|private-api-key|private-user-prompt|proxy-secret|proxy-user|127\.0\.0\.1|codex\/responses/u)
})

test('HTTP/1.1 fallback reuses keep-alive tunnel and reports http/1.1 protocol', { timeout: 10_000 }, async t => {
  const targetPort = await startTlsServer(t, {
    useHttp2: false,
    handler: (req, res) => {
      req.resume()
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(`data: ${req.httpVersion}\n\n`)
    },
  })
  const proxy = await startConnectProxy(t)
  const telemetry = []
  const pool = createModelSseProxyPool({
    createProxyAgent: createLoopbackAgent,
    onProtocol: event => telemetry.push(event),
  })
  t.after(() => pool.destroy())

  const proxyUri = `http://127.0.0.1:${proxy.port}`
  const url = `https://127.0.0.1:${targetPort}/backend-api/codex/responses`
  for (let i = 0; i < 3; i++) {
    const res = await dispatchFetch(pool, proxyUri, url, { method: 'POST', body: '{}' })
    assert.equal((await res.text()).trim(), 'data: 1.1')
    await new Promise(resolve => setImmediate(resolve))
  }

  assert.equal(proxy.tunnels, 1)
  assert.deepEqual(telemetry, [
    { socketId: 1, protocol: 'http/1.1', requestNumber: 1 },
    { socketId: 1, protocol: 'http/1.1', requestNumber: 2 },
    { socketId: 1, protocol: 'http/1.1', requestNumber: 3 },
  ])
})

test('concurrent SSE POSTs run concurrently without serializing behind an open stream', { timeout: 10_000 }, async t => {
  let releaseFirst
  let requestIndex = 0
  const targetPort = await startTlsServer(t, {
    useHttp2: true,
    handler: (req, res) => {
      requestIndex += 1
      req.resume()
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      if (requestIndex === 1) {
        res.write('data: first-start\n\n')
        releaseFirst = () => res.end('data: first-end\n\n')
      } else {
        res.end('data: second\n\n')
      }
    },
  })
  const proxy = await startConnectProxy(t)
  const pool = createModelSseProxyPool({ createProxyAgent: createLoopbackAgent })
  t.after(() => pool.destroy())

  const proxyUri = `http://127.0.0.1:${proxy.port}`
  const url = `https://127.0.0.1:${targetPort}/backend-api/codex/responses`

  const firstRes = await dispatchFetch(pool, proxyUri, url, { method: 'POST', body: '{}' })
  const firstReader = firstRes.body.getReader()
  const firstChunk = await firstReader.read()
  assert.match(new TextDecoder().decode(firstChunk.value), /first-start/u)

  const secondRes = await dispatchFetch(pool, proxyUri, url, { method: 'POST', body: '{}' })
  assert.equal(await secondRes.text(), 'data: second\n\n')

  releaseFirst()
  const rest = await firstReader.read()
  assert.match(new TextDecoder().decode(rest.value), /first-end/u)
  assert.equal((await firstReader.read()).done, true)
})

test('idle timer unrefs and retires the proxy agent after 60s of inactivity', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => t.mock.timers.reset())

  const created = []
  const pool = createModelSseProxyPool({
    createProxyAgent: uri => {
      const agent = {
        uri,
        closed: 0,
        destroyed: 0,
        dispatch(_opts, handler) {
          handler.onConnect?.(() => {})
          handler.onComplete?.({})
          return true
        },
        close() { this.closed += 1; return Promise.resolve() },
        destroy() { this.destroyed += 1; return Promise.resolve() },
      }
      created.push(agent)
      return agent
    },
  })
  t.after(() => pool.destroy())

  const handler = { onConnect() {}, onComplete() {}, onError() {} }
  pool.dispatch('http://127.0.0.1:7890', { origin: 'https://chatgpt.com', method: 'POST' }, handler)
  t.mock.timers.tick(30_000)
  assert.equal(created[0].closed, 0)

  pool.dispatch('http://127.0.0.1:7890', { origin: 'https://chatgpt.com', method: 'POST' }, handler)
  t.mock.timers.tick(30_000)
  assert.equal(created[0].closed, 0, 'new activity resets the 60s idle timer')

  t.mock.timers.tick(30_000)
  assert.equal(created[0].closed, 1)
  assert.equal(created[0].destroyed, 0)
})

test('proxy URI change retires old agent gracefully without killing its in-flight stream', { timeout: 10_000 }, async t => {
  let releaseA
  const portA = await startTlsServer(t, {
    useHttp2: true,
    handler: (_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: a1\n\n')
      releaseA = () => res.end('data: a2\n\n')
    },
  })
  const portB = await startTlsServer(t, {
    useHttp2: true,
    handler: (_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: b1\n\n')
    },
  })
  const proxyA = await startConnectProxy(t)
  const proxyB = await startConnectProxy(t)
  const pool = createModelSseProxyPool({ createProxyAgent: createLoopbackAgent })
  t.after(() => pool.destroy())

  const resA = await dispatchFetch(pool, `http://127.0.0.1:${proxyA.port}`, `https://127.0.0.1:${portA}/backend-api/codex/responses`, {
    method: 'POST', body: '{}',
  })
  const readerA = resA.body.getReader()
  const chunkA1 = await readerA.read()
  assert.match(new TextDecoder().decode(chunkA1.value), /a1/u)

  const resB = await dispatchFetch(pool, `http://127.0.0.1:${proxyB.port}`, `https://127.0.0.1:${portB}/backend-api/codex/responses`, {
    method: 'POST', body: '{}',
  })
  assert.equal(await resB.text(), 'data: b1\n\n')
  assert.equal(proxyA.tunnels, 1)
  assert.equal(proxyB.tunnels, 1)

  releaseA()
  const chunkA2 = await readerA.read()
  assert.match(new TextDecoder().decode(chunkA2.value), /a2/u)
  assert.equal((await readerA.read()).done, true)
})

test('drain() lets in-flight streams finish gracefully while new requests open a fresh tunnel', { timeout: 10_000 }, async t => {
  let releaseFirst
  let count = 0
  const targetPort = await startTlsServer(t, {
    useHttp2: true,
    handler: (_req, res) => {
      count += 1
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      if (count === 1) {
        res.write('data: first-part\n\n')
        releaseFirst = () => res.end('data: first-done\n\n')
      } else {
        res.end('data: fresh-tunnel\n\n')
      }
    },
  })
  const proxy = await startConnectProxy(t)
  const telemetry = []
  const pool = createModelSseProxyPool({
    createProxyAgent: createLoopbackAgent,
    onProtocol: event => telemetry.push(event),
  })
  t.after(() => pool.destroy())

  const proxyUri = `http://127.0.0.1:${proxy.port}`
  const url = `https://127.0.0.1:${targetPort}/backend-api/codex/responses`

  const res1 = await dispatchFetch(pool, proxyUri, url, { method: 'POST', body: '{}' })
  const reader1 = res1.body.getReader()
  assert.match(new TextDecoder().decode((await reader1.read()).value), /first-part/u)

  const drainPromise = pool.drain()
  const res2 = await dispatchFetch(pool, proxyUri, url, { method: 'POST', body: '{}' })
  assert.equal(await res2.text(), 'data: fresh-tunnel\n\n')
  assert.equal(proxy.tunnels, 2)

  releaseFirst()
  assert.match(new TextDecoder().decode((await reader1.read()).value), /first-done/u)
  assert.equal((await reader1.read()).done, true)
  await drainPromise

  assert.deepEqual(telemetry, [
    { socketId: 1, protocol: 'h2', requestNumber: 1 },
    { socketId: 2, protocol: 'h2', requestNumber: 1 },
  ])
})

test('stalled CONNECT abort destroys an idle entry but preserves concurrent sibling SSE streams', { timeout: 10_000 }, async t => {
  let releaseSibling
  const targetPort = await startTlsServer(t, {
    useHttp2: true,
    handler: (_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: sibling-open\n\n')
      releaseSibling = () => res.end('data: sibling-done\n\n')
    },
  })
  let stallNextConnect = false
  const stalledEvents = []
  const proxy = await startConnectProxy(t, {
    onConnect(request, clientSocket, head) {
      if (stallNextConnect) {
        const closed = Promise.withResolvers()
        stalledEvents.push({ url: request.url, closed: closed.promise })
        clientSocket.on('error', () => {})
        clientSocket.on('end', () => clientSocket.end())
        clientSocket.once('close', closed.resolve)
        clientSocket.resume()
        return
      }
      const [host, rawPort] = request.url.split(':')
      const upstream = net.connect(Number(rawPort), host, () => {
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (head?.length) upstream.write(head)
        upstream.pipe(clientSocket)
        clientSocket.pipe(upstream)
      })
      upstream.on('error', () => clientSocket.destroy())
      clientSocket.on('error', () => upstream.destroy())
    },
  })

  const pool = createModelSseProxyPool({ createProxyAgent: createLoopbackAgent })
  t.after(() => pool.destroy())
  const proxyUri = `http://127.0.0.1:${proxy.port}`
  const url = `https://127.0.0.1:${targetPort}/backend-api/codex/responses`

  // Open sibling stream first
  const siblingRes = await dispatchFetch(pool, proxyUri, url, { method: 'POST', body: '{}' })
  const siblingReader = siblingRes.body.getReader()
  assert.match(new TextDecoder().decode((await siblingReader.read()).value), /sibling-open/u)

  // Now stall a concurrent request's CONNECT to a different origin (so Pool allocates a separate Client/CONNECT)
  stallNextConnect = true
  const controller = new AbortController()
  const stalledReq = dispatchFetch(pool, proxyUri, 'https://stalled.invalid/backend-api/codex/responses', {
    method: 'POST',
    body: '{}',
    signal: controller.signal,
  })
  while (stalledEvents.length < 1) await new Promise(resolve => setImmediate(resolve))
  assert.equal(stalledEvents[0].url, 'stalled.invalid:443')
  controller.abort()
  await assert.rejects(stalledReq, { name: 'AbortError' })

  // Sibling stream MUST survive intact
  releaseSibling()
  assert.match(new TextDecoder().decode((await siblingReader.read()).value), /sibling-done/u)
  assert.equal((await siblingReader.read()).done, true)

  // Now test single stalled CONNECT with 0 remaining active requests -> destroys promptly
  const singlePool = createModelSseProxyPool({ createProxyAgent: createLoopbackAgent })
  t.after(() => singlePool.destroy())
  const singleAbort = new AbortController()
  const singleReq = dispatchFetch(singlePool, proxyUri, 'https://stalled-single.invalid/backend-api/codex/responses', {
    method: 'POST',
    body: '{}',
    signal: singleAbort.signal,
  })
  while (stalledEvents.length < 2) await new Promise(resolve => setImmediate(resolve))
  assert.equal(stalledEvents[1].url, 'stalled-single.invalid:443')
  singleAbort.abort()
  await assert.rejects(singleReq, { name: 'AbortError' })
  await stalledEvents[1].closed
})

test('destroy() sets closed, unsubscribes diagnostics channel, destroys all agents, and rejects subsequent dispatches', async () => {
  const agents = []
  const pool = createModelSseProxyPool({
    onProtocol: () => {},
    createProxyAgent: uri => {
      const agent = {
        uri,
        closed: 0,
        destroyed: 0,
        dispatch(_opts, handler) {
          handler.onConnect?.(() => {})
          return true
        },
        close() { this.closed += 1; return Promise.resolve() },
        destroy() { this.destroyed += 1; return Promise.resolve() },
      }
      agents.push(agent)
      return agent
    },
  })

  assert.equal(diagnosticsChannel.channel(CHANNEL_NAME).hasSubscribers, true)
  pool.dispatch('http://127.0.0.1:7890', { origin: 'https://chatgpt.com', method: 'POST' }, { onConnect() {}, onComplete() {}, onError() {} })
  pool.drain()
  pool.dispatch('http://127.0.0.1:7891', { origin: 'https://chatgpt.com', method: 'POST' }, { onConnect() {}, onComplete() {}, onError() {} })

  await pool.destroy()
  assert.equal(diagnosticsChannel.channel(CHANNEL_NAME).hasSubscribers, false)
  assert.equal(agents.length, 2)
  assert.equal(agents[0].closed, 1)
  assert.equal(agents[0].destroyed, 1)
  assert.equal(agents[1].destroyed, 1)
  assert.throws(
    () => pool.dispatch('http://127.0.0.1:7891', { origin: 'https://chatgpt.com', method: 'POST' }, { onConnect() {}, onComplete() {}, onError() {} }),
    { message: 'Codex model SSE proxy pool is closed' },
  )
})

test('handler Proxy preserves receiver binding for handlers using private fields', async () => {
  class UndiciLikeHandler {
    #calls = []
    onConnect() { this.#calls.push('onConnect') }
    onRequestStart() { this.#calls.push('onRequestStart') }
    onHeaders() { this.#calls.push('onHeaders') }
    onData() { this.#calls.push('onData') }
    onComplete() { this.#calls.push('onComplete') }
    onResponseEnd() { this.#calls.push('onResponseEnd') }
    onError() { this.#calls.push('onError') }
    onResponseError() { this.#calls.push('onResponseError') }
    calls() { return [...this.#calls] }
  }

  const handler = new UndiciLikeHandler()
  const pool = createModelSseProxyPool({
    createProxyAgent: () => ({
      dispatch(_opts, h) {
        h.onConnect(() => {})
        h.onRequestStart({}, {})
        h.onHeaders(200, [], () => {}, 'OK')
        h.onData(Buffer.from('ok'))
        h.onResponseEnd({}, {})
        h.onComplete({})
        return true
      },
      close() { return Promise.resolve() },
      destroy() { return Promise.resolve() },
    }),
  })
  try {
    pool.dispatch('http://127.0.0.1:7890', { origin: 'https://chatgpt.com', method: 'POST' }, handler)
    assert.deepEqual(handler.calls(), [
      'onConnect',
      'onRequestStart',
      'onHeaders',
      'onData',
      'onResponseEnd',
      'onComplete',
    ])
  } finally {
    await pool.destroy()
  }
})

test('createCodexNetworkTransport integrates modelProxyPool with drainModelProxyPool, onModelProxyProtocol, and dispose', { timeout: 10_000 }, async t => {
  let count = 0
  let releaseFirst
  const targetPort = await startTlsServer(t, {
    useHttp2: true,
    handler: (req, res) => {
      count += 1
      req.resume()
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      if (count === 1) {
        res.write('data: turn-1\n\n')
        releaseFirst = () => res.end('data: turn-1-done\n\n')
      } else {
        res.end('data: turn-2\n\n')
      }
    },
  })
  const proxy = await startConnectProxy(t, {
    onConnect(request, clientSocket, head) {
      assert.equal(request.url, 'chatgpt.com:443')
      const upstream = net.connect(targetPort, '127.0.0.1', () => {
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (head?.length) upstream.write(head)
        upstream.pipe(clientSocket)
        clientSocket.pipe(upstream)
      })
      upstream.on('error', () => clientSocket.destroy())
      clientSocket.on('error', () => upstream.destroy())
    },
  })
  const protocols = []
  const transport = createCodexNetworkTransport({
    env: { HTTPS_PROXY: `http://127.0.0.1:${proxy.port}` },
    createProxyAgent: uri => new ProxyAgent({
      uri,
      requestTls: { allowH2: true, ca: CERT, servername: 'localhost' },
      connections: 4,
      keepAliveTimeout: 60_000,
      keepAliveMaxTimeout: 60_000,
    }),
    onModelProxyProtocol: event => protocols.push(event),
  })
  t.after(() => transport.dispose())

  const res1 = await transport.run('model', fetch => fetch('https://chatgpt.com/backend-api/codex/responses', {
    method: 'POST', body: '{}',
  }), { requestFetch: true })
  const reader1 = res1.body.getReader()
  assert.match(new TextDecoder().decode((await reader1.read()).value), /turn-1/u)

  const draining = transport.drainModelProxyPool()
  const res2 = await transport.run('model', fetch => fetch('https://chatgpt.com/backend-api/codex/responses', {
    method: 'POST', body: '{}',
  }), { requestFetch: true })
  assert.equal(await res2.text(), 'data: turn-2\n\n')

  releaseFirst()
  assert.match(new TextDecoder().decode((await reader1.read()).value), /turn-1-done/u)
  assert.equal((await reader1.read()).done, true)
  await draining

  assert.equal(proxy.tunnels, 2)
  assert.deepEqual(protocols, [
    { socketId: 1, protocol: 'h2', requestNumber: 1 },
    { socketId: 2, protocol: 'h2', requestNumber: 1 },
  ])

  await transport.dispose()
  await assert.rejects(
    transport.run('model', fetch => fetch('https://chatgpt.com/backend-api/codex/responses', {
      method: 'POST', body: '{}',
    }), { requestFetch: true }),
    error => (error?.cause?.message ?? error?.message) === 'Codex model SSE proxy pool is closed',
  )
})
