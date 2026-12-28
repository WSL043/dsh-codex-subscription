import { catalogEfforts, effortPreview, hiddenEfforts } from './effort-visibility.js'
import { DEFAULT_REASONING_EFFORTS, normalizeDisabledModels } from './settings-contract.js'

const PROVIDER = 'openai-codex'
export const SUBAGENT_EFFORTS = Object.freeze(DEFAULT_REASONING_EFFORTS.filter(value => value !== 'ultra'))
export const normalizeSubagentModel = value => typeof value === 'string' && /^[a-z][a-z0-9._-]{0,79}$/u.test(value) ? value : ''
export const normalizeSubagentEffort = value => SUBAGENT_EFFORTS.includes(value) ? value : 'auto'
const permits = (routes, id) => Array.isArray(routes) && routes.some(route => route.provider === PROVIDER && route.model === id)

// On 0.4 the service itself samples live policy for every delegation.
export function readModelSelection(service) {
  if (typeof service?.allowedRoutes !== 'function') return service?.current?.()
  const routes = service.allowedRoutes()
  if (routes !== undefined && !Array.isArray(routes)) throw new Error('Invalid subagent policy')
  return { liveRoutes: true, enabled: routes !== undefined, allowedModels: routes ?? [] }
}

export function createSubagentDefaults({ readSettings, catalog, modelSelection, projections }) {
  function models(settings, selection) {
    if (!selection || typeof selection.enabled !== 'boolean') return []
    const disabled = normalizeDisabledModels(settings.disabledModels)
    return catalog.getModels().filter(model => !disabled.includes(model.id)
      && (!selection.enabled || permits(selection.allowedModels, model.id))).map(model => {
      const meta = catalog.metadata(model.id)
      const efforts = catalogEfforts(meta)
      const menu = effortPreview({ efforts, recommended: meta?.defaultReasoningEffort }, hiddenEfforts(settings.hiddenEfforts))
      return { id: model.id, name: model.name, efforts: menu.efforts.map(e => e.id) }
    })
  }

  return {
    list() {
      try { return models(readSettings(), modelSelection()) }
      catch { return [] }
    },
    async ready(requested = {}, signal) {
      if (Object.keys(requested).length > 0 || catalog.getModels().length > 0) return
      const settings = readSettings()
      if (!normalizeSubagentModel(settings.subagentDefaultModel) && normalizeSubagentEffort(settings.subagentDefaultEffort) === 'auto') return
      try { await catalog.refresh({ signal }) }
      catch { signal?.throwIfAborted() }
    },
    resolve(parent, requested = {}) {
      if (Object.keys(requested).length > 0) return requested
      const settings = readSettings()
      const chosen = normalizeSubagentModel(settings.subagentDefaultModel)
      const effort = normalizeSubagentEffort(settings.subagentDefaultEffort)
      if (!chosen && effort === 'auto') return requested
      const parentRoute = parent.session.requestHeader?.()?.config ?? parent.options ?? {}
      const id = chosen || (parentRoute.provider === PROVIDER ? parentRoute.model : undefined)
      if (!id) return requested
      try {
        const selection = modelSelection()
        const model = models(settings, selection).find(candidate => candidate.id === id)
        if (!model) return requested
        if (!selection.liveRoutes) {
          const registry = projections()
          if (typeof registry?.stateOf !== 'function') return requested
          const allowed = registry.stateOf(parent.session, 'subagentModelSelectionPolicy')
          if (allowed != null && !permits(allowed, id)) return requested
        }
        if (!chosen && !model.efforts.includes(effort)) return requested
        return {
          ...(chosen ? { model: chosen } : {}),
          ...(model.efforts.includes(effort) ? { reasoningEffort: effort === 'off' ? 'none' : effort } : {}),
        }
      } catch { return requested }
    },
  }
}
