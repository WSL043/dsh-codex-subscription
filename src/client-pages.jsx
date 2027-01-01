import { useInferenceAccount } from './client-inference-account.js'
import { LocalCheck } from './client-local-check.jsx'
import { WindowsSkydiveGuide } from './client-skydive-guide.jsx'
import { useEffect, useId, useState } from 'react'
import { Hint, SettingsLabel } from './client-hint.jsx'
import { Radios, SwitchRow } from './client-preferences-shared.jsx'
import { Button, Menu, Switch, IconChevronDownOutline14, IconChevronRightOutline14 } from './client-primitives.jsx'
import { isApproximateWindow, usePreferenceSnapshot, windowLabel } from './client-shared.js'
import { quotaCountdown, useDateTime, useMinuteClock } from './client-date-time.js'
import { useQuotaUsage } from './client-quota.jsx'
import { selectModelQuotaWindows } from './sidebar-quota.js'
import { quotaReadingIsStale } from './quota-forecast-view.js'
import { CapabilityPreferences } from './capability-preferences.jsx'
import { DefaultModelPreference } from './default-model-preferences.jsx'
import { DefaultReasoningEffortPreference } from './default-reasoning-preferences.jsx'
import { ComposerPredictionPreference } from './composer-prediction-preferences.jsx'
import { RuntimeManagement } from './client-runtime-management.jsx'
import { RemoteControlCard } from './client-remote-control.jsx'
import { VoiceCallCard } from './client-voice-call.jsx'
import { DiagnosticsCard } from './client-diagnostics.jsx'
import { StorageCard } from './client-storage.jsx'
import {
  AccountFailoverPreference, AccountFailoverThresholdPreference, AutoQuotaRetryPreference, CompactionPreference, ConnectorsPreference, ContextWindowPreference, InputImageDetailPreference, ModelCatalogStatus,
  PickerModelsPreference, QuickQuotaPreference, ReasoningCachePreference, ReasoningSummaryPreference, RetryPolicyPreference, SearchProviderPreference,
  StreamIdleTimeoutPreference, FetchOrderPreference,
} from './client-preferences.jsx'
import {
  CUSTOM_INSTRUCTIONS_FIELD, CUSTOM_INSTRUCTIONS_LIMIT, DATE_TIME_FORMAT_FIELD, DATE_TIME_FORMATS,
  OUTPUT_VERBOSITY_DEFAULT, OUTPUT_VERBOSITY_FIELD, OUTPUT_VERBOSITY_HIGH, OUTPUT_VERBOSITY_LOW, OUTPUT_VERBOSITY_MEDIUM,
  QUICK_QUOTA_MODE_OFF, SHOW_QUOTA_COUNTDOWN_FIELD, SPEED_SHORTCUT_FIELD, SPEED_SHORTCUT_STYLES, SPEED_MODE_FIELD, SPEED_MODE_FAST, SPEED_MODE_STANDARD, SPEED_MODE_ULTRAFAST,
} from './settings-contract.js'
import { IMAGE_MODELS, imageModelLabel as modelLabel, isExperimentalImageModel } from './image-models.js'
import { ImageChoice } from './image-preferences.jsx'
import { useWebProviderForm, webProviderTitle } from './client-web-provider-settings.jsx'

const ready = snapshot => snapshot.status === 'ready' && snapshot.writable === true

/** One feature in the overview: what it does, its on/off switch (or current state) and an arrow to the page that owns its options. */
export function FeatureRow({ t, title, summary, beta, checked, onChange, disabled, reason, status, onMore }) {
  return <div className="codexFeatureRow" data-off={checked === false || undefined} data-blocked={reason ? 'true' : undefined}>
    <div className="codexFeatureMain">
      <div className="codexFeatureCopy">
        <span className="codexFeatureTitle">{title}{beta ? <small>Beta</small> : null}</span>
        <span className="codexFeatureSummary">{reason ?? summary}</span>
      </div>
      {status !== undefined ? <span className="codexFeatureStatus">{status}</span> : null}
      {checked !== undefined ? <Switch checked={checked} label={title} disabled={disabled || Boolean(reason)} onChange={onChange} /> : null}
      {onMore ? <button type="button" className="codexFeatureMore" aria-label={`${title} · ${t('featureDetails')}`} onClick={onMore}><IconChevronRightOutline14 /></button> : <span className="codexFeatureMoreSpace" />}
    </div>
  </div>
}

