const packageName = /^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]{0,99}$/u
const registrantFromError = /\(registered by ([^)]+)\)/u

const priorityOf = entry => entry?.options?.priority ?? 0

function sanitizeRegistrant(value) {
  return typeof value === 'string' && packageName.test(value) ? value : 'unknown'
}

function registrantOf(entry, error) {
  if (typeof entry?.registrant === 'string') return sanitizeRegistrant(entry.registrant)
  const match = error instanceof Error ? registrantFromError.exec(error.message) : null
  return match ? sanitizeRegistrant(match[1]) : 'unknown'
}

export function isSlotConflictError(error) {
  return error instanceof Error && /already has (?:an entry|a registration)/u.test(error.message)
}

function warnConflict(slot, descriptor, priority, registrant) {
  const target = descriptor ? `${slot} (${descriptor})` : slot
  console.warn(`[dsh-codex-subscription] Skipped optional slot "${target}" at priority ${priority}: already occupied by ${registrant}.`)
}

/**
 * Register an optional keyed slot without letting a key/priority conflict
 * abort the client plugin's apply() chain (e.g. settings.section).
 * Automatically mounts if the conflicting registrant later unloads.
 */
export function registerOptionalKeyedSlot(slots, options, component, incidents) {
  const { name, key } = options
  const priority = options.priority ?? 0
  return slots.inject(name, () => {
    let dispose
    let disposed = false
    let syncing = false
    let warnedRegistrant
    const reportConflict = registrant => {
      incidents?.recordSlotConflict?.({ slot: name, key, priority, registrant })
      if (warnedRegistrant !== registrant) {
        warnedRegistrant = registrant
        warnConflict(name, `key=${key}`, priority, registrant)
      }
    }
    const clearConflict = () => {
      warnedRegistrant = undefined
      incidents?.clearSlotConflict?.({ slot: name, key, priority })
    }
    const sync = () => {
      if (disposed || syncing) return
      syncing = true
      try {
        const entries = typeof slots.entries === 'function' ? slots.entries(name) : []
        const conflict = entries.find(entry => entry.component !== component
          && entry.options?.key === key && priorityOf(entry) === priority)
        if (conflict) {
          if (!dispose) reportConflict(registrantOf(conflict))
          return
        }
        if (!dispose) {
          dispose = slots.register(options, component)
          clearConflict()
        }
      } catch (error) {
        if (error?.code === 'INACTIVE_EFFECT') return
        if (isSlotConflictError(error)) {
          reportConflict(registrantOf(undefined, error))
          return
        }
        throw error
      } finally {
        syncing = false
      }
    }
    sync()
    const unwatch = typeof slots.subscribe === 'function' ? slots.subscribe(name, sync) : undefined
    return () => {
      disposed = true
      unwatch?.()
      dispose?.()
      dispose = undefined
      clearConflict()
    }
  })
}

/**
 * Register a conditional single-slot enhancement that yields cleanly to another
 * extension occupying the same priority and tolerates teardown races.
 */
export function registerOptionalSingleSlot(slots, options, component, shouldMount, subscribeExternal, incidents) {
  const { name } = options
  const priority = options.priority ?? 0
  return slots.inject(name, () => {
    let dispose
    let disposed = false
    let syncing = false
    let warnedRegistrant
    const reportConflict = registrant => {
      incidents?.recordSlotConflict?.({ slot: name, priority, registrant })
      if (warnedRegistrant !== registrant) {
        warnedRegistrant = registrant
        warnConflict(name, undefined, priority, registrant)
      }
    }
    const clearConflict = () => {
      warnedRegistrant = undefined
      incidents?.clearSlotConflict?.({ slot: name, priority })
    }
    const sync = () => {
      if (disposed || syncing) return
      syncing = true
      try {
        if (shouldMount()) {
          const entries = typeof slots.entries === 'function' ? slots.entries(name) : []
          const conflict = !dispose
            ? entries.find(entry => entry.component !== component && priorityOf(entry) === priority)
            : undefined
          if (conflict) {
            reportConflict(registrantOf(conflict))
            return
          }
          if (!dispose) {
            dispose = slots.register(options, component)
            clearConflict()
          }
        } else {
          dispose?.()
          dispose = undefined
          clearConflict()
        }
      } catch (error) {
        if (error?.code === 'INACTIVE_EFFECT') return
        if (isSlotConflictError(error)) {
          reportConflict(registrantOf(undefined, error))
          return
        }
        throw error
      } finally {
        syncing = false
      }
    }
    sync()
    const unwatchExternal = subscribeExternal?.(sync)
    const unwatchSlot = typeof slots.subscribe === 'function' ? slots.subscribe(name, sync) : undefined
    return () => {
      disposed = true
      unwatchExternal?.()
      unwatchSlot?.()
      dispose?.()
      dispose = undefined
      clearConflict()
    }
  })
}
