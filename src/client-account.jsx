import { Hint } from './client-hint.jsx'
import { useEffect, useRef, useState } from 'react'
import { Button, Input } from './client-primitives.jsx'
import { readLoginProgress } from './login-progress.js'
import { CHANNEL, unwrap, accountStatusErrorText, maskEmail, notifyQuickQuota, accessFailureText } from './client-shared.js'
import { isAccessFailureMessage, SIGN_IN_RENEW } from './http-failure.js'
import { recoveryCall } from './client-recovery.js'
import { AccountQuota, useAccountQuotas } from './client-account-quota.jsx'
const LOGIN_FAILURES = ['account-claim', 'network', 'token-exchange', 'callback', 'account-mismatch']
export function AccountEmail({ candidate, fallback, t, emailVisible, onClick }) {
  if (typeof candidate?.email !== 'string' || candidate.email.length === 0) {
    return <span title={t('emailUnavailable')}>{fallback ?? candidate?.label ?? t('emailUnavailable')}</span>
  }
  return <button
    type="button"
    className="codexSubscriptionEmail"
    aria-label={t(emailVisible ? 'hideEmail' : 'showEmail')}
    aria-pressed={emailVisible}
    onClick={onClick}
  >{emailVisible ? candidate.email : maskEmail(candidate.email)}</button>
}

const signedInIds = account => account?.authenticated === true ? (account.accounts ?? []).map(candidate => candidate.id).filter(id => typeof id === 'string') : []

// The account card and Models tab consume one sanitized snapshot. OAuth quota and account RPCs never see the API identity.
export function useApiAccount(rpc, onChange) {
  const [state, setState] = useState()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState()
  const generation = useRef(0)
  const run = async (action, payload = {}) => {
    const id = ++generation.current
    setBusy(true); setError(undefined)
    try {
      const next = await recoveryCall(rpc, 'api-key/' + action, payload, 20_000)
      if (generation.current !== id) return false
      setState(next)
      if (action === 'save' || action === 'delete') onChange?.(action === 'save')
      return true
    } catch (reason) {
      if (generation.current === id) {
        const fallback = { save: 'apiKeySaveFailed', delete: 'apiKeyDeleteFailed' }[action] ?? 'apiKeyStatusFailed'
        setError(['invalid', 'forbidden', 'network', 'limited'].includes(reason?.code) ? 'apiError_' + reason.code : fallback)
      }
      return false
    } finally { if (generation.current === id) setBusy(false) }
  }
  useEffect(() => { void run('status'); return () => { generation.current++ } }, [rpc])
  return { state, busy, error: error ?? (state?.error && 'apiError_' + state.error),
    refresh: () => run('refresh'), save: apiKey => run('save', { apiKey }), remove: () => run('delete'), clearError: () => setError(undefined) }
}