/** The first thing a new user sees: every feature, what it does, and whether it is on. Options live on the page the arrow leads to. */
export function FeatureOverview({ preference, t, go, webSettingsContext }) {
  const snapshot = usePreferenceSnapshot(preference)
  const web = useWebProviderForm(webSettingsContext)
  const searchStatus = snapshot.webProvidersManagedByDsh
    ? (web.status === 'ready' ? webProviderTitle(web.value?.searchProvider, t) ?? t('searchAuto') : undefined)
    : `${t(`searchSource_${snapshot.searchProvider}`)} · ${t(`searchMode_${snapshot.searchMode}`)}`
  const writable = ready(snapshot)
  const set = patch => { void preference.set(patch) }
  const imagesOn = snapshot.imageGeneration || snapshot.imageEditing
  return <section className="codexSubscriptionCard codexFeatureOverview" aria-label={t('featureOverviewTitle')}>
    <h3>{t('featureOverviewTitle')}</h3>
    <FeatureRow t={t} title={t('featureSearchTitle')} summary={t('featureSearchSummary')} status={searchStatus} onMore={() => go('tools')} />
    <FeatureRow t={t} title={t('featureImageTitle')} summary={t('featureImageSummary')} checked={imagesOn} disabled={!writable}
      onChange={next => set({ imageGeneration: next, imageEditing: next })} onMore={() => go('create')} />
    <FeatureRow t={t} title={t('featureConnectorsTitle')} summary={t('featureConnectorsSummary')}
      checked={snapshot.status === 'ready' ? snapshot.connectors !== 'off' : undefined} disabled={!writable}
      onChange={next => set({ connectors: next ? 'read' : 'off' })} onMore={() => go('tools')} />
    <FeatureRow t={t} title={t('featureSketchTitle')} summary={t('featureSketchSummary')} beta checked={snapshot.imageSketch} disabled={!writable}
      reason={!imagesOn && !snapshot.imageSketch ? t('featureSketchNeedsImages') : undefined}
      onChange={next => set({ imageSketch: next })} onMore={() => go('create')} />
    <FeatureRow t={t} title={t('featureVoiceTitle')} summary={t('featureVoiceSummary')} checked={snapshot.voiceCall === 'on'} disabled={!writable}
      onChange={next => set({ voiceCall: next ? 'on' : 'off' })} onMore={() => go('more')} />
    <FeatureRow t={t} title={t('featureRemoteTitle')} summary={t('featureRemoteSummary')} beta checked={snapshot.remoteControl === 'on'} disabled={!writable}
      onChange={next => set({ remoteControl: next ? 'on' : 'off' })} onMore={() => go('more')} />
  </section>
}

