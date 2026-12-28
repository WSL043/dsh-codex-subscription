import { useEffect, useRef, useState } from 'react'
import { CHANNEL, unwrap } from './rpc-contract.js'
import { readSkydiveWindow } from './skydive-peer.js'

export function SkydivePrompt({sessionId,rpc,t}) {
  const [pending,setPending] = useState(null)
  const [busy,setBusy] = useState(false)
  const [sharing,setSharing] = useState(false)
  const active = useRef(null)
  const call = async (method, data, signal) =>
    unwrap(await rpc.call(CHANNEL, method, {sessionId,...data}, signal))
  const finish = (id,text) => call('skydive/finish',{id,text},AbortSignal.timeout(3000)).catch(()=>{})
  useEffect(() => {
    let timer
    const life = new AbortController()
    function stop() {
      const job = active.current
      if (job) { job.abort(); void finish(job.id) }
    }
    async function check() {
      let state
      try {
        state = await call('skydive/pending',{},AbortSignal.any([life.signal,AbortSignal.timeout(1800)]))
      } catch { state = null }
      if (life.signal.aborted) return
      const job = active.current
      if (job && job.id !== state?.id) job.abort()
      setPending(state?.claimed && job?.id !== state.id ? null : state)
      timer = setTimeout(check, job ? 450 : 1800)
    }
    function visibility() { if (document.hidden) stop() }
    document.addEventListener('visibilitychange',visibility)
    void check()
    window.addEventListener('pagehide',stop)
    return () => { document.removeEventListener('visibilitychange',visibility); life.abort(); stop(); clearTimeout(timer); window.removeEventListener('pagehide',stop) }
  },[sessionId,rpc])
  if (!pending) return null
  async function share() {
    if (active.current || document.hidden) return
    const id = pending.id
    const job = active.current = new AbortController()
    job.id = id
    setBusy(true)
    let result
    try {
      result = await readSkydiveWindow({
        task:pending.task, signal:job.signal, onShare:()=>setSharing(true),
        offer:(sdp,signal)=>call('skydive/offer',{id,sdp},signal),
      })
    } catch { /* No fallback to desktop control, no resubmission. */ }
    finally {
      await finish(id,job.signal.aborted ? undefined : result)
      active.current = null
      setSharing(false)
      setBusy(false)
      setPending(current => current?.id === id ? null : current)
    }
  }
  return <div className="codexDirectShare" role="group" aria-label="Skydive">
    {busy ? <span role="status">{sharing ? t('skydiveSharing') : 'Skydive'}</span>
      : <button type="button" title={pending.task} onClick={share}>{t('skydiveChoose')}</button>}
    <button type="button" onClick={() => {
      active.current?.abort()
      void finish(pending.id)
      setPending(null)
    }}>{t(busy ? 'nativeStop' : 'cancel')}</button>
  </div>
}
