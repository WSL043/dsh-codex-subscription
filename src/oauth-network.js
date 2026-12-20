import { createDiagnosticEvents } from './diagnostic-events.js'
import { createModelAttempt } from './model-attempt.js'
import { diagnosticLog } from './diagnostic-log.js'
import { createModelSseProxyPool } from './model-sse-proxy-pool.js'
import {
  buildProxyPlan,
  fetchWithProxyChain,
  isExplicitProxyMode,
  markProxyFailure,
  markProxySuccess,
  materializeProxyCandidates,
  normalizeProxy,
  proxyFromEnvironment,
  resolveAccountKeyForRequest,
  resolveCodexOAuthProxy,
  resolveCodexProxy,
} from './oauth-proxy.js'
import { request as httpsRequest } from 'node:https'
import { AsyncLocalStorage } from 'node:async_hooks'
import { promisify } from 'node:util'
import { zstdDecompress } from 'node:zlib'

import { HttpsProxyAgent } from 'https-proxy-agent'
import WebSocket from 'ws'
import { getGlobalDispatcher } from 'undici'

export { proxyFromEnvironment, resolveCodexOAuthProxy } from './oauth-proxy.js'

const decompressZstd = promisify(zstdDecompress)
const CODEX_AUTH_HOST = 'auth.openai.com'
const CODEX_SUBSCRIPTION_HOST = 'chatgpt.com'
const CODEX_MODEL_SSE_PATH = '/backend-api/codex/responses'
const CODEX_WEBSOCKET_LIMIT_HEADER = 'x-codex-websocket-max-message-bytes'
export const CODEX_WEBSOCKET_MESSAGE_TOO_LARGE = 'WebSocket request exceeds the advertised message size limit'
const wireBytes = message => {
  if (typeof message === 'string') return Buffer.byteLength(message)
  if (ArrayBuffer.isView(message) || message instanceof ArrayBuffer) return message.byteLength
  if (Array.isArray(message) && message.every(Buffer.isBuffer)) return message.reduce((total, part) => total + part.byteLength, 0)
  if (message instanceof Blob) return message.size
}
const MODEL_SSE_PROXY_ENV = 'DSH_CODEX_SSE_PROXY'
const CODEX_HOSTS = new Set([CODEX_AUTH_HOST, CODEX_SUBSCRIPTION_HOST])
const OAUTH_HOSTS = new Set([CODEX_AUTH_HOST])

const networkScope = new AsyncLocalStorage()
let activeScopes = 0
let baseFetch
let scopedFetch
let baseWebSocket
let scopedWebSocket
let activeWebSocketScopes = 0

function bodyBytes(body) {
  if (body === undefined || body === null) return undefined
  if (typeof body === 'string') return Buffer.from(body)
  if (body instanceof URLSearchParams) return Buffer.from(body.toString())
  if (body instanceof Uint8Array) return Buffer.from(body)
  throw new TypeError('Unsupported Codex OAuth request body')
}

export function transportError(error, signal) {
  if (signal?.aborted || error?.name === 'AbortError' || error?.code === 'ABORT_ERR') return error
  if (!/^(?:ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|ERR_STREAM_PREMATURE_CLOSE)$/.test(error?.code ?? '')) return error
  // pi-ai flattens Error to its message. Preserve both the original typed cause
  // and a stable transport signature for DSH's error classifier.
  return Object.assign(new Error(`Network transport failure (${error.code}): ${error.message}`, { cause: error }), { code: error.code })
}

export function transportResponseBody(response, signal, onFailure) {
  const iterator = response[Symbol.asyncIterator]()
  let finished = false, controller
  const cleanup = () => signal?.removeEventListener('abort', abort)
  const fail = error => {
    if (finished) return
    finished = true
    cleanup()
    if (!signal?.aborted) {
      try { onFailure?.(error) } catch { /* failure observers must not change read behavior */ }
    }
    controller.error(transportError(error, signal))
    response.destroy()
  }
  const abort = () => fail(signal.reason)
  return new ReadableStream({
    start(value) {
      controller = value
      // Keep the per-response guard for errors arriving after cancel or close.
      response.on('error', fail)
      response.once('close', () => {
        if (!response.readableEnded) fail(Object.assign(new Error('Response body closed before completion'), { code: 'ERR_STREAM_PREMATURE_CLOSE' }))
      })
      signal?.addEventListener('abort', abort, { once: true })
      if (signal?.aborted) abort()
    },
    async pull() {
      try {
        const { value, done } = await iterator.next()
        if (finished) return
        if (done) {
          finished = true
          cleanup()
          controller.close()
        } else controller.enqueue(new Uint8Array(value))
      } catch (error) { fail(error) }
    },
    async cancel() {
      finished = true
      cleanup()
      response.destroy()
      try { await iterator.return() } catch { /* cancelled reads may already have failed */ }
    },
  })
}

