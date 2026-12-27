import { AsyncLocalStorage } from 'node:async_hooks'
import { accountChoices } from './session-preferences.js'
import { menuAccounts } from './account-aliases.js'

// The host resolves a key with (provider, profile), not the session. Bind the
// account around iterator creation AND advancement, including prepared calls.
export function inferenceAccounts({ directory, vault, aliases, live, resolve, writable, authorized, onAttempt, onSelection, now = Date.now }) {
  const choices = accountChoices(directory)
  const local = new AsyncLocalStorage()
  const started = now()
  const starting = new Map()
  const last = new Map()
  const revisions = new Map()
  let nextRevision = 0
  const current = () => local.getStore()
  const pickChild = async parent => {
    const mode = choices.get()
    if (!mode) return ''
    if (mode === 'inherit') {
      const provider = parent?.requestContext?.()?.provider ?? parent?.requestHeader?.()?.config?.provider
      if (!parent || provider !== 'openai-codex') return ''
      await starting.get(parent.id)
      return choices.get(parent) || last.get(parent.id) || await vault.activeId() || ''
    }
    if (mode !== 'global') return mode
    const id = await vault.activeId()
    if (!id) throw new Error('No active Codex account')
    return id
  }
  function created(session) {
    const header = session.header ?? session.meta
    if (header?.origin !== 'subagent' || header.createdAt < started || !directory) return
    const task = pickChild(live(header.parentSession)).then(id => {
      if (id) choices.set(session, id, true)
    })
    starting.set(session.id, task)
    // A failed child initialization must not silently borrow the global identity.
    void task.then(() => { if (starting.get(session.id) === task) starting.delete(session.id) }, () => {})
    return task
  }
  async function menu(payload, signal) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).some(key => !['sessionId', 'account'].includes(key))) {
      throw new Error('Invalid routing request')
    }
    const { sessionId, account } = payload
    const session = typeof sessionId === 'string' && sessionId && sessionId.length <= 512 ? await resolve(sessionId, signal) : undefined
    if (sessionId !== undefined && !session) throw new Error('Session unavailable')
    if (session) {
      try { await starting.get(sessionId) } catch {
        if (account === undefined) throw new Error('Unable to initialize the child account')
      }
    }
    const accounts = menuAccounts(await vault.list(), aliases)
    signal?.throwIfAborted()
    if (account !== undefined) {
      if (!directory || !writable() || !(account === '' || (!session && ['inherit', 'global'].includes(account)) || accounts.some(a => a.id === account))) {
        throw new Error('Invalid inference account')
      }
      choices.set(session, account)
      if (session) {
        starting.delete(sessionId)
        last.delete(sessionId)
        revisions.set(sessionId, ++nextRevision)
        onSelection?.(sessionId, account, accounts.find(row => row.active)?.id)
      }
    }
    return { account: choices.get(session), accounts, writable: Boolean(directory && writable()) }
  }
  async function* route(stream, options) {
    const id = options?.sessionId
    if (!id) return yield* stream(options)
    const session = live(id) ?? await resolve(id, options.signal)
    await starting.get(id)
    const account = session && choices.get(session)
    if (!options.purpose) onAttempt?.(id, account)
    if (!account) return yield* stream(options)
    const binding = await authorized(account, options)
    const run = fn => local.run({ ...binding, account }, fn)
    const iterator = run(() => stream(options)[Symbol.asyncIterator]())
    try {
      while (true) {
        const result = await run(() => iterator.next())
        if (result.done) return
        yield result.value
      }
    } finally { await run(() => iterator.return?.()) }
  }
  // Resolve the inference account a conversation's quota belongs to with the same
  // sidecar and child initialization the request route uses. Read-only: it never
  // selects an account, edits a preference or consults connector identity. An empty
  // result means "follow global"; a pinned account id is returned even if that
  // account has since been removed so the caller can report it as unavailable.
  async function quotaTarget(sessionId, signal) {
    const session = await resolve(sessionId, signal)
    if (!session) throw Object.assign(new Error('Session unavailable'), { code: 'session-unavailable' })
    try { await starting.get(sessionId) } catch {
      throw Object.assign(new Error('Unable to initialize the child account'), { code: 'account-unavailable' })
    }
    signal?.throwIfAborted()
    return choices.get(session)
  }
  function wrap(adapter) {
    return new Proxy(adapter, { get(target, key) {
      if (key === 'stream') return options => route(o => target.stream(o), options)
      if (key === 'prepareCall') return async (...args) => {
        const call = await target.prepareCall(...args)
        return { ...call, stream: options => route(o => call.stream(o), options) }
      }
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    } })
  }
  return { current, created, menu, wrap, pickChild, quotaTarget, pin: session => choices.get(session),
    // Connector tools execute outside the model stream. Never infer their identity
    // from a later global selection, especially after failover or a cold restore.
    identity(session) {
      const pin = choices.get(session)
      return { id: pin || last.get(session.id), revision: revisions.get(session.id) ?? 0 }
    },
    record(id, account) {
      if (!id || last.get(id) === account) return
      revisions.set(id, ++nextRevision)
      if (account) last.set(id, account)
      else last.delete(id)
    },
    dispose(id) { last.delete(id); revisions.delete(id); starting.delete(id) },
  }
}
