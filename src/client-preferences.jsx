import { accountNames } from './account-names.js'
import { previewBudget } from './context-budget.js'
import { MagnifyingGlassIcon, PhotoIcon, SpeakerWaveIcon } from '@heroicons/react/24/outline'
import { useDateTime } from './client-date-time.js'
import { Hint, SettingsLabel } from './client-hint.jsx'
import { ConnectorDefaults } from './client-connector-routing.jsx'
import { Radios, SwitchRow } from './client-preferences-shared.jsx'
import { CapabilityPreferences } from './capability-preferences.jsx'
import { WebProviderSettings, useWebProviderForm } from './client-web-provider-settings.jsx'
import { DefaultModelPreference } from './default-model-preferences.jsx'
import { RuntimeManagement } from './client-runtime-management.jsx'
import { RemoteControlCard } from './client-remote-control.jsx'
import { VoiceCallCard } from './client-voice-call.jsx'
import { FetchOrderPreference } from './client-fetch-order.jsx'
export { FetchOrderPreference } from './client-fetch-order.jsx'
import { useId, useEffect, useRef, useState } from 'react'
import { Button, IconChevronDownOutline14, Input, Menu, Switch } from './client-primitives.jsx'
import { effectiveInputImageDetail, ACCOUNT_FAILOVER_FIELD, ACCOUNT_FAILOVER_THRESHOLD_FIELD, AUTO_QUOTA_RETRY_FIELD, normalizeAccountFailoverThreshold, validAccountFailoverThreshold, CONNECTORS_FIELD, CONNECTOR_ACCOUNT_FIELD, CONNECTOR_MODES, REASONING_SUMMARY_FIELD, REASONING_SUMMARIES, RETRY_POLICY_FIELD, RETRY_POLICIES, CONTEXT_MODE_CUSTOM, CONTEXT_MODE_EXTENDED, CONTEXT_MODE_FIELD, CONTEXT_MODE_STANDARD, DISABLED_MODELS_FIELD, clampModelContext, INPUT_IMAGE_DETAIL_FIELD, INPUT_IMAGE_DETAILS, STREAM_IDLE_TIMEOUT_MINUTES_FIELD, STREAM_IDLE_TIMEOUT_MINUTES, MIN_CUSTOM_CONTEXT_WINDOW, formatContextWindow, parseContextWindow, QUICK_QUOTA_MODE_BAR, QUICK_QUOTA_MODE_FORECAST, QUICK_QUOTA_MODE_FIELD, QUICK_QUOTA_MODE_OFF, QUICK_QUOTA_MODE_PERCENT, SEARCH_PROVIDER_AUTO, SEARCH_PROVIDER_CODEX, SEARCH_PROVIDER_DSH, SEARCH_PROVIDER_FIELD } from './settings-contract.js'
import { reconcileContextDrafts } from './context-draft-state.js'
import { draftStep, toggleModelId } from './picker-draft.js'
import { accountStatusErrorText, fill, usePreferenceSnapshot } from './client-shared.js'
export function QuickQuotaPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  const labels = { [QUICK_QUOTA_MODE_OFF]: 'quickQuotaOff', [QUICK_QUOTA_MODE_PERCENT]: 'quickQuotaPercent', [QUICK_QUOTA_MODE_BAR]: 'quickQuotaBar' }
  return <div className="codexSubscriptionPreference">
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={snapshot.quickQuotaMode === QUICK_QUOTA_MODE_FORECAST ? t('quickQuotaForecastHint') : undefined}>{t('quickQuotaSetting')}</SettingsLabel></div>
    <Radios snapshot={snapshot} preference={preference} field={QUICK_QUOTA_MODE_FIELD}
      values={[QUICK_QUOTA_MODE_OFF, QUICK_QUOTA_MODE_PERCENT, QUICK_QUOTA_MODE_BAR, QUICK_QUOTA_MODE_FORECAST]}
      name="codex-subscription-quota-mode" label={t('quickQuotaSetting')} disabled={!writable}
      text={value => value === QUICK_QUOTA_MODE_FORECAST ? <>{t('quickQuotaForecast')} <small>{t('quickQuotaBeta')}</small></> : t(labels[value])} />
  </div>
}

export function AutoQuotaRetryPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  return <SwitchRow t={t} title={t('autoQuotaRetry')} description={t('autoQuotaRetryHint')} state="autoQuotaRetry"
    loaded={snapshot.status === 'ready'} checked={snapshot.autoQuotaRetry} disabled={!writable}
    onChange={next => { void preference.set({ [AUTO_QUOTA_RETRY_FIELD]: next }) }} />
}

