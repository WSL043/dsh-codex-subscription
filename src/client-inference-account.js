import { useEffect, useState } from 'react'
import { CHANNEL, unwrap, INFERENCE_ACCOUNT_CHANGED_EVENT } from './rpc-contract.js'
import { accountNames } from './account-names.js'

export function useInferenceAccount(rpc, t, sessionId) {
  const [state, setState] = useState()
  const [revision, refresh] = useState(0)
  useEffect(() => {
    const changed = () => refresh(n => n + 1)
    window.addEventListener('codex-subscription:alias', changed)
    return () => window.removeEventListener('codex-subscription:alias', changed)
  }, [])
  useEffect(() => {
    if (!rpc) return
    const request = new AbortController()
    setState(undefined)
    void rpc.call(CHANNEL, 'account/routing', sessionId ? { sessionId } : {}, request.signal)
      .then(unwrap).then(value => { if (!request.signal.aborted) setState({ ...value, sessionId }) })
      .catch(() => { if (!request.signal.aborted) setState({ failed: true, sessionId }) })
    return () => request.abort()
  }, [rpc, sessionId, revision])
  if (!state || state.sessionId !== sessionId || !Array.isArray(state.accounts)) return undefined
  const items = [{ id: '', label: t(sessionId ? 'accountFollowGlobal' : 'accountLegacy') }]
  if (!sessionId) items.push({ id: 'inherit', label: t('subagentFollowParent') }, { id: 'global', label: t('accountAtLaunch') })
  const names = accountNames(state.accounts, t)
  state.accounts.forEach(({ id, active }, index) => {
    items.push({ id, label: active ? `${names[index]} · ${t('inferenceActive')}` : names[index] })
  })
  return { items, value: state.account, writable: state.writable && !state.saving, failed: state.failed,
    async select(account) {
      setState({ ...state, saving: true })
      try {
        const result = unwrap(await rpc.call(CHANNEL, 'account/routing', sessionId ? { sessionId, account } : { account }))
        setState({ ...result, sessionId })
        try {
          if (typeof window !== 'undefined') {
            const detail = { sessionId, account: result.account }
            window.dispatchEvent(typeof CustomEvent === 'function'
              ? new CustomEvent(INFERENCE_ACCOUNT_CHANGED_EVENT, { detail })
              : Object.assign(new Event(INFERENCE_ACCOUNT_CHANGED_EVENT), { detail }))
          }
        } catch {}
        return true
      } catch { setState({ ...state, failed: true }); return false }
    },
  }
}