export function fetchThroughProxy(input, init, proxyUrl, tls = {}, options = {}) {
  const target = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  const body = bodyBytes(init?.body)
  const headers = new Headers(init?.headers)
  if (body && !headers.has('content-length')) headers.set('content-length', String(body.byteLength))
  if (typeof proxyUrl !== 'string' || proxyUrl.trim() === '') {
    // Legacy direct/standard-HTTPS path: keep the original error and lifecycle behavior.
    return new Promise((resolve, reject) => {
      const request = httpsRequest(target, {
        method: init?.method ?? 'GET',
        headers: Object.fromEntries(headers.entries()),
        agent: undefined,
        signal: init?.signal,
        ...(tls.ca ? { ca: tls.ca } : {}),
      }, response => {
        const responseHeaders = new Headers()
        for (const [name, value] of Object.entries(response.headers)) {
          if (Array.isArray(value)) value.forEach(item => responseHeaders.append(name, item))
          else if (value !== undefined) responseHeaders.set(name, value)
        }
        const status = response.statusCode ?? 500
        const empty = init?.method === 'HEAD' || [204, 205, 304].includes(status)
        if (empty) response.resume()
        resolve(new Response(empty ? null : transportResponseBody(response, init?.signal, () => {
          try { options.onTransportFailure?.() } catch { /* ignore */ }
        }), {
          status,
          statusText: response.statusMessage,
          headers: responseHeaders,
        }))
      })
      request.on('error', error => reject(transportError(error, init?.signal)))
      if (body) request.write(body)
      request.end()
    })
  }
  return new Promise((resolve, reject) => {
    let settled = false
    let timer
    const cleanup = () => {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
    }
    const resolveOnce = value => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value)
    }
    const rejectOnce = error => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }
    const attempt = new AbortController()
    const requestSignal = init?.signal ? AbortSignal.any([init.signal, attempt.signal]) : attempt.signal
    const agent = new HttpsProxyAgent(proxyUrl, { signal: requestSignal })
    let proxyConnectStatus
    agent.on('proxyConnect', response => { proxyConnectStatus = response?.statusCode })
    const request = httpsRequest(target, {
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(headers.entries()),
      agent,
      signal: requestSignal,
      ...(tls.ca ? { ca: tls.ca } : {}),
    }, response => {
      if (proxyConnectStatus !== undefined && proxyConnectStatus !== 200) {
        response.resume()
        rejectOnce(Object.assign(new Error(`Proxy CONNECT failed with HTTP ${proxyConnectStatus}`), {
          code: 'ERR_PROXY_CONNECT',
          proxyStatus: proxyConnectStatus,
        }))
        return
      }
      const responseHeaders = new Headers()
      for (const [name, value] of Object.entries(response.headers)) {
        if (Array.isArray(value)) value.forEach(item => responseHeaders.append(name, item))
        else if (value !== undefined) responseHeaders.set(name, value)
      }
      const status = response.statusCode ?? 500
      const empty = init?.method === 'HEAD' || [204, 205, 304].includes(status)
      if (empty) response.resume()
      resolveOnce(new Response(empty ? null : transportResponseBody(response, init?.signal, () => {
        try { options.onTransportFailure?.() } catch { /* ignore */ }
      }), {
        status,
        statusText: response.statusMessage,
        headers: responseHeaders,
      }))
    })
    const connectTimeoutMs = options.connectTimeoutMs ?? 8000
    if (connectTimeoutMs > 0) {
      timer = setTimeout(() => {
        const timeoutError = Object.assign(new Error(`Proxy connection timed out after ${connectTimeoutMs} ms`), {
          code: 'ETIMEDOUT',
          proxyConnectTimeout: true,
        })
        try { attempt.abort(timeoutError) } catch { /* ignore */ }
        try { request.destroy(timeoutError) } catch { /* ignore */ }
        rejectOnce(transportError(timeoutError, init?.signal))
      }, connectTimeoutMs)
      timer.unref?.()
    }
    request.on('error', error => rejectOnce(transportError(error, init?.signal)))
    if (body) request.write(body)
    request.end()
  })
}

