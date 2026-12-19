// Capture the exact live session and turn before approval. A delayed approval
// must never apply to the next turn, a new session, or global preferences.
export function createResponseScopes({live, preferences, defaults}) {
  const turns = new WeakMap()
  const snapshot = session => {
    const value = preferences.current(session)
    return {outputVerbosity:value.outputVerbosity, reasoningSummary:value.reasoningSummary ?? defaults().reasoningSummary}
  }
  return {
    event(session, event) {
      if (event?.type === 'turn/start') turns.set(session, {})
      if (event?.type === 'turn/end') turns.delete(session)
    },
    dispose(session) { turns.delete(session) },
    apply(session, values) {
      const turn = turns.get(session)
      return turn ? {...values,...turn} : values
    },
    bind(agent, scope) {
      const id = agent?.session?.id
      const session = id && live(id)
      if (!session || session !== agent.session || !['turn','session'].includes(scope)) throw Error('No active Codex session')
      const turn = scope === 'turn' ? turns.get(session) : undefined
      if (scope === 'turn' && !turn) throw Error('No active Codex turn')
      const status = () => ({...snapshot(session),...turn,writable:!!turn || !!preferences.writable})
      return async (endpoint, patch, signal) => {
        signal.throwIfAborted()
        if (live(id) !== session || (turn && turns.get(session) !== turn)) throw Error('Codex preference scope expired')
        if (endpoint === 'preferences/update') {
          if (turn) Object.assign(turn,patch)
          else await preferences.update(session,patch,signal)
        }
        return {ok:true,value:status()}
      }
    },
  }
}
