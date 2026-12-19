import { isSlotConflictError } from './client-optional-slot.js'

const slot = 'conversation.input.model'
const nativeLabel = 'conversation.input.model.label'
const nativeOptions = 'conversation.input.model.options'
const nativeOptionsId = 'codex-subscription'
const priority = -1
const priorityOf = entry => entry.options.priority ?? 0

export function registerModelPickerExtensions(slots, preference, props, optionsComponent, labelComponent) {
  return slots.inject(slot, () => {
    let disposeOptions
    let disposeLabel
    let disposed = false
    let syncing = false
    const sync = () => {
      if (disposed || syncing) return
      syncing = true
      try {
        const owner = slots.entries(slot)[0]
        const supportsOptions = owner?.children?.[nativeOptions]?.kind === 'list'
        const state = preference.getSnapshot()
        // The native picker owns this child slot. Keep it mounted so Team and
        // future host options remain available alongside the subscription rows.
        // Treat saved legacy values identically to auto now that the full-replacement picker is retired.
        const nativeOptionsEnabled = state.status === 'ready' && state.composerModelPicker !== 'dsh'
        const otherOptions = typeof slots.entries === 'function'
          ? slots.entries(nativeOptions).filter(entry => entry.component !== optionsComponent)
          : []
        const nativeOptionsOccupied = otherOptions.some(entry => entry.options?.id === nativeOptionsId && priorityOf(entry) === priority)
        if (nativeOptionsEnabled && supportsOptions && optionsComponent && !nativeOptionsOccupied) {
          disposeOptions ??= slots.register({ name: nativeOptions, id: nativeOptionsId, priority, inject: props }, optionsComponent)
        } else {
          disposeOptions?.()
          disposeOptions = undefined
        }
        // The label is non-interactive; never replace another contributor's label.
        const otherLabels = slots.entries(nativeLabel).filter(entry => entry.component !== labelComponent)
        if (disposeOptions && labelComponent
          && owner.children?.[nativeLabel]?.kind === 'single' && otherLabels.length === 0) {
          disposeLabel ??= slots.register({ name: nativeLabel, priority: 100, inject: props }, labelComponent)
        } else { disposeLabel?.(); disposeLabel = undefined }
        preference.setComposerModelPickerActive(Boolean(disposeOptions),
          nativeOptionsEnabled && !disposeOptions ? nativeOptionsOccupied ? 'occupied' : 'missing' : undefined)
      } catch (error) {
        // A queued slot notification can run while Cordis is tearing down its owner,
        // or another plugin can race to claim an optional sub-slot at the same priority.
        if (error?.code !== 'INACTIVE_EFFECT' && !isSlotConflictError(error)) throw error
        if (isSlotConflictError(error)) preference.setComposerModelPickerActive(Boolean(disposeOptions), disposeOptions ? undefined : 'occupied')
      } finally { syncing = false }
    }
    const unwatch = preference.subscribe(sync)
    const unwatchSlot = slots.subscribe(slot, sync)
    const unwatchOptions = slots.subscribe(nativeOptions, sync)
    const unwatchLabel = slots.subscribe(nativeLabel, sync)
    sync()
    return () => {
      disposed = true
      unwatch()
      unwatchSlot()
      unwatchOptions?.()
      unwatchLabel()
      disposeOptions?.()
      disposeLabel?.()
      preference.setComposerModelPickerActive(false)
    }
  })
}