async function uncompressedModelRequest(input, init) {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  if (method.toUpperCase() !== 'POST' || headers.get('content-encoding')?.trim().toLowerCase() !== 'zstd') return init
  const signal = init?.signal ?? input?.signal
  signal?.throwIfAborted()
  const compressed = init?.body ?? (input instanceof Request ? await input.clone().arrayBuffer() : undefined)
  // Some valid zstd frames are rejected by Codex. Preserve the SDK's exact JSON
  // bytes and send once through the same host middleware and proxy chain.
  const body = await decompressZstd(compressed)
  signal?.throwIfAborted()
  headers.delete('content-encoding')
  headers.delete('content-length')
  return { ...init, headers, body }
}

async function fetchInLegacyCodexScope(scope, fetchBeforeScope, input, init) {
  if (scope === undefined) return fetchBeforeScope(input, init)
  const { options: scopedOptions, allowedHosts, resolved } = scope
  const proxyFetch = scopedOptions.fetchThroughProxy ?? fetchThroughProxy
  const target = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (target.protocol !== 'https:' || !allowedHosts.has(target.hostname)) return fetchBeforeScope(input, init)
  const dedicatedProxy = target.origin === `https://${CODEX_SUBSCRIPTION_HOST}` && target.pathname === CODEX_MODEL_SSE_PATH
    ? scopedOptions.modelSseProxy
    : undefined
  let route
  if (dedicatedProxy) {
    route = { url: normalizeProxy(dedicatedProxy), source: 'model-proxy' }
  } else {
    let proxy = resolved.get(target.hostname)
    if (proxy === undefined) {
      proxy = resolveCodexProxy({ ...scopedOptions, target })
      resolved.set(target.hostname, proxy)
    }
    route = await proxy
  }
  const hostModelFetch = scopedOptions.requestFetch && target.origin === `https://${CODEX_SUBSCRIPTION_HOST}`
    && target.pathname === CODEX_MODEL_SSE_PATH && !dedicatedProxy
  if (hostModelFetch || dedicatedProxy) scopedOptions.onModelFetchPath?.(hostModelFetch ? 'host-fetch' : 'dedicated-proxy')
  scopedOptions.onRoute?.(hostModelFetch ? 'host' : route.source)
  try { scopedOptions.onTransport?.('sse') } catch {}
  let response
  try {
    if (scopedOptions.requestFetch && target.origin === `https://${CODEX_SUBSCRIPTION_HOST}` && target.pathname === CODEX_MODEL_SSE_PATH) {
      const decoded = await uncompressedModelRequest(input, init)
      if (decoded !== init) scopedOptions.onModelRequestCompression?.('zstd-decoded')
      init = decoded
      // Count the body handed to the host/proxy, after compatibility decoding.
      // The SDK's compressed buffer can be much smaller than what is sent.
      scopedOptions.onModelRequestBytes?.(wireBytes(init?.body))
    }
    if (dedicatedProxy && !route.url) throw new TypeError('Invalid DSH_CODEX_SSE_PROXY. Use an HTTP or HTTPS CONNECT proxy.')
    if (hostModelFetch) {
      // Keep the host's fetch middleware in the chain. Proxy selection belongs
      // below fetch, not in a competing HTTP implementation ahead of it.
      if (!route.url || init?.dispatcher) response = await fetchBeforeScope(input, init)
      else {
        const proxyPool = scopedOptions.modelProxyPool ?? scope.ensureTemporaryModelProxyPool()
        const signal = init?.signal ?? input?.signal
        const fallback = getGlobalDispatcher()
        const dispatcher = { dispatch(options, handler) {
          // A middleware may hand the request to a local service. Do not send
          // that service through the external proxy or claim its upstream route.
          if (String(options.origin) !== target.origin) return fallback.dispatch(options, handler)
          scopedOptions.onRoute?.(route.source)
          return proxyPool.dispatch(route.url, options, handler, signal ?? options?.signal)
        } }
        response = await fetchBeforeScope(input, { ...init, dispatcher })
      }
    } else response = await (route.url === undefined && !scopedOptions.standardHttps ? fetchBeforeScope(input, init) : proxyFetch(input, init, route.url, dedicatedProxy ? { ca: scopedOptions.modelSseCa } : {}))
  } catch (error) {
    // Observe before SDK normalization discards Error.cause; diagnostics must
    // not change the original rejection or initiate another request.
    try { scopedOptions.onFetchFailure?.(error) } catch {}
    throw error
  }
  if (hostModelFetch || dedicatedProxy) scopedOptions.onModelHttpStatus?.(response.status)
  return scopedOptions.transformResponse?.(response, target) ?? response
}