/** Showing quota in the composer comes first; the alert only does something once there is something to look at. */
export function QuotaSettingsCard({ preference, t, rpc, active, signedIn }) {
  const snapshot = usePreferenceSnapshot(preference)
  const id = useId()
  const hidden = snapshot.quickQuotaMode === QUICK_QUOTA_MODE_OFF
  const enabled = snapshot.showQuotaCountdown
  // Follow the summary's active account, including automatic switches, without another poll.
  const { usage, error } = useQuotaUsage(rpc, false)
  const fresh = usage && !quotaReadingIsStale({ fetchedAt: usage.fetchedAt, refreshError: error !== undefined })
  const windows = enabled && signedIn && fresh ? selectModelQuotaWindows(usage) : []
  const now = useMinuteClock(active && enabled, windows.map(window => window.resetsAt))
  const example = !enabled ? t('quotaCountdownOff') : windows.map(({ windowSeconds, resetsAt }) => {
    const countdown = quotaCountdown(resetsAt, now, t)
    if (!countdown) return ''
    const label = isApproximateWindow(windowSeconds, 18_000) ? t('quotaCountdownFiveHours')
      : isApproximateWindow(windowSeconds, 604_800) ? t('quotaCountdownWeekly') : windowLabel(windowSeconds, t)
    return `${label}: ${countdown}`
  }).filter(Boolean).join('\n')
  const hintId = snapshot.status === 'ready' && example ? `${id}-example` : undefined
  return <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('quotaSettingsTitle')}>
    <h3>{t('quotaSettingsTitle')}</h3>
    <QuickQuotaPreference preference={preference} t={t} />
    <div className="codexSubscriptionDivider" />
    <div className="codexQuotaAlerts" data-disabled={hidden || undefined}>
      <CapabilityPreferences preference={preference} t={t} section="quota" disabled={hidden} />
      {hidden ? <p className="codexSubscriptionPreferenceHint">{t('quotaAlertsNeedDisplay')}</p> : null}
    </div>
    <div className="codexSubscriptionDivider" />
    <AutoQuotaRetryPreference preference={preference} t={t} />
    <div className="codexSubscriptionDivider" />
    <AccountFailoverPreference preference={preference} t={t} />
    <AccountFailoverThresholdPreference preference={preference} t={t} />
    <div className="codexSubscriptionDivider" />
    <div className="codexSubscriptionPreference codexTimePreference">
      <div className="codexSubscriptionPreferenceCopy">
        <SettingsLabel as="label" htmlFor={id}>{t('showQuotaCountdown')}</SettingsLabel>
        {hintId && <span className="codexSubscriptionPreferenceHint" id={hintId}>{example}</span>}
      </div>
      <Switch id={id} label={t('showQuotaCountdown')} checked={enabled} ariaDescribedBy={hintId}
        disabled={!ready(snapshot) || snapshot.saving} onChange={next => { void preference.set({ [SHOW_QUOTA_COUNTDOWN_FIELD]: next }) }} />
    </div>
  </section>
}

function OutputVerbosityPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const values = [OUTPUT_VERBOSITY_DEFAULT, OUTPUT_VERBOSITY_LOW, OUTPUT_VERBOSITY_MEDIUM, OUTPUT_VERBOSITY_HIGH]
  const label = { [OUTPUT_VERBOSITY_DEFAULT]: 'verbosityDefault', [OUTPUT_VERBOSITY_LOW]: 'verbosityLow', [OUTPUT_VERBOSITY_MEDIUM]: 'verbosityMedium', [OUTPUT_VERBOSITY_HIGH]: 'verbosityHigh' }
  return <div className="codexSubscriptionPreference">
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('verbosityPageHint')}>{t('verbosityTitle')}</SettingsLabel></div>
    <Radios snapshot={snapshot} preference={preference} field={OUTPUT_VERBOSITY_FIELD} values={values}
      name="codex-output-verbosity" label={t('verbosityTitle')} text={value => t(label[value])}
      disabled={snapshot.status !== 'ready'} />
  </div>
}

function SpeedPreference({ snapshot, preference, t }) {
  const ultrafast = snapshot.ultrafastModels.length > 0
  const values = [SPEED_MODE_STANDARD, SPEED_MODE_FAST]
  if (ultrafast || snapshot.speedMode === SPEED_MODE_ULTRAFAST) values.push(SPEED_MODE_ULTRAFAST)
  const labels = { [SPEED_MODE_STANDARD]: 'speedStandard', [SPEED_MODE_FAST]: 'speedFast', [SPEED_MODE_ULTRAFAST]: 'speedUltrafast' }
  return <div className="codexSubscriptionPreference codexComposerMenuOption">
    <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={ultrafast
      ? `${t('speedFastHint')} · ${t('speedUltrafastHint')}` : t('speedFastHint')}>{t('defaultSpeedTitle')}</SettingsLabel></div>
    <Radios snapshot={snapshot} preference={preference} field={SPEED_MODE_FIELD} values={values}
      name="codex-speed" label={t('defaultSpeedTitle')} text={value => t(labels[value])}
      disabledValues={ultrafast ? [] : [SPEED_MODE_ULTRAFAST]} />
  </div>
}