export function AccountFailoverPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  return <SwitchRow t={t} title={t('accountFailover')} description={[t('scopeSessions'),t('accountFailoverHint')].join(' · ')} state="accountFailover"
    loaded={snapshot.status === 'ready'} checked={snapshot.accountFailover} disabled={!writable}
    onChange={next => { void preference.set({ [ACCOUNT_FAILOVER_FIELD]: next }) }} />
}

export function AccountFailoverThresholdPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  const savedThreshold = normalizeAccountFailoverThreshold(snapshot.accountFailoverThreshold)
  const [draft, setDraft] = useState(String(savedThreshold))
  const [invalid, setInvalid] = useState(false)
  const inputRef = useRef(null)
  const thresholdId = useId()
  useEffect(() => { setDraft(String(savedThreshold)); setInvalid(false) }, [savedThreshold])
  const thresholdDisabled = !writable || snapshot.saving || snapshot.accountFailover !== true
  const saveThreshold = () => {
    if (inputRef.current?.validity?.badInput) { setInvalid(true); return }
    const trimmed = draft.trim()
    const value = trimmed === '' ? 0 : Number(trimmed)
    if (!validAccountFailoverThreshold(value)) { setInvalid(true); return }
    setInvalid(false)
    if (trimmed === '') setDraft('0')
    if (value !== savedThreshold) void preference.set({ [ACCOUNT_FAILOVER_THRESHOLD_FIELD]: value })
  }
  const thresholdHint = savedThreshold > 0
    ? fill(t('accountFailoverThresholdActive'), { used: savedThreshold, remaining: 100 - savedThreshold })
    : t('accountFailoverThresholdOff')
  return <div className="codexSubscriptionPreference codexAccountFailoverThreshold" data-disabled={thresholdDisabled || undefined}>
    <div className="codexSubscriptionPreferenceCopy">
      <SettingsLabel as="label" htmlFor={thresholdId} description={t('accountFailoverThresholdHint')}>{t('accountFailoverThreshold')}</SettingsLabel>
      {snapshot.status === 'ready' ? <Hint>{thresholdHint}</Hint> : null}
      {invalid ? <span className="codexSubscriptionError" role="alert">{t('accountFailoverThresholdInvalid')}</span> : null}
    </div>
    <div className="codexAccountFailoverThresholdInput">
      <Input ref={inputRef} id={thresholdId} type="number" min={0} max={99} step={1}
        aria-label={t('accountFailoverThreshold')} aria-invalid={invalid}
        value={draft} disabled={thresholdDisabled}
        onChange={event => setDraft(event.currentTarget.value)}
        onBlur={saveThreshold}
        onKeyDown={event => { if (event.key === 'Enter') saveThreshold() }} />
      <span>%</span>
    </div>
  </div>
}

export function SearchProviderPreference({ preference, t, webSettingsContext }) {
  const snapshot = usePreferenceSnapshot(preference)
  const web = useWebProviderForm(webSettingsContext)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  const hint = snapshot.searchProvider === SEARCH_PROVIDER_DSH ? 'searchDshHint' : snapshot.searchProvider === SEARCH_PROVIDER_CODEX ? 'searchCodexHint' : 'searchAutoHint'
  if (snapshot.webProvidersManagedByDsh) return <div className="codexSubscriptionSearch">
    <WebProviderSettings ctx={webSettingsContext} t={t} />
    <CapabilityPreferences preference={preference} t={t} section="search"
      showSearchOptions={['codex-subscription', 'codex-subscription-auto'].includes(web.value?.searchProvider)} />
  </div>
  return <div className="codexSubscriptionSearch">
    <div className="codexSubscriptionPreference">
      <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t(hint)}>{t('searchTitle')}</SettingsLabel>{snapshot.status === 'ready' ? <Hint>{t(`searchState_${snapshot.searchProvider}`)}</Hint> : null}</div>
      <Radios snapshot={snapshot} preference={preference} field={SEARCH_PROVIDER_FIELD}
        values={[SEARCH_PROVIDER_AUTO, SEARCH_PROVIDER_DSH, SEARCH_PROVIDER_CODEX]}
        className="codexSubscriptionSearchChoices codexSubscriptionQuotaModes"
        name="codex-subscription-search-provider" label={t('searchTitle')} disabled={!writable}
        text={value => value === SEARCH_PROVIDER_DSH ? 'DSH' : value === SEARCH_PROVIDER_CODEX ? 'Codex' : t('searchAuto')} />
    </div>
    <CapabilityPreferences preference={preference} t={t} section="search" />
  </div>
}

