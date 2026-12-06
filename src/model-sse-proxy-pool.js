import diagnosticsChannel from 'node:diagnostics_channel'
import { Pool, ProxyAgent } from 'undici'

const IDLE_TIMEOUT_MS = 60_000
const KEEP_ALIVE_TIMEOUT_MS = 60_000
const MAX_CONNECTIONS = 4
const MAX_PROTOCOL_LOGS_PER_SOCKET = 12
const SEND_HEADERS_CHANNEL = 'undici:client:sendHeaders'
const CLOSED_ERROR_MESSAGE = 'Codex model SSE proxy pool is closed'

export function createModelSseProxyPool({ createProxyAgent, onProtocol, idleTimeoutMs = IDLE_TIMEOUT_MS } = {}) {
  let closed = false
  let current
  const retiring = new Set()
  const poolSockets = new WeakSet()
  const socketStates = new WeakMap()
  const inFlightPostOrigins = new Map()
  const usesDefaultAgentFactory = typeof createProxyAgent !== 'function'
  let nextSocketId = 0
  let subscribed = false

  const buildAgent = uri => {
    if (!usesDefaultAgentFactory) return createProxyAgent(uri)
    return new ProxyAgent({
      uri,
      requestTls: { allowH2: true },
      connections: MAX_CONNECTIONS,
      keepAliveTimeout: KEEP_ALIVE_TIMEOUT_MS,
      keepAliveMaxTimeout: KEEP_ALIVE_TIMEOUT_MS,
      factory: (origin, poolOptions) => {
        const baseConnect = poolOptions.connect
        return new Pool(origin, {
          ...poolOptions,
          connect: (connectOptions, callback) => baseConnect(connectOptions, (error, socket) => {
            if (!error && socket) poolSockets.add(socket)
            callback(error, socket)
          }),
        })
      },
    })
  }

  const onSendHeaders = message => {
    if (closed) return
    const request = message?.request
    const socket = message?.socket
    if (request?.method !== 'POST' || !socket) return
    if (!poolSockets.has(socket)) {
      if (usesDefaultAgentFactory) return
      const origin = String(request.origin ?? '')
      if ((inFlightPostOrigins.get(origin) ?? 0) <= 0) return
      poolSockets.add(socket)
    }
    let state = socketStates.get(socket)
    if (!state) {
      state = { id: ++nextSocketId, count: 0 }
      socketStates.set(socket, state)
    }
    if (state.count >= MAX_PROTOCOL_LOGS_PER_SOCKET) return
    state.count += 1
    const protocol = socket.alpnProtocol === 'h2' ? 'h2' : 'http/1.1'
    try {
      onProtocol?.({ socketId: state.id, protocol, requestNumber: state.count })
    } catch {}
  }

  const subscribeTelemetry = () => {
    if (subscribed || typeof onProtocol !== 'function') return
    diagnosticsChannel.subscribe(SEND_HEADERS_CHANNEL, onSendHeaders)
    subscribed = true
  }

  const unsubscribeTelemetry = () => {
    if (!subscribed) return
    diagnosticsChannel.unsubscribe(SEND_HEADERS_CHANNEL, onSendHeaders)
    subscribed = false
  }

  subscribeTelemetry()

  const retire = (entry, immediate) => {
    if (!entry || entry.retired) return entry?.retirePromise
    entry.retired = true
    clearTimeout(entry.idleTimer)
    entry.idleTimer = undefined
    if (current === entry) current = undefined
    retiring.add(entry)
    const action = immediate ? entry.agent.destroy() : entry.agent.close()
    entry.retirePromise = Promise.resolve(action).catch(() => {}).finally(() => {
      retiring.delete(entry)
    })
    return entry.retirePromise
  }

  const scheduleIdle = entry => {
    if (closed || entry.retired || entry !== current || entry.active.size > 0) return
    clearTimeout(entry.idleTimer)
    entry.idleTimer = setTimeout(() => {
      entry.idleTimer = undefined
      if (!closed && entry === current && entry.active.size === 0) {
        void retire(entry, false)
      }
    }, idleTimeoutMs)
    entry.idleTimer.unref?.()
  }

  const ensureEntry = uri => {
    if (current && current.uri !== uri) {
      void retire(current, false)
    }
    if (!current) {
      current = {
        uri,
        agent: buildAgent(uri),
        active: new Set(),
        idleTimer: undefined,
        retired: false,
        retirePromise: undefined,
      }
    }
    clearTimeout(current.idleTimer)
    current.idleTimer = undefined
    return current
  }

  const dispatch = (uri, options, handler, signal) => {
    if (closed) throw new Error(CLOSED_ERROR_MESSAGE)
    if (signal?.aborted) {
      if (current && current.uri === uri && current.active.size === 0) {
        void retire(current, true)
      }
      if (typeof handler?.onResponseError === 'function') {
        handler.onResponseError(null, signal.reason)
      } else if (typeof handler?.onError === 'function') {
        handler.onError(signal.reason)
      }
      return false
    }

    const entry = ensureEntry(uri)
    const token = { aborted: false }
    entry.active.add(token)

    const isPost = String(options?.method ?? 'GET').toUpperCase() === 'POST'
    const originKey = isPost && !usesDefaultAgentFactory && options?.origin !== undefined
      ? String(options.origin)
      : undefined
    if (originKey) {
      inFlightPostOrigins.set(originKey, (inFlightPostOrigins.get(originKey) ?? 0) + 1)
    }

    let settled = false
    let originReleased = false
    const releaseOriginOnce = () => {
      if (originReleased || !originKey) return
      originReleased = true
      const next = (inFlightPostOrigins.get(originKey) ?? 0) - 1
      if (next <= 0) inFlightPostOrigins.delete(originKey)
      else inFlightPostOrigins.set(originKey, next)
    }

    const onAbort = () => {
      if (settled || token.aborted) return
      token.aborted = true
      entry.active.delete(token)
      releaseOriginOnce()
      if (entry.active.size === 0) {
        if (!entry.retired) void retire(entry, true)
        else void Promise.resolve(entry.agent.destroy()).catch(() => {})
      }
    }

    const finish = () => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      entry.active.delete(token)
      releaseOriginOnce()
      scheduleIdle(entry)
    }

    signal?.addEventListener('abort', onAbort, { once: true })

    const wrappedHandler = new Proxy(handler, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target)
        if (typeof value !== 'function') return value
        if (prop === 'onConnect' || prop === 'onRequestStart') {
          return function (...args) {
            return Reflect.apply(value, target, args)
          }
        }
        if (prop === 'onComplete' || prop === 'onError' || prop === 'onResponseEnd' || prop === 'onResponseError') {
          return function (...args) {
            finish()
            return Reflect.apply(value, target, args)
          }
        }
        return value.bind(target)
      },
    })

    try {
      return entry.agent.dispatch(options, wrappedHandler)
    } catch (error) {
      finish()
      throw error
    }
  }

  const drain = () => retire(current, false)

  const close = async () => {
    if (!closed) {
      closed = true
      if (current) void retire(current, false)
    }
    const pending = [...retiring].map(entry => entry.retirePromise).filter(Boolean)
    await Promise.allSettled(pending)
    unsubscribeTelemetry()
  }

  const destroy = () => {
    closed = true
    unsubscribeTelemetry()
    if (current) {
      const entry = current
      current = undefined
      clearTimeout(entry.idleTimer)
      entry.idleTimer = undefined
      entry.retired = true
      retiring.add(entry)
    }
    const pending = [...retiring].map(entry => {
      clearTimeout(entry.idleTimer)
      entry.idleTimer = undefined
      return Promise.resolve(entry.agent.destroy()).catch(() => {})
    })
    retiring.clear()
    return Promise.allSettled(pending)
  }

  return Object.freeze({
    dispatch,
    drain,
    close,
    destroy,
    dispose: destroy,
  })
}