function CustomInstructionsPreference({ preference, snapshot, t }) {
  const id = useId()
  const [draft, setDraft] = useState(null)
  const saved = snapshot[CUSTOM_INSTRUCTIONS_FIELD]
  const value = draft ?? saved
  return <div className="codexCustomInstructions">
    <SettingsLabel as="label" htmlFor={id}>{t('customInstructionsTitle')}</SettingsLabel>
    <Hint>{t('customInstructionsHint')}</Hint>
    <textarea id={id} value={value} rows={3} maxLength={CUSTOM_INSTRUCTIONS_LIMIT}
      disabled={snapshot.status !== 'ready' || snapshot.hostReadOnly || snapshot.saving} onChange={event => setDraft(event.target.value)} />
    <div className="codexInlineStats">
      <small>{t('charactersLeft')} · {CUSTOM_INSTRUCTIONS_LIMIT - (value?.length ?? 0)}</small>
      {value && <button type="button" disabled={!ready(snapshot)} onClick={() => setDraft('')}>{t('clearDraftText')}</button>}
      {draft !== null && <button type="button" disabled={snapshot.saving} onClick={() => setDraft(null)}>↶ {t('imageUndo')}</button>}
    </div>
    <Button variant="outline" size="sm" disabled={!ready(snapshot) || value === saved}
      onClick={async () => { if (await preference.set({ [CUSTOM_INSTRUCTIONS_FIELD]: value })) setDraft(null) }}>
      {t('customInstructionsSave')} · {t('scopeSessions')}
    </Button>
  </div>
}

export function ModelsPage({ preference, t, defaultModel, rpc, active, accountKey }) {
  const snapshot = usePreferenceSnapshot(preference)
  const loaded = snapshot.status === 'ready'
  const customMenu = snapshot.composerModelPickerActive
  const menuLabels = { auto: 'composerMenuAuto', dsh: 'composerMenuDsh' }
  const menuSnapshot = snapshot.composerModelPicker === 'dsh' ? snapshot : { ...snapshot, composerModelPicker: 'auto' }
  return <div className="codexSubscriptionAdvancedPreferences">
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('modelsSectionTitle')}>
      <ModelCatalogStatus preference={preference} t={t} title={t('modelsSectionTitle')} />
      {defaultModel === undefined ? null : <><DefaultModelPreference preference={preference} defaultModel={defaultModel} t={t} /><div className="codexSubscriptionDivider" /></>}
      <DefaultReasoningEffortPreference preference={preference} t={t} />
    </section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('composerSettingsTitle')}>
      <h3>{t('composerSettingsTitle')}</h3>
      <div className="codexComposerMenuGroup" role="group" aria-label={t('legacyModelPicker')}>
        <div className="codexSubscriptionPreference">
          <div className="codexSubscriptionPreferenceCopy">
            <SettingsLabel description={t('legacyModelPickerHint')}>{t('legacyModelPicker')}</SettingsLabel>
            {loaded ? <Hint>{t(snapshot.pickerIssue === 'occupied' ? 'pickerConflict' : snapshot.pickerIssue === 'missing' ? 'pickerMissing' : customMenu ? 'composerMenuCustom' : 'composerMenuHost')}</Hint> : null}
          </div>
          <Radios snapshot={menuSnapshot} preference={preference} field="composerModelPicker" values={['auto', 'dsh']}
            name="codex-model-picker" label={t('legacyModelPicker')} text={value => t(menuLabels[value])} disabled={!loaded || snapshot.saving} />
        </div>
        {loaded ? <SpeedPreference snapshot={snapshot} preference={preference} t={t} /> : null}
        <div className="codexSubscriptionPreference codexComposerSpeedShortcutSetting">
          <div className="codexSubscriptionPreferenceCopy"><SettingsLabel>{t('speedShortcutTitle')}</SettingsLabel></div>
          <Radios snapshot={snapshot} preference={preference} field={SPEED_SHORTCUT_FIELD} values={SPEED_SHORTCUT_STYLES}
            name="codex-speed-shortcut" label={t('speedShortcutTitle')} text={value => t(`speedShortcut_${value}`)} />
        </div>
      </div>
      <PickerModelsPreference preference={preference} t={t} />
      <ComposerPredictionPreference preference={preference} t={t} rpc={rpc} active={active} accountKey={accountKey} />
    </section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('answerStyleTitle')}>
      <h3>{t('answerStyleTitle')}</h3>
      <ReasoningSummaryPreference preference={preference} t={t} />
      <div className="codexSubscriptionDivider" />
      <OutputVerbosityPreference preference={preference} t={t} />
      <div className="codexSubscriptionDivider" />
      <InputImageDetailPreference preference={preference} t={t} />
      <div className="codexSubscriptionDivider" />
      <CustomInstructionsPreference preference={preference} snapshot={snapshot} t={t} />
    </section>
    <details className="codexSubscriptionCard codexAdvancedFold">
      <summary>{t('advancedTitle')}<span>{t('advancedSummary')}</span></summary>
      <div className="codexAdvancedBody">
        <ContextWindowPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <ReasoningCachePreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <RetryPolicyPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <StreamIdleTimeoutPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <div className="codexSubscriptionPreference">
          <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('connectionHint')}>{t('connectionTitle')} <small>Beta</small></SettingsLabel>{snapshot.compactionMode === 'cloud' && snapshot.connectionMode === 'websocket' ? <Hint>{t('state_connection_cloud')}</Hint> : null}</div>
          <Radios snapshot={snapshot} preference={preference} field="connectionMode" values={['sse', 'websocket']} name="codex-connection-mode" label={t('connectionTitle')} text={value => t(`connection_${value}`)} />
        </div>
        <div className="codexSubscriptionDivider" />
        <CompactionPreference preference={preference} t={t} />
        <div className="codexSubscriptionDivider" />
        <div className="codexSubscriptionPreference">
          <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('reviewModelHint')}>{t('reviewModelTitle')} <small>Beta</small></SettingsLabel>
            {snapshot.reviewRouting && <Hint>{t('reviewLast')} · {snapshot.reviewRouting.original} → {snapshot.reviewRouting.target} · {t('reviewModel_' + snapshot.reviewRouting.mode)}</Hint>}
          </div>
          <Radios snapshot={snapshot} preference={preference} field="reviewModel" values={['session', 'official']} name="codex-review-model" label={t('reviewModelTitle')} text={value => t(`reviewModel_${value}`)} />
        </div>
      </div>
    </details>
  </div>
}

