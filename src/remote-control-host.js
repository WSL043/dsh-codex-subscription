import { appendFileSync } from 'node:fs'
// Codex app-server JSON-RPC host for ChatGPT Remote Control clients.
// Messages carry no "jsonrpc" field: {id,method,params}, {method,params}, {id,result}, {id,error}.

import { randomUUID } from 'node:crypto'
import { phoneLog } from './remote-control-log.js'

const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602
const INTERNAL_ERROR = -32603
const SAFE_DOMAIN_ERROR_CODE = /^(?:session|model|provider)\/[a-z0-9-]+$/u
const PRIVATE_DETAIL_PATTERN = /(?:[A-Za-z]:\\|\/(?:Users|home|etc|var|tmp|proc)\/|Bearer\s+\S+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/u

/**
 * Format a DSH domain error (e.g. session/model-unavailable) for the phone UI
 * without leaking OS paths, tokens, or arbitrary internal exceptions.
 */
export function formatPublicDomainError(error) {
  if (!error || typeof error !== 'object') return undefined
  const code = typeof error.code === 'string' ? error.code : ''
  if (!SAFE_DOMAIN_ERROR_CODE.test(code)) return undefined
  const raw = typeof error.message === 'string' ? error.message.replace(/[\r\n\t]+/gu, ' ').trim() : ''
  if (!raw || PRIVATE_DETAIL_PATTERN.test(raw)) return code
  return `${code}: ${raw.slice(0, 220)}`
}
const MAX_SEEN = 128
// Called constantly by the phone and never interesting when debugging.
// What the host sends the phone is traced by name only, and the streaming kinds not at all.
const STREAMING = /delta$|outputDelta|tokenUsage|summaryPartAdded/u
const QUIET = new Set(['command/exec', 'process/spawn', 'process/writeStdin', 'fs/writeFile', 'fs/readFile', 'fs/watch', 'fs/unwatch', 'ping', 'thread/attachment/list', 'thread/list', 'thread/queue/list', 'threadSection/list', 'config/read', 'configRequirements/read'])

export class RpcError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
export const invalidParams = message => new RpcError(INVALID_PARAMS, message)

/**
 * One host per relay; each remote client gets its own connection.
 * @param {{ methods: Record<string, (params: any, context: { client: object, signal: AbortSignal, notify: (method: string, params?: object) => Promise<void> }) => any>, notifications?: Record<string, Function>, onConnection?: (client: object) => void, onClose?: (client: object) => void }} options
 */
export function createRemoteControlHost({ methods, notifications = {}, onConnection, onActive, onClose, debug = false, debugFile }) {
  const seen = new Map()
  const trace = []
  const record = entry => {
    if (!debug) return
    const value = { at: Date.now(), ...Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, typeof value === 'string' ? value.replace(/https?:\/\/[^\s"'<>]+/gu, url => url.split(/[?#]/u)[0]) : value])) }
    trace.push(value); if (trace.length > 60) trace.shift()
    // A copy on disk, so a development run can be read afterwards without the web page.
    if (debugFile !== undefined) try { appendFileSync(debugFile, `${JSON.stringify(value)}
`) } catch { /* debug only */ }
  }
  const note = (kind, method) => {
    const key = `${kind}:${method}`
    if (!seen.has(key) && seen.size >= MAX_SEEN) return
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }
  return Object.freeze({
    /** Methods remote clients called, for diagnostics; never params or content. */
    seen: () => Object.fromEntries(seen),
    /** Add a development trace entry from the bridge; ignored unless debug is on. */
    note: entry => record(entry),
    /** Development trace of recent calls; only filled when debug is on. */
    trace: () => [...trace],
    serve(client) {
      const aborts = new Set()
      const pending = new Map() // server -> client requests awaiting an answer
      let initialized = false
      let active = false
      const notify = async (method, params) => {
        if (debug && !STREAMING.test(method)) record({ method: `notify:${method}`, params: JSON.stringify({ threadId: params?.threadId, status: params?.status?.type, message: params?.message }) })
        try {
          await client.send(params === undefined ? { method } : { method, params })
          if (!STREAMING.test(method)) phoneLog('notification sent', { method, clientId: client.id, threadId: params?.threadId, turnId: params?.turnId, itemId: params?.item?.id, type: params?.item?.type })
        } catch (error) {
          phoneLog('notification failed', { method, clientId: client.id, threadId: params?.threadId, error: error?.message }, 'error')
          throw error
        }
      }
      /** Ask the phone something (approvals); settles with its result or rejects. */
      const ask = (method, params, signal, onSettled) => new Promise((resolve, reject) => {
        const id = `s${randomUUID()}`
        const done = () => { pending.delete(id); signal?.removeEventListener('abort', onAbort); try { onSettled?.(id) } catch {} }
        const onAbort = () => { done(); reject(new RpcError(-32800, 'Request cancelled')) }
        if (signal?.aborted) return onAbort()
        signal?.addEventListener('abort', onAbort, { once: true })
        record({ method: `ask:${method}`, params: JSON.stringify(params ?? null).slice(0, 400) })
        pending.set(id, { resolve: value => { record({ method: `answer:${method}`, params: JSON.stringify(value ?? null).slice(0, 400) }); done(); resolve(value) }, reject: error => { record({ method: `answer:${method}`, error: String(error?.message ?? error).slice(0, 200) }); done(); reject(error) } })
        client.send({ id, method, params }).catch(error => { done(); reject(error) })
      })
      // Bridges keep only the notify function per connection, so it also carries the ask.
      notify.ask = ask
      notify.clientId = client.clientId
      const context = { client, notify, ask }
      onConnection?.(client)
      const markActive = () => {
        if (active) return
        active = true
        phoneLog('client handshake confirmed', { clientId: client.clientId })
        onActive?.(client, notify)
      }
      const reply = async (id, result) => { await client.send({ id, result }) }
      const fail = async (id, error) => {
        if (error instanceof RpcError) {
          await client.send({ id, error: { code: error.code, message: error.message } })
          return
        }
        const domainMessage = formatPublicDomainError(error)
        await client.send({
          id,
          error: {
            code: domainMessage ? INVALID_PARAMS : INTERNAL_ERROR,
            message: domainMessage ?? 'Request failed',
          },
        })
      }
      return {
        receive(message) {
          if (message !== null && typeof message === 'object' && typeof message.method !== 'string' && message.id !== undefined) {
            const waiting = pending.get(message.id)
            if (waiting) {
              if (message.error) waiting.reject(new RpcError(message.error.code ?? INTERNAL_ERROR, String(message.error.message ?? 'Request failed')))
              else waiting.resolve(message.result)
            }
            return
          }
          if (message === null || typeof message !== 'object' || typeof message.method !== 'string') return
          const { id, method, params } = message
          if (id === undefined) {
            note('notify', method)
            if (method === 'initialized') { initialized = true; markActive() }
            void notifications[method]?.(params, { ...context, signal: new AbortController().signal })
            return
          }
          note('request', method)
          const started = Date.now()
          const logged = { method, requestId: id, clientId: client.id, threadId: params?.threadId }
          phoneLog('request received', { ...logged, hasClientId: typeof params?.clientUserMessageId === 'string' })
          // The relay probes with initialize alone. Older app clients may skip the acknowledgement.
          if (method !== 'initialize') markActive()
          if (debug && !QUIET.has(method)) record({ method: `request:${method}`, params: JSON.stringify(params ?? null).slice(0, /realtime/u.test(method) ? 8000 : 700) })
          const handler = methods[method]
          if (!handler) {
            phoneLog('method unavailable', { ...logged, code: METHOD_NOT_FOUND }, 'warn')
            if (!QUIET.has(method)) record({ method, missing: true, params: JSON.stringify(params ?? null).slice(0, /realtime/u.test(method) ? 8000 : 600) })
            void fail(id, new RpcError(METHOD_NOT_FOUND, `Method not found: ${method}`)).catch(() => {})
            return
          }
          if (method !== 'initialize' && !initialized && method !== 'ping') {
            // Clients send `initialized` right after `initialize`; accept early requests anyway.
            initialized = true
          }
          const controller = new AbortController()
          aborts.add(controller)
          void Promise.resolve()
            .then(() => handler(params, { ...context, signal: controller.signal }))
            .then(async result => {
              await reply(id, result ?? {})
              phoneLog('request completed', { ...logged, ms: Date.now() - started, bytes: Buffer.byteLength(JSON.stringify(result ?? {})), turns: result?.thread?.turns?.length })
            }, error => {
              phoneLog('request failed', { ...logged, ms: Date.now() - started, code: error?.code, error: error?.message }, 'error')
              if (!QUIET.has(method)) record({ method, error: String(error?.message ?? error).slice(0, 300), params: JSON.stringify(params ?? null).slice(0, 600) }); return fail(id, error)
            })
            .catch(error => { phoneLog('response failed', { ...logged, ms: Date.now() - started, error: error?.message }, 'error') })
            .finally(() => aborts.delete(controller))
        },
        close() {
          phoneLog('client disconnected', { clientId: client.id, pending: aborts.size })
          for (const waiting of [...pending.values()]) waiting.reject(new RpcError(-32800, 'Client disconnected'))
          for (const controller of aborts) controller.abort()
          aborts.clear()
          onClose?.(client, notify)
        },
      }
    },
  })
}
