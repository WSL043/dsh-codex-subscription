import { randomUUID } from 'node:crypto'
import { sessionValues } from './session-preferences.js'
import { connectorAccess, connectorDefaults, limitAccess, validSource } from './connector-policy.js'
import { normalizeConnectorMode } from './settings-contract.js'

const follow = Object.freeze({ source: 'global', mode: 'global', revision: '' })
const header = session => session?.header ?? session?.meta
const child = session => header(session)?.origin === 'subagent'
const valid = value => validSource(value?.source) && connectorAccess.includes(value.mode) && typeof value.revision === 'string'
const unavailable = () => new Error('Connector identity or parent permissions unavailable; check the conversation settings')

// A child freezes its own preference, never the permission ceiling of its ancestors.
export function createConnectorSessions({ directory, settings, live, resolve, vault, inference, providerOf, now = Date.now }) {
  const records = sessionValues(directory, 'connector', follow, valid)
  const started = now()
  const initializing = new Map()
  const closed = new WeakSet()
  const modelVersions = new WeakMap()
  let globalRevision = 0

  function policy(session, config, preview = false, visited = new Set()) {
    if (!session?.id || closed.has(session) || initializing.has(session.id) || visited.has(session.id) || visited.size >= 64) throw unavailable()
    visited.add(session.id)
    const globalMode = normalizeConnectorMode(config.connectors)
    const pref = child(session) || config.sessionConnectors ? records.get(session) : follow
    const scoped = config.sessionConnectors === true || Boolean(pref.revision)
    let ceiling = globalMode
    let parentVersion = ''
    if (child(session)) {
      const parent = live(header(session).parentSession)
      const inherited = policy(parent, config, false, visited)
      ceiling = inherited.account === undefined ? 'off' : limitAccess(ceiling, inherited.mode)
      parentVersion = inherited.revision
    }
    const provider = providerOf(session, preview)
    const mode = limitAccess(ceiling, pref.mode)
    const blocked = config.otherModels === 'off' && provider !== 'openai-codex'
    const route = pref.source === 'inference' && provider === 'openai-codex' ? inference.identity(session) : undefined
    const account = pref.source === 'global' ? config.connectorAccount ?? ''
      : pref.source === 'inference' ? route?.id : pref.source.slice(3)
    const revision = [parentVersion, globalRevision, pref.revision, route?.revision ?? '', modelVersions.get(session) ?? 0, provider, mode].join('/')
    return { pref, provider, account, mode: blocked ? 'off' : mode, ceiling, revision, scoped, blocked }
  }

  function selection(session) {
    const config = settings.get()
    if (!session) {
      if (config.sessionConnectors || config.childConnectors) throw unavailable()
      return { account: config.connectorAccount ?? '', mode: normalizeConnectorMode(config.connectors) }
    }
    const route = policy(session, config)
    if (route.account === undefined || route.blocked) throw unavailable()
    return route
  }

  async function initialize(session, config) {
    const { childConnectors, childConnectorSource, childConnectorMode } = connectorDefaults(config)
    if (!childConnectors) return
    let source = childConnectorSource
    if (!validSource(source, true) || !connectorAccess.includes(childConnectorMode)) throw unavailable()
    if (source === 'parent') {
      const parent = live(header(session).parentSession)
      if (!parent || parent.id === session.id) throw unavailable()
      await initializing.get(parent.id)
      const route = policy(parent, settings.get())
      const id = route.account === '' ? await vault.activeId() : route.account
      if (!id || route.revision !== policy(parent, settings.get()).revision) throw unavailable()
      source = `id:${id}`
    }
    records.set(session, { source, mode: childConnectorMode, revision: randomUUID() }, true)
  }
  function created(session) {
    if (!child(session) || header(session).createdAt < started) return
    const task = initialize(session, settings.get()).catch(error => {
      // A restart must not turn unresolved inheritance into a global write grant.
      if (directory) records.set(session, { source: 'global', mode: 'off', revision: randomUUID() }, true)
      throw error
    })
    initializing.set(session.id, task)
    // Keep a failed initialization closed for the lifetime of this child.
    void task.then(() => { if (initializing.get(session.id) === task) initializing.delete(session.id) }, () => {})
    return task
  }
  async function menu(payload, signal) {
    const id = payload?.sessionId
    if (typeof id !== 'string' || !id || id.length > 512 || Object.keys(payload).some(k => !['sessionId','change','expected'].includes(k))) throw unavailable()
    const session = await resolve(id, signal)
    if (!session || child(session)) throw unavailable()
    const accounts = (await vault.list()).map(({ id, label, email, active }, index) => ({
      id, active, label: `${index + 1} · ${Array.from(label || email || '')[0] ?? ''}***`,
    }))
    signal?.throwIfAborted()
    const config = settings.get()
    if (!config.sessionConnectors || normalizeConnectorMode(config.connectors) === 'off') throw unavailable()
    let route = policy(session, config, true)
    if (route.blocked) throw unavailable()
    const writable = Boolean(directory && settings.writable())
    const change = payload.change
    if (change !== undefined) {
      if (!writable || payload.expected !== route.revision || !change || Object.keys(change).length !== 1) throw unavailable()
      const next = { ...route.pref, revision: randomUUID() }
      if (Object.hasOwn(change, 'source') && validSource(change.source)) {
        if (change.source === 'inference' && route.provider !== 'openai-codex') throw unavailable()
        if (change.source.startsWith('id:') && !accounts.some(row => row.id === change.source.slice(3))) throw unavailable()
        next.source = change.source
      } else if (Object.hasOwn(change, 'mode') && connectorAccess.includes(change.mode) &&
          (change.mode === 'global' || limitAccess(route.ceiling, change.mode) === change.mode)) next.mode = change.mode
      else throw unavailable()
      records.set(session, next)
      route = policy(session, config, true)
    }
    const effective = accounts.find(row => route.account === '' ? row.active : row.id === route.account)
    return { accounts, writable, source: route.pref.source, mode: route.pref.mode, effective: effective?.label,
      access: route.mode, ceiling: route.ceiling, revision: route.revision, inference: route.provider === 'openai-codex' }
  }
  return { selection, menu, created, ready: session => initializing.get(session?.id),
    modelChanged(session) { modelVersions.set(session, (modelVersions.get(session) ?? 0) + 1) },
    invalidate() { globalRevision++ },
    dispose(session) { closed.add(session); initializing.delete(session.id) },
  }
}
