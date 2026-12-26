import { useEffect, useState, useSyncExternalStore } from 'react'
import { accountNames } from './account-names.js'
import { CHANNEL, unwrap } from './rpc-contract.js'
import { connectorAccess, limitAccess } from './connector-policy.js'
import { usePreferenceSnapshot } from './client-shared.js'
import { SwitchRow } from './client-preferences-shared.jsx'
import { ImageChoice } from './image-preferences.jsx'
import { IconChevronRightOutline14 } from './client-primitives.jsx'
import { isSlotConflictError } from './client-optional-slot.js'

const key = 'codex-subscription.connectors'
const options = 'conversation.input.model.options'
const pane = 'conversation.input.model.pane'

// Independent of the Codex speed picker and its single label. Never replace the owner.
export function registerConnectorMenu(slots, inject) {
  return slots.inject('conversation.input.model', () => {
    const children = slots.entries('conversation.input.model')[0]?.children
    if (children?.[options]?.kind !== 'list' || children?.[pane]?.kind !== 'keyed') return
    let removePane
    try {
      removePane = slots.register({ name: pane, key, inject }, ConnectorPane)
      const removeRow = slots.register({ name: options, id: key, order: 12, inject }, ConnectorRow)
      return () => { removeRow(); removePane() }
    } catch (error) {
      removePane?.()
      if (!isSlotConflictError(error)) throw error
    }
  })
}

function Choices({ t, source, mode, accounts, ceiling, child, inference, disabled, save }) {
  const names = accountNames(accounts, t)
  const sources = [
    ['global', t('connectorGlobal')],
    ...(child ? [['parent', t('connectorParent')]] : []),
    ['inference', t('connectorInference'), !inference],
    ...accounts.map(({ id }, index) => [`id:${id}`, names[index]]),
  ]
  const permissions = connectorAccess.map(id => [id, id === 'global' ? t('connectorGlobal') : t(`connectors_${id}`),
    id !== 'global' && limitAccess(ceiling, id) !== id])
  const select = (field, label, items, value) => <ImageChoice t={t} label={label} value={value} disabled={disabled}
    text={items.find(([id]) => id === value)?.[1] ?? t('accountUnavailable')}
    items={items.map(([id, text, blocked]) => ({id, label:text, disabled:Boolean(blocked)}))}
    onSelect={next => { if (next !== value) save(field, next) }} />
  return <div className="codexConnectorFields">
    {select('source', t('connectorAccountTitle'), sources, source)}
    {select('mode', t('connectorAccess'), permissions, mode)}
    <small>{t('connectorLimit')} · {t(`connectors_${ceiling}`)}</small>
  </div>
}

export function ConnectorDefaults({ preference, snapshot, accountSnapshot, t }) {
  const locked = snapshot.saving || !snapshot.writable
  const accounts = accountSnapshot?.account?.accounts ?? []
  return <>
    <SwitchRow t={t} title={t('connectorSessionSwitch')} hint={t('connectorSessionHint')} loaded
      checked={snapshot.sessionConnectors} disabled={locked} onChange={sessionConnectors => { void preference.set({ sessionConnectors }) }} />
    <SwitchRow t={t} title={t('connectorChildSwitch')} hint={t('connectorChildHint')} loaded
      checked={snapshot.childConnectors} disabled={locked} onChange={childConnectors => { void preference.set({ childConnectors }) }} />
    {snapshot.childConnectors && <Choices child inference t={t} source={snapshot.childConnectorSource} mode={snapshot.childConnectorMode}
      accounts={accounts} disabled={locked} ceiling={snapshot.connectors}
      save={(field, value) => { void preference.set({ [field === 'source' ? 'childConnectorSource' : 'childConnectorMode']: value }) }} />}
  </>
}

function Routed({ sessionId, directory, preference, available, detail, ...props }) {
  const profile = usePreferenceSnapshot(preference)
  const { current } = useSyncExternalStore(directory.subscribe, directory.getSnapshot)
  if (!available || !sessionId || !current || !profile.sessionConnectors || profile.connectors === 'off' ||
      (profile.otherModels === 'off' && current.provider !== 'openai-codex')) return null
  return <Selection key={JSON.stringify([sessionId, current.provider, profile.connectorAccount, profile.connectors])}
    sessionId={sessionId} detail={detail} {...props} />
}
const ConnectorPane = props => <Routed {...props} detail />
const ConnectorRow = props => <Routed {...props} />

function Selection({ rpc, sessionId, detail, t, openPane, locked, dismiss, reportFailure }) {
  const [value, setValue] = useState()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void rpc.call(CHANNEL, 'connectors/routing', { sessionId }, controller.signal).then(unwrap)
      .then(data => { if (!controller.signal.aborted) setValue(data) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [rpc, sessionId])
  const save = async (field, next) => {
    setBusy(true)
    try {
      const payload = { sessionId, change: { [field]: next }, expected: value.revision }
      setValue(unwrap(await rpc.call(CHANNEL, 'connectors/routing', payload)))
    } catch { setFailed(true); reportFailure(t('preferenceFailed')) }
    finally { setBusy(false) }
  }
  const label = t('connectors')
  const selected = value?.accounts.findIndex(item => item.id === value.effectiveId)
  const effective = selected >= 0 ? accountNames(value.accounts, t)[selected] : undefined
  const summary = failed ? t('connectorSettingsUnavailable') : !value ? t('featureLoading')
    : `${effective ?? t('accountUnavailable')} · ${t(`connectors_${value.access}`)}`
  if (!detail) return <button type="button" role="menuitem" className="codexModelSelectCell" data-model-menu-pane={key}
    disabled={locked || failed || !value} title={`${label} · ${summary}`} onClick={() => openPane({ key, title: label })}>
    <span className="codexModelSelectCellLabel">{label}</span><span className="codexModelSelectCellValue">{summary}</span>
    <IconChevronRightOutline14 className="codexModelSelectCellChevron" />
  </button>
  return <div className="codexConnectorDetail">
    <button type="button" autoFocus disabled={busy} onClick={dismiss}>{t('activeOnly')} · {label} ×</button>
    <strong role="status">{summary}</strong>
    {value && <Choices {...value} t={t} disabled={locked || !value.writable || busy || failed} save={save} />}
    {value?.source === 'inference' && !effective && <small>{t('connectorNoInference')}</small>}
    <small>{t('connectorAccountDisclosure')}</small>
  </div>
}

export const CONNECTOR_CSS = `
.codexConnectorFields,.codexConnectorDetail{display:grid;gap:8px;min-width:0;padding:8px 12px;font-size:13px}
.codexConnectorDetail .codexConnectorFields{padding:0}
.codexConnectorFields small,.codexConnectorDetail small{white-space:normal;line-height:1.45;opacity:.78}
.codexConnectorFields .codexSubscriptionContextTrigger{min-width:0;max-width:100%}
.codexConnectorFields .codexSubscriptionContextTrigger>span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.codexConnectorDetail>strong{overflow-wrap:anywhere}
.codexConnectorDetail>button{color:inherit;font:inherit;text-align:start;background:none;border:none;cursor:pointer}
`