export function InputImageDetailPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  const requested = snapshot[INPUT_IMAGE_DETAIL_FIELD]
  const downgraded = (snapshot.availableModels ?? []).filter(model => model.image && requested && effectiveInputImageDetail(requested, model) !== requested)
  return <div className="codexSubscriptionPreference">
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('inputImageDetailHint')}>{t('inputImageDetail')}</SettingsLabel>
      {downgraded.length > 0 && <Hint>{downgraded.map(m => m.name).join(', ')} · {t('inputImageDetail_' + requested)} → {t('inputImageDetail_' + effectiveInputImageDetail(requested, downgraded[0]))}</Hint>}
    </div>
    <Radios snapshot={snapshot} preference={preference} field={INPUT_IMAGE_DETAIL_FIELD} values={INPUT_IMAGE_DETAILS}
      name="codex-input-image-detail" label={t('inputImageDetail')} disabled={!writable}
      text={value => t(`inputImageDetail_${value}`)} />
  </div>
}

export function ReasoningSummaryPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  return <div className="codexSubscriptionPreference">
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('reasoningSummaryHint')}>{t('reasoningSummary')}</SettingsLabel></div>
    <Radios snapshot={snapshot} preference={preference} field={REASONING_SUMMARY_FIELD} values={REASONING_SUMMARIES}
      name="codex-reasoning-summary" label={t('reasoningSummary')} disabled={!writable}
      text={value => t(`reasoningSummary_${value}`)} />
  </div>
}

export function ReasoningCachePreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  const blocked = snapshot.compactionMode === 'cloud' || snapshot.retryPolicy === 'unlimited'
  const hint = snapshot.compactionMode === 'cloud' ? 'reasoningCacheCloud' : snapshot.retryPolicy === 'unlimited' ? 'reasoningCacheRetry' : 'reasoningCacheHint'
  return <SwitchRow t={t} title={t('reasoningCache')} description={t('reasoningCacheHint')}
    loaded={snapshot.status === 'ready'} checked={snapshot.reasoningCache === 'on'}
    disabled={!writable || snapshot.saving || blocked && snapshot.reasoningCache !== 'on'}
    stateText={t(blocked ? hint : `state_reasoningCache_${snapshot.reasoningCache}`)}
    onChange={next => { void preference.set({ reasoningCache: next ? 'on' : 'off' }) }} />
}

export function CompactionPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const enabled = snapshot.compactionMode === 'cloud'
  return <SwitchRow t={t} title={t('compactionTitle')} beta description={t('compactionHint')}
    loaded={snapshot.status === 'ready'} checked={enabled}
    disabled={snapshot.status !== 'ready' || !snapshot.writable || snapshot.saving}
    stateText={t(`state_compaction_${enabled ? 'on' : 'off'}`)}
    onChange={next => { void preference.set({ compactionMode: next ? 'cloud' : 'dsh' }) }} />
}

export function RetryPolicyPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  return <div className="codexSubscriptionPreference">
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('retryPolicyHint')}>{t('retryPolicy')}</SettingsLabel></div>
    <Radios snapshot={snapshot} preference={preference} field={RETRY_POLICY_FIELD} values={RETRY_POLICIES}
      name="codex-retry-policy" label={t('retryPolicy')} disabled={!writable}
      text={value => t(`retryPolicy_${value}`)} />
  </div>
}

