// Resolve DSH session exports across both legacy (@deepseek-ai/dsh-session)
// and 0.2.3-alpha.4 / 0.3.x (@deepseek-ai/dsh-session + @deepseek-ai/dsh-session-store + @deepseek-ai/dsh-session-data).
import { createRequire } from 'node:module'
import * as dshSession from '@deepseek-ai/dsh-session'

const require = createRequire(import.meta.url)

function tryRequire(id) {
  try {
    return require(id)
  } catch {
    return undefined
  }
}

const legacy = typeof dshSession.Session?.create === 'function'
const sessionStoreMod = legacy ? dshSession : tryRequire('@deepseek-ai/dsh-session-store')
const sessionDataMod = legacy ? undefined : tryRequire('@deepseek-ai/dsh-session-data')

export const Session = dshSession.Session ?? sessionStoreMod?.Session
export const SessionId = dshSession.SessionId ?? sessionStoreMod?.SessionId
export const SessionStore = dshSession.SessionStore ?? sessionStoreMod?.SessionStore
export const SessionDataService = sessionDataMod?.SessionDataService
export const foldSurface = dshSession.foldSurface ?? sessionStoreMod?.foldSurface
export const deriveEventMessage = dshSession.deriveEventMessage ?? sessionStoreMod?.deriveEventMessage

let sharedSessionData
function ensureSharedSessionData() {
  if (sharedSessionData !== undefined) return sharedSessionData
  const cordis = tryRequire('@deepseek-ai/cordis')
  if (!cordis?.Context || !SessionDataService || !SessionStore) {
    sharedSessionData = null
    return sharedSessionData
  }
  const ctx = new cordis.Context()
  const dataService = new SessionDataService(ctx)
  ctx.plugin(SessionStore)
  // Register SessionStore's requestHeader / requestContext / toolHistory states synchronously if exposed,
  // or kick off the plugin wiring.
  const store = new SessionStore(ctx)
  void store
  sharedSessionData = ctx.get?.('sessionData') ?? dataService
  return sharedSessionData
}

export function createTestSession(id, events, header, inheritedEventCount, projections) {
  if (typeof Session?.create === 'function') {
    return Session.create(id, events, header, inheritedEventCount, projections)
  }
  const { buildSessionHeader, checkSessionLog, SessionId: makeId, SessionLogOffset } = dshSession
  const { ArraySessionData } = sessionDataMod
  const sid = makeId(id)
  const resolvedHeader = header ?? buildSessionHeader(sid)
  const hasSeed = Array.isArray(events) && events.length > 0
  const log = checkSessionLog(
    sid,
    resolvedHeader,
    hasSeed ? events : undefined,
    inheritedEventCount !== undefined ? SessionLogOffset(inheritedEventCount) : undefined,
    'snapshot',
  )
  const data = new ArraySessionData(log, ensureSharedSessionData() ?? undefined)
  return Session.fromData(data, {
    mode: hasSeed ? 'restore' : 'create',
    projections: projections ?? [],
  })
}

export function forkTestSession(parent, childId, { sessions, at } = {}) {
  if (typeof sessions?.fork === 'function') {
    return sessions.fork(parent, at, SessionId(childId))
  }
  const { buildForkCreation, ArraySessionData } = sessionDataMod
  const { checkSessionLog, SessionId: makeId } = dshSession
  const sid = makeId(childId)
  const boundary = at ?? (parent.seq - 1)
  const created = buildForkCreation(parent.data, sid, { at: boundary })
  const log = checkSessionLog(sid, created.header, created.options.seed, created.options.inheritedEventCount, 'snapshot')
  const data = new ArraySessionData(log, ensureSharedSessionData() ?? undefined)
  return Session.fromData(data, { mode: 'create' })
}
