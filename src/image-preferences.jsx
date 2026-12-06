import { SettingsLabel } from './client-hint.jsx'
import { useState } from 'react'
import { Menu, IconChevronDownOutline14 } from './client-primitives.jsx'

export function ImageChoice({ t, label, hint, title, value, text, items, disabled, onSelect }) {
  const [open, setOpen] = useState(false)
  return <div className="codexSubscriptionPreference codexImagePreference">
    <div className="codexSubscriptionPreferenceCopy">
      <SettingsLabel className="" description={[hint, title].filter(Boolean).join(' ')}>{label}</SettingsLabel>
    </div>
    <Menu open={open && !disabled} items={items} selectedId={value}
      onSelect={id => { setOpen(false); onSelect(id) }} onClose={() => setOpen(false)}
      align="end" side="bottom" anchor={
        <button type="button" className="codexSubscriptionContextTrigger"
          aria-label={label} aria-haspopup="menu" aria-expanded={open && !disabled}
          disabled={disabled} onClick={() => setOpen(current => !current)}>
          <span>{text}</span><IconChevronDownOutline14 />
        </button>
      } />
  </div>
}