function ConnectorAccountPreference({ preference, t, value, accountSnapshot, retryAccount, writable, saving, active }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const account = accountSnapshot.status === 'ready' ? accountSnapshot.account : undefined
  const hasRoster = Array.isArray(account?.accounts)
  const accounts = hasRoster ? account.accounts.filter(candidate => typeof candidate?.id === 'string' && candidate.id !== '') : []
  const labels = accountNames(accounts, t)
  const choices = accounts.map((candidate, index) => ({
    id: candidate.id, active: candidate.active === true, label: labels[index],
  }))
  const activeAccount = choices.find(candidate => candidate.active)
  const fixedAccount = value === '' ? undefined : choices.find(candidate => candidate.id === value)
  const missing = value !== '' && !fixedAccount && (hasRoster || account?.authenticated === false)
  const rosterError = accountSnapshot.status === 'error'
  const retrying = rosterError && accountSnapshot.retrying === true
  const pending = accountSnapshot.status === 'loading' || retrying
  const unknown = value !== '' && !fixedAccount && !missing && !pending && !rosterError
  const current = activeAccount?.label ?? t(pending ? 'featureLoading' : account?.authenticated === false ? 'disconnected' : 'connectorAccountUnknown')
  const title = t('connectorAccountTitle')
  const follow = t('connectorAccountFollow')
  const selected = value === '' ? follow : fixedAccount?.label ?? t(missing ? 'connectorAccountMissing' : 'connectorAccountSaved')
  const items = [{ id: '', label: follow }, ...choices.map(candidate => ({
    id: candidate.id, label: candidate.active ? t('connectorAccountActiveOption').replace('{label}', () => candidate.label) : candidate.label,
  }))]
  if (value !== '' && !fixedAccount) items.push({ id: value, label: selected, disabled: true })
  const status = missing ? t('connectorAccountMissingHint') : unknown ? t('connectorAccountUnknownHint') : undefined
  useEffect(() => { if (!active || !writable) setOpen(false) }, [active, writable])
  return <div className="codexSubscriptionPreference codexConnectorAccount">
    <div className="codexSubscriptionPreferenceCopy">
      <SettingsLabel>{title}</SettingsLabel>
      <span id={`${id}-current`} className="codexSubscriptionPreferenceHint">{t('connectorAccountCurrent').replace('{account}', () => current)}</span>
    </div>
    <Menu open={open && active && writable} items={items} selectedId={value} onClose={() => setOpen(false)} align="end" onSelect={next => {
      setOpen(false)
      if (active && writable && next !== value && (next === '' || choices.some(candidate => candidate.id === next))) {
        void preference.set({ [CONNECTOR_ACCOUNT_FIELD]: next })
      }
    }} anchor={<button type="button" className="codexSubscriptionContextTrigger" aria-label={`${title}: ${selected}`} aria-expanded={open && active && writable}
      aria-describedby={[`${id}-current`, (status || rosterError) && `${id}-status`, `${id}-disclosure`].filter(Boolean).join(' ')} aria-busy={saving || undefined}
      aria-disabled={saving || undefined} disabled={!writable && !saving} onClick={event => {
        if (!active || !writable) { event.preventDefault(); return }
        setOpen(previous => !previous)
      }}><span>{selected}</span><IconChevronDownOutline14 /></button>} />
    {status ? <span id={`${id}-status`} className="codexSubscriptionModeNote" role="status">{status}</span> : null}
    {rosterError ? <div className="codexConnectorRecovery">
      <span id={`${id}-status`} role={retrying ? 'status' : 'alert'}>{retrying ? t('accountRetrying') : accountStatusErrorText(accountSnapshot.error, t)}</span>
      {retryAccount ? <Button type="button" variant="outline" size="sm" aria-busy={retrying || undefined} disabled={retrying} onClick={() => { void retryAccount() }}>{t('accountRetry')}</Button> : null}
    </div> : null}
    <span id={`${id}-disclosure`} className="codexSubscriptionPreferenceHint">{t('connectorAccountDisclosure')}</span>
  </div>
}

export function ConnectorsPreference({ preference, t, accountSnapshot, retryAccount, active = true }) {
  const radioId = useId()
  const snapshot = usePreferenceSnapshot(preference)
  const label = <SettingsLabel description={t('connectorsHint')}>{t('connectors')}</SettingsLabel>
  if (snapshot.status !== 'ready') {
    const loading = snapshot.status === 'loading'
    return <div className="codexSubscriptionPreference codexSubscriptionConnectors" aria-busy={loading || undefined}>
      <div className="codexSubscriptionPreferenceCopy">{label}
        <span className="codexSubscriptionPreferenceHint" role={loading ? 'status' : 'alert'}>{t(loading ? 'connectorSettingsLoading' : 'connectorSettingsUnavailable')}</span>
      </div>
      {loading ? null : <Button type="button" variant="outline" size="sm" onClick={() => { void preference.retry() }}>{t('preferenceRetry')}</Button>}
    </div>
  }
  const writable = snapshot.writable === true && !snapshot.saving
  const value = snapshot[CONNECTOR_ACCOUNT_FIELD] ?? ''
  const mode = snapshot[CONNECTORS_FIELD]
  const modeNote = t(`connectorsMode_${mode}`)
  const modeDescription = value !== '' && (mode === 'ask' || mode === 'write')
    ? `${modeNote} ${t('connectorAccountWriteDestination')}`
    : modeNote
  return <>
    <div className="codexSubscriptionPreference codexSubscriptionConnectors">
      <div className="codexSubscriptionPreferenceCopy">{label}</div>
      <Radios snapshot={snapshot} preference={preference} field={CONNECTORS_FIELD} values={CONNECTOR_MODES}
        name="codex-connectors" label={t('connectors')} ariaDescribedBy={`${radioId}-mode`}
        disabled={snapshot.saving} text={choice => t(`connectors_${choice}`)}
        onSelect={choice => { if (writable && choice !== mode) void preference.set({ [CONNECTORS_FIELD]: choice }) }} />
      <span id={`${radioId}-mode`} className="codexSubscriptionModeNote" data-danger={mode === 'write' || undefined} role="status">{modeDescription}</span>
      {snapshot.saving ? <span className="codexSubscriptionModeNote" role="status">{t('connectorSettingsSaving')}</span> : null}
    </div>
    <p className="codexSubscriptionPreferenceHint"><strong>OpenAI Sound</strong> · {t('soundHint')}</p>
    {accountSnapshot ? <ConnectorAccountPreference preference={preference} t={t} value={value} accountSnapshot={accountSnapshot} retryAccount={retryAccount} writable={writable} saving={snapshot.saving} active={active} /> : null}
    <ConnectorDefaults preference={preference} snapshot={snapshot} accountSnapshot={accountSnapshot} t={t} />
  </>
}