function SubagentAccount({ rpc, t }) {
  const choice = useInferenceAccount(rpc, t)
  if (!choice) return null
  return <><ImageChoice t={t} label={t('subagentAccount')} disabled={!choice.writable}
    value={choice.value} text={choice.items.find(item => item.id === choice.value)?.label ?? t('accountUnavailable')}
    items={choice.items} onSelect={id => { void choice.select(id) }} />
    {choice.failed && <Hint>{t('preferenceFailed')}</Hint>}</>
}

function RuntimePreferences({ preference, snapshot, t }) {
  const id = useId()
  const [draft, edit] = useState({})
  const [notice, notify] = useState('')
  const values = {
    subagentAutoAdapter: snapshot.subagentAutoAdapter,
    subagentPreferGlobal: snapshot.subagentPreferGlobal,
    subagentGlobalPath: snapshot.subagentGlobalPath,
    ...draft,
  }
  const change = patch => { edit(current => ({ ...current, ...patch })); notify('') }
  const disabled = !ready(snapshot) || snapshot.saving
  const dirty = snapshot.subagentRuntimeInherited || Object.keys(draft).some(key => draft[key] !== snapshot[key])
  const save = async () => {
    notify('')
    if (await preference.set(values)) {
      edit({})
      notify('runtimePrefsSaved')
    } else notify('runtimePrefsFailed')
  }
  return <div className="codexCustomInstructions">
    <SwitchRow t={t} loaded title={t('runtimeAutoAdapter')} hint={t('runtimeAutoHint')}
      checked={values.subagentAutoAdapter} disabled={disabled} onChange={subagentAutoAdapter => change({ subagentAutoAdapter })} />
    <SwitchRow t={t} loaded title={t('runtimeGlobalCli')} checked={values.subagentPreferGlobal}
      disabled={disabled} onChange={subagentPreferGlobal => change({ subagentPreferGlobal })} />
    {values.subagentPreferGlobal && <>
      <SettingsLabel as="label" htmlFor={id}>{t('runtimeCliPath')}</SettingsLabel>
      <input id={id} type="text" autoComplete="off" spellCheck={false} maxLength={4096} disabled={disabled}
        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 9px', color: 'inherit', background: 'transparent', border: '1px solid #8886', borderRadius: 7 }}
        placeholder={t('composerMenuAuto')} value={values.subagentGlobalPath ?? ''}
        onChange={event => change({ subagentGlobalPath: event.target.value })} />
      <Hint>{t('runtimeCliHint')}</Hint>
    </>}
    <Button variant="outline" size="sm" disabled={disabled || !dirty}
      onClick={save}>{t('runtimePrefsSave')}</Button>
    {notice && <small role="status">{t(notice)}</small>}
  </div>
}

