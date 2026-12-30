import { activitySummary } from './activity-summary.js'
import { useEffect, useState } from 'react'
import { useDateTime } from './client-date-time.js'
import { SettingsLabel } from './client-hint.jsx'
import { Button } from './client-primitives.jsx'
import { SUPPORT_ISSUE_URL } from './client-shared.js'
import { recoveryCall, clientDiagnostic } from './client-recovery.js'
import { compactDiagnostic } from './diagnostic-compact.js'
import { summarizeDiagnosticsHealth } from './diagnostic-health.js'

function formatHealthStatus(t, item) {
  const key = `diagnosticsHealth_${item.id}_${item.code}`
  const label = t(key)
  return item.count !== undefined ? label.replace('{count}', String(item.count)) : label
}

export function DiagnosticsCard({ rpc, t, diagnostics }) {
  const { format } = useDateTime()
  const [report, setReport] = useState()
  const [download, setDownload] = useState()
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const load = () => {
    setBusy(true); setReport(undefined); setDownload(undefined); setCopied(false); setCopyError(false)
    void Promise.allSettled([recoveryCall(rpc, 'diagnostics'), Promise.resolve().then(() => diagnostics?.collect())]).then(([server, client]) => {
      const combined = { ...(server.status === 'fulfilled' ? server.value : clientDiagnostic(server.reason)),
        client: client.status === 'fulfilled' && client.value ? client.value : { status: 'unknown' } }
      const summary = compactDiagnostic(combined)
      const local = activitySummary()
      if (Object.keys(local).length) summary.clientActivity = local
      setReport(summary)
    }).finally(() => setBusy(false))
  }
  const text = report === undefined ? undefined : JSON.stringify(report, null, 2)
  const health = report === undefined ? [] : summarizeDiagnosticsHealth(report)
  useEffect(() => {
    if (text === undefined) return
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    setDownload(url)
    return () => URL.revokeObjectURL(url)
  }, [text])
  const copy = () => {
    setCopyError(false)
    void Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => setCopied(true)).catch(() => setCopyError(true))
  }
  return <div className="codexSubscriptionCard codexSubscriptionDiagnostics">
    <div className="codexSubscriptionPreference">
      <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('diagnosticsHint')}>{t('diagnostics')}</SettingsLabel></div>
      <div className="codexSubscriptionActions">
        <Button variant="outline" disabled={busy} onClick={load}>{busy ? t('diagnosticsLoading') : t('diagnosticsLoad')}</Button>
        {text !== undefined && <Button variant="outline" onClick={copy}>{copied ? t('diagnosticsCopied') : t('diagnosticsCopy')}</Button>}
        {download && <a className="dcsButton" data-variant="outline" href={download} download="codex-subscription-diagnostics.json">{t('diagnosticsDownload')}</a>}
        <a className="codexSubscriptionLink" href={SUPPORT_ISSUE_URL} target="_blank" rel="noreferrer">{t('feedbackOpen')}</a>
      </div>
    </div>
    {health.length > 0 ? <ul className="codexSubscriptionHealthList" aria-label={t('diagnosticsHealthTitle')}>
      {health.map(item => <li key={item.id} className="codexSubscriptionHealthItem" data-status={item.status}>
        <span className="codexSubscriptionHealthLabel">{t(`diagnosticsHealth_${item.id}`)}</span>
        <span className="codexSubscriptionHealthValue">{formatHealthStatus(t, item)}</span>
      </li>)}
    </ul> : null}
    {report && <div className="codexInlineStats">
      {report.activity?.audioAttached || report.activity?.audioCount || report.activity?.audioSize || report.activity?.audioFormat
        ? <span>{t('audioDelivery')} · {report.activity.audioAttached ?? 0} / {report.activity.audioCount ?? 0} / {report.activity.audioSize ?? 0} / {report.activity.audioFormat ?? 0}</span> : null}
      {report.activity?.imageGenerated > 0 && <span>{t('imageGenerationRow')} × {report.activity.imageGenerated} · {t('referenceOrder')} × {report.activity.imageReferences ?? 0}</span>}
      {report.clientActivity?.predictions > 0 && <span>{t('composerPredictions')} · {report.clientActivity.predictionAccepted ?? 0}/{report.clientActivity.predictions}</span>}
      {report.activity?.fetchSuccess > 0 && <span>{t('fetchTitle')} · {report.activity.fetchSuccess} · ↩ {report.activity.fetchFallback ?? 0} · Σ {report.activity.fetchDurationMs ?? 0} ms</span>}
      {report.activity?.ultra > 0 && <span>Ultra · {report.activity.ultra - (report.activity.ultraWithoutTools ?? 0)}/{report.activity.ultra} · {t('subagentBackendTitle')}</span>}
      {(report.activity?.searchCodex || report.activity?.searchHost) ? <span>{t('searchTitle')} · Codex × {report.activity.searchCodex ?? 0} · DSH × {report.activity.searchHost ?? 0} · {t('sourceTotal')} × {report.activity.searchSources ?? 0}</span> : null}
      {report.interrupted && <span>{t('streamIdleTimeoutTitle')} · {t('interrupted_' + report.interrupted.phase)} {report.interrupted.idleMs !== undefined && ' · ' + report.interrupted.idleMs + ' ms'}</span>}
      {report.firstEventMs && <span>{t('connectionTitle')} · p50 {report.firstEventMs.p50} ms · p95 {report.firstEventMs.p95} ms</span>}
      {report.websocket?.requests > 0 && <span>WebSocket · {report.websocket.connectionsReused ?? 0}/{report.websocket.requests} · SSE ↩ {report.websocket.sseFallbacks ?? 0}</span>}
      {report.pluginCompaction?.requests > 0 && <span>{t('compactionTitle')} · {report.pluginCompaction.checkpointsSaved ?? 0}/{report.pluginCompaction.requests}</span>}
      {report.reviewRouting && <span>{t('reviewLast')} · {report.reviewRouting.original} → {report.reviewRouting.target} · {t('reviewModel_' + report.reviewRouting.mode)}</span>}
      {report.review?.requests > 0 && <span>{t('reviewModelTitle')} · {report.review.routed ?? 0}/{report.review.requests}</span>}
    </div>}
    {report?.timeline?.length > 0 && <details className="codexAdvancedFold codexAdvancedInline">
      <summary>{t('activityTimeline')}</summary>
      {report.timeline.slice().reverse().map(({event,time,source,ms,total},index) => <div className="codexInlineStats" key={index}>
        <time>{format(time, 'time')}</time>
        <span>{t('event_' + event)} {source ? ' · ' + source : ''}{total != null && ' × ' + total}</span>
        <span>{ms !== undefined ? ms.toLocaleString() + ' ms' : ''}</span>
      </div>)}
    </details>}
    {text === undefined ? null : <details className="codexAdvancedFold codexAdvancedInline">
      <summary>{t('diagnosticsPreview')}</summary>
      <pre className="codexSubscriptionLog" tabIndex={0}>{text}</pre>
    </details>}
    {report?.serverDiagnostics === 'unavailable' ? <p className="codexSubscriptionError" role="alert">{t('diagnosticsFailed')}</p> : null}
    {copyError ? <p className="codexSubscriptionError" role="alert">{t('diagnosticsCopyFailed')}</p> : null}
  </div>
}