export function StreamIdleTimeoutPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  return <div className="codexSubscriptionPreference">
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('streamIdleTimeoutHint')}>{t('streamIdleTimeoutTitle')}</SettingsLabel></div>
    <Radios snapshot={snapshot} preference={preference} field={STREAM_IDLE_TIMEOUT_MINUTES_FIELD} values={STREAM_IDLE_TIMEOUT_MINUTES}
      name="codex-stream-idle-timeout" label={t('streamIdleTimeoutTitle')} disabled={!writable}
      text={value => t(`streamIdleTimeout_${value}`)} />
  </div>
}

/**
 * Show every account model while saving which entries the composer picker hides.
 * The controller ignores a write while another is saving, so quick toggles are kept
 * in a local draft and sent as one write once the previous one has settled.
 */
export function PickerModelsPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const ready = snapshot.status === 'ready' && (snapshot.writable === true || snapshot.saving === true)
  const [query, setQuery] = useState('')
  const [hiddenOnly, setHiddenOnly] = useState(false)
  const [inputMode, setInputMode] = useState('')
  const trigger = useRef(null)
  const listId = useId()
  const saved = snapshot.disabledModels
  const [draft, setDraft] = useState(saved)
  const [open, setOpen] = useState(false)
  const dirty = useRef(false)
  useEffect(() => {
    const step = draftStep({ dirty: dirty.current, writable: snapshot.writable === true, draft, saved })
    if (step === 'adopt') setDraft(saved)
    else if (step === 'save' || step === 'settled') dirty.current = false
    if (step === 'save') void preference.set({ [DISABLED_MODELS_FIELD]: draft })
  }, [draft, saved.join(' '), snapshot.writable])
  const toggle = modelId => {
    dirty.current = true
    setDraft(current => toggleModelId(current, modelId))
  }
  const shown = snapshot.availableModels.filter(model => !draft.includes(model.id)).length
  if (snapshot.availableModels.length === 0) return null
  const resetFilters = () => { setInputMode(''); setHiddenOnly(false); setQuery('') }
  const needle = query.trim().toLowerCase()
  const matches = snapshot.availableModels.filter(m => (!inputMode || m[inputMode]) &&
    (!hiddenOnly || draft.includes(m.id)) && (m.name + ' ' + m.id).toLowerCase().includes(needle))
  return <div className="codexSubscriptionPickerSetting" onKeyDown={event => {
    if (!open || event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (query) setQuery('')
    else { setOpen(false); trigger.current?.focus() }
  }}>
    <div className="codexSubscriptionPreference">
      <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={open ? undefined : t('pickerModelsHint')}>{t('pickerModelsTitle')}</SettingsLabel></div>
      <button ref={trigger} className="codexSubscriptionContextTrigger" type="button" aria-expanded={open}
        aria-label={t('pickerModelsTitle') + ' ' + shown + ' / ' + snapshot.availableModels.length}
        aria-controls={open ? listId : undefined} onClick={() => setOpen(value => !value)}><span>{shown} / {snapshot.availableModels.length}</span><IconChevronDownOutline14 /></button>
    </div>
    {open ? <div id={listId} className="codexSubscriptionPickerModels" role="group" aria-label={t('pickerModelsTitle')}>
      <div className="codexModelTools">
        <label className="dcsInput"><MagnifyingGlassIcon width={16} height={16} aria-hidden="true"/>
          <input type="search" value={query} aria-label={t('modelSearch')} placeholder={t('modelSearch')} onChange={e => setQuery(e.target.value)} />
        </label>
        <Button size="sm" disabled={!ready || !draft.length} onClick={() => {
          dirty.current = true; setDraft([]); resetFilters()
        }}>{t('showAllOptions')}</Button>
      </div>
      <div className="codexModelTools">
        <Radios snapshot={{writable:true, inputMode}} field="inputMode" values={['','image','audio']}
          name="codex-model-input" label={t('modelInput')} text={value => t(value === 'image' ? 'modelImage' : value === 'audio' ? 'modelAudio' : 'modelInput')}
          onSelect={setInputMode} />
        <div className="codexModelHidden">{t('filterHidden')}
          <Switch label={t('filterHidden')} checked={hiddenOnly} onChange={setHiddenOnly} />
        </div>
      </div>
      {!matches.length && <div className="codexModelEmpty" role="status">{t('emptyResults')}
        <Button size="sm" onClick={resetFilters}>{t('clearFilters')}</Button></div>}
      {matches.map(model => <div className="codexSubscriptionPickerModel" key={model.id}>
        <span className="codexModelName">{model.name}
          {model.id === 'gpt-reserve' && <Hint>Beta · {t('reserveLimit')}</Hint>}
          {draft.includes(model.id) && model.pinned && <Hint>{t(model.pinned === 'default' ? 'pinnedDefault' : 'pinnedSession')}</Hint>}
        </span>
        <span className="codexModelCapabilities">
          {model.image && <PhotoIcon width={15} height={15} title={t('modelImage')} aria-hidden={false} />}
          {model.audio && <SpeakerWaveIcon width={15} height={15} title={t('modelAudio')} aria-hidden={false} />}
          {model.recommended && <small title={t('defaultReasoningEffort_auto')}>{t('defaultReasoningEffort_' + model.recommended)}</small>}
        </span>
        <Switch checked={!draft.includes(model.id)} label={model.name} disabled={!ready} onChange={() => toggle(model.id)} />
      </div>)}
    </div> : null}
  </div>
}

