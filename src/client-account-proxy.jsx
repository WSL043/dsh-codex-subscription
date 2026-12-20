import { useEffect, useState } from 'react'
import { Button, Input } from './client-primitives.jsx'
import { recoveryCall } from './client-recovery.js'
import { maskEmail } from './client-shared.js'

const slotInputValue = slot => (slot?.configured && !slot.hasAuth ? slot.display : '')
const slotPlaceholder = (slot, fallback) => (slot?.configured && slot.hasAuth ? slot.display : fallback)

function formatTestFeedback(result, t) {
  if (result?.ok) return { tone: 'ok', text: t('accountProxyTestOk').replace('{ms}', String(result.latencyMs ?? 1)) }
  const map = {
    'proxy-auth': 'accountProxyErrAuth',
    timeout: 'accountProxyErrTimeout',
    'tls-error': 'accountProxyErrTls',
    'invalid-proxy': 'accountProxyErrInvalid',
  }
  return { tone: 'error', text: t(map[result?.code] ?? 'accountProxyErrConnect') }
}

function formatSaveError(error, t) {
  if (error?.code === 'invalid-proxy') return { tone: 'error', text: t('accountProxyErrInvalid') }
  if (error?.code === 'read-only') return { tone: 'error', text: t('accountProxyReadOnly') }
  return { tone: 'error', text: t('accountProxySaveFailed') }
}

function syncDrafts(status) {
  const accounts = {}
  for (const item of status?.accounts ?? []) {
    accounts[item.id] = {
      primary: slotInputValue(item.primary),
      backup: slotInputValue(item.backup),
      primaryDirty: false,
      backupDirty: false,
    }
  }
  return {
    defaultUrl: slotInputValue(status?.defaultProxy),
    defaultDirty: false,
    accounts,
  }
}