export function ApiKeyAccount({ api, t, editing, setEditing, onSaved = () => {}, disabled = false }) {
  const [key, setKey] = useState('')
  const [confirm, setConfirm] = useState(false)
  const { state: status, error, refresh } = api
  const busy = api.busy || api.switching || disabled
  useEffect(() => { if (!editing) setKey(''); setConfirm(false) }, [editing])
  const save = event => {
    event.preventDefault()
    const apiKey = key.trim()
    if (!apiKey || busy) return
    setKey('')
    void api.save(apiKey).then(ok => { if (ok) { setEditing(false); onSaved() } })
  }
  const remove = () => {
    if (!confirm) { setConfirm(true); return }
    void api.remove().then(ok => { if (ok) { setConfirm(false); setEditing(false); setKey('') } })
  }
  if (!editing && !status?.configured && !error) return null
  return <div>
    {status?.configured && !editing ? <div className="codexSubscriptionAccount" data-active={api.active}>
      <div className="codexSubscriptionAccountMain">
        <span>OpenAI API</span>
        {!status.authenticated && !error ? <span role="status">{t('apiKeyUnverified')}</span> : null}
      </div>
      <div className="codexSubscriptionActions">
        {!confirm && !api.active && status.authenticated ? <Button type="button" variant="outline" disabled={busy} onClick={() => api.select(true)}>{t('switchAccount')}</Button> : null}
        {!confirm ? <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(true)}>{t('apiKeyReplace')}</Button> : null}
        <Button type="button" variant="outline" disabled={busy} onClick={remove}>{t(confirm ? 'removeConfirm' : 'removeAccount')}</Button>
        {confirm ? <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>{t('removeCancel')}</Button> : null}
      </div>
    </div> : null}
    {confirm && api.active ? <p role="alert">{t('apiMissingDefault')}</p> : null}
    {editing ? <p role="status">{busy ? t('apiKeyLoading') : status?.authenticated ? t('apiKeyConfigured') : status?.configured ? t('apiKeyUnverified') : t('apiKeyNotConfigured')}</p> : null}
    {error ? <p className="codexSubscriptionError" role="alert">{t(error)}</p> : null}
    {(error || (!editing && status?.authenticated && !status.models?.length)) && !busy ? <Button type="button" variant="outline" onClick={refresh}>{t(error ? 'accountRetry' : 'catalogRefresh')}</Button> : null}
    {editing ? <form className="codexSubscriptionFlow" onSubmit={save}>
      <p>{t('apiKeyHint')}</p>
      <label>{t('apiKeyLabel')}<Input className="codexSubscriptionInput" type="password" value={key} onChange={event => setKey(event.currentTarget.value)} autoComplete="off" spellCheck={false} /></label>
      <div className="codexSubscriptionActions"><Button type="submit" variant="primary" disabled={busy || !key.trim()}>{t('apiKeySave')}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setKey(''); setEditing(false); api.clearError() }}>{t('cancel')}</Button></div>
    </form> : null}
  </div>
}