function BudgetPreview({ model, draft, snapshot, t }) {
  const current = snapshot.customContextWindows[model.key]
  const window = Math.max(0, Math.min(model.maximum, Number(draft ?? current)))
  const percent = snapshot.availableModels?.find(item => item.id === model.key)?.contextPercent
  const budget = previewBudget(window, percent)
  if (!budget) return null
  const prior = previewBudget(current, percent)
  const format = n => n == null ? '—' : n.toLocaleString()
  const compare = field => (prior && prior[field] !== budget[field] ? format(prior[field]) + ' → ' : '') + format(budget[field])
  return <span className="codexBudgetPreview">
    <span>{t('contextEffective')} · {compare('effective')}</span>
    <span>{t('contextThreshold')} · {compare('threshold')}</span>
    <SettingsLabel description={t('contextReserveHint')}>{t('contextReserve')} · {format(budget.headroom)}</SettingsLabel>
  </span>
}

export function ContextWindowPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = snapshot.status === 'ready' && snapshot.writable === true
  const [menuOpen, setMenuOpen] = useState(false)
  const modelRows = snapshot.contextModels.filter(model => model.fixed !== true)
  const fixedRows = snapshot.contextModels.filter(model => model.fixed === true)
  const [drafts, setDrafts] = useState({})
  const previousSavedValues = useRef()
  const draftSeed = modelRows.map(model => `${model.key}\u0000${snapshot.customContextWindows[model.key]}`).join('\u0001')
  useEffect(() => {
    const savedValues = Object.fromEntries(modelRows.map(model => [model.key, String(snapshot.customContextWindows[model.key])]))
    const previous = previousSavedValues.current
    setDrafts(current => reconcileContextDrafts({
      modelRows,
      drafts: current,
      previousSavedValues: previous,
      savedValues,
    }))
    previousSavedValues.current = savedValues
  }, [draftSeed])
  const hint = snapshot.contextMode === CONTEXT_MODE_EXTENDED
    ? t('contextExtendedHint')
    : snapshot.contextMode === CONTEXT_MODE_CUSTOM
      ? t('contextCustomHint')
      : t('contextStandardHint')
  const commit = modelKey => {
    const parsed = parseContextWindow(drafts[modelKey])
    if (!Number.isInteger(parsed)) {
      setDrafts(current => ({ ...current, [modelKey]: String(snapshot.customContextWindows[modelKey]) }))
      return
    }
    const value = clampModelContext(parsed, modelRows.find(model => model.key === modelKey).maximum)
    setDrafts(current => ({ ...current, [modelKey]: String(value) }))
    if (value !== snapshot.customContextWindows[modelKey]) void preference.set({ customContextModels: { ...snapshot.customContextModels, [modelKey]: value } })
  }
  const contextModeItems = [
    { id: CONTEXT_MODE_STANDARD, label: t('contextStandard') },
    { id: CONTEXT_MODE_EXTENDED, label: t('contextExtended') },
    { id: CONTEXT_MODE_CUSTOM, label: t('contextCustom') },
  ]
  const selectedMode = contextModeItems.find(item => item.id === snapshot.contextMode)?.label ?? t('contextStandard')
  if (snapshot.contextModels.length === 0) return null
  return <div className="codexSubscriptionContext">
    <div className="codexSubscriptionContextHead">
      <div className="codexSubscriptionContextCopy"><SettingsLabel description={hint}>{t('contextTitle')}</SettingsLabel>{snapshot.status === 'ready' ? <Hint>{t(`contextState_${snapshot.contextMode}`)}</Hint> : null}</div>
      <Menu open={menuOpen} items={contextModeItems} selectedId={snapshot.contextMode} onSelect={value => { setMenuOpen(false); void preference.set({ [CONTEXT_MODE_FIELD]: value }) }} onClose={() => setMenuOpen(false)} align="end" side="bottom" portal compact anchor={<button className="codexSubscriptionContextTrigger" type="button" aria-label={t('contextTitle')} aria-haspopup="menu" aria-expanded={menuOpen} disabled={!writable} onClick={() => setMenuOpen(value => !value)}><span>{selectedMode}</span><IconChevronDownOutline14 /></button>} />
    </div>
    {snapshot.contextMode === CONTEXT_MODE_CUSTOM ? <div className="codexSubscriptionContextModels">{modelRows.map(model => <div className="codexSubscriptionContextModel" key={model.key}><span className="codexSubscriptionContextModelCopy"><strong>{model.label}</strong><progress aria-label={model.label} value={Math.max(0, Math.min(model.maximum, Number(drafts[model.key]) || 0))} max={model.maximum} /><span>{fill(t('contextMaximum'), { minimum: String(Math.min(MIN_CUSTOM_CONTEXT_WINDOW, model.maximum)), value: String(model.maximum) })}</span><BudgetPreview model={model} draft={drafts[model.key]} snapshot={snapshot} t={t} /></span><Input aria-label={`${model.label} ${t('contextTokens')}`} className="codexSubscriptionContextInput" type="number" inputMode="numeric" min={Math.min(MIN_CUSTOM_CONTEXT_WINDOW, model.maximum)} max={model.maximum} step={1} value={drafts[model.key] ?? ''} disabled={!writable} onChange={event => { const nextValue = event.currentTarget.value; setDrafts(current => ({ ...current, [model.key]: nextValue })) }} onBlur={() => commit(model.key)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></div>)}{fixedRows.map(model => <div className="codexSubscriptionContextModel" key={model.key}><span className="codexSubscriptionContextModelCopy"><strong>{model.label}</strong><span>{fill(t('contextFixed'), { value: formatContextWindow(model.maximum) })}</span></span><span className="codexSubscriptionContextHint">{formatContextWindow(model.maximum)}</span></div>)}</div> : null}
  </div>
}