function SubagentDefaultPreferences({ preference, snapshot, t }) {
  const models = snapshot.subagentModels ?? []
  const model = snapshot.subagentDefaultModel ?? ''
  const effort = snapshot.subagentDefaultEffort ?? 'auto'
  const selected = models.find(candidate => candidate.id === model)
  const efforts = model === '' ? [...new Set(models.flatMap(candidate => candidate.efforts))] : selected?.efforts ?? []
  const inherit = '__follow_parent__'
  const modelItems = [{ id: inherit, label: t('subagentFollowParent') }, ...models.map(candidate => ({ id: candidate.id, label: candidate.name ?? candidate.id }))]
  const activeEffort = efforts.includes(effort) ? effort : 'auto'
  const effortText = id => id === 'auto' ? t(model === '' ? 'subagentFollowParent' : 'subagentModelEffort') : t(`defaultReasoningEffort_${id}`)
  const disabled = !ready(snapshot)
  return <>
    <ImageChoice t={t} label={t('subagentDefaultModel')} hint={t('subagentDefaultHint')}
      value={model || inherit} text={model === '' ? t('subagentFollowParent') : selected?.name ?? model}
      items={modelItems} disabled={disabled} onSelect={id => {
        void preference.set({ subagentDefaultModel: id === inherit ? '' : id })
      }} />
    <ImageChoice t={t} label={t('subagentDefaultEffort')} value={activeEffort} text={effortText(activeEffort)}
      items={['auto', ...efforts].map(id => ({ id, label: effortText(id) }))}
      disabled={disabled || !efforts.length} onSelect={id => { void preference.set({ subagentDefaultEffort: id }) }} />
    {activeEffort !== effort && <Hint>{t('effortSaved')} · {effortText(effort)} → {effortText(activeEffort)}</Hint>}
    {model !== '' && !selected ? <Hint>{t('subagentDefaultUnavailable')}</Hint> : null}
  </>
}

