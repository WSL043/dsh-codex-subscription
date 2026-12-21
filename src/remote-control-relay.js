// Host side of ChatGPT's Remote Control: enroll this machine, hand out a pairing
// code, then relay Codex app-server JSON-RPC between the ChatGPT mobile app and a
// host handler. The wire format follows openai/codex (Apache-2.0) and is the same
// one the ChatGPT desktop app speaks; OpenAI does not document third-party hosts.

import { createHash, randomUUID } from 'node:crypto'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { fedrampHeaders } from './account-vault.js'
import { diagnosticLog } from './diagnostic-log.js'
import { resolveCodexOAuthProxy } from './oauth-network.js'
import { phoneLog } from './remote-control-log.js'

export const REMOTE_CONTROL_BASE_URL = 'https://chatgpt.com/backend-api/'
const PROTOCOL_VERSION = '3'
const MAX_SEGMENT_BYTES = 150 * 1024
const TARGET_SEGMENT_BYTES = 100 * 1024
const MAX_MESSAGE_BYTES = 100 * 1024 * 1024
const MAX_CHUNKS = 1024
const INITIAL_RECONNECT_MS = 1_000
const CONFLICT_RENEW_MS = 15 * 60_000
const MAX_RECONNECT_MS = 30_000
const REQUEST_TIMEOUT_MS = 30_000
const REFRESH_MARGIN_MS = 5 * 60_000
// Same liveness rules as the Codex app server: ping every 10 s, drop a socket silent for 60 s,
// and only treat a connection as healthy (reset the backoff) once it has lasted a minute.
const CLIENT_IDLE_MS = 10 * 60_000
const PING_MS = 10_000
const PONG_TIMEOUT_MS = 60_000
const STABLE_MS = 60_000
const MAX_BUFFERED_ITEMS = 2_000
const MAX_BUFFERED_BYTES = 32 * 1024 * 1024
const BUFFER_IDLE_MS = 30 * 60_000
const RETRY_AFTER_JITTER_MS = 30_000

/** Milliseconds a server asked us to wait (Retry-After as seconds or a date), when it did. */
export function retryAfterMs(value, at = Date.now()) {
  if (typeof value !== 'string' || value.trim() === '') return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds * 1000))
  const date = Date.parse(value)
  return Number.isNaN(date) ? undefined : Math.max(0, date - at)
}

export class RemoteControlError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'RemoteControlError'
    this.code = code
  }
}

export function remoteControlEndpoints(base = REMOTE_CONTROL_BASE_URL) {
  const root = new URL(base)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(root.hostname)
  if (!(root.protocol === 'https:' && (root.hostname === 'chatgpt.com' || root.hostname.endsWith('.chatgpt.com')))
    && !(local && root.protocol === 'http:')) {
    throw new RemoteControlError('unsupported-host', 'Remote Control only talks to chatgpt.com')
  }
  if (!root.pathname.endsWith('/')) root.pathname += '/'
  const at = suffix => new URL(suffix, root)
  const websocket = at('wham/remote/control/server')
  websocket.protocol = root.protocol === 'https:' ? 'wss:' : 'ws:'
  return Object.freeze({
    enroll: at('wham/remote/control/server/enroll'),
    refresh: at('wham/remote/control/server/refresh'),
    pair: at('wham/remote/control/server/pair'),
    pairStatus: at('wham/remote/control/server/pair/status'),
    clients: environment => at(`wham/remote/control/environments/${encodeURIComponent(environment)}/clients`),
    websocket,
  })
}

const text = value => typeof value === 'string' && value.length > 0 ? value : undefined

function enrollment(value) {
  const environmentId = text(value?.environment_id)
  const serverId = text(value?.server_id)
  const token = text(value?.remote_control_token)
  const expiresAt = Date.parse(value?.expires_at)
  if (!environmentId || !serverId || !token || !Number.isFinite(expiresAt)) {
    throw new RemoteControlError('bad-response', 'Remote Control returned an unexpected enrollment')
  }
  return { environmentId, serverId, token, expiresAt }
}

