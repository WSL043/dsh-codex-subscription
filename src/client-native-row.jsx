import { useState } from 'react'
import { useDateTime } from './client-date-time.js'
import { nativeAction, nativeTime, nativeUsageText, nativePhase } from './client-native-activity.js'

export function NativeRow({ row, rpc, sessionId, refresh, time, error, t }) {
  const { format } = useDateTime()
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState('')
  const quiet = !row.end && time - row.last >= 60000
  const status = error && !row.end ? 'nativeOffline' : row.status || row.phase
  async function act(stop) {
    setBusy(true)
    setMessage('')
    try {
      const answer = await nativeAction(rpc, sessionId, row.id, stop)
      if (stop) {
        if (!answer) setMessage(t('nativeOffline'))
        refresh()
      } else setPreview(answer || t('nativeEmpty'))
    } catch {
      setMessage(t('nativeOffline'))
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }
  return <article className="codexNativeTask">
    <div><strong>{row.name || row.label}</strong><time>{nativeTime((row.end || time) - row.start)}</time></div>
    <div>{[nativePhase(status,t), nativePhase(row.issue,t), quiet && !error && t('nativeQuiet')].filter(Boolean).join(' · ')}</div>
    <small>{[row.model, row.effort, row.version && 'CLI ' + row.version, t('nativeCalls') + ' ' + row.calls].filter(Boolean).join(' · ')}</small>
    <small>{nativeUsageText(row,t)}</small>
    <details>
      <summary>{t('nativeHistory')}</summary>
      {row.events.map((event, i) => <div key={i}>{format(event.at, 'time')} · {nativePhase(event.text,t)}</div>)}
      {row.end && <div>{format(row.end, 'time')} · {nativePhase(row.status,t)}</div>}
    </details>
    {!row.end && <>
      <button type="button" disabled={busy || row.stopping || error}
        onClick={() => confirm ? act(true) : setConfirm(true)}>{t(row.stopping ? 'nativeStopping' : confirm ? 'nativeConfirm' : 'nativeStop')}</button>
      {confirm && <button type="button" disabled={busy} onClick={() => setConfirm(false)}>{t('cancel')}</button>}
    </>}
    {row.status === 'task_done' && <button type="button" disabled={busy} aria-expanded={!!preview}
      onClick={() => preview ? setPreview('') : act(false)}>{t(preview ? 'close' : 'nativePreview')}</button>}
    {message && <span role="alert">{message}</span>}
    {preview && <div className="codexTaskPreview">{preview}</div>}
  </article>
}
