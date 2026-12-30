import { useEffect, useState, useSyncExternalStore } from 'react'
import { useDateTime } from './client-date-time.js'
import { CHANNEL } from './rpc-contract.js'

export function SleepCounter({sessionId, available, directory, rpc, t}) {
  const { format } = useDateTime()
  const { current } = useSyncExternalStore(fn => directory.subscribe(fn), () => directory.getSnapshot())
  const active = available && current?.provider === 'openai-codex' && current.reasoningEffort === 'persistent'
  const [value, setValue] = useState()
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    let timer
    const read = async () => {
      try {
        if (!document.hidden) {
          const result = await rpc.call(CHANNEL, 'persistent/status', {sessionId}, controller.signal)
          if (!controller.signal.aborted) setValue(result?.value ? { ...result.value, sessionId } : undefined)
        }
      } catch { if (!controller.signal.aborted) setValue(undefined) }
      if (!controller.signal.aborted) timer = setTimeout(read, document.hidden ? 10000 : 2500)
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer); setValue(undefined) }
  }, [active, sessionId, rpc])
  if (!active || !value || value.sessionId !== sessionId) return null
  const until = format(value.deadline, 'time')
  const elapsed = Math.max(0, Math.round((value.elapsed + Date.now() - value.start)/1000))
  const hint = t('sleepUntil') + ' ' + until + ' · ' + t('sleepElapsed') + ' ' + elapsed + 's'
  return <button className="codexSleepCounter" type="button" title={hint} aria-label={hint + ' · ' + t('sleepWake')}
    onClick={async () => { try { const r = await rpc.call(CHANNEL, 'persistent/wake', {sessionId, waitId:value.waitId}); if (r.ok && r.value) setValue(old => old?.waitId === value.waitId ? undefined : old) } catch {} }}>
    <span>{until} · </span>{elapsed}s · {t('sleepWake')}</button>
}
