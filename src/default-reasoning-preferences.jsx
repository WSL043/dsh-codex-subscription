import { useEffect, useRef, useState } from 'react'
import { effortChoices, effortPreview, hiddenEfforts, ordinaryEffort, preferredEffort } from './effort-visibility.js'
import { fill, usePreferenceSnapshot } from './client-shared.js'
import { IconChevronDownOutline14, Menu } from './client-primitives.jsx'
import { Hint, SettingsLabel } from './client-hint.jsx'
import { draftStep, toggleModelId } from './picker-draft.js'

const inherit = '__inherit__'
const globalScope = '__global__'
const noHidden = []

function EffortMenu({ label, items, disabled, selected, text, select, multiple = false }) {
  const [open, setOpen] = useState(false)
  useEffect(() => { if (disabled) setOpen(false) }, [disabled])
  return <Menu open={open && !disabled} items={items} selectedId={selected} align="end" side="bottom"
    onClose={() => setOpen(false)} onSelect={id => {
      if (!multiple || id === 'reset') setOpen(false)
      select(id)
    }} anchor={<button className="codexSubscriptionContextTrigger" type="button" aria-label={label}
      aria-expanded={open && !disabled} disabled={disabled} onClick={() => setOpen(value => !value)}>
      <span>{text}</span><IconChevronDownOutline14 />
    </button>} />
}

function VisibilityPreference({ snapshot, preference, models, levels, name, t }) {
  const saved = snapshot.hiddenEfforts ?? noHidden
  const [draft, setDraft] = useState(saved)
  const dirty = useRef(false)
  // The controller accepts one write at a time. Keep rapid, consecutive
  // menu selections local until the previous receipt arrives.
  useEffect(() => {
    const step = draftStep({ dirty: dirty.current, writable: snapshot.writable, draft, saved })
    if (step === 'adopt' && draft.join() !== saved.join()) setDraft(saved)
    if (step === 'save' || step === 'settled') dirty.current = false
    if (step === 'save') void preference.set({ hiddenEfforts: draft })
  }, [draft, saved.join(), snapshot.writable])
  const visible = levels.filter(id => !draft.includes(id))
  const items = []
  for (const id of levels) {
    const checked = visible.includes(id)
    const locked = checked && ordinaryEffort(id) && models.find(model => model.efforts.includes(id) &&
      !model.efforts.some(other => ordinaryEffort(other) && other !== id && visible.includes(other)))
    if (!ordinaryEffort(id) && !items.some(item => item.type === 'label')) {
      items.push({ type: 'separator', id: 'presets' }, { type: 'label', id: 'presetLabel', text: t('effortPresets') })
    }
    items.push({ id, type: 'checkbox', label: name(id), checked, disabled: !!locked,
      description: locked ? t('effortLast') + ' · ' + locked.name : undefined })
  }
  items.push({ type: 'separator', id: 'divider' }, { type: 'action', id: 'reset', label: t('showAllOptions'), disabled: !draft.length })
  return <div className="codexSubscriptionPreference codexEffortVisibility">
    <div className="codexSubscriptionPreferenceCopy">
      <SettingsLabel description={t('effortVisibilityHint')}>{t('effortVisibility')}</SettingsLabel>
    </div>
    <EffortMenu label={t('effortVisibility')} multiple items={items}
      text={visible.length === levels.length ? t('showAllOptions') : visible.length + ' / ' + levels.length}
      disabled={!levels.length || snapshot.status !== 'ready' || !(snapshot.writable || snapshot.saving)}
      select={id => {
        dirty.current = true
        setDraft(current => id === 'reset' ? [] : hiddenEfforts(toggleModelId(current, id)))
      }} />
  </div>
}

export function DefaultReasoningEffortPreference({ preference, t }) {
  const snapshot = usePreferenceSnapshot(preference)
  const [scope, setScope] = useState(globalScope)
  const hidden = snapshot.hiddenEfforts ?? noHidden
  const overrides = snapshot.modelReasoningEfforts ?? {}
  const models = (snapshot.availableModels ?? []).filter(model => model.efforts?.length)
  const model = models.find(item => item.id === scope)
  const levels = effortChoices.filter(id => models.some(item => item.efforts.includes(id)))
  const allowed = (model?.efforts ?? levels).filter(id => id !== 'persistent' && !hidden.includes(id))
  const disabled = snapshot.status !== 'ready' || !snapshot.writable || snapshot.saving
  const name = id => id === 'persistent' ? 'Persistent' : id === inherit ? t('effortInherit') : t('defaultReasoningEffort_' + id)
  const preferred = (model ? preferredEffort(snapshot, model.id) : snapshot.defaultReasoningEffort) ?? 'auto'
  const saved = model && !Object.hasOwn(overrides, model.id) ? inherit : preferred
  const selected = saved === inherit || allowed.includes(saved) ? saved : 'auto'
  const effective = model ? effortPreview(model, hidden, preferred).defaultEffort ?? 'auto' : selected
  const paused = preferred !== 'auto' && preferred !== effective
  const onSelect = id => {
    if (!model) { void preference.set({ defaultReasoningEffort: id }); return }
    const next = { ...overrides }
    if (id === inherit) delete next[model.id]
    else next[model.id] = id
    void preference.set({ modelReasoningEfforts: next })
  }
  return <>
    <div className="codexSubscriptionPreference codexEffortDefaults">
      <div className="codexSubscriptionPreferenceCopy">
        <SettingsLabel description={t('defaultReasoningEffortHint')}>{t('defaultReasoningEffort')}</SettingsLabel>
        {(model || paused) && <Hint>{paused
          ? fill(t(hidden.includes(preferred) ? 'effortPausedHidden' : 'effortPausedUnsupported'), { saved: name(preferred), effective: name(effective) })
          : t('effortEffective') + ' · ' + name(effective)}</Hint>}
        {!levels.length && snapshot.availableModels?.length > 0 && <Hint>{t('effortUnavailable')}</Hint>}
      </div>
      <div className="codexEffortChoices">
        {models.length > 0 && <EffortMenu label={t('effortByModel')} disabled={disabled}
          items={[{ id: globalScope, label: t('effortGlobal') }, { type: 'separator', id: 'line' },
            ...models.map(m => ({ id: m.id, label: m.name || m.id })),
            ...(Object.keys(overrides).length ? [{ type: 'separator', id: 'end' }, { type: 'action', id: 'reset', label: t('effortReset') }] : [])]}
          selected={model?.id ?? globalScope} text={model?.name ?? t('effortGlobal')} select={id => {
            if (id === 'reset') { void preference.set({ modelReasoningEfforts: {} }); setScope(globalScope) }
            else setScope(id)
          }} />}
        <EffortMenu label={t('defaultReasoningEffort')} disabled={disabled || !models.length}
          items={[...(model ? [inherit] : []), 'auto', ...allowed].map(id => ({
            id, label: name(id), description: id === 'ultra' ? t('defaultUltraHint') : undefined,
          }))}
          selected={selected} text={name(selected)} select={onSelect} />
      </div>
    </div>
    <VisibilityPreference snapshot={snapshot} preference={preference} models={models} levels={levels} name={name} t={t} />
  </>
}
