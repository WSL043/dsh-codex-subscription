import { NativeRow } from './client-native-row.jsx'
import { useCallback } from 'react'

const noTasks = { rows: [] }
import { readOriginalImage } from './original-image-download.js'
import { useState, useImperativeHandle, useRef, useEffect, useId, useSyncExternalStore } from 'react'
import { CHANNEL, unwrap } from './rpc-contract.js'
import { useDateTime } from './client-date-time.js'
import { IconCloseOutline16, useAnchoredPosition, useDismissOnOutsidePointer, usePopover } from './client-primitives.jsx'

const secs = ms => {
  const total = Math.max(0, Math.round(ms / 1000))
  if (total < 60) return total + 's'
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const rem = total % 60
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`
}

export function TaskActivity(props) {
  const selection = useSyncExternalStore(fn => props.directory.subscribe(fn), () => props.directory.getSnapshot())
  if (!props.available || (!props.nativeEnabled && selection.current?.provider !== 'openai-codex')) return null
  return typeof props.useConversation === 'function' ? <Watched {...props} /> : <ActivityPanel {...props} />
}
function Watched(props) {
  const turn = props.useConversation(value => {
    const timeline = value?.views?.get?.('chat')?.timeline
    return timeline?.turns?.get?.(timeline.turnOrder?.at(-1))?.status
  })
  return <ActivityPanel {...props} busy={!!turn && turn !== 'closed'} />
}
function ActivityPanel({ sessionId, rpc, busy, t, activity, nativeActivity, nativeEnabled }) {
  const { format } = useDateTime()
  const time = ms => format(ms, 'time')
  const [open, setOpen] = useState(false)
  const feed = sessionId && (nativeEnabled || open) ? nativeActivity : null
  const subscribe = useCallback(fn => feed?.subscribe(sessionId, fn) ?? (() => {}), [feed, sessionId])
  const native = useSyncExternalStore(subscribe, () => feed?.read(sessionId) ?? noTasks)
  const count = native.rows.filter(row => !row.end).length
  const [result, setResult] = useState()
  const [saving,setSaving] = useState(false)
  const [saveError,setSaveError] = useState(false)
  const [savedImage,setSavedImage] = useState()
  const [revision, refresh] = useState(0)
  const data = result?.sessionId === sessionId ? result.value : null
  const trigger = useRef(null), panel = useRef(null), id = useId()
  const close = () => setOpen(false)
  useEffect(() => { setOpen(false); setResult(undefined); setSaveError(false) }, [sessionId])
  useEffect(() => {
    let timer, pending = false
    const controller = new AbortController()
    const tick = async () => {
      if (pending || controller.signal.aborted || document.hidden) return
      pending = true
      let value
      try { value = unwrap(await rpc.call(CHANNEL, 'activity/status', {sessionId}, controller.signal)) }
      catch { if (!controller.signal.aborted) setResult({sessionId,error:true}) }
      pending = false
      if (controller.signal.aborted) return
      if (value !== undefined) setResult({sessionId,value})
      if (open || busy || value?.live || value?.wait || value?.children?.some(child => child.status === 'running')) {
        timer = setTimeout(tick, open || busy ? 1700 : 4000)
      }
    }
    const wake = () => { clearTimeout(timer); if (!document.hidden) void tick() }
    document.addEventListener('visibilitychange', wake)
    void tick()
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', wake) }
  }, [rpc,sessionId,busy,open,revision])
  usePopover(panel, open)
  const position = useAnchoredPosition({open,anchorRef:trigger,panelRef:panel,side:'top',align:'end',margin:12})
  useDismissOnOutsidePointer(trigger,open,close,panel)
  useEffect(() => {
    if (!open) return
    panel.current?.focus({preventScroll:true})
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); trigger.current?.focus() } }
    document.addEventListener('keydown',key,true)
    return () => document.removeEventListener('keydown',key,true)
  }, [open])
  const phase = data?.wait ? t('event_quotaWait') : data?.live ? t('task_' + data.live.phase) : busy ? t('task_running') : t('sessionActivity')
  const label = status => ['quotaWait','quotaResume','quotaCancel','accountWake','accountSwitch','sameRetry'].includes(status) ? t('event_' + status) : t('task_' + status)
  const speedName = id => !id ? '—' : t(id === 'fast' ? 'speedFast' : id === 'ultrafast' ? 'speedUltrafast' : 'speedStandard')
  const budget = data?.budget
  const recover = async () => {
    if (saving) return
    setSaving(true); setSaveError(false)
    try {
      const original = savedImage?.id === sessionId && !data?.recovery ? savedImage.original
        : (await rpc.call(CHANNEL,'image/recover',{sessionId,token:data.recovery.token})).value
      if (!original) throw Error()
      setSavedImage({id:sessionId,original})
      const bytes = await readOriginalImage(rpc,sessionId,original)
      const href = URL.createObjectURL(new Blob([bytes],{type:original.mediaType}))
      const link = document.createElement('a')
      link.download = original.name; link.href = href; link.click()
      setTimeout(()=>URL.revokeObjectURL(href),30000)
    } catch { setSaveError(true) }
    finally { refresh(v=>v+1); setSaving(false) }
  }
  const hasContent = !!(native.rows.length || data?.live || data?.wait || data?.history?.length || data?.started ||
    data?.audio?.length || data?.image || data?.recovery || data?.speeds || data?.ultra || budget || savedImage?.id === sessionId)
  useImperativeHandle(activity, () => () => setOpen(true), [])
  const active = count || data?.wait || data?.live || data?.recovery || data?.children?.some(child => child.status === 'running')
  const title = count ? t('subagentBackendTitle') + ' · ' + count : phase
  if (!open && !active) return null
  return <>
    <button type="button" ref={trigger} className="codexActivityButton" aria-label={title} title={title} aria-expanded={open}
      aria-haspopup="dialog" aria-controls={open ? id : undefined} onClick={() => setOpen(v=>!v)}>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M1 10h4l3-7 4 14 3-7h4"/></svg>
      {count > 0 && <b className="codexNativeCount">{native.error ? '?' : count}</b>}
      {!count && (data?.wait || data?.live) && <span>{data.wait ? secs(data.wait.until-Date.now()) : phase}</span>}
    </button>
    {open && <section className="codexQuotaPopover codexTaskPanel" id={id} ref={panel} popover="manual" role="dialog" tabIndex={-1}
      aria-label={t('sessionActivity')} style={{...position,visibility:position?'visible':'hidden'}}>
      <header><strong>{t('sessionActivity')}</strong>
        <button type="button" aria-label={t('close')} onClick={() => { close(); trigger.current?.focus() }}><IconCloseOutline16 /></button>
      </header>
      {native.error && <button onClick={() => feed.refresh(sessionId)}>{t('nativeOffline')} · {t('accountRetry')}</button>}
      {[...native.rows.filter(row => !row.end), ...native.rows.filter(row => row.end)].map(row =>
        <NativeRow key={row.id} row={row} rpc={rpc} sessionId={sessionId} refresh={() => feed.refresh(sessionId)}
          time={native.time} error={native.error} t={t} />)}
      {result?.error && <button onClick={()=>refresh(v=>v+1)}>{t('accountRetry')}</button>}
      {!result?.error && !hasContent && <div role="status">{busy ? t('task_running') : t('emptyResults')}</div>}
      {data?.live && <div>{phase} · {secs(Date.now()-data.live.start)} {data.live.last && ' · ' + time(data.live.last)}</div>}
      {data?.wait && <div className="codexInlineStats">{time(data.wait.until)}
        <button type="button" onClick={async () => {
          try { await rpc.call(CHANNEL,'activity/cancel-wait',{sessionId,token:data.wait.token}) }
          catch { setResult({sessionId,error:true}) }
          refresh(v=>v+1)
        }}>{t('cancelWaiting')}</button></div>}
      {data?.audio && <details><summary>{t('audioDelivery')}</summary>
        {data.audio.map((values,i)=><div key={i}>{t(i ? 'audioHistory' : 'audioCurrent')} · {values.join(' / ')}</div>)}
      </details>}
      {data?.image && <div>{t('imageGenerationRow')} · {t('task_' + data.image.phase)} · {t('referenceOrder')} × {data.image.references}</div>}
      {(data?.recovery || savedImage?.id === sessionId) && <div className="codexInlineStats">
        <button type="button" disabled={saving} onClick={recover}>{t('recoverImage')}</button>
        {data?.recovery && <time>{time(data.recovery.expires)}</time>}
        {saveError && <span role="alert">{t('failed')}</span>}
      </div>}
      {data?.speeds && <div>{t('speedPath')}<br/>{data.speeds.map(speedName).join(' → ')}
        {data.speeds[1] !== data.speeds[2] && <small> · {t('speedLimited')} {speedName(data.speeds[1])}</small>}</div>}
      {data?.ultra && <div>Ultra · {t('defaultReasoningEffort_' + (data.ultra.effort === 'none' ? 'off' : data.ultra.effort))} · {t('delegationTools')} × {data.ultra.count}</div>}
      {!!data?.started && <details open><summary>{t('subagentBackendTitle')} · {data.started}</summary>
        {data.children.slice().reverse().map(child => <div className="codexInlineStats" key={child.number}>
          <span>#{child.number} · {label(child.status)}</span><span>{secs(child.ms ?? Date.now()-child.time)}</span>
        </div>)}</details>}
      {budget && <details><summary>{t('compactionTitle')} · SSE</summary>
        <div>{t(budget.saved ? 'compactionSaved' : 'compactionWaiting')}</div>
        <div>{t('contextEffective')} · {budget.window.toLocaleString()}</div>
        <div>{t('outputReserve')} · {budget.reserved.toLocaleString()}</div>
        <div>{t('contextThreshold')} · {budget.threshold.toLocaleString()}</div>
        <div>{t('replayMessages')} · {budget.original} → {budget.kept}{budget.reused && ' · ✓'}</div>
      </details>}
      {data?.history?.slice().reverse().map((row,i) => <div className="codexInlineStats" key={i}>
        <time>{time(row.time)}</time><span>{label(row.event)}{row.ms != null && ' · ' + secs(row.ms)}</span>
        {row.cause && <span>{t(row.cause)}</span>}
        {row.last && <span>{t('lastData')} · {time(row.last)}</span>}
        {row.failure && <span>WebSocket{row.event === 'done' && ' → SSE'} · {row.failure} · {t(row.after ? 'afterEvent' : 'beforeEvent')}</span>}
        {row.reason && <span>{t('transport_' + row.reason)}</span>}
      </div>)}
    </section>}
  </>
}
