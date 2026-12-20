import { useEffect, useId, useRef, useState } from 'react'
import { Button, Input, Switch } from './client-primitives.jsx'
import { CHANNEL, maskEmail, unwrap } from './client-shared.js'

const MAX_FALLBACKS = 16

function normalizeProxyInput(value) {
  const raw = String(value ?? '').trim()
  if (raw === '') return ''
  const candidate = raw.includes('://') ? raw : `http://${raw}`
  try {
    const url = new URL(candidate)
    if (!['http:', 'https:'].includes(url.protocol) || url.hostname === '') return null
    return url.toString()
  } catch {
    return null
  }
}

function splitFallbacks(value) {
  return String(value ?? '').split(/[\n,\uff0c]+/u).map(item => item.trim()).filter(Boolean)
}

function draftFromFields(primary, fallbacks) {
  return { primary: String(primary ?? ''), fallbacks: String(fallbacks ?? '') }
}

function draftFromAccount(account) {
  return draftFromFields(account?.primary ?? '', (account?.fallbacks ?? []).join('\n'))
}

function normalizedDraft(draft) {
  return {
    primary: normalizeProxyInput(draft.primary) ?? draft.primary.trim(),
    fallbacks: splitFallbacks(draft.fallbacks).map(item => normalizeProxyInput(item) ?? item),
  }
}

function sameDraft(left, right) {
  return JSON.stringify(normalizedDraft(left)) === JSON.stringify(normalizedDraft(right))
}

function accountTitle(account, t) {
  const label = typeof account.label === 'string' && account.label.trim() !== '' ? account.label.trim() : t('proxyGlobalShort')
  return label
}

