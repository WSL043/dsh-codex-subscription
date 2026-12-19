import { useCallback, useEffect, useRef, useState } from 'react'
import { IconChevronDownOutline14, Menu } from './client-primitives.jsx'
import { recoveryCall } from './client-recovery.js'
import { accessFailureText, fill, windowLabel } from './client-shared.js'
import { historyPeriodKey, reportedHistoryPeriods, selectHistoryPeriod } from './history-pending.js'
import { uiLocale } from './client-usage-overview.jsx'

const DIMENSIONS = ['model', 'surface', 'thread_source', 'turn_trigger']
const COMPACT_PILL_MAX = 4
const LABELS = new Map([
  ['desktop_app', 'historyDesktopApp'], ['work_desktop', 'historyDesktopApp'],
  ['cli', 'historyCli'], ['exec', 'historyCli'],
  ['ide_extension', 'historyIde'],
  ['web', 'historyWeb'], ['work_web', 'historyWeb'],
  ['mobile', 'historyMobile'], ['work_mobile', 'historyMobile'],
  ['user', 'historyUser'], ['subagent', 'historySubagent'], ['memory_consolidation', 'historyMemory'],
  ['review', 'historyReview'], ['code_review', 'historyReview'], ['github_code_review', 'historyReview'],
  ['guardian_review', 'historyReview'], ['automated_review', 'historyReview'], ['guardian_classifier', 'historyReview'],
  ['composer', 'historyComposer'], ['composer_queue', 'historyComposer'], ['composer_queue_run_now', 'historyComposer'],
  ['automation', 'historyAutomation'], ['automation_cron_scheduled', 'historyAutomation'], ['automation_cron_run_now', 'historyAutomation'],
  ['automation_heartbeat_scheduled', 'historyAutomation'], ['automation_heartbeat_run_now', 'historyAutomation'],
  ['image_generation', 'historyImages'],
  ['thread_title', 'historyThreadTitle'],
  ['system', 'historySystem'],
  ['agent_identity', 'historyWorkspaceAgents'],
  ['goal', 'historyGoals'],
  ['app_tool_create_thread', 'historyAppTools'], ['app_tool_send_message', 'historyAppTools'],
  ['unknown', 'historyOther'], ['other', 'historyOther'],
])
const BRAND_LABELS = new Map([
  ['vscode', 'VS Code'], ['jetbrains', 'JetBrains'], ['github', 'GitHub'],
  ['sdk', 'SDK'], ['slack', 'Slack'], ['linear', 'Linear'],
])
const day = value => new Date(value).toLocaleDateString(uiLocale(), { month: 'numeric', day: 'numeric' })
const time = value => new Date(value).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })
const shortPeriodLabel = item => {
  const startDay = day(item.startsAt), endDay = day(item.endsAt)
  if (item.windowMinutes !== undefined && item.windowMinutes < 1440) {
    return startDay === endDay
      ? `${startDay} ${time(item.startsAt)}–${time(item.endsAt)}`
      : `${startDay} ${time(item.startsAt)}–${endDay} ${time(item.endsAt)}`
  }
  return `${startDay}–${endDay}`
}
const amount = value => value > 0 && value < 0.1 ? `<${(0.1).toLocaleString(uiLocale())}` : (value >= 10 ? Math.round(value) : Math.round(value * 10) / 10).toLocaleString(uiLocale())
const labelOf = (dimension, key, t) => (dimension === 'model' ? key : LABELS.has(key) ? t(LABELS.get(key)) : BRAND_LABELS.get(key) ?? key.replaceAll('_', ' '))