async function fetchExplicitModelRequest(scope, fetchBeforeScope, input, requestInit, target, plan, env) {
  const { options: scopedOptions } = scope
  const signal = requestInit?.signal ?? input?.signal
  const ordered = await materializeProxyCandidates(plan, { ...scopedOptions, target, env })
  if (ordered.length === 0) throw plan.error ?? new Error('No proxy available: the Codex subscription proxy is unavailable')
  const proxyPool = scopedOptions.modelProxyPool ?? scope.ensureTemporaryModelProxyPool()
  const fallback = getGlobalDispatcher()
  try { scopedOptions.onTransport?.('sse') } catch { /* ignore */ }
  try { scopedOptions.onModelFetchPath?.('host-fetch') } catch { /* ignore */ }
  try { scopedOptions.onRoute?.('host') } catch { /* ignore */ }
  const observe = route => {
    try { scopedOptions.onRoute?.(route) } catch { /* ignore */ }
  }
  let lastError
  for (const candidate of ordered) {
    signal?.throwIfAborted()
    const hostRoute = candidate.type === 'direct' || candidate.host === true || candidate.type === 'host'
    if (candidate.type === 'proxy') {
      const proxyUrl = candidate.url
      const dispatcher = { dispatch(options, handler) {
        // A middleware may hand the request to a local service. Do not send
        // that service through the external proxy or claim its upstream route.
        if (String(options.origin) !== target.origin) return fallback.dispatch(options, handler)
        observe(hostRoute ? 'host' : 'proxy')
        return proxyPool.dispatch(proxyUrl, options, handler, signal ?? options?.signal)
      } }
      try {
        const response = await fetchBeforeScope(input, { ...requestInit, dispatcher })
        return response
      } catch (error) {
        if (signal?.aborted) throw error
        markProxyFailure(proxyUrl, error)
        lastError = error
      }
      continue
    }
    try {
      observe('host')
      return await fetchBeforeScope(input, requestInit)
    } catch (error) {
      if (signal?.aborted) throw error
      lastError = error
    }
  }
  throw lastError ?? plan.error ?? new Error('No proxy available: the Codex subscription proxy is unavailable')
}

async function fetchInExplicitCodexScope(scope, fetchBeforeScope, input, init, target) {
  const { options: scopedOptions } = scope
  const env = scopedOptions.env ?? process.env
  const proxyFetch = scopedOptions.fetchThroughProxy ?? fetchThroughProxy
  if (target.protocol !== 'https:') {
    throw new Error(`No proxy available: the Codex subscription proxy only supports HTTPS requests (${target.protocol})`)
  }
  if (init?.dispatcher) {
    throw new Error('No proxy available: a custom request dispatcher cannot be used with the Codex subscription proxy')
  }
  const modelPath = target.origin === `https://${CODEX_SUBSCRIPTION_HOST}` && target.pathname === CODEX_MODEL_SSE_PATH
  const modelRequest = modelPath && scopedOptions.requestFetch === true
  let requestInit = init
  if (modelRequest) {
    requestInit = await uncompressedModelRequest(input, init)
    if (requestInit !== init) scopedOptions.onModelRequestCompression?.('zstd-decoded')
    scopedOptions.onModelRequestBytes?.(wireBytes(requestInit?.body))
  }
  const headers = new Headers(input instanceof Request ? input.headers : undefined)
  if (requestInit?.headers !== undefined) {
    new Headers(requestInit.headers).forEach((value, key) => headers.set(key, value))
  }
  const hasProxyAccountId = Object.prototype.hasOwnProperty.call(scopedOptions, 'proxyAccountId')
  const accountId = hasProxyAccountId
    ? scopedOptions.proxyAccountId
    : await resolveAccountKeyForRequest({
        headers,
        apiKey: typeof scopedOptions.apiKey === 'string' ? scopedOptions.apiKey : undefined,
        area: scopedOptions.area,
        noAccountProxy: scopedOptions.noAccountProxy,
        accountId: scopedOptions.accountId,
      })
  const plan = await buildProxyPlan({ ...scopedOptions, target, env, accountId })
  let response
  try {
    if (modelRequest) {
      response = await fetchExplicitModelRequest(scope, fetchBeforeScope, input, requestInit, target, plan, env)
    } else {
      let announced = false
      const onAttempt = candidate => {
        const hostRoute = candidate.type === 'host' || candidate.type === 'direct' || candidate.host === true
        const routeSource = hostRoute ? 'host' : 'proxy'
        if (!announced) {
          announced = true
          try { scopedOptions.onTransport?.('sse') } catch { /* observers must not break requests */ }
        }
        try { scopedOptions.onRoute?.(routeSource) } catch { /* ignore */ }
      }
      const result = await fetchWithProxyChain(input, requestInit, plan, {
        target,
        env,
        proxyFetch,
        directFetch: (directInput, directInit) => fetchBeforeScope(directInput, directInit),
        onAttempt,
      })
      response = result.response
    }
  } catch (error) {
    try { scopedOptions.onFetchFailure?.(error) } catch { /* ignore */ }
    throw error
  }
  if (modelRequest) scopedOptions.onModelHttpStatus?.(response.status)
  return scopedOptions.transformResponse?.(response, target) ?? response
}

