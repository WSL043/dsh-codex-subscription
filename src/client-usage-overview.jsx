import { useEffect, useRef, useState } from 'react'
import { useDateTime } from './client-date-time.js'
import { recoveryCall } from './client-recovery.js'
import { accessFailureText, fill, uiLocale } from './client-shared.js'
import { heatmapCells, firstWeekday, formatDuration } from './usage-heatmap.js'

// Numbers and the first weekday follow the language DSH shows, not the browser's.
export { uiLocale }
const WEEKS = 26
const compact = value => new Intl.NumberFormat(uiLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value)

// The last half year of daily token use as a calendar grid, one cell per day, darker means busier.
export function UsageHeatmap({ days, t }) {
  const { format } = useDateTime()
  const [weeks, setWeeks] = useState(WEEKS)
  const [day, setDay] = useState()
  const cells = heatmapCells(days, { weeks, firstDay: firstWeekday(uiLocale()) })
  const busy = cells.map(cell => cell.tokens).filter(tokens => tokens > 0).sort((a, b) => a - b)
  const level = tokens => (tokens === 0 ? 0 : 1 + [0.25, 0.5, 0.75].filter(point => tokens > busy[Math.floor((busy.length - 1) * point)]).length)
  const known = new Set(days.map(d => d.date))
  const position = Math.max(0, day ? cells.findIndex(c => c.date === day) : cells.length - 1)
  const selected = cells[position]
  const describe = cell => format(cell.date, 'date') + ' · ' + (!known.has(cell.date) ? '—' : cell.tokens === 0 ? t('overviewNoUse') : fill(t('overviewTokens'), {value:cell.tokens.toLocaleString(uiLocale())}))
  return <>
    <div className="codexInlineStats">
      <select aria-label={t('overviewHeatmap')} value={weeks} onChange={e => setWeeks(Number(e.target.value))}>
        {[4,13,26,52].map(n => <option key={n} value={n}>{n} {t('weeksUnit')}</option>)}
      </select>
      <output>{selected && describe(selected)}</output>
    </div>
    <svg className="codexSubscriptionHeatmap" viewBox={`0 0 ${weeks * 14} ${7 * 14}`} role="img" aria-label={t('overviewHeatmap')}>
    {cells.map(cell => <rect key={cell.date} x={cell.column * 14} y={cell.row * 14} width="11" height="11" rx="2" data-level={level(cell.tokens)}
      opacity={known.has(cell.date) ? 1 : 0.4} stroke={selected === cell ? 'currentColor' : 'none'}
      onMouseEnter={() => setDay(cell.date)} onClick={() => setDay(cell.date)}>
      <title>{describe(cell)}</title>
    </rect>)}
  </svg>
    <input type="range" style={{width:'100%'}} aria-label={t('overviewHeatmap')} aria-valuetext={selected && describe(selected)}
      min={0} max={Math.max(0,cells.length-1)} value={position} onChange={e => setDay(cells[e.target.value]?.date)} />
  </>
}

// Lifetime statistics from the official profile report: totals, streaks and the daily heatmap.
export function UsageOverview({ rpc, t, signedIn, resetKey }) {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState({ status: 'idle' })
  const request = useRef(0)
  useEffect(() => { request.current += 1; setState({ status: 'idle' }) }, [signedIn, resetKey])
  useEffect(() => {
    if (!open || !signedIn || state.status !== 'idle') return
    const id = ++request.current
    setState({ status: 'loading' })
    void recoveryCall(rpc, 'usage/profile', {})
      .then(value => { if (request.current === id) setState({ status: 'ready', value }) })
      .catch(error => { if (request.current === id) setState({ status: 'error', message: error.message }) })
  }, [open, signedIn, state.status, rpc])
  if (!signedIn) return null
  const value = state.value
  const stats = value === undefined || value.available === false ? [] : [
    [t('overviewLifetime'), value.lifetimeTokens === undefined ? undefined : compact(value.lifetimeTokens)],
    [t('overviewPeak'), value.peakDailyTokens === undefined ? undefined : compact(value.peakDailyTokens)],
    [t('overviewStreak'), value.currentStreakDays === undefined ? undefined : fill(t('overviewDays'), { value: value.currentStreakDays })],
    [t('overviewLongestStreak'), value.longestStreakDays === undefined ? undefined : fill(t('overviewDays'), { value: value.longestStreakDays })],
    [t('overviewThreads'), value.totalThreads === undefined ? undefined : value.totalThreads.toLocaleString(uiLocale())],
    [t('overviewEffort'), value.mostUsedReasoningEffort === undefined ? undefined : `${value.mostUsedReasoningEffort}${value.mostUsedReasoningEffortPercent === undefined ? '' : ` · ${value.mostUsedReasoningEffortPercent}%`}`],
    [t('overviewFast'), value.fastModePercent === undefined ? undefined : `${value.fastModePercent}%`],
    [t('overviewLongestTurn'), value.longestRunningTurnSeconds === undefined ? undefined : formatDuration(value.longestRunningTurnSeconds, t, uiLocale())],
  ].filter(([, text]) => text !== undefined)
  return <details className="codexSubscriptionHistory" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t('overviewTitle')}</summary>
    <div aria-live="polite">
      {state.status === 'loading' ? <p className="codexSubscriptionEmpty" role="status">{t('overviewLoading')}</p> : null}
      {state.status === 'error' ? <p className="codexSubscriptionError" role="alert">{accessFailureText(state.message, t)} <button type="button" onClick={() => setState({status:'idle'})}>{t('preferenceRetry')}</button></p> : null}
      {state.status === 'ready' && stats.length === 0 ? <p className="codexSubscriptionEmpty" role="status">{t('overviewUnavailable')}</p> : null}
    </div>
    {stats.length === 0 ? null : <>
      <dl className="codexSubscriptionOverviewStats">{stats.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
      {value.days.length === 0 ? null : <UsageHeatmap days={value.days} t={t} />}
    </>}
  </details>
}