function Rows({ dimension, rows, total, t }) {
  const top = Math.max(total ?? 0, ...rows.map(row => row.percent))
  return <div className="codexSubscriptionHistoryGroup">
    <h4>{t(`historyBy_${dimension}`)}</h4>
    {rows.toSorted((a, b) => b.percent - a.percent).map(row => <div className="codexSubscriptionHistoryRow" key={row.folded ? 'folded:' + row.key : 'item:' + row.key}>
      <span className="codexSubscriptionHistoryKey">{row.folded ? t('historyOther') + ' (' + row.folded + ')' : labelOf(dimension, row.key, t)}</span>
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
  const [menuOpen, setMenuOpen] = useState(false)
  const request = useRef(0)
  const lastForceRefresh = useRef(forceRefreshKey)
  useEffect(() => { setSelected(undefined); setBucket('weekly'); setMenuOpen(false) }, [signedIn, resetKey])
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
  const windows = [...new Set(allPeriods.map(item => item.windowMinutes ?? 10080))].sort((a,b) => b-a)
  const activeWindow = windows.includes(bucket) ? bucket : windows.includes(10080) ? 10080 : windows[0]
  const periods = allPeriods.filter(item => (item.windowMinutes ?? 10080) === activeWindow)
  const period = selectHistoryPeriod(periods, selected)
  if (period === undefined) {
    if (!signedIn || value?.available === false || state.status === 'idle') return null
    return <div className="codexSubscriptionHistory">
      <strong>{t('historyTitle')}</strong>
      <p role={state.status === 'error' ? 'alert' : 'status'}>{state.status === 'error' ? accessFailureText(state.message, t)
        : t(state.status === 'loading' ? 'historyLoading' : 'emptyResults')}</p>
      <button type="button" disabled={state.status === 'loading'} onClick={() => load(true)}>{t('historyRefresh')}</button>
    </div>
  }
  const currentIndex = Math.max(0, periods.indexOf(period))
  const selectedKey = historyPeriodKey(period)
  const present = DIMENSIONS.filter(dimension => period?.breakdowns?.[dimension]?.length > 0)
  const periodMenuItems = periods.map(item => ({
    id: historyPeriodKey(item),
    label: item.usedPercent === undefined ? shortPeriodLabel(item) : `${shortPeriodLabel(item)}  ·  ${amount(item.usedPercent)}%`,
  }))
  return <details className="codexSubscriptionHistory" onToggle={event => { if (!event.currentTarget.open) setMenuOpen(false) }}>
    <summary>{t('historyTitle')}</summary>
    <div className="codexSubscriptionHistoryToolbar">
      {windows.length > 1 ? <div className="codexSubscriptionQuotaModes codexSubscriptionHistoryBuckets" role="group">
        {windows.map(minutes => <button key={minutes} type="button" className="codexSubscriptionQuotaMode"
          data-active={activeWindow === minutes || undefined} aria-pressed={activeWindow === minutes}
          onClick={() => { setBucket(minutes); setSelected(undefined); setMenuOpen(false) }}>{windowLabel(minutes * 60, t)}</button>)}
      </div> : null}
      <button className="codexSubscriptionHistoryRefresh" type="button" disabled={state.status === 'loading'} onClick={() => load(true)}>{t('historyRefresh')}</button>
    </div>
    <div aria-live="polite">
      {state.status === 'loading' ? <p className="codexSubscriptionEmpty" role="status">{t('historyLoading')}</p> : null}
      {state.status === 'error' ? <p className="codexSubscriptionError" role="alert">{accessFailureText(state.message, t)}</p> : null}
    </div>
    {periods.length <= COMPACT_PILL_MAX ? <div className="codexSubscriptionHistoryPeriods" role="group" aria-label={t('historyPeriods')}>
      {periods.map(item => <button type="button" key={historyPeriodKey(item)} aria-pressed={item === period} onClick={() => setSelected(historyPeriodKey(item))}>{shortPeriodLabel(item)}</button>)}
    </div> : <div className="codexSubscriptionHistoryPicker" role="group" aria-label={t('historyPeriods')}>
      <Menu open={menuOpen} items={periodMenuItems} selectedId={selectedKey} align="start" side="bottom"
        onClose={() => setMenuOpen(false)}
        onSelect={key => { setMenuOpen(false); setSelected(key) }}
        anchor={<button className="codexSubscriptionContextTrigger codexSubscriptionHistoryTrigger" type="button"
          aria-label={t('historyPeriods')} aria-haspopup="menu" aria-expanded={menuOpen}
          onClick={() => setMenuOpen(current => !current)}>
          <span>{shortPeriodLabel(period)}</span>
          {period.usedPercent !== undefined ? <span className="codexSubscriptionHistoryTriggerMeta">{amount(period.usedPercent)}%</span> : null}
          <IconChevronDownOutline14 />
        </button>} />
      <div className="codexSubscriptionHistoryPager">
        <button type="button" className="codexSubscriptionHistoryStep" aria-label={t('historyNewerPeriod')} disabled={currentIndex <= 0}
          onClick={() => setSelected(historyPeriodKey(periods[currentIndex - 1]))}>‹</button>
        <span className="codexSubscriptionHistoryCount">{currentIndex + 1} / {periods.length}</span>
        <button type="button" className="codexSubscriptionHistoryStep" aria-label={t('historyOlderPeriod')} disabled={currentIndex >= periods.length - 1}
          onClick={() => setSelected(historyPeriodKey(periods[currentIndex + 1]))}>›</button>
      </div>
    </div>}
    {period.usedPercent !== undefined
      ? <p className="codexSubscriptionHistorySummary">{fill(t('historyUsed'), { value: amount(period.usedPercent) })}{period.complete ? '' : ` ${t('historyPartial')}`}</p>
      : <p className="codexSubscriptionEmpty" role="status">{t('historyTotalUnavailable')}</p>}
    {present.length === 0 ? <p className="codexSubscriptionEmpty" role="status">{t('historyNoBreakdown')}</p> : null}
    {present.map(dimension => <Rows key={dimension} dimension={dimension} rows={period.breakdowns[dimension]} total={period.usedPercent} t={t} />)}
    {value.asOf ? <p className="codexSubscriptionCreditNote">{fill(t('historyAsOf'), { date: new Date(value.asOf).toLocaleDateString(uiLocale(), { month: 'numeric', day: 'numeric' }) })}</p> : null}
    {value.approximate ? <p className="codexSubscriptionCreditNote">{t('historyApproximate')}</p> : null}
  </details>
}