async function fetchInCodexScope(scope, fetchBeforeScope, input, init) {
  if (scope === undefined) return fetchBeforeScope(input, init)
  const target = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  const dedicatedProxy = target.origin === `https://${CODEX_SUBSCRIPTION_HOST}` && target.pathname === CODEX_MODEL_SSE_PATH
    ? scope.options.modelSseProxy
    : undefined
  if (dedicatedProxy || !isExplicitProxyMode(scope.options.env ?? process.env)) {
    return fetchInLegacyCodexScope(scope, fetchBeforeScope, input, init)
  }
  return fetchInExplicitCodexScope(scope, fetchBeforeScope, input, init, target)
}

function guardCodexConnectingClose(socket) {
  const close = socket.close
  socket.close = function (...args) {
    const [code, reason] = args
    if (this !== socket || socket.readyState !== WebSocket.CONNECTING || code !== 1000 ||
      (reason !== 'aborted' && reason !== 'connect_timeout')) {
      return Reflect.apply(close, this, args)
    }
    // pi-ai removes its handshake listeners before closing. Node ws can then
    // emit the intentional pre-open close error asynchronously, before 'close'.
    const observeCloseError = error => {
      if (error?.message === 'WebSocket was closed before the connection was established') return
      if (!socket.listeners('error').some(listener => listener !== observeCloseError)) throw error
    }
    const cleanup = () => {
      socket.removeListener('error', observeCloseError)
      socket.removeListener('close', cleanup)
    }
    socket.prependListener('error', observeCloseError)
    socket.once('close', cleanup)
    try {
      return Reflect.apply(close, this, args)
    } catch (error) {
      cleanup()
      throw error
    }
  }
}

