import { useEffect, useState } from 'react'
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
      setReport(compactDiagnostic(combined))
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
    {text === undefined ? null : <details className="codexAdvancedFold codexAdvancedInline">
      <summary>{t('diagnosticsPreview')}</summary>
      <pre className="codexSubscriptionLog" tabIndex={0}>{text}</pre>
    </details>}
    {report?.serverDiagnostics === 'unavailable' ? <p className="codexSubscriptionError" role="alert">{t('diagnosticsFailed')}</p> : null}
    {copyError ? <p className="codexSubscriptionError" role="alert">{t('diagnosticsCopyFailed')}</p> : null}
  </div>
}
