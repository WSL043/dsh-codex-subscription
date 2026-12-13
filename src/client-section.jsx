import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { PROJECT_URL, useAccountStatusSnapshot, usePreferenceSnapshot } from './client-shared.js'
import { Button } from './client-primitives.jsx'
import { CreatePage, FeatureOverview, ModelsPage, MorePage, QuotaSettingsCard, ToolsPage } from './client-pages.jsx'
import { composerPredictionAccountKey } from './composer-prediction-controller.js'
import { AccountCard, AccountFailureCard, useApiAccount } from './client-account.jsx'
import { PickerModelsPreference } from './client-preferences.jsx'
import { UsageCard } from './client-usage.jsx'
/** The tab bar sticks to the top while the page scrolls under it, so it must paint the dialog's own background (which differs per theme). */
function useBackdropOf(ref) {
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return undefined
    // Let the browser decode computed CSS colors, including color(srgb …),
    // rather than assuming their channels are 0–255 rgb() numbers.
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return undefined
    const paint = () => {
      let parent = node.parentElement
      while (parent) {
        const colour = getComputedStyle(parent).backgroundColor
        context.clearRect(0, 0, 1, 1)
        context.fillStyle = colour
        context.fillRect(0, 0, 1, 1)
        const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data
        // Preserve the ancestor's color but make the sticky surface opaque so
        // scrolling text cannot bleed through a translucent host background.
        if (alpha > 0) { node.style.background = `rgb(${red}, ${green}, ${blue})`; return }
        parent = parent.parentElement
      }
      node.style.background = ''
    }
    paint()
    const watcher = new MutationObserver(paint)
    watcher.observe(document.documentElement, { attributes: true })
    watcher.observe(document.body, { attributes: true })
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    media?.addEventListener?.('change', paint)
    return () => { watcher.disconnect(); media?.removeEventListener?.('change', paint) }
  }, [ref])
}

/** One place for what is wrong right now, whichever page the user is on. */
function Notices({ preference, t, tab, signedIn, go }) {
  const snapshot = usePreferenceSnapshot(preference)
  const items = []
  if (snapshot.error) items.push(<p key="failed" className="codexSubscriptionError" role="alert">{t('preferenceFailed')} <button type="button" onClick={() => { void preference.retry() }}>{t('preferenceRetry')}</button></p>)
  if (snapshot.restartRequired) items.push(<p key="restart" className="codexSubscriptionNotice" role="status">{t('settingsRestartRequired')}</p>)
  if (snapshot.hostReadOnly) items.push(<p key="readonly" className="codexSubscriptionNotice" role="status">{t('settingsReadonly')}</p>)
  if (signedIn === false && tab !== 'start') items.push(<p key="signin" className="codexSubscriptionNotice" role="status">{t('needSignIn')} <button type="button" onClick={() => go('start')}>{t('needSignInGo')}</button></p>)
  return items.length === 0 ? null : <div className="codexSubscriptionNotices">{items}</div>
}

export function ProjectLink({ t }) {
  return <Button variant="outline" size="sm" title={t('projectHomepage')} onClick={() => window.open(PROJECT_URL, '_blank', 'noopener,noreferrer')}>GitHub</Button>
}

/** The host owns the header and its layout; contribute only to our bundle. */
export function ProjectAction({ subject, t }) {
  return subject?.kind === 'bundle' && subject.pkg.name === 'dsh-codex-subscription' ? <ProjectLink t={t} /> : null
}

const noSelection = () => undefined
const noSubscription = () => noSelection

