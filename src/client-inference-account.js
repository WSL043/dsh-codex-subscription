import { useEffect, useState } from 'react'
import { CHANNEL, unwrap } from './rpc-contract.js'

export function useInferenceAccount(rpc, t, sessionId) {
  const [state, setState] = useState()
  useEffect(() => {
    if (!rpc) return
    const request = new AbortController()
    setState(undefined)
    void rpc.call(CHANNEL, 'account/routing', sessionId ? { sessionId } : {}, request.signal)
      .then(unwrap).then(value => { if (!request.signal.aborted) setState({ ...value, sessionId }) })
      .catch(() => { if (!request.signal.aborted) setState({ failed: true, sessionId }) })
    return () => request.abort()
  }, [rpc, sessionId])
  if (!state || state.sessionId !== sessionId || !Array.isArray(state.accounts)) return undefined
  const items = [{ id: '', label: t(sessionId ? 'accountFollowGlobal' : 'accountLegacy') }]
  if (!sessionId) items.push({ id: 'inherit', label: t('subagentFollowParent') }, { id: 'global', label: t('accountAtLaunch') })
  for (const { id, label, active } of state.accounts) items.push({ id, label: active ? `${label} · ${t('inferenceActive')}` : label })
  return { items, value: state.account, writable: state.writable && !state.saving, failed: state.failed,
    async select(account) {
      setState({ ...state, saving: true })
      try {
        const result = unwrap(await rpc.call(CHANNEL, 'account/routing', sessionId ? { sessionId, account } : { account }))
        setState({ ...result, sessionId })
        return true
      } catch { setState({ ...state, failed: true }); return false }
    },
  }
}