/** The account catalog is the only model list: say why it is empty, and offer one refresh. */
/** The card heading with the model catalog's state and its refresh button on the same line, instead of a row of their own. */
export function ModelCatalogStatus({ preference, t, title }) {
  const { format } = useDateTime()
  const snapshot = usePreferenceSnapshot(preference)
  const online = snapshot.catalogStatus?.source === 'online'
  const cached = snapshot.catalogStatus?.source === 'cached'
  const { refresh: catalogRefresh } = snapshot.catalogStatus ?? {}
  const failed = snapshot.modelError || catalogRefresh === 'failed'
  const loading = snapshot.modelsLoading || catalogRefresh === 'refreshing'
  const message = loading ? 'catalogLoading' : snapshot.catalogStatus?.expired ? 'catalogExpired' : snapshot.modelError === 'timeout' ? cached || online ? 'catalogCachedTimeout' : 'catalogTimeout' : failed && cached ? 'catalogCachedFailed' : failed && !online ? 'catalogFailed' : online ? 'catalogOnline' : cached ? 'catalogCached' : 'catalogSignedOut'
  const changes = snapshot.catalogStatus?.changes
  return <><div className="codexModelsHead">
    {title ? <h3>{title}</h3> : null}
    <span className={failed && !online ? 'codexSubscriptionError' : 'codexSubscriptionPreferenceHint'} role={failed && !online ? 'alert' : undefined}><span>{t(message)}</span>
      {snapshot.catalogStatus?.asOf ? <time> · {format(snapshot.catalogStatus.asOf, 'full')}</time> : null}
    </span>
    {online || cached || catalogRefresh !== 'idle' ? <Button type="button" variant="outline" disabled={snapshot.modelsLoading} aria-busy={snapshot.modelsLoading} onClick={() => { void preference.refreshModels() }}>{t(snapshot.modelsLoading ? 'refreshing' : 'catalogRefresh')}</Button> : null}
  </div>
    {changes?.removed.includes('gpt-reserve') && !failed && !loading && <Hint>{t('reserveGone')}</Hint>}
    {changes && !failed && !loading && <div className="codexInlineStats" role="status">
      {changes.added.length > 0 && <span>{t('catalogAdded')} · {changes.added.join(', ')}</span>}
      {changes.removed.length > 0 && <span>{t('catalogRemoved')} · {changes.removed.join(', ')}</span>}
    </div>}
  </>
}

