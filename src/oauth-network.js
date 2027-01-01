import { createDiagnosticEvents } from './diagnostic-events.js'
import { SIGN_IN_RENEW, tokenRevoked } from './http-failure.js'
import { createModelAttempt } from './model-attempt.js'
import { diagnosticLog } from './diagnostic-log.js'
import { createModelSseProxyPool } from './model-sse-proxy-pool.js'
import {
  normalizeProxy,
  proxyFromEnvironment,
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
export const PROXY_UNAVAILABLE_CODE = 'ERR_PROXY_UNAVAILABLE'
const PROXY_CONNECT_TIMEOUT_MS = 15_000
const OAUTH_REFRESH_TIMEOUT_MS = 30_000
const redactProxyUrl = text => typeof text === 'string' ? text.replace(/([a-z][a-z0-9+.-]*:\/\/)([^/\s@]+)@/giu, '$1****@') : text
const proxyUnavailableError = cause => Object.assign(
  new Error('Codex account proxy is unreachable; host network fallback is blocked for account isolation', cause ? { cause } : undefined),
  { code: PROXY_UNAVAILABLE_CODE },
)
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

export function transportResponseBody(response, signal) {
  const iterator = response[Symbol.asyncIterator]()
  let finished = false, controller
  const cleanup = () => signal?.removeEventListener('abort', abort)
  const fail = error => {
    if (finished) return
    finished = true
    cleanup()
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
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  const body = bodyBytes(init?.body)
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  if (body && !headers.has('content-length')) headers.set('content-length', String(body.byteLength))
  return new Promise((resolve, reject) => {
    const connectTimeoutMs = Number.isFinite(options?.connectTimeoutMs) && options.connectTimeoutMs > 0 ? options.connectTimeoutMs : 0
    const connectController = connectTimeoutMs > 0 ? new AbortController() : undefined
    const agentSignal = connectController
      ? (signal ? AbortSignal.any([signal, connectController.signal]) : connectController.signal)
      : signal
    let connectTimer
    let connected = false
    const clearConnectTimer = () => { if (connectTimer !== undefined) { clearTimeout(connectTimer); connectTimer = undefined } }
    const markConnected = () => { connected = true; clearConnectTimer() }
    let connectStatus
    const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl, { signal: agentSignal }) : undefined
    agent?.on('proxyConnect', res => { connectStatus = res?.statusCode })
    const request = httpsRequest(target, {
      method,
      headers: Object.fromEntries(headers.entries()),
      agent,
      signal,
      ...(tls.ca ? { ca: tls.ca } : {}),
    }, response => {
      markConnected()
      if (connectStatus !== undefined && connectStatus !== 200) {
        response.resume()
        response.destroy()
        reject(Object.assign(new Error(`Proxy CONNECT failed (HTTP ${connectStatus})`), { code: 'ERR_PROXY_CONNECT', proxyStatus: connectStatus }))
        return
      }
      const responseHeaders = new Headers()
      for (const [name, value] of Object.entries(response.headers)) {
        if (Array.isArray(value)) value.forEach(item => responseHeaders.append(name, item))
        else if (value !== undefined) responseHeaders.set(name, value)
      }
      const status = response.statusCode ?? 500
      const empty = method.toUpperCase() === 'HEAD' || [204, 205, 304].includes(status)
      if (empty) response.resume()
      resolve(new Response(empty ? null : transportResponseBody(response, signal), {
        status,
        statusText: response.statusMessage,
        headers: responseHeaders,
      }))
    })
    request.on('socket', socket => {
      // Bound only the TCP + proxy CONNECT + TLS handshake; never abort a slow upstream response
      // (such as image generation taking 30-120s before HTTP response headers arrive).
      if (request.reusedSocket) {
        markConnected()
      } else if (socket.encrypted) {
        socket.once('secureConnect', markConnected)
      } else if (!socket.connecting) {
        markConnected()
      } else {
        socket.once('connect', markConnected)
      }
    })
    if (connectController) {
      connectTimer = setTimeout(() => {
        if (connected) return
        const timeoutError = Object.assign(new Error('Proxy connection timed out'), { code: 'ETIMEDOUT' })
        connectController.abort(timeoutError)
        agent?.destroy()
        request.destroy(timeoutError)
      }, connectTimeoutMs)
      connectTimer.unref?.()
    }
    request.on('error', error => {
      clearConnectTimer()
      agent?.destroy()
      if (connectController?.signal.aborted && !signal?.aborted) {
        reject(transportError(connectController.signal.reason ?? Object.assign(new Error('Proxy connection timed out'), { code: 'ETIMEDOUT' }), signal))
        return
      }
      const cleaned = error instanceof Error && /:\/\/[^/\s@]+@/u.test(error.message)
        ? Object.assign(new Error(redactProxyUrl(error.message)), { code: error.code })
        : error
      reject(transportError(cleaned, signal))
    })
    request.once('close', clearConnectTimer)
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

async function fetchInCodexScope(scope, fetchBeforeScope, input, init) {
  if (scope === undefined) return fetchBeforeScope(input, init)
  const { options: scopedOptions, allowedHosts, resolved } = scope
  const proxyFetch = scopedOptions.fetchThroughProxy ?? fetchThroughProxy
  const target = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  const hostAllowed = typeof scopedOptions.isAllowedHost === 'function'
    ? scopedOptions.isAllowedHost(target.hostname)
    : allowedHosts.has(target.hostname)
  if (target.protocol !== 'https:' || !hostAllowed) return fetchBeforeScope(input, init)
  // A manual refresh can bypass the catalog retry timer. Check only the
  // outgoing token, after OAuth had a chance to supply a replacement.
  if (scopedOptions.checkRevocation && target.origin === `https://${CODEX_SUBSCRIPTION_HOST}`) {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    const token = /^Bearer\s+(\S+)$/iu.exec(headers.get('authorization') ?? '')?.[1]
    if (token && scopedOptions.isTokenRevoked?.(token)) {
      throw Object.assign(new Error(SIGN_IN_RENEW), { code: 'token-revoked' })
    }
  }
  let accountId
  let accountPlan
  if (typeof scopedOptions.resolveAccountProxy === 'function') {
    accountId = Object.hasOwn(scopedOptions, 'accountId') ? scopedOptions.accountId : scopedOptions.getAccountId?.()
    if (accountId === undefined && typeof scopedOptions.resolveAccountForToken === 'function') {
      const authHeader = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get('authorization')
      const bearer = typeof authHeader === 'string' && /^Bearer\s+(\S+)$/iu.exec(authHeader.trim())?.[1]
      if (bearer) {
        const resolvedId = await scopedOptions.resolveAccountForToken(bearer)
        if (resolvedId !== undefined) {
          accountId = resolvedId
        } else if (scopedOptions.hasAccountProxies?.()) {
          throw proxyUnavailableError(new Error('Bearer token does not match any known isolated account'))
        } else {
          accountId = null
        }
      }
    }
    if (accountId === undefined && typeof scopedOptions.resolveActiveAccountId === 'function') {
      accountId = await scopedOptions.resolveActiveAccountId()
    }
    accountPlan = scopedOptions.resolveAccountProxy(accountId)
  }
  if (accountPlan?.error) throw proxyUnavailableError(accountPlan.error)
  const isolated = accountPlan?.isolated === true && Array.isArray(accountPlan.candidates) && accountPlan.candidates.length > 0
  const dedicatedProxy = !isolated && target.origin === `https://${CODEX_SUBSCRIPTION_HOST}` && target.pathname === CODEX_MODEL_SSE_PATH
    ? scopedOptions.modelSseProxy
    : undefined
  let route
  if (dedicatedProxy) {
    route = { url: normalizeProxy(dedicatedProxy), source: 'model-proxy' }
  } else if (isolated) {
    route = { url: accountPlan.candidates[0], source: accountPlan.source }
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
  scopedOptions.onRoute?.(hostModelFetch && !isolated ? 'host' : route.source)
  try { scopedOptions.onTransport?.('sse') } catch {}
  let response
  try {
    if (scopedOptions.requestFetch && target.origin === `https://${CODEX_SUBSCRIPTION_HOST}` && target.pathname === CODEX_MODEL_SSE_PATH) {
      init = withCacheSession(init, scopedOptions.cacheSession, input, { blockRedirects: true })
      const decoded = await uncompressedModelRequest(input, init)
      if (decoded !== init) scopedOptions.onModelRequestCompression?.('zstd-decoded')
      init = decoded
      // Count the body handed to the host/proxy, after compatibility decoding.
      // The SDK's compressed buffer can be much smaller than what is sent.
      scopedOptions.onModelRequestBytes?.(wireBytes(init?.body))
    }
    if (dedicatedProxy && !route.url) throw new TypeError('Invalid DSH_CODEX_SSE_PROXY. Use an HTTP or HTTPS CONNECT proxy.')
    const poolKey = typeof accountId === 'string' && accountId !== '' ? `acct:${accountId}` : isolated ? '__plugin_default__' : undefined
    if (isolated) {
      // Strict fail-closed account isolation: try only configured candidates ([primary, backup]).
      // Never fall back to host direct IP, OS proxy, or environment proxy, and never failover on HTTP responses.
      const signal = init?.signal ?? input?.signal
      let lastError
      for (const candidate of accountPlan.candidates) {
        signal?.throwIfAborted()
        try {
          if (hostModelFetch) {
            const proxyPool = scopedOptions.modelProxyPool ?? scope.ensureTemporaryModelProxyPool()
            const fallback = getGlobalDispatcher()
            const dispatcher = { dispatch(options, handler) {
              if (String(options.origin) !== target.origin) return fallback.dispatch(options, handler)
              scopedOptions.onRoute?.(accountPlan.source)
              return proxyPool.dispatch(candidate, options, handler, signal ?? options?.signal, poolKey)
            } }
            response = await fetchBeforeScope(input, { ...init, dispatcher })
          } else {
            response = await proxyFetch(input, init, candidate, {}, { connectTimeoutMs: PROXY_CONNECT_TIMEOUT_MS })
          }
          lastError = undefined
          break
        } catch (error) {
          if (signal?.aborted) throw error
          lastError = error
        }
      }
      if (lastError !== undefined) throw proxyUnavailableError(lastError)
    } else if (hostModelFetch) {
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
          return proxyPool.dispatch(route.url, options, handler, signal ?? options?.signal, poolKey)
        } }
        response = await fetchBeforeScope(input, { ...init, dispatcher })
      }
    } else response = await (route.url === undefined && !scopedOptions.standardHttps ? fetchBeforeScope(input, init) : proxyFetch(input, init, route.url, dedicatedProxy ? { ca: scopedOptions.modelSseCa } : {}, { connectTimeoutMs: PROXY_CONNECT_TIMEOUT_MS }))
  } catch (error) {
    // Observe before SDK normalization discards Error.cause; diagnostics must
    // not change the original rejection or initiate another request.
    try { scopedOptions.onFetchFailure?.(error) } catch {}
    throw error
  }
  if (hostModelFetch || dedicatedProxy) {
    scopedOptions.onModelHttpStatus?.(response.status)
    if (scopedOptions.onModelResponseHeaders) {
      const observedAccountId = scopedOptions.accountId ?? scopedOptions.getAccountId?.()
      if (typeof observedAccountId === 'string' && observedAccountId.length > 0) {
        try { scopedOptions.onModelResponseHeaders(observedAccountId, response.headers) } catch {}
      }
    }
  }
  if (response.status === 401 && target.origin === `https://${CODEX_SUBSCRIPTION_HOST}` && scopedOptions.onTokenRevoked) {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    const token = /^Bearer\s+(\S+)$/iu.exec(headers.get('authorization') ?? '')?.[1]
    if (token && await tokenRevoked(response)) scopedOptions.onTokenRevoked(token)
  }
  return scopedOptions.transformResponse?.(response, target) ?? response
}

const MAX_CACHE_SESSION_HEADER_LENGTH = 64
const SAFE_CACHE_SESSION_HEADER_RE = /^[\x20-\x7e]+$/u

/** Send a forked conversation's requests to the prompt cache of the session it was forked from. */
function withCacheSession(init, session, input, { blockRedirects = false } = {}) {
  if (typeof session !== 'string' || !SAFE_CACHE_SESSION_HEADER_RE.test(session)) return init
  const clamped = session.trim().slice(0, MAX_CACHE_SESSION_HEADER_LENGTH).trim()
  if (!clamped) return init
  const sourceHeaders = init?.headers ?? (input instanceof Request ? input.headers : undefined)
  if (!sourceHeaders) return init
  const headers = new Headers(sourceHeaders)
  if (!headers.has('session-id')) return init
  headers.set('session-id', clamped)
  return { ...init, ...(blockRedirects ? { redirect: 'error' } : {}), headers: Object.fromEntries(headers.entries()) }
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
        const socket = new Socket(args[0], { ...(url.pathname === CODEX_MODEL_SSE_PATH ? withCacheSession(args[1], scope.options.cacheSession) : args[1]), ...(proxy ? { agent: new HttpsProxyAgent(proxy) } : {}) })
        socket.once?.('open', () => scope.options.onModelWebSocketConnect?.())
        let maxMessageBytes
        if (url.pathname === CODEX_MODEL_SSE_PATH) {
          if (socket instanceof WebSocket) guardCodexConnectingClose(socket)
          socket.once?.('upgrade', response => {
            if (scope.options.onModelResponseHeaders) {
              const observedAccountId = scope.options.accountId ?? scope.options.getAccountId?.()
              if (typeof observedAccountId === 'string' && observedAccountId.length > 0) {
                try { scope.options.onModelResponseHeaders(observedAccountId, response.headers) } catch {}
              }
            }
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
  if (/ECONN|EPIPE|UND_ERR_SOCKET|ERR_PROXY_/u.test(code)) return 'connection'
  return 'network'
}

const elapsedBucket = elapsed => elapsed < 1_000 ? 'under-1s' : elapsed < 5_000 ? '1-5s' : elapsed < 15_000 ? '5-15s' : 'over-15s'

export function createCodexNetworkTransport(options = {}) {
  const attempts = new Map()
  const accountScope = new AsyncLocalStorage()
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
  const withAccount = (accountId, fn) => accountScope.run(accountId, fn)
  const resolveProxyForAccount = async ({ accountId, target, signal, env, platform } = {}) => {
    if (typeof options.resolveAccountProxy === 'function') {
      let id = accountId !== undefined ? accountId : accountScope.getStore()
      if (id === undefined && typeof options.resolveActiveAccountId === 'function') {
        id = await options.resolveActiveAccountId()
      }
      const plan = options.resolveAccountProxy(id)
      if (plan?.error) throw proxyUnavailableError(plan.error)
      if (plan?.isolated && plan.candidates?.length > 0) return plan.candidates[0]
    }
    return resolveCodexOAuthProxy({
      target,
      signal,
      env: env ?? options.env,
      platform: platform ?? options.platform,
    })
  }
  const run = async (area, operation, connection = {}) => {
    const startedAt = now()
    let route = attempts.get(area)?.route ?? 'direct'
    let routed = false
    let rejectedStatus
    try {
      const scoped = { ...options, ...connection }
      const modelRequest = area === 'model' && connection.requestFetch === true
      const explicitProxy = modelRequest ? (scoped.env ?? process.env)[MODEL_SSE_PROXY_ENV]?.trim() : undefined
      const value = await withCodexNetwork(operation, {
        ...scoped,
        checkRevocation: area === 'catalog' || area === 'quota',
        getAccountId: () => accountScope.getStore(),
        ...(modelRequest ? { modelProxyPool } : {}),
        modelSseProxy: explicitProxy,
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
    withAccount,
    resolveProxyForAccount,
    // The SDK consumes the HTTP response and throws its own error on rejection.
    refreshOAuth: (operation, signal) => {
      const effective = signal ? AbortSignal.any([signal, AbortSignal.timeout(OAUTH_REFRESH_TIMEOUT_MS)]) : AbortSignal.timeout(OAUTH_REFRESH_TIMEOUT_MS)
      return run('oauth', operation, { hosts: OAUTH_HOSTS, signal: effective, observeHttpFailure: true })
    },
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