export async function withCodexNetwork(run, options = {}) {
  // Model SSE decorates the host's fetch per request, without installing a
  // global wrapper or bypassing middleware for ordinary proxy settings.
  const requestFetch = options.requestFetch
  const fetchBeforeScope = baseFetch ?? globalThis.fetch
  if (options.websocket && activeWebSocketScopes === 0) {
    baseWebSocket = globalThis.WebSocket
    const original = baseWebSocket
    scopedWebSocket = new Proxy(original ?? WebSocket, {
      construct(target, args, newTarget) {
        const scope = networkScope.getStore()
        const url = new URL(String(args[0]))
        if (!scope?.options.websocket || url.protocol !== 'wss:' || url.hostname !== CODEX_SUBSCRIPTION_HOST) return Reflect.construct(target, args, newTarget)
        const proxy = scope.options.websocketProxy
        const observe = () => {
          const options = networkScope.getStore()?.options
          try { options?.onTransport?.('websocket'); options?.onRoute?.(options.websocketProxy ? 'proxy' : 'direct') } catch {}
        }
        observe()
        const Socket = scope.options.WebSocket ?? WebSocket
        // Proxy policy owns the transport agent; a caller-provided agent must not bypass it.
        const { agent: _callerAgent, ...socketOptions } = args[1] ?? {}
        const socket = new Socket(args[0], { ...socketOptions, ...(proxy ? { agent: new HttpsProxyAgent(proxy) } : {}) })
        let opened = false
        socket.once?.('open', () => {
          opened = true
          if (proxy) markProxySuccess(proxy)
          scope.options.onModelWebSocketConnect?.()
        })
        if (proxy) {
          socket.once?.('error', error => { if (!opened) markProxyFailure(proxy, error) })
          socket.once?.('close', () => { if (!opened) markProxyFailure(proxy) })
        }
        let maxMessageBytes
        if (url.pathname === CODEX_MODEL_SSE_PATH) {
          if (socket instanceof WebSocket) guardCodexConnectingClose(socket)
          socket.once?.('upgrade', response => {
            const header = response.headers?.[CODEX_WEBSOCKET_LIMIT_HEADER]
            if (typeof header !== 'string' || !/^\d+$/u.test(header)) return
            const limit = Number(header)
            if (Number.isSafeInteger(limit)) maxMessageBytes = limit
          })
        }
        const send = socket.send
        socket.send = function (...values) {
          const message = values[0]
          const bytes = wireBytes(message)
          const current = networkScope.getStore()?.options
          current?.onModelRequestBytes?.(bytes)
          // The SDK serializes the final wire message, possibly with a cached-context delta.
          // Its pre-stream error handler submits the full request through the existing SSE route.
          if (maxMessageBytes !== undefined && bytes > maxMessageBytes) {
            current?.onModelOversize?.()
            throw new Error(CODEX_WEBSOCKET_MESSAGE_TOO_LARGE)
          }
          observe()
          const result = Reflect.apply(send, this, values)
          current?.onModelWebSocketSend?.()
          return result
        }
        return socket
      },
    })
    globalThis.WebSocket = scopedWebSocket
  }
  if (options.websocket) activeWebSocketScopes += 1
  if (!requestFetch && activeScopes === 0) {
    baseFetch = fetchBeforeScope
    scopedFetch = (input, init) => fetchInCodexScope(networkScope.getStore(), fetchBeforeScope, input, init)
    globalThis.fetch = scopedFetch
  }
  if (!requestFetch) activeScopes += 1
  let temporaryModelProxyPool
  const scope = {
    options,
    allowedHosts: options.hosts ?? CODEX_HOSTS,
    resolved: new Map(),
    ensureTemporaryModelProxyPool() {
      temporaryModelProxyPool ??= createModelSseProxyPool({
        createProxyAgent: options.createProxyAgent,
        onProtocol: options.onModelProxyProtocol,
      })
      return temporaryModelProxyPool
    },
  }
  try {
    const fetch = requestFetch
      ? (input, init) => fetchInCodexScope(scope, options.fallbackFetch ?? fetchBeforeScope, input, init)
      : undefined
    return await networkScope.run(scope, () => requestFetch ? run(fetch) : run())
  } finally {
    if (temporaryModelProxyPool) void temporaryModelProxyPool.close().catch(() => {})
    if (options.websocket && --activeWebSocketScopes === 0) {
      if (globalThis.WebSocket === scopedWebSocket) globalThis.WebSocket = baseWebSocket
      baseWebSocket = undefined
      scopedWebSocket = undefined
    }
    if (!requestFetch && --activeScopes === 0) {
      if (globalThis.fetch === scopedFetch) globalThis.fetch = baseFetch
      baseFetch = undefined
      scopedFetch = undefined
    }
  }
}

export const withCodexOAuthNetwork = (run, options = {}) => withCodexNetwork(run, {
  ...options,
  hosts: OAUTH_HOSTS,
})

function classifyTransportError(error) {
  const name = error?.name
  const code = String(error?.code ?? error?.cause?.code ?? '')
  if (name === 'AbortError' || name === 'TimeoutError' || /ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT/u.test(code)) return 'timeout'
  if (/ENOTFOUND|EAI_AGAIN/u.test(code)) return 'dns'
  if (/CERT_|TLS|SSL/u.test(code)) return 'tls'
  if (/ECONN|EPIPE|UND_ERR_SOCKET/u.test(code)) return 'connection'
  return 'network'
}

const elapsedBucket = elapsed => elapsed < 1_000 ? 'under-1s' : elapsed < 5_000 ? '1-5s' : elapsed < 15_000 ? '5-15s' : 'over-15s'