export function ProxyPage({ rpc, t }) {
  const baseId = useId()
  const mounted = useRef(true)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [snapshot, setSnapshot] = useState(null)
  const [notice, setNotice] = useState(null)
  const [globalBase, setGlobalBase] = useState('')
  const [globalUrl, setGlobalUrl] = useState('')
  const [globalError, setGlobalError] = useState('')
  const [globalSaving, setGlobalSaving] = useState(false)
  const [globalTesting, setGlobalTesting] = useState(false)
  const [globalResult, setGlobalResult] = useState(null)
  const [hostPending, setHostPending] = useState(false)
  const [hostSaving, setHostSaving] = useState(false)
  const [hostConfirm, setHostConfirm] = useState(false)
  const [accountBase, setAccountBase] = useState({})
  const [accountDrafts, setAccountDrafts] = useState({})
  const [accountErrors, setAccountErrors] = useState({})
  const [accountSaving, setAccountSaving] = useState(null)
  const [accountTesting, setAccountTesting] = useState(null)
  const [accountResults, setAccountResults] = useState({})

  const applyInitialSnapshot = next => {
    setSnapshot(next)
    setGlobalBase(next.url ?? '')
    setGlobalUrl(next.url ?? '')
    setGlobalError('')
    setGlobalResult(null)
    setHostPending(next.allowHostNetworkFallback === true)
    const bases = {}
    for (const account of next.accounts ?? []) bases[account.id] = draftFromAccount(account)
    setAccountBase(bases)
    setAccountDrafts(bases)
    setAccountErrors({})
    setAccountResults({})
    setNotice(null)
  }

  const load = async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const next = unwrap(await rpc.call(CHANNEL, 'proxy/status', {}))
      if (!mounted.current) return
      applyInitialSnapshot(next)
    } catch {
      if (mounted.current) setLoadError(true)
    } finally {
      if (mounted.current) setLoading(false)
    }
  }

  useEffect(() => {
    mounted.current = true
    void load()
    return () => { mounted.current = false }
    // Load once when the page opens; later actions update the snapshot directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const normalizedGlobal = normalizeProxyInput(globalUrl)
  const globalDirty = normalizedGlobal === null
    ? globalUrl.trim() !== globalBase.trim()
    : normalizedGlobal !== normalizeProxyInput(globalBase)
  const configuredAccounts = (snapshot?.accounts ?? []).filter(account => {
    const draft = accountBase[account.id]
    return draft !== undefined && (draft.primary.trim() !== '' || draft.fallbacks.trim() !== '')
  }).length
  const envLocked = snapshot?.envOverride === true

  if (loading && snapshot === null) {
    return <div className="codexProxyPage" aria-busy="true"><p className="codexProxyHint" role="status">{t('proxyLoading')}</p></div>
  }
  if (loadError && snapshot === null) {
    return <div className="codexProxyPage">
      <div className="codexProxyNotice" data-tone="error" role="alert">
        <span>{t('proxyLoadFailed')}</span>
        <Button variant="outline" size="sm" onClick={() => { void load() }}>{t('proxyRetry')}</Button>
      </div>
    </div>
  }
  if (snapshot === null) return <div className="codexProxyPage" aria-busy="true"><p className="codexProxyHint" role="status">{t('proxyLoading')}</p></div>

  const invalidConfig = snapshot.accountProxyValid === false
  const noProxy = envLocked
    ? snapshot.url === null && !snapshot.allowHostNetworkFallback
    : snapshot.url === null && configuredAccounts === 0 && !snapshot.allowHostNetworkFallback
  const globalHintId = `${baseId}-global-hint`
  const globalErrorId = `${baseId}-global-error`
  const hostHintId = `${baseId}-host-hint`

  const saveGlobal = async () => {
    if (globalSaving || envLocked) return
    const normalized = normalizeProxyInput(globalUrl)
    if (normalized === null || normalized === '') {
      setGlobalError(t('proxyInvalid'))
      return
    }
    setGlobalSaving(true)
    setGlobalError('')
    setNotice(null)
    try {
      const next = unwrap(await rpc.call(CHANNEL, 'proxy/save', { url: normalized }))
      if (!mounted.current) return
      setSnapshot(next)
      setGlobalBase(next.url ?? normalized)
      setGlobalUrl(next.url ?? normalized)
      setGlobalResult(null)
      setNotice({ tone: 'ok', text: t('proxySaved') })
    } catch (error) {
      if (!mounted.current) return
      if (error?.code === 'proxy-env-locked') setNotice({ tone: 'error', text: t('proxyEnvLocked') })
      else {
        if (error?.code === 'invalid-input') setGlobalError(t('proxyInvalid'))
        setNotice({ tone: 'error', text: t('proxyError') })
      }
    } finally {
      if (mounted.current) setGlobalSaving(false)
    }
  }

  const testGlobal = async () => {
    if (globalTesting) return
    let normalized = ''
    if (!envLocked) {
      normalized = normalizeProxyInput(globalUrl) ?? ''
      if (globalUrl.trim() !== '' && normalized === '') {
        setGlobalError(t('proxyInvalid'))
        return
      }
      if (normalized === '' && snapshot.url === null) {
        setGlobalError(t('proxyTestNoAddress'))
        return
      }
    }
    const saved = globalDirty && !envLocked && normalized !== ''
    const payload = saved ? { url: normalized } : {}
    setGlobalTesting(true)
    setGlobalError('')
    setNotice(null)
    try {
      const value = unwrap(await rpc.call(CHANNEL, 'proxy/test', payload))
      if (!mounted.current) return
      setGlobalResult({ ok: true, ...value, url: normalized || snapshot.url || '', unsaved: saved })
    } catch (error) {
      if (!mounted.current) return
      setGlobalResult({
        ok: false,
        error: error?.message ?? '',
        url: normalized || snapshot.url || '',
        unsaved: saved,
      })
    } finally {
      if (mounted.current) setGlobalTesting(false)
    }
  }

  const saveHostPolicy = async nextValue => {
    if (hostSaving) return
    setHostSaving(true)
    setNotice(null)
    try {
      const next = unwrap(await rpc.call(CHANNEL, 'proxy/policy/save', { allowHostNetworkFallback: nextValue }))
      if (!mounted.current) return
      setSnapshot(next)
        setHostPending(next.allowHostNetworkFallback === true)
      setHostConfirm(false)
      setNotice({ tone: 'ok', text: t(next.allowHostNetworkFallback ? 'proxyHostFallbackOn' : 'proxyHostFallbackOff') })
    } catch {
      if (!mounted.current) return
      setNotice({ tone: 'error', text: t('proxyError') })
    } finally {
      if (mounted.current) setHostSaving(false)
    }
  }

  const toggleHostPolicy = nextValue => {
    if (hostSaving || nextValue === hostPending) return
    if (nextValue) {
      setHostConfirm(true)
      return
    }
    void saveHostPolicy(false)
  }

  const updateAccountDraft = (id, patch) => {
    setAccountDrafts(previous => ({ ...previous, [id]: { ...(previous[id] ?? draftFromFields('', '')), ...patch } }))
    setAccountErrors(previous => {
      const existing = previous[id]
      if (!existing) return previous
      const next = { ...existing }
      if ('primary' in patch) delete next.primary
      if ('fallbacks' in patch) delete next.fallbacks
      if (Object.keys(next).length === 0) {
        const copy = { ...previous }
        delete copy[id]
        return copy
      }
      return { ...previous, [id]: next }
    })
    setAccountResults(previous => {
      if (!(id in previous)) return previous
      const copy = { ...previous }
      delete copy[id]
      return copy
    })
  }

  const validateAccount = draft => {
    const errors = {}
    const primaryRaw = draft.primary.trim()
    const primary = primaryRaw === '' ? '' : normalizeProxyInput(primaryRaw)
    if (primary === null) errors.primary = t('proxyAccountPrimaryInvalid', { url: primaryRaw })
    const fallbackLines = splitFallbacks(draft.fallbacks)
    if (fallbackLines.length > MAX_FALLBACKS) errors.tooMany = t('proxyAccountFallbacksTooMany', { count: MAX_FALLBACKS })
    const fallbackErrors = []
    const fallbacks = []
    fallbackLines.forEach((line, index) => {
      const normalized = normalizeProxyInput(line)
      if (normalized === null) fallbackErrors.push(t('proxyAccountFallbackInvalid', { line: index + 1, url: line }))
      else if (normalized !== primary && !fallbacks.includes(normalized)) fallbacks.push(normalized)
    })
    if (fallbackErrors.length > 0) errors.fallbacks = fallbackErrors
    if (Object.keys(errors).length > 0) return { errors }
    return { errors: {}, primary: primary ?? '', fallbacks, urls: [primary, ...fallbacks].filter(Boolean) }
  }

  const clearAccount = id => {
    setAccountDrafts(previous => ({ ...previous, [id]: draftFromFields('', '') }))
    setAccountErrors(previous => {
      const copy = { ...previous }
      delete copy[id]
      return copy
    })
    setAccountResults(previous => {
      const copy = { ...previous }
      delete copy[id]
      return copy
    })
  }

  const discardAccount = id => {
    setAccountDrafts(previous => ({ ...previous, [id]: { ...(accountBase[id] ?? draftFromFields('', '')) } }))
    setAccountErrors(previous => {
      const copy = { ...previous }
      delete copy[id]
      return copy
    })
    setAccountResults(previous => {
      const copy = { ...previous }
      delete copy[id]
      return copy
    })
  }

  const saveAccount = async account => {
    if (accountSaving !== null || envLocked) return
    const id = account.id
    const label = accountTitle(account, t)
    const draft = accountDrafts[id] ?? draftFromFields('', '')
    const validated = validateAccount(draft)
    if (Object.keys(validated.errors).length > 0) {
      setAccountErrors(previous => ({ ...previous, [id]: validated.errors }))
      return
    }
    setAccountSaving(id)
    setAccountErrors(previous => {
      const copy = { ...previous }
      delete copy[id]
      return copy
    })
    setNotice(null)
    try {
      const next = unwrap(await rpc.call(CHANNEL, 'proxy/account/save', {
        id,
        primary: validated.primary,
        fallbacks: validated.fallbacks,
      }))
      if (!mounted.current) return
      const savedAccount = (next.accounts ?? []).find(accountItem => accountItem.id === id)
      const savedDraft = draftFromAccount(savedAccount)
      setSnapshot(next)
      setAccountBase(previous => ({ ...previous, [id]: savedDraft }))
      setAccountDrafts(previous => ({ ...previous, [id]: savedDraft }))
      setAccountResults(previous => {
        const copy = { ...previous }
        delete copy[id]
        return copy
      })
      const cleared = validated.primary === '' && validated.fallbacks.length === 0
      setNotice({ tone: 'ok', text: cleared ? t('proxyAccountCleared', { account: label }) : t('proxyAccountSaved', { account: label }) })
    } catch (error) {
      if (!mounted.current) return
      if (error?.code === 'proxy-env-locked') setNotice({ tone: 'error', text: t('proxyEnvLocked') })
      else if (error?.code === 'invalid-input') setAccountErrors(previous => ({ ...previous, [id]: { primary: t('proxyInvalid') } }))
      else setNotice({ tone: 'error', text: t('proxyError') })
    } finally {
      if (mounted.current) setAccountSaving(null)
    }
  }

  const testAccount = async account => {
    if (accountTesting !== null) return
    const id = account.id
    const draft = accountDrafts[id] ?? draftFromFields('', '')
    const validated = validateAccount(draft)
    if (Object.keys(validated.errors).length > 0) {
      setAccountErrors(previous => ({ ...previous, [id]: validated.errors }))
      return
    }
    if (validated.urls.length === 0) {
      setNotice({ tone: 'error', text: t('proxyTestNoAddress') })
      return
    }
    setAccountTesting(id)
    setAccountErrors(previous => {
      const copy = { ...previous }
      delete copy[id]
      return copy
    })
    setNotice(null)
    try {
      const value = unwrap(await rpc.call(CHANNEL, 'proxy/account/test', { urls: validated.urls }))
      if (!mounted.current) return
      setAccountResults(previous => ({ ...previous, [id]: Array.isArray(value?.results) ? value.results : [] }))
    } catch (error) {
      if (!mounted.current) return
      setNotice({ tone: 'error', text: error?.code === 'invalid-input' ? t('proxyInvalid') : t('proxyError') })
    } finally {
      if (mounted.current) setAccountTesting(null)
    }
  }

  const sourceLabel = snapshot.envOverride
    ? t('proxySourceEnv')
    : snapshot.source === 'file'
      ? t('proxySourceFile')
      : t('proxySourceNone')
  const currentValue = snapshot.envOverride
    ? (snapshot.url ?? (snapshot.valid === false ? t('proxyInvalidShort') : t('proxySourceNone')))
    : (snapshot.url ?? t('proxySourceNone'))

  return <div className="codexProxyPage">
    <p className="codexProxyHint">{t('proxyHint')}</p>

    {envLocked ? <p className="codexProxyNotice" data-tone="warn" role="status">{t('proxyEnvLocked')}</p> : null}
    {invalidConfig ? <p className="codexProxyNotice" data-tone="error" role="alert">{t('proxyAccountConfigInvalid')}</p> : null}
    {noProxy ? <p className="codexProxyNotice" data-tone="warn" role="status">{t('proxyNoProxy')}</p> : null}
    {notice ? <div className="codexProxyNotice" data-tone={notice.tone === 'error' ? 'error' : 'ok'} role={notice.tone === 'error' ? 'alert' : 'status'}>
      <span>{notice.text}</span>
    </div> : null}

    <div className="codexProxySummary" role="group" aria-label={t('proxyTitle')}>
      <div className="codexProxySummaryItem">
        <span className="codexProxySummaryLabel">{t('proxyCurrent')}</span>
        <span className="codexProxySummaryValue">{currentValue}</span>
        <span className="codexProxySummaryMeta">{sourceLabel}</span>
      </div>
      <div className="codexProxyBadges">
        <span className="codexProxyBadge">{t('proxyAccountConfigured', { count: configuredAccounts })}</span>
        <span className="codexProxyBadge">{t('proxyAccountCount', { count: (snapshot.accounts ?? []).length })}</span>
        <span className="codexProxyBadge" data-tone={hostPending ? 'on' : 'off'}>{t(hostPending ? 'proxyHostFallbackOn' : 'proxyHostFallbackOff')}</span>
      </div>
    </div>

    <div className="codexProxyFiles">
      <p><span className="codexProxyFileLabel">{t('proxyFileLabel')}:</span> <code>{snapshot.filePath}</code></p>
      <p><span className="codexProxyFileLabel">{t('proxyAccountFileLabel')}:</span> <code>{snapshot.accountProxyFile}</code></p>
    </div>

    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard codexProxyCard" aria-labelledby={`${baseId}-global-title`}>
      <header className="codexProxyCardHead">
        <h3 id={`${baseId}-global-title`}>{t('proxyUrlLabel')}</h3>
        {globalDirty ? <span className="codexProxyBadge" data-tone="unsaved">{t('proxyUnsaved')}</span> : null}
      </header>
      <p className="codexProxyHint">{t('proxyUrlHint')}</p>
      <div className="codexProxyField">
        <label className="codexProxyLabel" htmlFor={`${baseId}-global-url`}>{t('proxyUrlLabel')}</label>
        <Input
          id={`${baseId}-global-url`}
          value={globalUrl}
          onChange={event => { setGlobalUrl(event.target.value); if (globalError) setGlobalError('') }}
          placeholder={t('proxyUrlPlaceholder')}
          disabled={envLocked || globalSaving}
          aria-invalid={Boolean(globalError)}
          aria-describedby={`${globalHintId}${globalError ? ` ${globalErrorId}` : ''}`}
          spellCheck={false}
          autoComplete="off"
          className="codexProxyInput"
        />
        {globalError ? <p id={globalErrorId} className="codexProxyError" role="alert">{globalError}</p> : null}
        <p id={globalHintId} className="codexProxyHint">{t('proxyUrlHint')}</p>
      </div>
      <div className="codexProxyActions">
        <Button variant="primary" size="sm" onClick={() => { void saveGlobal() }} disabled={envLocked || globalSaving || !globalDirty || globalUrl.trim() === ''}>
          {globalSaving ? t('proxySaving') : t('proxySave')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => { setGlobalUrl(globalBase); setGlobalError(''); setGlobalResult(null) }} disabled={!globalDirty || globalSaving || globalTesting}>
          {t('proxyReset')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => { void testGlobal() }} disabled={globalTesting || (envLocked ? snapshot.url === null : (globalUrl.trim() === '' && snapshot.url === null))}>
          {globalTesting ? t('proxyTesting') : t('proxyTest')}
        </Button>
      </div>
      {globalResult ? <div className="codexProxyTestResult" role="status">
        <div className="codexProxyTestResultHeader">
          <span className="codexProxyTestResultTitle">{t('proxyTestResults')}</span>
          {globalResult.unsaved ? <span className="codexProxyBadge" data-tone="unsaved">{t('proxyTestUnsaved')}</span> : null}
        </div>
        <p><code>{globalResult.url}</code></p>
        {globalResult.ok
          ? <p>{t(globalResult.egressIp ? 'proxyTestOkIp' : 'proxyTestOk', {
              status: globalResult.status ?? 0,
              ms: globalResult.latencyMs ?? 0,
              ip: globalResult.egressIp ?? '',
            })}</p>
          : <p className="codexProxyError">{t('proxyTestFailed')}{globalResult.error ? <span className="codexProxyTestErrorDetail"> ({globalResult.error})</span> : null}</p>}
      </div> : null}

      <div className="codexProxyHost">
        <div className="codexProxyHostHeader">
          <div>
            <h4 id={`${baseId}-host-title`}>{t('proxyHostFallbackTitle')}</h4>
            <p className="codexProxyHint" id={hostHintId}>{t('proxyHostFallbackHint')}</p>
          </div>
          <Switch
            checked={hostPending}
            onChange={toggleHostPolicy}
            label={t('proxyHostFallbackTitle')}
            ariaDescribedby={hostHintId}
            disabled={hostSaving}
          />
        </div>
        <p className="codexProxyHostStatus">{t(hostPending ? 'proxyHostFallbackOn' : 'proxyHostFallbackOff')}</p>
        {hostConfirm && !hostPending ? <div className="codexProxyConfirm" role="alertdialog" aria-labelledby={`${baseId}-host-confirm-title`}>
          <p id={`${baseId}-host-confirm-title`} className="codexProxyConfirmTitle">{t('proxyHostFallbackTitle')}</p>
          <p>{t('proxyHostFallbackConfirm')}</p>
          <div className="codexProxyActions">
            <Button variant="primary" size="sm" onClick={() => { void saveHostPolicy(true) }} disabled={hostSaving}>{hostSaving ? t('proxySaving') : t('proxyConfirmEnable')}</Button>
            <Button variant="outline" size="sm" onClick={() => setHostConfirm(false)} disabled={hostSaving}>{t('proxyCancel')}</Button>
          </div>
        </div> : null}
      </div>
    </section>

    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard codexProxyCard" aria-labelledby={`${baseId}-accounts-title`}>
      <header className="codexProxyCardHead">
        <h3 id={`${baseId}-accounts-title`}>{t('proxyAccountsTitle')}</h3>
        <span className="codexProxyBadge">{t('proxyAccountCount', { count: (snapshot.accounts ?? []).length })}</span>
      </header>
      <p className="codexProxyHint">{t('proxyAccountsHint')}</p>
      {(snapshot.accounts ?? []).length === 0
        ? <p className="codexProxyHint">{t('proxyNoAccounts')}</p>
        : <div className="codexProxyAccounts">
          {(snapshot.accounts ?? []).map(account => {
            const draft = accountDrafts[account.id] ?? draftFromFields('', '')
            const base = accountBase[account.id] ?? draftFromFields('', '')
            const dirty = !sameDraft(draft, base)
            const errors = accountErrors[account.id] ?? {}
            const results = accountResults[account.id]
            const title = accountTitle(account, t)
            const primaryErrorId = `${baseId}-${account.id}-primary-error`
            const fallbacksErrorId = `${baseId}-${account.id}-fallbacks-error`
            const primaryPlaceholder = snapshot.url
              ? t('proxyAccountPrimaryPlaceholder', { url: snapshot.url })
              : t('proxyAccountPrimaryEmpty')
            const saving = accountSaving === account.id
            const testing = accountTesting === account.id
            const busy = saving || testing
            const locked = envLocked || busy
            return <div className="codexProxyAccount" role="group" aria-labelledby={`${baseId}-${account.id}-name`} key={account.id}>
              <header className="codexProxyAccountHeader">
                <div className="codexProxyAccountIdentity">
                  <span id={`${baseId}-${account.id}-name`} className="codexProxyAccountName">{title}</span>
                  {account.email && account.email !== title ? <span className="codexProxyAccountMeta">{maskEmail(account.email)}</span> : null}
                </div>
                <div className="codexProxyBadges">
                  {account.active ? <span className="codexProxyBadge" data-tone="on">{t('proxyActiveAccount')}</span> : null}
                  {dirty ? <span className="codexProxyBadge" data-tone="unsaved">{t('proxyUnsaved')}</span> : null}
                </div>
              </header>
              <div className="codexProxyField">
                <label className="codexProxyLabel" htmlFor={`${baseId}-${account.id}-primary`}>{t('proxyAccountPrimaryLabel')}</label>
                <Input
                  id={`${baseId}-${account.id}-primary`}
                  value={draft.primary}
                  onChange={event => updateAccountDraft(account.id, { primary: event.target.value })}
                  placeholder={primaryPlaceholder}
                  disabled={locked}
                  aria-invalid={Boolean(errors.primary)}
                  aria-describedby={errors.primary ? primaryErrorId : undefined}
                  spellCheck={false}
                  autoComplete="off"
                  className="codexProxyInput"
                />
                {errors.primary ? <p id={primaryErrorId} className="codexProxyError" role="alert">{errors.primary}</p> : null}
              </div>
              <div className="codexProxyField">
                <label className="codexProxyLabel" htmlFor={`${baseId}-${account.id}-fallbacks`}>{t('proxyAccountFallbacksLabel')}</label>
                <textarea
                  id={`${baseId}-${account.id}-fallbacks`}
                  className="codexProxyTextarea"
                  rows={3}
                  value={draft.fallbacks}
                  onChange={event => updateAccountDraft(account.id, { fallbacks: event.target.value })}
                  placeholder={t('proxyAccountFallbacksPlaceholder')}
                  disabled={locked}
                  aria-invalid={Boolean(errors.fallbacks || errors.tooMany)}
                  aria-describedby={errors.fallbacks || errors.tooMany ? fallbacksErrorId : undefined}
                  spellCheck={false}
                  autoComplete="off"
                />
                {errors.fallbacks || errors.tooMany ? <div id={fallbacksErrorId} className="codexProxyError" role="alert">
                  {errors.tooMany ? <p>{errors.tooMany}</p> : null}
                  {(errors.fallbacks ?? []).map((message, index) => <p key={index}>{message}</p>)}
                </div> : null}
              </div>
              <div className="codexProxyActions">
                <Button variant="primary" size="sm" onClick={() => { void saveAccount(account) }} disabled={envLocked || !dirty || busy}>
                  {saving ? t('proxySaving') : t('proxySave')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => { void testAccount(account) }} disabled={testing}>
                  {testing ? t('proxyTesting') : t('proxyTest')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => clearAccount(account.id)} disabled={envLocked || busy || (draft.primary.trim() === '' && draft.fallbacks.trim() === '')}>
                  {t('proxyClear')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => discardAccount(account.id)} disabled={!dirty || busy}>
                  {t('proxyReset')}
                </Button>
              </div>
              {results ? <div className="codexProxyTestResult" role="status">
                <p className="codexProxyTestResultTitle">{t('proxyTestResults')}</p>
                <ul className="codexProxyTestList">
                  {results.map((result, index) => <li key={`${result.url}-${index}`} data-ok={result.ok ? 'true' : 'false'}>
                    <code>{result.url}</code>{' '}
                    {result.ok
                      ? t(result.egressIp ? 'proxyTestOkIp' : 'proxyTestOk', {
                          status: result.status ?? 0,
                          ms: result.latencyMs ?? 0,
                          ip: result.egressIp ?? '',
                        })
                      : <span className="codexProxyError">{t('proxyTestFailedShort')}{result.error ? ` (${result.error === 'invalid-proxy' ? t('proxyInvalid') : result.error})` : ''}</span>}
                  </li>)}
                </ul>
              </div> : null}
            </div>
          })}
        </div>}
    </section>
  </div>
}