export function ToolsPage({ preference, rpc, t, active = true, accountSnapshot, retryAccount, openSubagentBundle, webSettingsContext }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = ready(snapshot)
  const others = snapshot.otherModels !== 'off'
  const codexReady = snapshot.subagentRuntimeInstalled
  const subagentsOn = snapshot.subagentBackend === 'codex'
  return <div className="codexSubscriptionAdvancedPreferences">
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('otherModelsTitle')}>
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('otherModelsTitle')} state="otherModels" checked={others} disabled={!writable}
        onChange={next => { void preference.set({ otherModels: next ? 'on' : 'off' }) }} />
      <p className="codexSubscriptionPreferenceHint">{t('otherModelsHint')} {snapshot.skydiveAvailable ? ' · Skydive ' + t(others && snapshot.skydive === 'on' ? 'otherModels_on' : 'otherModels_off') : null}</p>
    </section>
    {snapshot.skydiveAvailable === true ? <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('skydiveTitle')}>
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('skydiveTitle')} beta description={snapshot.skydiveWindows ? undefined : t('skydiveHint')} stateText={t(snapshot.skydiveWindows ? snapshot.skydiveWindowsMode === 'direct' ? 'skydiveMode_direct' : 'skydiveWindows' : 'skydiveNotice')}
        checked={snapshot.skydive === 'on'} disabled={!writable || snapshot.saving}
        onChange={next => { void preference.set({ skydive: next ? 'on' : 'off',
          ...(snapshot.skydiveWindows && !next ? {skydiveWindowsMode:'status'} : {}) }) }} />
      {snapshot.skydiveWindows && snapshot.skydive === 'on' &&
        <WindowsSkydiveGuide {...{snapshot, preference, rpc, t, active}} />}
    </section> : null}
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('searchSectionTitle')}>
      <SearchProviderPreference preference={preference} t={t} webSettingsContext={webSettingsContext} />
    </section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('fetchTitle')}>
      <FetchOrderPreference preference={preference} t={t} webSettingsContext={webSettingsContext} />
      <LocalCheck rpc={rpc} t={t} active={active} />
    </section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('connectors')}>
      <ConnectorsPreference preference={preference} t={t} accountSnapshot={accountSnapshot} retryAccount={retryAccount} active={active} />
    </section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('subagentBackendTitle')}>
      <div className="codexSubscriptionPreference">
        <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={t('subagentBackendHint')}>{t('subagentBackendTitle')} <small>Beta</small></SettingsLabel>{!snapshot.subagentBackendAvailable ? <Hint>{t('subagentBackendUnavailable')}</Hint> : null}</div>
        <Radios snapshot={snapshot} preference={preference} field="subagentBackend" values={['dsh', 'codex']} name="codex-subagent-backend" label={t('subagentBackendTitle')} text={value => t(`subagentBackend_${value}`)}
          disabled={!snapshot.subagentBackendAvailable} disabledValues={codexReady || subagentsOn || snapshot.subagentAutoAdapter ? [] : ['codex']} />
      </div>
      {snapshot.subagentBackendAvailable && subagentsOn ? <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('subagentNativeFallbackTitle')} description={t('subagentNativeFallbackHint')}
        checked={snapshot.subagentNativeFallback} disabled={!writable || snapshot.saving}
        onChange={subagentNativeFallback => { void preference.set({ subagentNativeFallback }) }} /> : null}
      {snapshot.subagentBackendAvailable && <RuntimePreferences preference={preference} snapshot={snapshot} t={t} />}
      {snapshot.subagentBackendAvailable && <div className="codexInlineStats">
        <span>CLI · {codexReady ? t('subagentRuntimeInstalled') : t('runtimeUpdateRequired')}</span>
        <span>{t('browserLogin')} · {accountSnapshot?.account?.authenticated ? '✓' : '—'}</span>
        {subagentsOn && <span>{t('modelsSectionTitle')} · {snapshot.subagentModels?.length ?? 0}</span>}
      </div>}
      <LocalCheck subagent rpc={rpc} t={t} active={active} accountSnapshot={accountSnapshot} retryAccount={retryAccount} openSubagentBundle={openSubagentBundle} />
      {subagentsOn ? <SubagentDefaultPreferences preference={preference} snapshot={snapshot} t={t} /> : null}
      {active && <SubagentAccount rpc={rpc} t={t} />}
      {snapshot.subagentBackendAvailable ? <RuntimeManagement rpc={rpc} preference={preference} t={t} active={active} openSubagentBundle={openSubagentBundle} /> : null}
    </section>
  </div>
}