export function AccountProxySection({ rpc, t, accountKey }) {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState()
  const [drafts, setDrafts] = useState({ defaultUrl: '', defaultDirty: false, accounts: {} })
  const [loading, setLoading] = useState(false)
  const [busyKey, setBusyKey] = useState()
  const [feedback, setFeedback] = useState({})
  const [loadError, setLoadError] = useState(false)

  const load = async () => {
    setLoading(true); setLoadError(false)
    try {
      const next = await recoveryCall(rpc, 'proxy/status', {})
      setStatus(next)
      setDrafts(syncDrafts(next))
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open) return
    void load()
  }, [open, accountKey])

  const writable = status?.writable === true
  const configuredCount = status
    ? (status.defaultProxy?.configured ? 1 : 0) + (status.accounts ?? []).filter(a => a.primary?.configured).length
    : 0
  const summaryBadge = status
    ? (configuredCount > 0 ? t('accountProxyConfigured').replace('{count}', String(configuredCount)) : t('accountProxyDefaultRoute'))
    : t('accountProxyExpand')

  const note = (key, value) => setFeedback(current => ({ ...current, [key]: value }))

  const saveDefault = async url => {
    setBusyKey('default')
    try {
      const next = await recoveryCall(rpc, 'proxy/save', { scope: 'default', url })
      setStatus(next)
      setDrafts(syncDrafts(next))
      note('default', { tone: 'ok', text: url === '' ? t('accountProxyCleared') : t('accountProxySaved') })
    } catch (error) {
      note('default', formatSaveError(error, t))
    } finally {
      setBusyKey(undefined)
    }
  }

  const testProxy = async (key, payload) => {
    setBusyKey(key)
    try {
      const result = await recoveryCall(rpc, 'proxy/test', payload)
      note(key, formatTestFeedback(result, t))
    } catch (error) {
      note(key, error?.code === 'invalid-proxy' ? { tone: 'error', text: t('accountProxyErrInvalid') } : { tone: 'error', text: t('accountProxyErrConnect') })
    } finally {
      setBusyKey(undefined)
    }
  }

  const saveAccount = async (item, clear = false) => {
    const draft = drafts.accounts[item.id] ?? { primary: '', backup: '', primaryDirty: false, backupDirty: false }
    const payload = { scope: 'account', accountId: item.id }
    if (clear) {
      payload.primary = ''
      payload.backup = ''
    } else {
      if (draft.primaryDirty || !item.primary?.hasAuth) payload.primary = draft.primary.trim()
      if (draft.backupDirty || !item.backup?.hasAuth) payload.backup = draft.backup.trim()
      if (!Object.hasOwn(payload, 'primary') && !Object.hasOwn(payload, 'backup')) {
        note(item.id, { tone: 'ok', text: t('accountProxySaved') })
        return
      }
    }
    setBusyKey(item.id)
    try {
      const next = await recoveryCall(rpc, 'proxy/save', payload)
      setStatus(next)
      setDrafts(syncDrafts(next))
      note(item.id, { tone: 'ok', text: clear ? t('accountProxyCleared') : t('accountProxySaved') })
    } catch (error) {
      note(item.id, formatSaveError(error, t))
    } finally {
      setBusyKey(undefined)
    }
  }

  const updateAccountDraft = (id, field, value) => {
    setDrafts(current => ({
      ...current,
      accounts: {
        ...current.accounts,
        [id]: {
          ...(current.accounts[id] ?? { primary: '', backup: '', primaryDirty: false, backupDirty: false }),
          [field]: value,
          [`${field}Dirty`]: true,
        },
      },
    }))
  }

  return <details className="codexAdvancedFold codexAdvancedInline codexAccountProxyFold" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t('accountProxyTitle')}<span>{summaryBadge}</span></summary>
    <div className="codexAccountProxyBody">
      <p className="codexSubscriptionPreferenceHint">{t('accountProxyHint')}</p>
      {loading && !status ? <p className="codexSubscriptionPreferenceHint">{t('accountLoading')}</p> : null}
      {loadError ? <p className="codexSubscriptionError" role="alert">{t('accountProxyLoadFailed')}</p> : null}
      {status ? <>
        {!writable ? <p className="codexSubscriptionPreferenceHint">{t('accountProxyReadOnly')}</p> : null}
        <div className="codexAccountProxyGroup">
          <div className="codexAccountProxyHead">
            <strong>{t('accountProxyDefault')}</strong>
            <span className="codexSubscriptionPreferenceHint">{status.defaultProxy?.configured ? t('accountProxyIsolated') : t('accountProxyDefaultRoute')}</span>
          </div>
          <div className="codexAccountProxyRow">
            <Input
              className="codexSubscriptionInput"
              aria-label={t('accountProxyDefault')}
              value={drafts.defaultUrl}
              placeholder={slotPlaceholder(status.defaultProxy, 'http://127.0.0.1:7890')}
              disabled={!writable || busyKey !== undefined}
              autoComplete="off"
              spellCheck={false}
              onChange={event => {
                const defaultUrl = event.currentTarget.value
                setDrafts(current => ({ ...current, defaultUrl, defaultDirty: true }))
              }}
            />
            <div className="codexSubscriptionActions">
              <Button type="button" size="sm" variant="primary" disabled={!writable || busyKey !== undefined || (!drafts.defaultDirty && status.defaultProxy?.hasAuth)} onClick={() => void saveDefault(drafts.defaultUrl.trim())}>{t('accountProxySave')}</Button>
              <Button type="button" size="sm" variant="outline" disabled={busyKey !== undefined || (drafts.defaultUrl.trim() === '' && !status.defaultProxy?.configured)} onClick={() => void testProxy('default', drafts.defaultUrl.trim() !== '' ? { url: drafts.defaultUrl.trim() } : { scope: 'default' })}>{t('accountProxyTest')}</Button>
              {status.defaultProxy?.configured ? <Button type="button" size="sm" variant="outline" disabled={!writable || busyKey !== undefined} onClick={() => void saveDefault('')}>{t('accountProxyClear')}</Button> : null}
            </div>
          </div>
          {feedback.default ? <p className="codexAccountProxyFeedback" data-tone={feedback.default.tone} role="status">{feedback.default.text}</p> : null}
        </div>
        {(status.accounts ?? []).map(item => {
          const draft = drafts.accounts[item.id] ?? { primary: '', backup: '', primaryDirty: false, backupDirty: false }
          const displayName = typeof item.email === 'string' && item.email.length > 0 ? maskEmail(item.email) : item.label
          const hasPrimary = draft.primary.trim() !== '' || item.primary?.configured
          const hasBackup = draft.backup.trim() !== '' || item.backup?.configured
          const configured = item.primary?.configured || item.backup?.configured
          return <div key={item.id} className="codexAccountProxyGroup">
            <div className="codexAccountProxyHead">
              <strong>{displayName}{item.active ? ` · ${t('accountProxyActive')}` : ''}</strong>
              <span className="codexSubscriptionPreferenceHint">{item.primary?.configured ? t('accountProxyIsolated') : t('accountProxyInherit')}</span>
            </div>
            <div className="codexAccountProxyInputs">
              <label>
                <span>{t('accountProxyPrimary')}</span>
                <Input
                  className="codexSubscriptionInput"
                  aria-label={`${displayName} ${t('accountProxyPrimary')}`}
                  value={draft.primary}
                  placeholder={slotPlaceholder(item.primary, 'http://127.0.0.1:7891')}
                  disabled={!writable || busyKey !== undefined}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={event => updateAccountDraft(item.id, 'primary', event.currentTarget.value)}
                />
              </label>
              <label>
                <span>{t('accountProxyBackup')}</span>
                <Input
                  className="codexSubscriptionInput"
                  aria-label={`${displayName} ${t('accountProxyBackup')}`}
                  value={draft.backup}
                  placeholder={slotPlaceholder(item.backup, t('accountProxyBackupPlaceholder'))}
                  disabled={!writable || busyKey !== undefined}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={event => updateAccountDraft(item.id, 'backup', event.currentTarget.value)}
                />
              </label>
            </div>
            <div className="codexSubscriptionActions">
              <Button type="button" size="sm" variant="primary" disabled={!writable || busyKey !== undefined} onClick={() => void saveAccount(item, false)}>{t('accountProxySave')}</Button>
              <Button type="button" size="sm" variant="outline" disabled={busyKey !== undefined || !hasPrimary} onClick={() => void testProxy(item.id, draft.primary.trim() !== '' ? { url: draft.primary.trim() } : { scope: 'account', accountId: item.id, slot: 'primary' })}>{t('accountProxyTest')}</Button>
              {hasBackup ? <Button type="button" size="sm" variant="outline" disabled={busyKey !== undefined} onClick={() => void testProxy(item.id, draft.backup.trim() !== '' ? { url: draft.backup.trim() } : { scope: 'account', accountId: item.id, slot: 'backup' })}>{t('accountProxyTestBackup')}</Button> : null}
              {configured ? <Button type="button" size="sm" variant="outline" disabled={!writable || busyKey !== undefined} onClick={() => void saveAccount(item, true)}>{t('accountProxyClear')}</Button> : null}
            </div>
            {feedback[item.id] ? <p className="codexAccountProxyFeedback" data-tone={feedback[item.id].tone} role="status">{feedback[item.id].text}</p> : null}
          </div>
        })}
      </> : null}
    </div>
  </details>
}