export function CodexSection({ preference, rpc, accountStatus, t, diagnostics, defaultModel, embedded = false, close, openSubagentBundle, webSettingsContext }) {
  const [tab, setTab] = useState('start')
  const [visited, setVisited] = useState(() => new Set(['start']))
  // Defer unused panels, then retain their drafts and in-progress operations.
  const selectTab = value => {
    setVisited(current => current.has(value) ? current : new Set([...current, value]))
    setTab(value)
  }
  const tabsRef = useRef(null)
  useBackdropOf(tabsRef)
  const id = useId()
  const tabs = ['start', 'models', 'tools', 'create', 'more']
  const accountSnapshot = useAccountStatusSnapshot(accountStatus)
  const account = accountSnapshot.account
  const [resetKey, setResetKey] = useState(0)
  const subscription = account?.authenticated === true
  const selection = useSyncExternalStore(defaultModel?.subscribe ?? noSubscription, defaultModel?.getSnapshot ?? noSelection)
  const remembered = useRef(new Map())
  useEffect(() => {
    if (selection?.model) remembered.current.set(selection.provider, selection.model)
  }, [selection?.provider, selection?.model])
  const [switchFailed, setSwitchFailed] = useState()
  const [switching, setSwitching] = useState(false)
  const api = useApiAccount(rpc, () => {
    setSwitchFailed(undefined)
    if (preference.getSnapshot().image26ViaApi) void preference.load()
  })
  // Signing in stores a credential, not permission to move a running chat or replace
  // an unrelated DSH default. Only an explicit account switch writes a new route.
  const apiDefault = selection?.provider === 'openai-api-key'
  api.active = api.state?.configured === true && apiDefault
  // An API-only account can manage its models even while an unrelated DSH default is in use.
  api.useCatalog = api.active || (!subscription && api.state?.configured === true)
  api.missingDefault = apiDefault && api.state?.configured === false
  api.switchToSubscription = apiDefault || (api.state?.configured && selection?.provider !== 'openai-codex')
  api.switching = switching || selection?.saving === true
  api.switchFailed = switchFailed?.message
  api.select = async useApi => {
    if (api.switching || api.busy) return false
    setSwitching(true); setSwitchFailed(undefined)
    try {
      const provider = useApi ? 'openai-api-key' : 'openai-codex'
      if (!useApi) await preference.refreshModels()
      const profile = preference.getSnapshot()
      // A superseded or failed refresh may still show the previous subscription's models.
      if ((profile.status && profile.status !== 'ready') || profile.saving || (!useApi && (profile.modelError || profile.modelsLoading))) {
        setSwitchFailed({ message: 'defaultModelFailed' })
        return false
      }
      const models = useApi ? api.state?.models : profile.availableModels
      const hidden = useApi ? profile.apiDisabledModels : profile.disabledModels
      const visible = models?.filter(model => !hidden?.includes(model.id)) ?? []
      const target = visible.find(model => model.id === remembered.current.get(provider))
        ?? visible.find(model => model.id === selection?.model) ?? visible[0]
      if (!target) {
        setSwitchFailed(models?.length ? { message: 'modelsHidden', provider } : { message: useApi ? 'apiModelsEmpty' : 'defaultModelNoCatalog' })
        return false
      }
      if (await defaultModel?.select(target.id, provider)) return true
      setSwitchFailed({ message: 'defaultModelFailed' })
      return false
    } catch { setSwitchFailed({ message: 'defaultModelFailed' }); return false }
    finally { setSwitching(false) }
  }
  const setAccount = accountStatus.acceptAccount
  const accountChanged = () => {
    setResetKey(value => value + 1)
    void preference.refreshModels()
  }
  useEffect(() => {
    void accountStatus.load()
    void preference.load()
    void defaultModel?.load()
  }, [accountStatus, preference, defaultModel])
  useEffect(() => { if (subscription) void preference.refreshModels() }, [subscription, preference])
  return <section className="codexSubscription" data-embedded={embedded || undefined}>
    {embedded ? null : <div className="codexSubscriptionHead"><h2>{t('title')}</h2><ProjectLink t={t} /></div>}
    <div className="codexSettingsTabs" ref={tabsRef} role="tablist" aria-label={t('title')}>
      {tabs.map((value, index) => <button key={value} type="button" role="tab" id={`${id}-${value}-tab`} aria-controls={`${id}-${value}`} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1}
        onClick={() => selectTab(value)} onKeyDown={event => {
          const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
          if (next < 0) return
          event.preventDefault(); selectTab(tabs[next]); document.getElementById(`${id}-${tabs[next]}-tab`)?.focus()
        }}>{t(`settingsTab_${value}`)}</button>)}
    </div>
    <Notices preference={preference} t={t} tab={tab} signedIn={account === undefined || !api.state ? undefined : subscription || api.state.authenticated} go={selectTab} />
    <div className="codexFlat" role="tabpanel" id={`${id}-start`} aria-labelledby={`${id}-start-tab`} hidden={tab !== 'start'}>
    {accountSnapshot.status === 'error' ? <AccountFailureCard accountStatus={accountStatus} snapshot={accountSnapshot} t={t} rpc={rpc} onRecovered={accountChanged} /> : null}
    <AccountCard rpc={rpc} t={t} account={account} setAccount={setAccount} onSignedOut={accountChanged} api={api} active={tab === 'start'} revision={resetKey} />
    {switchFailed?.provider ? <PickerModelsPreference key={switchFailed.provider} preference={preference} t={t}
      apiModels={switchFailed.provider === 'openai-api-key' ? api.state?.models : undefined} /> : null}
    {!subscription || api.active ? null : <UsageCard key={resetKey} rpc={rpc} t={t} signedIn={account.authenticated === true} resetKey={resetKey} preference={preference} />}
    {subscription && !api.active ? <QuotaSettingsCard preference={preference} t={t} /> : null}
    <FeatureOverview preference={preference} t={t} go={selectTab} webSettingsContext={webSettingsContext} />
    </div>
    <div className="codexFlat" role="tabpanel" id={`${id}-models`} aria-labelledby={`${id}-models-tab`} hidden={tab !== 'models'}>{visited.has('models') && <ModelsPage api={api} preference={preference} t={t} defaultModel={defaultModel}
      rpc={rpc} active={tab === 'models'} accountKey={composerPredictionAccountKey(accountSnapshot)} />}</div>
    <div className="codexFlat" role="tabpanel" id={`${id}-tools`} aria-labelledby={`${id}-tools-tab`} hidden={tab !== 'tools'}>{visited.has('tools') && <ToolsPage preference={preference} rpc={rpc} t={t} accountSnapshot={accountSnapshot} retryAccount={accountStatus.retry} active={tab === 'tools'} webSettingsContext={webSettingsContext}
      openSubagentBundle={openSubagentBundle && (() => { openSubagentBundle(); if (!embedded) close?.() })} />}</div>
    <div className="codexFlat" role="tabpanel" id={`${id}-create`} aria-labelledby={`${id}-create-tab`} hidden={tab !== 'create'}>{visited.has('create') && <CreatePage preference={preference} t={t} signedIn={accountSnapshot.status === 'ready' && account?.authenticated === true} apiConfigured={api.state?.authenticated === true} />}</div>
    <div className="codexFlat" role="tabpanel" id={`${id}-more`} aria-labelledby={`${id}-more-tab`} hidden={tab !== 'more'}>{visited.has('more') && <MorePage preference={preference} rpc={rpc} t={t} diagnostics={diagnostics} active={tab === 'more'} />}</div>
  </section>
}