export function CreatePage({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const writable = ready(snapshot)
  const set = patch => { void preference.set(patch) }
  const imagesOn = snapshot.imageGeneration || snapshot.imageEditing
  const disabled = !writable || snapshot.saving
  return <div className="codexSubscriptionAdvancedPreferences">
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('imageSettings')}>
      <h3>{t('imageSettings')}</h3>
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('imageGenerationRow')} state="imageGeneration" checked={snapshot.imageGeneration} disabled={disabled} onChange={next => set({ imageGeneration: next })} />
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('imageEditingRow')} state="imageEditing" checked={snapshot.imageEditing} disabled={disabled} onChange={next => set({ imageEditing: next })} />
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('imageShortcutRow')} state="imageShortcut" checked={snapshot.imageShortcut} disabled={disabled} reason={!imagesOn && !snapshot.imageShortcut ? t('imageShortcutNeedsImages') : undefined} onChange={next => set({ imageShortcut: next })} />
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('imageViewerRow')} state="imageViewer" checked={snapshot.imageViewer && snapshot.imageAnnotations} disabled={disabled} onChange={next => set({ imageViewer: next, imageAnnotations: next })} />
      <details className="codexAdvancedFold codexAdvancedInline">
        <summary>{t('imageAdvancedTitle')}<span>{imagesOn ? `${modelLabel(snapshot.imageModel)} · ${t(`imageQuality_${snapshot.imageQuality}`)}` : t('imageCapability_off')}</span></summary>
        <ImageChoice t={t} label={t('imageModel')} hint={t('imageModelHint')} value={snapshot.imageModel} text={modelLabel(snapshot.imageModel)} disabled={disabled || !imagesOn}
          items={Object.keys(IMAGE_MODELS).map(id => ({ id, label: `${modelLabel(id)}${isExperimentalImageModel(id) ? ` · ${t('imageExperimental')}` : ''}` }))}
          onSelect={imageModel => set({ imageModel, imageQuality: 'auto' })} />
        <ImageChoice t={t} label={t('imageQuality')} value={snapshot.imageQuality} text={t(`imageQuality_${snapshot.imageQuality}`)} disabled={disabled || !imagesOn}
          items={IMAGE_MODELS[snapshot.imageModel].map(id => ({ id, label: t(`imageQuality_${id}`) }))} onSelect={imageQuality => set({ imageQuality })} />
      </details>
    </section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('creativeSketch')}>
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('featureSketchTitle')} beta hint={!imagesOn ? t('featureSketchNeedsImages') : undefined} state={imagesOn ? 'sketchBoard' : undefined} checked={snapshot.imageSketch} disabled={disabled}
        reason={!imagesOn && !snapshot.imageSketch ? t('featureSketchNeedsImages') : undefined}
        onChange={next => set({ imageSketch: next })} />
      <SwitchRow loaded={snapshot.status === 'ready'} t={t} title={t('sketchAgentRow')} state="sketchAgent" checked={snapshot.imageSketchAgent} disabled={disabled}
        reason={!snapshot.imageSketch ? t('sketchAgentNeedsBoard') : undefined} onChange={next => set({ imageSketchAgent: next })} />
    </section>
  </div>
}

function DateTimeFormatCard({ preference, snapshot, t, active }) {
  const id = useId()
  const { format } = useDateTime()
  const now = useMinuteClock(active)
  const [open, setOpen] = useState(false)
  const disabled = !active || !ready(snapshot) || snapshot.saving
  useEffect(() => { if (disabled) setOpen(false) }, [disabled])
  const title = t('dateTimeFormat')
  const value = snapshot.dateTimeFormat
  const items = DATE_TIME_FORMATS.map(id => ({ id, label: t(`dateTimeFormat_${id}`) }))
  return <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={title}>
    <div className="codexSubscriptionPreference codexTimePreference">
      <div className="codexSubscriptionPreferenceCopy">
        <SettingsLabel as="label" htmlFor={id}>{title}</SettingsLabel>
        <span className="codexSubscriptionPreferenceHint" id={`${id}-example`}>{format(now)}</span>
      </div>
      <Menu open={open && !disabled} items={items} selectedId={value} align="end" onClose={() => setOpen(false)}
        onSelect={next => { setOpen(false); if (next !== value) void preference.set({ [DATE_TIME_FORMAT_FIELD]: next }) }}
        anchor={<button type="button" className="codexSubscriptionContextTrigger" id={id} aria-label={title}
          aria-describedby={`${id}-value ${id}-example`} aria-expanded={open && !disabled} disabled={disabled} onClick={() => setOpen(current => !current)}>
          <span id={`${id}-value`}>{t(`dateTimeFormat_${value}`)}</span><IconChevronDownOutline14 />
        </button>} />
    </div>
  </section>
}

export function MorePage({ preference, rpc, t, diagnostics, active = true }) {
  const snapshot = usePreferenceSnapshot(preference)
  return <div className="codexSubscriptionAdvancedPreferences">
    <RemoteControlCard rpc={rpc} preference={preference} snapshot={snapshot} t={t} active={active} />
    <VoiceCallCard rpc={rpc} preference={preference} snapshot={snapshot} t={t} />
    <DateTimeFormatCard preference={preference} snapshot={snapshot} t={t} active={active} />
    <StorageCard rpc={rpc} t={t} />
    <DiagnosticsCard rpc={rpc} t={t} diagnostics={diagnostics} />
  </div>
}