export function createCodexNetworkTransport(options = {}) {
  const attempts = new Map()
  const now = options.now ?? Date.now
  const evidence = createDiagnosticEvents({ now })
  const modelProxyPool = options.modelProxyPool ?? createModelSseProxyPool({
    createProxyAgent: options.createProxyAgent,
    onProtocol: options.onModelProxyProtocol,
  })
  const remember = (area, value) => {
    const before = attempts.get(area)
    attempts.set(area, value); evidence.record(area, value)
    if (area === 'model' && value.attemptId) return
    if (value.status === 'failed') {
      const what = value.stage === 'http' ? `HTTP ${value.httpStatus}` : `network ${value.code}`
      diagnosticLog.log(value.stage === 'http' && value.httpStatus < 500 && value.httpStatus !== 401 && value.httpStatus !== 403 ? 'warn' : 'error', area, `request failed: ${what} (${value.route}, ${value.elapsed})`)
    } else if (value.status === 'ok' && area === 'oauth') {
      diagnosticLog.info(area, `token endpoint accepted the refresh (${value.route}, ${value.elapsed})`)
    } else if (value.status === 'ok' && before?.status === 'failed') diagnosticLog.info(area, 'request works again')
  }
  const run = async (area, operation, connection = {}) => {
    const startedAt = now()
    let route = attempts.get(area)?.route ?? 'direct'
    let routed = false
    let rejectedStatus
    try {
      const scoped = { ...options, ...connection, area }
      const modelRequest = area === 'model' && connection.requestFetch === true
      const explicitProxy = modelRequest ? (scoped.env ?? process.env)[MODEL_SSE_PROXY_ENV]?.trim() : undefined
      const value = await withCodexNetwork(operation, {
        ...scoped,
        ...(modelRequest ? { modelProxyPool } : {}),
        modelSseProxy: explicitProxy,
        ...(area === 'login' && connection.accountId === undefined ? { noAccountProxy: true } : {}),
        onRoute: source => { route = source; routed = true; connection.onRoute?.(source) },
        transformResponse(response, target) {
          if (connection.observeHttpFailure && !response.ok) rejectedStatus = response.status
          return scoped.transformResponse?.(response, target) ?? response
        },
      })
      // The model wrapper owns the whole SDK attempt, including yielded error events.
      if (connection.modelAttempt) return value
      connection.signal?.throwIfAborted()
      if (value instanceof Response && !value.ok) {
        remember(area, { status: 'failed', stage: 'http', code: 'http-error', httpStatus: value.status, route, elapsed: elapsedBucket(now() - startedAt) })
      } else if (routed || value instanceof Response) {
        remember(area, { status: 'ok', route, elapsed: elapsedBucket(now() - startedAt) })
      }
      return value
    } catch (error) {
      // A caller changing drafts or closing a view is not a network failure.
      // Keep real AbortSignal.timeout failures visible in support diagnostics.
      if (connection.signal?.aborted && connection.signal.reason?.name !== 'TimeoutError') throw error
      if (routed && !connection.modelAttempt) {
        const failure = rejectedStatus === undefined
          ? { stage: 'transport', code: classifyTransportError(connection.signal?.reason ?? error) }
          : { stage: 'http', code: 'http-error', httpStatus: rejectedStatus }
        remember(area, { status: 'failed', ...failure, route, elapsed: elapsedBucket(now() - startedAt) })
      }
      throw error
    }
  }
  return Object.freeze({
    run,
    // The SDK consumes the HTTP response and throws its own error on rejection.
    refreshOAuth: (operation, signal, connection = {}) => run('oauth', operation, { hosts: OAUTH_HOSTS, signal, observeHttpFailure: true, ...connection }),
    beginModelAttempt: () => createModelAttempt({ now, publish: value => remember('model', { ...value, ...(value.status === 'failed' && value.networkFailure ? { code: classifyTransportError({ code: value.networkFailure.match(/\[([A-Z_]+)/)?.[1] }) } : {}) }) }),
    history: evidence.snapshot,
    fetch: (area, input, init, connection) => run(area, () => globalThis.fetch(input, init), {
      ...connection, signal: init?.signal ?? (input instanceof Request ? input.signal : undefined) ?? connection?.signal,
    }),
    snapshot: () => Object.fromEntries([...attempts].map(([area, value]) => [area, { ...value }])),
    drainModelProxyPool: () => modelProxyPool.drain(),
    dispose: () => modelProxyPool.destroy(),
  })
}