/**
 * @param {{
 *   credentials: (signal?: AbortSignal) => Promise<{ access?: string, accountId?: string }>,
 *   fetch?: typeof fetch,
 *   WebSocket: new (url: string, options: object) => any,
 *   resolveProxy?: (options: { target: URL, signal: AbortSignal }) => Promise<string | undefined>,
 *   installationId: string,
 *   hostName: string,
 *   userAgent: string,
 *   serve: (client: { send: (message: object) => Promise<void>, close: () => void, id: string }) => { receive: (message: object) => void, close: () => void },
 *   base?: string,
 *   now?: () => number,
 *   wait?: (ms: number, signal: AbortSignal) => Promise<void>,
 * }} options
 */
export function createRemoteControlRelay(options) {
  let installation = options.installationId
  const endpoints = remoteControlEndpoints(options.base)
  const doFetch = options.fetch ?? globalThis.fetch
  const now = options.now ?? Date.now
  const wait = options.wait ?? ((ms, signal) => new Promise(resolve => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
  }))
  let enrolled
  let savedEnrollment = options.enrollment
  let enrolling
  let stop
  let running
  let socket
  let subscribeCursor
  const clients = new Map()
  const assemblies = new Map()
  const sequences = new Map()
  const outbound = new Map() // client+stream -> server messages the phone has not acknowledged
  const lastInbound = new Map() // client+stream -> newest client sequence delivered
  const state = { status: 'stopped', connectedAt: undefined, lastError: undefined, reconnects: 0 }

  const request = async (url, init, signal) => {
    const response = await doFetch(url, {
      ...init,
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) {
      const error = new RemoteControlError(response.status === 401 || response.status === 403 ? 'unauthorized' : 'http-error',
        `Remote Control request failed (HTTP ${response.status})`)
      error.httpStatus = response.status
      if (response.status === 429 || response.status >= 500) error.retryAfterMs = retryAfterMs(response.headers?.get?.('retry-after'), now())
      throw error
    }
    return response.json()
  }

  const accountHeaders = (access, accountId) => ({ authorization: `Bearer ${access}`, 'chatgpt-account-id': accountId, ...fedrampHeaders(access), accept: 'application/json', 'user-agent': options.userAgent })

  let accountEpoch = 0
  const updateEnrollment = async signal => {
    const epoch = accountEpoch
    const { access, accountId } = await options.credentials(signal)
    if (epoch !== accountEpoch) throw new DOMException('Remote Control account changed', 'AbortError')
    if (!access || !accountId) throw new RemoteControlError('not-signed-in', 'ChatGPT subscription is not signed in')
    const vaultAccountId = await options.accountForAccessToken?.(access).catch(() => undefined)
      ?? await options.activeAccountId?.().catch(() => undefined)
    if (epoch !== accountEpoch) throw new DOMException('Remote Control account changed', 'AbortError')
    const headers = {
      authorization: `Bearer ${access}`,
      'chatgpt-account-id': accountId,
      ...fedrampHeaders(access),
      'content-type': 'application/json',
      'user-agent': options.userAgent,
      'x-codex-installation-id': installation,
    }
    const accountKey = createHash('sha256').update(accountId).digest('hex')
    const previous = savedEnrollment?.accountKey === accountKey
      && (vaultAccountId === undefined || savedEnrollment.vaultAccountId === undefined || savedEnrollment.vaultAccountId === vaultAccountId)
      ? savedEnrollment
      : undefined
    const send = async (url, body) => enrollment(await request(url, { method: 'POST', headers, body: JSON.stringify(body) }, signal))
    let next
    if (previous) {
      try { next = await send(endpoints.refresh, { installation_id: installation, server_id: previous.serverId }) }
      catch (error) { if (error.httpStatus !== 404) throw error }
      if (next && (next.serverId !== previous.serverId || next.environmentId !== previous.environmentId)) {
        throw new RemoteControlError('bad-response', 'Remote Control returned a mismatched enrollment')
      }
    }
    if (!next) {
      const enrollOs = ({ win32: 'windows', darwin: 'macos' })[process.platform] ?? process.platform
      const enrollArch = ({ x64: 'x86_64', arm64: 'aarch64' })[process.arch] ?? process.arch
      next = await send(endpoints.enroll, { app_server_version: options.appServerVersion ?? options.userAgent.split('/').at(-1), arch: enrollArch, installation_id: installation, name: options.hostName, os: enrollOs })
      if (epoch !== accountEpoch) throw new DOMException('Remote Control account changed', 'AbortError')
      savedEnrollment = { accountKey, ...(vaultAccountId === undefined ? {} : { vaultAccountId }), serverId: next.serverId, environmentId: next.environmentId }
      await options.saveEnrollment?.(savedEnrollment)
    }
    if (epoch !== accountEpoch) throw new DOMException('Remote Control account changed', 'AbortError')
    enrolled = { ...next, ...(vaultAccountId === undefined ? {} : { vaultAccountId }) }
    return enrolled
  }
  const ensureEnrollment = async signal => {
    signal?.throwIfAborted()
    const currentVaultAccountId = await options.activeAccountId?.().catch(() => undefined)
    if (enrolled && enrolled.expiresAt > now() + REFRESH_MARGIN_MS
      && (currentVaultAccountId === undefined || enrolled.vaultAccountId === currentVaultAccountId)) {
      return enrolled
    }
    if (enrolled && currentVaultAccountId !== undefined && enrolled.vaultAccountId !== currentVaultAccountId) {
      enrolled = undefined
      enrolling = undefined
      subscribeCursor = undefined
    }
    enrolling ??= updateEnrollment(signal).finally(() => { enrolling = undefined })
    const current = await enrolling
    signal?.throwIfAborted()
    return current
  }

  /** Start a pairing: the code goes into a QR; the manual code can be typed in the app. */
  const pair = async signal => {
    const current = await ensureEnrollment(signal)
    const value = await request(endpoints.pair, {
      method: 'POST',
      headers: { authorization: `Bearer ${current.token}`, 'content-type': 'application/json', 'user-agent': options.userAgent },
      body: JSON.stringify({ manual_code: true }),
    }, signal)
    const pairingCode = text(value?.pairing_code)
    const expiresAt = Date.parse(value?.expires_at)
    if (!pairingCode || value?.server_id !== current.serverId
      || (value.environment_id !== undefined && value.environment_id !== current.environmentId) || !Number.isFinite(expiresAt)) {
      throw new RemoteControlError('bad-response', 'Remote Control returned an unexpected pairing')
    }
    return { pairingCode, manualCode: text(value?.manual_pairing_code) ?? null, expiresAt }
  }

  /** Check whether the relay has already accepted this code. */
  const pairingStatus = async (pairingCode, signal) => {
    if (typeof pairingCode !== 'string' || pairingCode.length === 0 || pairingCode.length > 2048) {
      throw new RemoteControlError('bad-request', 'A pairing code is required')
    }
    const current = await ensureEnrollment(signal)
    const value = await request(endpoints.pairStatus, {
      method: 'POST',
      headers: { authorization: `Bearer ${current.token}`, 'content-type': 'application/json', 'user-agent': options.userAgent },
      body: JSON.stringify({ pairing_code: pairingCode }),
    }, signal)
    if (typeof value?.claimed !== 'boolean') throw new RemoteControlError('bad-response', 'Remote Control returned an unexpected pairing status')
    return { claimed: value.claimed }
  }

  /** The phones paired with this host, from the same account endpoint Codex uses. */
  const listClients = async signal => {
    const current = await ensureEnrollment(signal)
    const { access, accountId } = await options.credentials(signal)
    if (!access || !accountId) throw new RemoteControlError('not-signed-in', 'ChatGPT subscription is not signed in')
    const value = await request(endpoints.clients(current.environmentId), { method: 'GET', headers: accountHeaders(access, accountId) }, signal)
    return (Array.isArray(value?.items) ? value.items : []).filter(item => text(item?.client_id)).map(item => ({
      clientId: item.client_id, name: text(item.display_name) ?? text(item.device_model) ?? null, platform: text(item.platform) ?? null,
      osVersion: text(item.os_version) ?? null, appVersion: text(item.app_version) ?? null, lastSeenAt: Number.isFinite(Date.parse(item.last_seen_at)) ? Date.parse(item.last_seen_at) : null,
    }))
  }
  /** Remove one paired phone; it has to be paired again to come back. */
  const revokeClient = async (clientId, signal) => {
    if (typeof clientId !== 'string' || clientId === '' || clientId.length > 200) throw new RemoteControlError('bad-request', 'A client id is required')
    const current = await ensureEnrollment(signal)
    const { access, accountId } = await options.credentials(signal)
    if (!access || !accountId) throw new RemoteControlError('not-signed-in', 'ChatGPT subscription is not signed in')
    const target = new URL(`${endpoints.clients(current.environmentId).href}/${encodeURIComponent(clientId)}`)
    const response = await doFetch(target, { method: 'DELETE', headers: accountHeaders(access, accountId), redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    if (!response.ok) throw new RemoteControlError(response.status === 401 || response.status === 403 ? 'unauthorized' : 'http-error', `Remote Control request failed (HTTP ${response.status})`)
    closeClient(clientId)
  }

  const sendEnvelope = async envelope => {
    if (socket?.readyState !== 1) throw new RemoteControlError('not-connected', 'Remote Control is not connected')
    await new Promise((resolve, reject) => socket.send(JSON.stringify(envelope), error => error ? reject(error) : resolve()))
  }

  // What was sent to a phone stays here until the phone acknowledges it, and is sent again after a
  // reconnect (the same rule the Codex app server follows), so a short drop loses nothing.
  const remember = (key, sequence, segment, encoded) => {
    const stream = outbound.get(key) ?? { items: [], bytes: 0, touched: now() }
    outbound.set(key, stream)
    stream.items.push({ sequence, segment, encoded })
    stream.bytes += encoded.length
    stream.touched = now()
    // Bounded: a phone that never comes back must not grow this without limit; it re-reads the thread when it returns.
    while (stream.items.length > MAX_BUFFERED_ITEMS || stream.bytes > MAX_BUFFERED_BYTES) stream.bytes -= stream.items.shift().encoded.length
  }
  const acknowledge = (key, sequence, segment) => {
    const stream = outbound.get(key)
    if (!stream) return
    stream.items = stream.items.filter(item => !(item.sequence < sequence || (item.sequence === sequence && (segment === undefined || (item.segment ?? 0) <= segment))))
    stream.bytes = stream.items.reduce((total, item) => total + item.encoded.length, 0)
    if (stream.items.length === 0) outbound.delete(key)
  }
  const replay = ws => {
    for (const [key, stream] of outbound) {
      if (now() - stream.touched > BUFFER_IDLE_MS) { outbound.delete(key); continue }
      for (const item of stream.items) ws.send(item.encoded, () => {})
    }
  }

  const sendServerMessage = async (clientId, streamId, message) => {
    const key = `${clientId}\u0000${streamId}`
    // A request to the phone (an approval, a question) is only meaningful while it is connected; its caller handles a drop.
    const isRequest = message?.method !== undefined && message?.id !== undefined
    if (isRequest && socket?.readyState !== 1) throw new RemoteControlError('not-connected', 'Remote Control is not connected')
    const sequence = sequences.get(key) ?? 1
    sequences.set(key, sequence + 1)
    const envelope = { client_id: clientId, message, seq_id: sequence, stream_id: streamId, type: 'server_message' }
    const encoded = JSON.stringify(envelope)
    const put = async text => {
      remember(key, sequence, undefined, text)
      if (isRequest) return new Promise((resolve, reject) => socket.send(text, error => error ? reject(error) : resolve()))
      if (socket?.readyState === 1) await new Promise(resolve => socket.send(text, () => resolve()))
    }
    if (Buffer.byteLength(encoded) <= MAX_SEGMENT_BYTES) return put(encoded)
    const bytes = Buffer.from(JSON.stringify(message))
    if (bytes.byteLength > MAX_MESSAGE_BYTES) throw new RemoteControlError('too-large', 'Remote Control message is too large')
    const chunks = []
    for (let offset = 0; offset < bytes.byteLength; offset += TARGET_SEGMENT_BYTES) chunks.push(bytes.subarray(offset, offset + TARGET_SEGMENT_BYTES).toString('base64'))
    const started = now()
    phoneLog('chunked send started', { clientId, method: message.method, requestId: message.id, bytes: bytes.byteLength, segments: chunks.length, sequence })
    for (const [segmentId, chunk] of chunks.entries()) {
      const text = JSON.stringify({
        client_id: clientId,
        message_chunk_base64: chunk,
        message_size_bytes: bytes.byteLength,
        segment_count: chunks.length,
        segment_id: segmentId,
        seq_id: sequence,
        stream_id: streamId,
        type: 'server_message_chunk',
      })
      if (isRequest) {
        remember(key, sequence, segmentId, text)
        await new Promise((resolve, reject) => socket.send(text, error => error ? reject(error) : resolve()))
      }
      else { remember(key, sequence, segmentId, text); if (socket?.readyState === 1) await new Promise(resolve => socket.send(text, () => resolve())) }
    }
    phoneLog('chunked send completed', { clientId, bytes: bytes.byteLength, segments: chunks.length, sequence, ms: now() - started })
  }

  const closeClient = (clientId, streamId) => {
    for (const [key, client] of clients) {
      if (key.startsWith(`${clientId}\u0000`) && (streamId === undefined || key === `${clientId}\u0000${streamId}`)) {
        clients.delete(key)
        sequences.delete(key)
        outbound.delete(key)
        lastInbound.delete(key)
        client.close()
      }
    }
  }
  const resetStreams = () => {
    for (const [, client] of clients) client.close()
    clients.clear(); sequences.clear(); outbound.clear(); lastInbound.clear(); assemblies.clear()
  }

  const deliver = async envelope => {
    const streamId = envelope.stream_id ?? randomUUID()
    const key = `${envelope.client_id}\u0000${streamId}`
    // Only the initialize request opens a stream. A message on a stream this host does not know (it restarted, or let the stream
    // idle out) is dropped, and the phone's next ping is answered "unknown" so it starts a new stream.
    const starts = envelope.message?.method === 'initialize' && envelope.message?.id !== undefined
    let client = clients.get(key)
    if (client && starts) { clients.delete(key); lastInbound.delete(key); sequences.delete(key); outbound.delete(key); client.close(); client = undefined }
    if (!client && !starts) return
    if (!client) {
      let closed = false
      let sending = Promise.resolve()
      const connection = options.serve({
        id: `${envelope.client_id}/${streamId}`, clientId: envelope.client_id, streamId,
        // A later sequence acknowledges every earlier one. Keep each message's chunks together,
        // and snapshot now: the bridge's live turn continues changing while the socket drains.
        send: message => {
          const snapshot = structuredClone(message)
          const next = sending.then(() => { if (!closed) return sendServerMessage(envelope.client_id, streamId, snapshot) })
          sending = next.catch(() => {})
          return next
        },
        close: () => { closed = true },
      })
      client = { receive: connection.receive, lastActivity: now(), close: () => { closed = true; connection.close() } }
      clients.set(key, client)
      phoneLog('client stream opened', { clientId: envelope.client_id })
    }
    // After a reconnect the relay may send what we already handled again: deliver it once. A host does not
    // acknowledge client messages (the Codex app server does not either); the delivery cursor below does that job.
    const duplicate = !starts && Number.isInteger(envelope.seq_id) && (lastInbound.get(key) ?? -1) >= envelope.seq_id
    if (!duplicate) {
      if (Number.isInteger(envelope.seq_id)) lastInbound.set(key, envelope.seq_id)
      client.receive(envelope.message)
    }
    client.lastActivity = now()
  }

  const receiveChunk = envelope => {
    const streamId = envelope.stream_id ?? randomUUID()
    const key = `${envelope.client_id}\u0000${streamId}\u0000${envelope.seq_id ?? 0}`
    const count = envelope.segment_count
    if (!Number.isInteger(count) || count < 1 || count > MAX_CHUNKS || !Number.isInteger(envelope.segment_id)
      || envelope.segment_id < 0 || envelope.segment_id >= count
      || !Number.isInteger(envelope.message_size_bytes) || envelope.message_size_bytes < 1 || envelope.message_size_bytes > MAX_MESSAGE_BYTES) {
      assemblies.delete(key)
      return undefined
    }
    const assembly = assemblies.get(key) ?? { chunks: new Array(count), size: envelope.message_size_bytes }
    if (assembly.chunks.length !== count || assembly.size !== envelope.message_size_bytes) { assemblies.delete(key); return undefined }
    assembly.chunks[envelope.segment_id] = envelope.message_chunk_base64
    assemblies.set(key, assembly)
    if (assembly.chunks.some(chunk => typeof chunk !== 'string')) return undefined
    assemblies.delete(key)
    const bytes = Buffer.concat(assembly.chunks.map(chunk => Buffer.from(chunk, 'base64')))
    if (bytes.byteLength !== assembly.size) return undefined
    return { client_id: envelope.client_id, message: JSON.parse(bytes.toString('utf8')), seq_id: envelope.seq_id, stream_id: streamId, type: 'client_message' }
  }

  // A client that has said nothing for ten minutes is closed (the phone pings far more often than that).
  const sweepIdle = () => {
    for (const [key, client] of clients) {
      if (now() - client.lastActivity >= CLIENT_IDLE_MS) { clients.delete(key); sequences.delete(key); outbound.delete(key); lastInbound.delete(key); client.close() }
    }
  }
  const receive = async raw => {
    const envelope = JSON.parse(raw)
    if (typeof envelope?.client_id !== 'string' || envelope.client_id.length === 0) return
    if (envelope.type === 'client_message') await deliver(envelope)
    else if (envelope.type === 'client_message_chunk') {
      const message = receiveChunk(envelope)
      if (message) await deliver(message)
    } else if (envelope.type === 'ack') {
      if (typeof envelope.stream_id === 'string' && Number.isInteger(envelope.seq_id)) acknowledge(`${envelope.client_id}\u0000${envelope.stream_id}`, envelope.seq_id, Number.isInteger(envelope.segment_id) ? envelope.segment_id : undefined)
    } else if (envelope.type === 'client_closed') closeClient(envelope.client_id, envelope.stream_id)
    else if (envelope.type === 'ping') {
      const streamId = envelope.stream_id ?? randomUUID()
      const key = `${envelope.client_id}\u0000${streamId}`
      const known = typeof envelope.stream_id === 'string' ? clients.get(key) : undefined
      if (known) known.lastActivity = now()
      const sequence = sequences.get(key) ?? 1
      sequences.set(key, sequence + 1)
      // "unknown" is how a phone learns its stream is gone and that it has to introduce itself again.
      await sendEnvelope({ client_id: envelope.client_id, seq_id: sequence, status: known ? 'active' : 'unknown', stream_id: streamId, type: 'pong' })
    }
    // The relay's position in this phone's messages, given back on the next connection so it resumes from there.
    if (typeof envelope.cursor === 'string' && envelope.cursor !== '') subscribeCursor = envelope.cursor
  }

  const connectOnce = async signal => {
    const current = await ensureEnrollment(signal)
    if (signal.aborted) return
    // HTTP enrollment already uses the shared proxy policy; the imported ws
    // constructor needs its own agent. Resolve again on each reconnect.
    const proxy = endpoints.websocket.protocol === 'wss:' ? await new Promise((resolve, reject) => {
      const lookup = AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
      const abort = () => reject(signal.aborted ? signal.reason : new RemoteControlError('timeout', 'Proxy resolution timed out'))
      lookup.addEventListener('abort', abort, { once: true })
      Promise.resolve().then(() => {
        lookup.throwIfAborted()
        return (options.resolveProxy ?? resolveCodexOAuthProxy)({ ...(current.vaultAccountId !== undefined ? { accountId: current.vaultAccountId } : {}), target: endpoints.websocket, signal: lookup })
      }).then(resolve, reject).finally(() => lookup.removeEventListener('abort', abort))
      if (lookup.aborted) abort()
    }) : undefined
    if (signal.aborted) return
    await new Promise((resolve, reject) => {
      // Agent CONNECT precedes ws's own handshake timer. Own that socket too,
      // so a silent proxy cannot retain a connection after stop or timeout.
      const connecting = new AbortController()
      const agent = proxy ? new HttpsProxyAgent(proxy, { signal: connecting.signal }) : undefined
      const ws = new options.WebSocket(endpoints.websocket.toString(), {
        handshakeTimeout: REQUEST_TIMEOUT_MS,
        ...(agent ? { agent } : {}),
        headers: {
          authorization: `Bearer ${current.token}`,
          'user-agent': options.userAgent,
          'x-codex-installation-id': installation,
          'x-codex-name': Buffer.from(options.hostName).toString('base64'),
          'x-codex-protocol-version': PROTOCOL_VERSION,
          'x-codex-server-id': current.serverId,
          ...(subscribeCursor === undefined ? {} : { 'x-codex-subscribe-cursor': subscribeCursor }),
        },
      })
      socket = ws
      let queue = Promise.resolve()
      const onAbort = () => { stopBeat(); ws.close() }
      signal.addEventListener('abort', onAbort, { once: true })
      let ping
      let silent
      const handshake = setTimeout(() => {
        stopBeat()
        try { (ws.terminate ?? ws.close).call(ws) } catch { /* the error/close handler follows */ }
        reject(new RemoteControlError('timeout', 'Remote Control connection timed out'))
      }, REQUEST_TIMEOUT_MS)
      const hearFrom = () => {
        clearTimeout(silent)
        silent = setTimeout(() => { state.lastError = 'timeout'; try { (ws.terminate ?? ws.close).call(ws) } catch { /* already gone */ } }, options.pongTimeoutMs ?? PONG_TIMEOUT_MS)
      }
      const stopBeat = () => { clearTimeout(handshake); clearInterval(ping); clearTimeout(silent); connecting.abort(); agent?.destroy() }
      ws.on('open', () => {
        clearTimeout(handshake)
        state.status = 'connected'; state.connectedAt = now(); state.lastError = undefined
        diagnosticLog.info('phone', 'connected to the Codex relay')
        replay(ws)
        // A connection that goes quiet (sleep, network switch) never closes by itself; ping it and drop it when it stops answering.
        if (typeof ws.ping === 'function') {
          hearFrom()
          ping = setInterval(() => { sweepIdle(); try { ws.ping() } catch { /* the close handler follows */ } }, options.pingMs ?? PING_MS)
          ping.unref?.()
        }
      })
      ws.on('pong', hearFrom)
      // A refused upgrade carries the relay's Retry-After, which the next attempt honours.
      ws.on('unexpected-response', (request, response) => {
        stopBeat()
        const error = new RemoteControlError(response?.statusCode === 401 || response?.statusCode === 403 ? 'unauthorized' : 'socket', `Unexpected server response: ${response?.statusCode}`)
        if (response?.statusCode === 429 || response?.statusCode >= 500) error.retryAfterMs = retryAfterMs(String(response.headers?.['retry-after'] ?? ''), now())
        if (response?.statusCode === 404) {
          enrolled = undefined
          let body = ''
          let settled = false
          const finish404 = () => {
            if (settled) return
            settled = true
            // Match upstream websocket.rs: only drop persisted enrollment when the backend explicitly
            // reports "Remote app server not found" (or gives an empty mock 404), never on CDN HTML 404s.
            let shouldDrop = body.trim() === ''
            if (!shouldDrop) {
              try { shouldDrop = JSON.parse(body)?.detail === 'Remote app server not found' } catch { shouldDrop = false }
            }
            if (shouldDrop) savedEnrollment = undefined
            try { request?.destroy?.() } catch { /* the socket is already closing */ }
            reject(error)
          }
          if (typeof response.on === 'function') {
            const timer = setTimeout(finish404, 250)
            timer.unref?.()
            response.on('data', chunk => { if (body.length < 2048) body += String(chunk) })
            response.on('end', () => { clearTimeout(timer); finish404() })
            response.on('error', () => { clearTimeout(timer); finish404() })
            return
          }
          savedEnrollment = undefined
        }
        try { request?.destroy?.() } catch { /* the socket is already closing */ }
        reject(error)
      })
      ws.on('message', data => {
        queue = queue.then(() => receive(String(data))).catch(error => { state.lastError = error?.code ?? 'protocol'; phoneLog('relay message failed', { code: error?.code, error: error?.message }, 'error') })
      })
      ws.on('error', error => { stopBeat(); reject(new RemoteControlError('socket', error?.message ?? 'socket error')) })
      ws.on('close', () => { stopBeat(); signal.removeEventListener('abort', onAbort); resolve() })
      if (signal.aborted) onAbort()
    })
    // The phones' streams outlive the socket: they continue on the next connection, with what they missed sent again.
    assemblies.clear()
    socket = undefined
  }

  const loop = async signal => {
    let delay = INITIAL_RECONNECT_MS
    let conflicts = 0
    let conflictSince = 0
    let asked
    while (!signal.aborted) {
      state.status = 'connecting'
      try {
        state.connectedAt = undefined
        await connectOnce(signal)
        // Only a connection that lasted counts as healthy; a flapping one keeps backing off.
        if (state.connectedAt !== undefined && now() - state.connectedAt >= STABLE_MS) delay = INITIAL_RECONNECT_MS
      } catch (error) {
        if (signal.aborted) break
        asked = error?.retryAfterMs
        state.lastError = error?.code ?? 'network'
        if (options.debug) state.detail = String(error?.message ?? error).slice(0, 160)
        state.status = 'error'
        // 409: the relay still holds a stale connection for this host; enroll again after a few tries.
        conflicts = /409/u.test(String(error?.message)) ? conflicts + 1 : 0
        if (conflicts === 1) conflictSince = now()
        // Expected right after a restart; shown as waiting rather than as a failure.
        if (conflicts > 0) { state.status = 'waiting'; state.lastError = 'conflict' }
        // The OAuth transport records its own redacted route and HTTP status.
        const detail = conflicts > 0 || state.lastError === 'oauth' ? undefined : error?.message
        diagnosticLog.log(conflicts > 0 ? 'warn' : 'error', 'phone', conflicts > 0 ? 'relay refused the connection: another host with the same identity is connected (409)' : `connection to the relay failed (${state.lastError})`, detail)
        if (error?.code === 'unauthorized' || conflicts >= 3) enrolled = undefined
        // Still refused after fresh enrollments: this host id is stuck on the relay, so take a new one.
        // A restarted host is refused for a few minutes until the relay drops the old connection;
        // only a host stuck far longer gets a new id (its phones then need to pair again).
        if (conflicts >= 3 && now() - conflictSince >= (options.conflictRenewMs ?? CONFLICT_RENEW_MS) && options.renewInstallation) {
          await enrolling?.catch(() => {})
          installation = await options.renewInstallation(); enrolled = undefined; savedEnrollment = undefined; conflicts = 0
          resetStreams()
        }
        if (error?.code === 'not-signed-in') { state.status = 'stopped'; return }
      }
      if (signal.aborted) break
      state.reconnects += 1
      // Jittered so many hosts do not return together; a server's Retry-After is a floor, with its own spread.
      const spread = Math.round(delay * (0.5 + (options.random ?? Math.random)() / 2))
      await wait(asked === undefined ? spread : Math.max(spread, asked + Math.round((options.random ?? Math.random)() * RETRY_AFTER_JITTER_MS)), signal)
      asked = undefined
      delay = Math.min(delay * 2, MAX_RECONNECT_MS)
    }
  }

  return Object.freeze({
    pair,
    pairingStatus,
    listClients,
    revokeClient,
    status: () => ({ ...state, enrolled: enrolled !== undefined, server: enrolled?.serverId.slice(-6), clients: clients.size }),
    start() {
      if (running) return running
      stop = new AbortController()
      state.status = 'connecting'
      running = loop(stop.signal).finally(() => { running = undefined; if (state.status !== 'error') state.status = 'stopped' })
      return running
    },
    async stop() {
      stop?.abort()
      socket?.close()
      await running
      enrolled = undefined
      enrolling = undefined
      resetStreams()
      state.status = 'stopped'
    },
    clearEnrollment() {
      accountEpoch += 1
      enrolled = undefined
      enrolling = undefined
      savedEnrollment = undefined
      subscribeCursor = undefined
    },
  })
}
