import { useCallback, useEffect, useRef, useState } from 'react'
import { recoveryCall } from './client-recovery.js'
import { accessFailureText, fill, windowLabel } from './client-shared.js'
import { historyPeriodKey, reportedHistoryPeriods, selectHistoryPeriod } from './history-pending.js'
import { uiLocale } from './client-usage-overview.jsx'

const DIMENSIONS = ['model', 'surface', 'thread_source', 'turn_trigger']
const LABELS = new Map([
  ['desktop_app', 'historyDesktopApp'], ['cli', 'historyCli'], ['ide_extension', 'historyIde'], ['web', 'historyWeb'], ['mobile', 'historyMobile'],
  ['user', 'historyUser'], ['subagent', 'historySubagent'], ['memory_consolidation', 'historyMemory'],
  ['review', 'historyReview'], ['code_review', 'historyReview'], ['github_code_review', 'historyReview'],
  ['guardian_review', 'historyReview'], ['automated_review', 'historyReview'], ['guardian_classifier', 'historyReview'],
  ['composer', 'historyComposer'], ['composer_queue', 'historyComposer'], ['composer_queue_run_now', 'historyComposer'],
  ['automation', 'historyAutomation'], ['automation_cron_scheduled', 'historyAutomation'], ['automation_cron_run_now', 'historyAutomation'],
  ['automation_heartbeat_scheduled', 'historyAutomation'], ['automation_heartbeat_run_now', 'historyAutomation'],
])
const BRAND_LABELS = new Map([
  ['vscode', 'VS Code'], ['jetbrains', 'JetBrains'], ['github', 'GitHub'], ['sdk', 'SDK'], ['slack', 'Slack'], ['linear', 'Linear'],
  ['exec', 'Exec'], ['work_web', 'Work web'], ['work_desktop', 'Work desktop'], ['work_mobile', 'Work mobile'],
  ['image_generation', 'Image generation'], ['thread_title', 'Thread titles'], ['system', 'System'], ['agent_identity', 'Workspace agents'],
  ['goal', 'Goals'], ['app_tool_create_thread', 'App new thread'], ['app_tool_send_message', 'App message'],
])
const day = value => new Date(value).toLocaleDateString(uiLocale(), { month: 'numeric', day: 'numeric' })
const shortPeriodLabel = item => item.windowMinutes !== undefined && item.windowMinutes < 1440
  ? `${new Date(item.startsAt).toLocaleString(uiLocale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}–${new Date(item.endsAt).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })}`
  : `${day(item.startsAt)}–${day(item.endsAt)}`
const amount = value => value > 0 && value < 0.1 ? `<${(0.1).toLocaleString(uiLocale())}` : (value >= 10 ? Math.round(value) : Math.round(value * 10) / 10).toLocaleString(uiLocale())
const labelOf = (dimension, key, t) => (dimension === 'model' ? key : LABELS.has(key) ? t(LABELS.get(key)) : BRAND_LABELS.get(key) ?? key.replaceAll('_', ' '))

function Rows({ dimension, rows, total, t }) {
  const top = Math.max(total ?? 0, ...rows.map(row => row.percent))
  return <div className="codexSubscriptionHistoryGroup">
    <h4>{t(`historyBy_${dimension}`)}</h4>
    {rows.toSorted((a, b) => b.percent - a.percent).map(row => <div className="codexSubscriptionHistoryRow" key={row.key}>
      <span className="codexSubscriptionHistoryKey">{labelOf(dimension, row.key, t)}</span>
      <progress max={top} value={row.percent} aria-label={`${labelOf(dimension, row.key, t)} ${amount(row.percent)}%`} />
      <strong>{amount(row.percent)}%</strong>
    </div>)}
  </div>
}

