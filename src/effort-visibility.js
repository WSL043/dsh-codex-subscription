import { validModelKey } from './capability-settings.js'
import { DEFAULT_REASONING_EFFORTS } from './settings-contract.js'

export const effortChoices = Object.freeze([...DEFAULT_REASONING_EFFORTS.slice(1), 'persistent'])
export const ordinaryEffort = id => id !== 'persistent' && id !== 'ultra'

export function modelEfforts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([key, effort]) =>
    validModelKey(key) && DEFAULT_REASONING_EFFORTS.includes(effort)).slice(0, 100))
}

export function preferredEffort(settings, id) {
  const map = settings.modelReasoningEfforts
  return map && Object.hasOwn(map, id) ? map[id] : settings.defaultReasoningEffort
}

export function hiddenEfforts(value) {
  return effortChoices.filter(id => Array.isArray(value) && value.includes(id))
}

// The account maps the Pi level "off" to the Codex wire value "none".
// Synthetic presets need a working host integration as well as model metadata.
export function catalogEfforts(meta, ultra = false, persistent = false) {
  const levels = effortChoices.filter(id => ordinaryEffort(id) && meta?.thinkingLevelMap?.[id] != null)
  if (levels.length && ultra) levels.push('ultra')
  if (levels.length && persistent) levels.push('persistent')
  return levels
}

// Projection for menus only. Keep the native default unspecified if it was
// unspecified and no chosen/recommended level has actually been hidden.
export function visibleReasoning(reasoning, hidden = [], preferred = 'auto', recommended) {
  if (!reasoning?.efforts?.length) return reasoning
  const all = reasoning.efforts
  const has = id => ordinaryEffort(id) && all.some(e => e.id === id)
  const native = has(recommended) ? recommended : has(reasoning.defaultEffort) ? reasoning.defaultEffort : undefined
  const normal = all.find(e => e.id === native) ?? all.find(e => ordinaryEffort(e.id))
  const keep = all.some(e => ordinaryEffort(e.id) && !hidden.includes(e.id)) ? undefined : normal
  const efforts = all.filter(e => e === keep || !hidden.includes(e.id))
  if (!efforts.length) return reasoning
  const visible = id => efforts.some(e => e.id === id)
  const defaultEffort = preferred !== 'auto' && preferred !== 'persistent' && visible(preferred) ? preferred
    : visible(native) ? native : native || (hidden.includes(preferred) && all.some(e => e.id === preferred))
      ? efforts.find(e => ordinaryEffort(e.id))?.id : undefined
  if (efforts.length === all.length && reasoning.defaultEffort === defaultEffort) return reasoning
  const { defaultEffort: _old, ...rest } = reasoning
  return { ...rest, efforts, ...(defaultEffort === undefined ? {} : { defaultEffort }) }
}

export function effortPreview(model, hidden, preferred) {
  const efforts = model.efforts.map(id => ({ id }))
  return visibleReasoning({ efforts, defaultEffort: model.efforts.includes('off') ? 'off' : undefined },
    hidden, preferred, model.recommended)
}
