import { useId } from 'react'
import { Hint, SettingsLabel } from './client-hint.jsx'
import { Switch } from './client-primitives.jsx'

export function Radios({
  snapshot,
  preference,
  field,
  values,
  label,
  name,
  text,
  disabled,
  disabledValues = [],
  ariaDescribedBy,
  className = 'codexSubscriptionQuotaModes',
  onSelect,
}) {
  const radioId = useId()
  return <div
    className={className}
    data-saving={snapshot.saving || undefined}
    aria-busy={snapshot.saving || undefined}
    role="radiogroup"
    aria-label={label}
    aria-describedby={ariaDescribedBy}
  >
    {values.map(value => <label key={value} className="codexSubscriptionQuotaMode">
      <input
        type="radio"
        name={`${radioId}-${name}`}
        checked={snapshot[field] === value}
        disabled={disabled || !snapshot.writable || disabledValues.includes(value)}
        onChange={() => {
          if (onSelect) onSelect(value)
          else void preference.set({ [field]: value })
        }}
      />
      <span>{text(value)}</span>
    </label>)}
  </div>
}

export function SwitchRow({ t, title, description, hint, state, stateText, loaded, beta, checked, disabled, reason, onChange }) {
  const labelDescription = description ?? (state ? t(state === 'otherModels' ? 'otherModelsHint' : `${state}RowHint`) : hint)
  const note = stateText !== undefined
    ? (loaded ? stateText : null)
    : (loaded && (state || reason || hint) ? (reason ?? (state ? t(`state_${state}_${checked ? 'on' : 'off'}`) : hint)) : null)
  return <div className="codexSubscriptionPreference">
    <div className="codexSubscriptionPreferenceCopy">
      <SettingsLabel description={labelDescription}>{title}{beta ? <> <small>Beta</small></> : null}</SettingsLabel>
      {note ? <Hint>{note}</Hint> : null}
    </div>
    <Switch checked={checked} label={title} disabled={disabled || Boolean(reason)} onChange={onChange} />
  </div>
}