// What the allowance was spent on, from the same report the official Codex /usage dashboard shows.
export function UsageHistory({ rpc, t, signedIn, resetKey, refreshKey, forceRefreshKey }) {
  const [state, setState] = useState({ status: 'idle' })
  const [selected, setSelected] = useState()
  const [bucket, setBucket] = useState('weekly')
  const request = useRef(0)
  const lastForceRefresh = useRef(forceRefreshKey)
  useEffect(() => { setSelected(undefined); setBucket('weekly') }, [signedIn, resetKey])
  const load = useCallback(force => {
    if (!signedIn) return
    const id = ++request.current
    setState(previous => ({ status: 'loading', resetKey, value: previous.resetKey === resetKey ? previous.value : undefined }))
    void recoveryCall(rpc, 'usage/history', { force }, 20_000)
      .then(value => { if (request.current === id) setState({ status: 'ready', resetKey, value }) })
      .catch(error => { if (request.current === id) setState(previous => ({ status: 'error', resetKey, value: previous.resetKey === resetKey ? previous.value : undefined, message: error.message })) })
  }, [signedIn, rpc, resetKey])
  useEffect(() => {
    const force = lastForceRefresh.current !== forceRefreshKey
    lastForceRefresh.current = forceRefreshKey
    load(force)
    return () => { request.current += 1 }
  }, [signedIn, resetKey, refreshKey, forceRefreshKey, load])
  if (!signedIn) return null
  const value = state.resetKey === resetKey ? state.value : undefined
  const allPeriods = value?.available === false ? [] : reportedHistoryPeriods(value?.periods)
  const weeklyPeriods = allPeriods.filter(item => item.windowMinutes === undefined || item.windowMinutes >= 1440)
  const shortPeriods = allPeriods.filter(item => item.windowMinutes !== undefined && item.windowMinutes < 1440)
  const hasBothBuckets = weeklyPeriods.length > 0 && shortPeriods.length > 0
  const periods = hasBothBuckets ? (bucket === 'short' ? shortPeriods : weeklyPeriods) : allPeriods
  const period = selectHistoryPeriod(periods, selected)
  if (period === undefined) return null
  const present = DIMENSIONS.filter(dimension => period?.breakdowns?.[dimension]?.length > 0)
  return <details className="codexSubscriptionHistory">
    <summary>{t('historyTitle')}</summary>
    <button className="codexSubscriptionHistoryRefresh" type="button" disabled={state.status === 'loading'} onClick={() => load(true)}>{t('historyRefresh')}</button>
    <div aria-live="polite">
      {state.status === 'loading' ? <p className="codexSubscriptionEmpty" role="status">{t('historyLoading')}</p> : null}
      {state.status === 'error' ? <p className="codexSubscriptionError" role="alert">{accessFailureText(state.message, t)}</p> : null}
    </div>
      {hasBothBuckets ? <div className="codexSubscriptionHistoryPeriods" role="group">
        <button type="button" aria-pressed={bucket !== 'short'} onClick={() => { setBucket('weekly'); setSelected(undefined) }}>{windowLabel(604_800, t)}</button>
        <button type="button" aria-pressed={bucket === 'short'} onClick={() => { setBucket('short'); setSelected(undefined) }}>{windowLabel((shortPeriods[0]?.windowMinutes ?? 300) * 60, t)}</button>
      </div> : null}
      <div className="codexSubscriptionHistoryPeriods" role="group" aria-label={t('historyPeriods')}>
        {periods.map(item => <button type="button" key={historyPeriodKey(item)} aria-pressed={item === period} onClick={() => setSelected(historyPeriodKey(item))}>{shortPeriodLabel(item)}</button>)}
      </div>
      {period.usedPercent !== undefined
        ? <p className="codexSubscriptionHistorySummary">{fill(t('historyUsed'), { value: amount(period.usedPercent) })}{period.complete ? '' : ` ${t('historyPartial')}`}</p>
        : <p className="codexSubscriptionEmpty" role="status">{t('historyTotalUnavailable')}</p>}
      {present.length === 0 ? <p className="codexSubscriptionEmpty" role="status">{t('historyNoBreakdown')}</p> : null}
      {present.map(dimension => <Rows key={dimension} dimension={dimension} rows={period.breakdowns[dimension]} total={period.usedPercent} t={t} />)}
      {value.asOf ? <p className="codexSubscriptionCreditNote">{fill(t('historyAsOf'), { date: new Date(value.asOf).toLocaleDateString(uiLocale(), { month: 'numeric', day: 'numeric' }) })}</p> : null}
      {value.approximate ? <p className="codexSubscriptionCreditNote">{t('historyApproximate')}</p> : null}
  </details>
}
