import { domainAllowed } from './capability-settings.js'
import { SettingsLabel } from './client-hint.jsx'
import { useId, useEffect, useState, useSyncExternalStore } from 'react'
import { Input } from './client-primitives.jsx'
import { SEARCH_MODES, QUOTA_ALERT_MODES, QUOTA_THRESHOLD_FIELDS, validQuotaThreshold, normalizeSearchDomains } from './capability-settings.js'

export function CapabilityPreferences({ preference, t, section, disabled = false, showSearchOptions }) {
  const radioId = useId()
  const snapshot = useSyncExternalStore(preference.subscribe, preference.getSnapshot)
  const [example, setExample] = useState('')
  const [domains, setDomains] = useState('')
  const [invalid, setInvalid] = useState(false)
  const saved = snapshot.searchDomains.join(', ')
  useEffect(() => { setDomains(saved); setInvalid(false) }, [saved])
  const choices = (field, values) => <div className="codexSubscriptionQuotaModes" role="radiogroup" aria-label={t(field)}>{values.map(value => <label key={value} className="codexSubscriptionQuotaMode"><input type="radio" name={`${radioId}-codex-${field}`} checked={snapshot[field] === value} disabled={!snapshot.writable || disabled} onChange={() => { void preference.set({ [field]: value }) }} /><span>{t(`${field}_${value}`)}</span></label>)}</div>
  if (section === 'quota') return <><div className="codexSubscriptionPreference"><div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('quotaAlertsHint')}>{t('quotaAlerts')}</SettingsLabel></div>{choices('quotaAlerts', QUOTA_ALERT_MODES)}</div>{snapshot.quotaAlerts === 'custom' ? <div className="codexQuotaThresholds">{QUOTA_THRESHOLD_FIELDS.map(field => <QuotaThreshold key={field} field={field} snapshot={snapshot} preference={preference} t={t} />)}</div> : null}</>
  const rawRules = domains.split(/[,，\s]+/u).filter(Boolean)
  let preview
  try { preview = normalizeSearchDomains(rawRules) } catch { /* invalid form */ }
  const save = () => {
    try {
      const next = normalizeSearchDomains(domains.trim() === '' ? [] : domains.split(/[,，\s]+/u).filter(Boolean))
      setInvalid(false)
      if (JSON.stringify(next) !== JSON.stringify(snapshot.searchDomains)) void preference.set({ searchDomains: next })
    } catch { setInvalid(true) }
  }
  if (!(showSearchOptions ?? snapshot.searchProvider !== 'dsh')) return null
  return <details className="codexSubscriptionSearchOptions">
    <summary>{t('searchOptions')}<span>{t(`searchMode_${snapshot.searchMode}`)}{snapshot.searchDomains.length > 0 ? ` · ${snapshot.searchDomains.length} ${t('searchDomainCount')}` : ''}</span></summary>
    <div className="codexSubscriptionPreference"><SettingsLabel description={t('searchModeHint')}>{t('searchMode')}</SettingsLabel>{choices('searchMode', SEARCH_MODES)}</div>
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('searchDomainsHint')}>{t('searchDomains')}</SettingsLabel><Input aria-label={t('searchDomains')} aria-invalid={invalid} value={domains} disabled={!snapshot.writable} placeholder="example.com, example.org" onChange={event => setDomains(event.currentTarget.value)} onBlur={save} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></div>
    {preview && preview.length < rawRules.length && <small role="status">{t("duplicateRules")} · {rawRules.length - preview.length}</small>}
    {preview?.length > 0 && <div className="codexPickerFilter">
      <input type="search" placeholder="https://example.org/" aria-label={t('searchDomains') + ' · URL'} value={example}
        onChange={event => setExample(event.target.value)} />
      {example && <output>{domainAllowed(example.trim(), preview) ? '✓' : '✕'} · {preview.join(', ')}</output>}
    </div>}
    {invalid ? <p role="alert" className="codexSubscriptionError">{t('searchDomainsInvalid')}</p> : null}
  </details>
}

function QuotaThreshold({ field, snapshot, preference, t }) {
  const [draft, setDraft] = useState(String(snapshot[field]))
  const [error, setError] = useState(false)
  useEffect(() => { setDraft(String(snapshot[field])); setError(false) }, [snapshot[field]])
  const save = () => { const value = Number(draft); if (!draft.trim() || !validQuotaThreshold(value)) { setError(true); return }; setError(false); if (value !== snapshot[field]) void preference.set({ [field]: value }) }
  return <label>{t(field)} <Input type="number" min={1} max={100} step={1} aria-label={t(field)} aria-invalid={error} value={draft} disabled={!snapshot.writable || snapshot.saving} onChange={event => setDraft(event.target.value)} onBlur={save} onKeyDown={event => { if (event.key === 'Enter') save() }} /> %{error ? <span role="alert">{t('quotaThresholdInvalid')}</span> : null}</label>
}