export function PreferencesCard({ preference, rpc, t, defaultModel, accountSnapshot, retryAccount, section = "display" }) {
  const snapshot = usePreferenceSnapshot(preference)
  return <div className={section === 'advanced' || section === 'interop' ? 'codexSubscriptionAdvancedPreferences' : 'codexSubscriptionCard codexSubscriptionPreferencesCard'} data-others-off={section === 'interop' && snapshot.otherModels === 'off' ? 'true' : undefined}>
    {snapshot.restartRequired ? <p className="codexSubscriptionError" role="status">{t('settingsRestartRequired')}</p> : null}
    {section === 'advanced' ? <>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('modelsSectionTitle')}>
        <h3>{t('modelsSectionTitle')}</h3>
        {defaultModel === undefined ? null : <>
          <DefaultModelPreference preference={preference} defaultModel={defaultModel} t={t} />
          <div className="codexSubscriptionDivider" />
        </>}
        <ModelCatalogStatus preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <PickerModelsPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <ContextWindowPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <InputImageDetailPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <ReasoningSummaryPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <ReasoningCachePreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <RetryPolicyPreference preference={preference} t={t} />
      </section>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('connectionTitle')}>
        <div className="codexSubscriptionPreference">
          <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('connectionHint')}>{t('connectionTitle')} <small>Beta</small></SettingsLabel>{snapshot.compactionMode === 'cloud' && snapshot.connectionMode === 'websocket' ? <Hint>{t('state_connection_cloud')}</Hint> : null}</div>
          <Radios snapshot={snapshot} preference={preference} field="connectionMode" values={['sse', 'websocket']}
            name="codex-connection-mode" label={t('connectionTitle')} text={value => value === 'sse' ? 'SSE' : 'WebSocket'} />
        </div>
        <div className="codexSubscriptionDivider" />
        <StreamIdleTimeoutPreference preference={preference} t={t} />
      </section>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('compactionTitle')}>
        <CompactionPreference preference={preference} t={t} />
      </section>
    </> : section === 'interop' ? <>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('otherModelsTitle')}>
        <div className="codexSubscriptionPreference">
          <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('otherModelsHint')}>{t('otherModelsTitle')}</SettingsLabel></div>
          <Radios snapshot={snapshot} preference={preference} field="otherModels" values={['on', 'off']}
            name="codex-other-models" label={t('otherModelsTitle')} text={value => t(`otherModels_${value}`)} />
        </div>
      </section>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" data-governed="true" aria-label={t('searchSectionTitle')}>
        <SearchProviderPreference preference={preference} t={t} />
      </section>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" data-governed="true" aria-label={t('fetchTitle')}>
        <FetchOrderPreference preference={preference} t={t} />
      </section>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" data-governed="true" aria-label={t('connectors')}>
        <ConnectorsPreference preference={preference} t={t} accountSnapshot={accountSnapshot} retryAccount={retryAccount} />
      </section>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('reviewModelTitle')}>
        <div className="codexSubscriptionPreference">
          <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('reviewModelHint')}>{t('reviewModelTitle')} <small>Beta</small></SettingsLabel></div>
          <Radios snapshot={snapshot} preference={preference} field="reviewModel" values={['session', 'official']}
            name="codex-review-model" label={t('reviewModelTitle')} text={value => t(`reviewModel_${value}`)} />
        </div>
      </section>
      <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('subagentBackendTitle')}>
      <div className="codexSubscriptionPreference">
        <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('subagentBackendHint')}>{t('subagentBackendTitle')} <small>Beta</small></SettingsLabel>{!snapshot.subagentBackendAvailable ? <Hint>{t('subagentBackendUnavailable')}</Hint> : null}</div>
        <Radios snapshot={snapshot} preference={preference} field="subagentBackend" values={['dsh', 'codex']}
          name="codex-subagent-backend" label={t('subagentBackendTitle')} text={value => t(`subagentBackend_${value}`)}
          disabled={!snapshot.subagentBackendAvailable}
          disabledValues={snapshot.subagentRuntimeInstalled ? [] : ['codex']} />
      </div>
      <RuntimeManagement rpc={rpc} preference={preference} t={t} />
      </section>
      <VoiceCallCard rpc={rpc} preference={preference} snapshot={snapshot} t={t} />
      <RemoteControlCard rpc={rpc} preference={preference} snapshot={snapshot} t={t} />
    </> : <>
      <QuickQuotaPreference preference={preference} t={t} />
      <CapabilityPreferences preference={preference} t={t} section="quota" />
      <div className="codexSubscriptionDivider" />
      <AutoQuotaRetryPreference preference={preference} t={t} />
      <div className="codexSubscriptionDivider" />
      <AccountFailoverPreference preference={preference} t={t} />
    </>}
    {snapshot.error ? <div className="codexSubscriptionRecover" role="alert"><p className="codexSubscriptionError">{t('preferenceFailed')}</p><Button type="button" variant="outline" onClick={() => { void preference.retry() }}>{t('preferenceRetry')}</Button></div> : null}
  </div>
}