export function AccountCard({ rpc, t, account, setAccount, onSignedOut, api, active = true, revision }) {
  const [flow, setFlow] = useState()
  const flowGeneration = useRef(0)
  const [manualCode, setManualCode] = useState('')
  const [adding, setAdding] = useState(false)
  const [apiKeyEditing, setApiKeyEditing] = useState(false)
  const [renewId, setRenewId] = useState()
  const accountFlow = adding || renewId !== undefined
  const [removeId, setRemoveId] = useState()
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [emailVisible, setEmailVisible] = useState(false)
  const accounts = account?.accounts ?? []
  const accountVisibilityKey = `${account?.authenticated === true ? 'signed-in' : 'signed-out'}:${accounts.map(candidate => `${candidate.id ?? ''}:${candidate.active === true}:${candidate.email ?? ''}`).join('|')}`
  const [emailVisibilityKey, setEmailVisibilityKey] = useState(accountVisibilityKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState()
  const quotas = useAccountQuotas(rpc, signedInIds(account), active, revision)
  const call = (endpoint, payload = {}) => recoveryCall(rpc, endpoint, payload)

  useEffect(() => {
    if (emailVisibilityKey === accountVisibilityKey) return
    setEmailVisible(false)
    setEmailVisibilityKey(accountVisibilityKey)
  }, [accountVisibilityKey, emailVisibilityKey])

  useEffect(() => {
    if (busy || flow?.id === undefined || ['failed', 'cancelled'].includes(flow.phase)) return undefined
    let live = true
    let reading = false
    const generation = flowGeneration.current
    const timer = window.setInterval(() => {
      if (reading) return
      reading = true
      const read = accountFlow
        ? call('login/status', { id: flow.id }).then(async nextFlow => ({
            flow: nextFlow,
            account: nextFlow.phase === 'authenticated' ? await call('status') : undefined,
          }))
        : readLoginProgress({
            flow,
            readFlow: () => call('login/status', { id: flow.id }),
            readAccount: () => call('status'),
          })
      void read.then(next => {
        if (!live || generation !== flowGeneration.current) return
        setFlow(next.flow)
        setError(undefined)
        if (next.account !== undefined) {
          setAccount(next.account)
          onSignedOut()
          setAdding(false)
          setRenewId(undefined)
          setEmailVisible(false)
          setFlow(undefined)
          notifyQuickQuota()
        }
      }).catch(() => { if (live && generation === flowGeneration.current) setError(t('failed')) })
        .finally(() => { reading = false })
    }, 800)
    return () => { live = false; window.clearInterval(timer) }
  }, [flow?.id, flow?.phase, accountFlow, busy])

  const begin = (method, target = adding ? { label: `Account ${accounts.length + 1}` } : {}) => {
    setApiKeyEditing(false)
    flowGeneration.current += 1
    setFlow(undefined); setBusy(true); setError(undefined)
    void call('login/start', { method, openExternal: true, ...target }).then(setFlow)
      .catch(() => setError(t('failed'))).finally(() => setBusy(false))
  }
  const cancel = () => {
    if (flow?.id === undefined) return
    flowGeneration.current += 1
    setBusy(true); setError(undefined)
    void call('login/cancel', { id: flow.id }).then(next => {
      setFlow(accountFlow ? undefined : next)
      if (accountFlow) { setAdding(false); setRenewId(undefined); return undefined }
      return call('status').then(account => {
        if (account.authenticated === true) {
          setAccount(account)
          setFlow({ ...next, phase: 'authenticated', authenticated: true })
          setError(undefined)
          notifyQuickQuota()
        }
      })
    }).catch(() => setError(t('failed'))).finally(() => setBusy(false))
  }
  const submit = event => {
    event.preventDefault()
    if (flow?.id === undefined || manualCode.trim() === '') return
    setBusy(true)
    void call('login/submit', { id: flow.id, value: manualCode.trim() }).then(next => {
      setManualCode(''); setFlow(next)
    }).catch(() => setError(t('failed'))).finally(() => setBusy(false))
  }
  const logout = () => {
    setConfirmSignOut(false)
    setBusy(true); setError(undefined)
    void call('logout').then(next => {
      setAccount(next); setFlow(undefined); onSignedOut(); notifyQuickQuota()
    }).catch(() => setError(t('failed'))).finally(() => setBusy(false))
  }
  const selectAccount = id => {
    setBusy(true); setError(undefined)
    void call('account/select', { id }).then(async next => {
      setAccount(next); notifyQuickQuota()
      if (api.switchToSubscription && !await api.select(false)) {
        // OAuth selection succeeded, but DSH did not move the default to this account.
        setError(t('apiRouteUnchanged'))
        return
      }
      onSignedOut()
    }).catch(() => setError(t('failed'))).finally(() => setBusy(false))
  }
  const removeAccount = id => {
    if (removeId !== id) { setRemoveId(id); return }
    setBusy(true); setError(undefined)
    void call('account/remove', { id }).then(next => {
      setAccount(next); setRemoveId(undefined); onSignedOut(); notifyQuickQuota()
    }).catch(() => setError(t('failed'))).finally(() => setBusy(false))
  }
  const signedIn = account?.authenticated === true
  const authenticated = signedIn || api.state?.authenticated === true
  const accountReady = authenticated || (account !== undefined && (api.state !== undefined || api.error))
  const loginVisible = flow !== undefined && !['authenticated', 'failed', 'cancelled'].includes(flow.phase)

  const toggleEmail = () => {
    setEmailVisibilityKey(accountVisibilityKey)
    setEmailVisible(value => emailVisibilityKey === accountVisibilityKey ? !value : true)
  }
  const emailVisibleForAccount = emailVisible && emailVisibilityKey === accountVisibilityKey
  const loginContent = <>
    {flow?.phase === 'waiting_device' ? <div className="codexSubscriptionFlow"><p>{t('deviceHint')}</p><code className="codexSubscriptionCode">{flow.deviceCode?.userCode}</code><a href={flow.deviceCode?.verificationUri} target="_blank" rel="noreferrer">{t('openLogin')}</a><p>{t('waiting')}</p><Button type="button" variant="outline" disabled={busy} onClick={cancel}>{t('cancel')}</Button></div> : null}
    {flow?.phase === 'waiting_input' ? <form className="codexSubscriptionFlow" onSubmit={submit}><p>{t('manualCode')}</p><Input className="codexSubscriptionInput" value={manualCode} onChange={event => setManualCode(event.currentTarget.value)} autoComplete="off" spellCheck={false} /><div className="codexSubscriptionActions"><Button type="submit" variant="primary" disabled={busy || manualCode.trim() === ''}>{t('submit')}</Button><Button type="button" variant="outline" disabled={busy} onClick={cancel}>{t('cancel')}</Button></div></form> : null}
    {((renewId !== undefined && busy && flow === undefined) || ['starting', 'waiting_browser'].includes(flow?.phase)) ? <div className="codexSubscriptionFlow">
      <p role="status">{t(renewId === undefined ? 'waiting' : 'renewAccountHint')}</p>
      <div className="codexSubscriptionActions">
        {flow?.authUrl === undefined ? null : <a href={flow.authUrl} target="_blank" rel="noreferrer">{t('openLogin')}</a>}
        {renewId === undefined ? null : <Button type="button" variant="outline" disabled={busy} onClick={() => begin('device_code', { renewId })}>{t('deviceLogin')}</Button>}
        {flow === undefined ? null : <Button type="button" variant="outline" disabled={busy} onClick={cancel}>{t('cancel')}</Button>}
      </div>
    </div> : null}
    {flow?.phase === 'failed' || error !== undefined ? <p className="codexSubscriptionError" role="alert">{error ?? (isAccessFailureMessage(flow?.error) ? accessFailureText(flow.error, t) : LOGIN_FAILURES.includes(flow?.failure) ? t(`failed_${flow.failure.replace('-', '_')}`) : t('failed'))}</p> : null}
  </>
  return <div className="codexSubscriptionCard">
    <div className="codexSubscriptionAccountRow">
      <div className="codexSubscriptionStatus" role="status">{accountReady ? authenticated ? t('savedAccounts') : t('disconnected') : t('accountLoading')}</div>
      <div className="codexSubscriptionActions">{authenticated ? <><Button type="button" variant="outline" disabled={busy || loginVisible || apiKeyEditing} onClick={() => { setFlow(undefined); setError(undefined); setRenewId(undefined); setAdding(true) }}>{t('addAccount')}</Button>{!signedIn ? null : confirmSignOut ? <><Button type="button" variant="outline" disabled={busy} onClick={logout}>{t('signOutConfirm')}</Button><Button type="button" variant="outline" onClick={() => setConfirmSignOut(false)}>{t('removeCancel')}</Button></> : <Button type="button" variant="outline" disabled={busy || loginVisible} onClick={() => setConfirmSignOut(true)}>{api.state?.configured ? t('apiLogoutSubscription') : t(accounts.length > 1 ? 'signOutAll' : 'logout')}</Button>}</> : accountReady && !apiKeyEditing && (flow === undefined || ['failed', 'cancelled'].includes(flow.phase)) ? <><Button type="button" variant="primary" disabled={busy} onClick={() => begin('browser')}>{t('browserLogin')}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => begin('device_code')}>{t('deviceLogin')}</Button>{!api.state?.configured ? <Button type="button" variant="outline" disabled={busy || api.busy} onClick={() => setApiKeyEditing(true)}>{t('apiKeyLogin')}</Button> : null}</> : null}</div>
    </div>
    {api.switchFailed ? <p role="alert" className="codexSubscriptionError">{t(api.switchFailed)}</p> : null}
    {api.missingDefault ? <p role="alert" className="codexSubscriptionError">{t('apiMissingDefault')}</p> : null}
    <div className="codexSubscriptionAccounts">
      {accounts.map(candidate => {
        const entry = quotas.entries[candidate.id]
        const disabled = busy || loginVisible || apiKeyEditing || api.switching || api.busy
        return <div key={candidate.id}>
          <div className="codexSubscriptionAccount" data-active={candidate.active && !api.switchToSubscription}>
            <div className="codexSubscriptionAccountMain">
              <AccountEmail candidate={candidate} fallback={candidate.label} t={t} emailVisible={emailVisibleForAccount} onClick={toggleEmail} />
              <AccountQuota entry={entry} loading={quotas.busy} showQuota={accounts.length > 1} t={t} />
            </div>
            <div className="codexSubscriptionActions">
              {entry?.error === SIGN_IN_RENEW ? <Button type="button" variant="outline" disabled={disabled} onClick={() => {
                setAdding(false)
                setRenewId(candidate.id)
                begin('browser', { renewId: candidate.id })
              }}>{t('renewAccount')}</Button> : null}
              {candidate.active ? api.switchToSubscription ? <Button type="button" variant="outline" disabled={disabled} onClick={async () => { if (await api.select(false)) setError(undefined) }}>{t('switchAccount')}</Button> : null : <Button type="button" variant="outline" disabled={disabled} onClick={() => selectAccount(candidate.id)}>{t('switchAccount')}</Button>}
              {accounts.length > 1 ? <Button type="button" variant="outline" disabled={disabled} onClick={() => removeAccount(candidate.id)}>{removeId === candidate.id ? t('removeConfirm') : t('removeAccount')}</Button> : null}
              {removeId === candidate.id ? <Button type="button" variant="outline" disabled={busy} onClick={() => setRemoveId(undefined)}>{t('removeCancel')}</Button> : null}
            </div>
          </div>
          {renewId === candidate.id ? loginContent : null}
        </div>
      })}
      <ApiKeyAccount api={api} t={t} editing={apiKeyEditing} setEditing={setApiKeyEditing} disabled={busy || loginVisible} onSaved={() => setAdding(false)} />
    </div>
    {api.state?.configured ? <Hint>{t('apiSwitchHint')}</Hint> : null}
    {authenticated && adding && !loginVisible && !apiKeyEditing ? <div className="codexSubscriptionFlow"><div className="codexSubscriptionActions"><Button type="button" variant="primary" disabled={busy} onClick={() => begin('browser')}>{t('browserLogin')}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => begin('device_code')}>{t('deviceLogin')}</Button>{!api.state?.configured ? <Button type="button" variant="outline" disabled={busy || api.busy} onClick={() => setApiKeyEditing(true)}>{t('apiKeyLogin')}</Button> : null}<Button type="button" variant="outline" disabled={busy} onClick={() => { setApiKeyEditing(false); setAdding(false); setRenewId(undefined); setFlow(undefined); setError(undefined) }}>{t('cancel')}</Button></div></div> : null}
    {renewId === undefined ? loginContent : null}
  </div>
}

export function AccountFailureCard({ accountStatus, snapshot, t, rpc, onRecovered }) {
  const retrying = snapshot.retrying === true
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const clear = async () => {
    if (!confirm) { setConfirm(true); return }
    setBusy(true); setFailed(false)
    try { const next = await recoveryCall(rpc, 'logout'); accountStatus.acceptAccount(next); onRecovered(); notifyQuickQuota() }
    catch { setFailed(true) }
    finally { setBusy(false); setConfirm(false) }
  }
  return <div className="codexSubscriptionCard codexSubscriptionRecover" role="alert">
    <p className="codexSubscriptionError">{retrying ? t('accountRetrying') : accountStatusErrorText(snapshot.error, t)}</p>
    <div className="codexSubscriptionActions"><Button type="button" variant="outline" disabled={retrying || busy} aria-busy={retrying} onClick={() => { void accountStatus.retry() }}>{retrying ? t('accountRetrying') : t('accountRetry')}</Button>
    <Button type="button" variant="outline" disabled={busy || retrying} onClick={() => void clear()}>{busy ? t('accountRetrying') : t(confirm ? 'recoveryClearConfirm' : 'recoveryClear')}</Button>{confirm ? <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>{t('cancel')}</Button> : null}</div>
    <Hint t={t} as="p">{t(confirm ? 'recoveryClearHint' : 'recoveryHint')}</Hint>
    {failed ? <p className="codexSubscriptionError">{t('recoveryFailed')}</p> : null}
  </div>
}
