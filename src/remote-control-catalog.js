// Model catalog loading, reasoning-effort capability alignment, speed tiers, and model/list projection.
import { phoneModelUpgrade } from './remote-control-capabilities.js'
import { modelKey, parseModelKey } from './remote-control-paths.js'

const TIER_OF = { fast: 'priority', ultrafast: 'ultrafast' }
const MODE_OF = { priority: 'fast', fast: 'fast', ultrafast: 'ultrafast', default: 'standard' }
const phoneLevel = (provider, level) => provider === 'openai-codex' && level === 'off' ? 'none' : level
const EFFORT_ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

export const sameSelection = (a, b) => a?.provider === b?.provider && a?.model === b?.model && a?.reasoningEffort === b?.reasoningEffort

export const findCatalogModel = (value, provider, modelId) => value?.groups
  ?.find(group => group.id === provider)?.models
  ?.find(model => model.id === modelId)

// Persistent must be an explicit choice, never a nearest-effort or default fallback.
const canFallbackTo = id => id !== 'persistent'
const phoneEfforts = model => Array.isArray(model?.reasoning?.efforts)
  ? model.reasoning.efforts.filter(entry => typeof entry?.id === 'string' && entry.id && (canFallbackTo(entry.id) || model.id === 'gpt-6.3-astra'))
  : []

export function clampEffort(requested, supported, defaultEffort) {
  if (requested === 'persistent') return supported.includes(requested) ? requested : undefined
  const rankOf = id => EFFORT_ORDER.indexOf(id === 'off' ? 'none' : id)
  const targetRank = rankOf(requested)
  if (targetRank >= 0) {
    let best, bestDist = Infinity
    for (const id of supported) {
      const rank = rankOf(id)
      if (rank < 0) continue
      const dist = Math.abs(rank - targetRank)
      if (dist < bestDist) { best = id; bestDist = dist }
    }
    if (best !== undefined) return best
  }
  return defaultEffort && canFallbackTo(defaultEffort) && supported.includes(defaultEffort) ? defaultEffort : supported.find(canFallbackTo)
}

export function resolveReasoningEffort(modelEntry, requestedEffort, currentEffort, sameModel) {
  if (!modelEntry) {
    const effort = requestedEffort ?? (sameModel ? currentEffort : undefined)
    return canFallbackTo(effort) ? effort : undefined
  }
  const supported = phoneEfforts(modelEntry).map(entry => entry.id)
  if (supported.length === 0) return undefined
  if (requestedEffort) {
    return supported.includes(requestedEffort)
      ? requestedEffort
      : clampEffort(requestedEffort, supported, modelEntry.reasoning?.defaultEffort)
  }
  if (sameModel && currentEffort && supported.includes(currentEffort)) return currentEffort
  if (!sameModel) {
    const fallback = modelEntry.reasoning?.defaultEffort
    return fallback && canFallbackTo(fallback) && supported.includes(fallback) ? fallback : undefined
  }
  return undefined
}

/** Default or null means standard speed; an absent or unknown tier leaves the setting alone. */
export const modeOfTier = tier => tier === null ? 'standard' : typeof tier === 'string' && Object.hasOwn(MODE_OF, tier) ? MODE_OF[tier] : undefined

export function createCatalogManager({ service, modelController, llm, modelMetadata, speed, recorded, pickedBy, phoneLog }) {
  let catalog
  let loadingCatalog

  const loadCatalog = async () => {
    if (loadingCatalog) return loadingCatalog
    const models = modelController?.()
    loadingCatalog = Promise.resolve(models ? models.catalog() : service().modelCatalog()).then(value => {
      catalog = value
      return value
    }).finally(() => {
      loadingCatalog = undefined
    })
    return loadingCatalog
  }

  const selection = agent => {
    const saved = recorded(agent)
    const remembered = pickedBy.get(agent?.session?.id)
    if (remembered && sameSelection(saved, remembered.was)) return remembered.selection
    // A model DSH no longer offers (a retired one) would leave the phone's picker on nothing: show the default instead.
    const offered = !saved || !catalog?.groups || catalog.groups.some(group => group.id === saved.provider && (group.models ?? []).some(model => model.id === saved.model))
    if (offered && saved) return saved
    const fallback = catalog?.default
    return canFallbackTo(fallback?.reasoningEffort) ? fallback : { provider: fallback.provider, model: fallback.model }
  }

  const tiersOf = (provider, model) => { try { return speed?.tiers?.(provider, model) ?? [] } catch { return [] } }
  const shownTier = session => {
    if (!session) return null
    try { return TIER_OF[speed?.current?.(session)] ?? null } catch { return null }
  }

  const applySpeed = async (tier, session) => {
    const mode = modeOfTier(tier)
    if (mode === undefined || !speed?.set || mode === speed.current?.(session)) return
    await speed.set(mode, session)
  }

  const releaseTurnSpeed = running => {
    const release = running?.releaseSpeed
    if (typeof release !== 'function') return
    running.releaseSpeed = undefined
    try { release() } catch { phoneLog('turn speed release failed', { turnId: running.turn.id }, 'warn') }
  }

  /** Apply a model or effort the phone picked; align effort with target model capabilities. */
  const applySelection = async (agent, sessionId, params) => {
    const picked = parseModelKey(params?.model)
    let effort = typeof params?.effort === 'string' && params.effort.trim() ? params.effort.trim() : undefined
    if (!picked && effort === undefined) return
    const current = selection(agent) ?? {}
    const provider = picked?.provider ?? current.provider
    const model = picked?.model ?? current.model
    if (!provider || !model) return
    const sameModel = provider === current.provider && model === current.model
    if (provider === 'openai-codex' && effort === 'none') effort = 'off'
    // A phone can echo a saved selection that no longer appears in its menu.
    // Do not reselect that model and lose the session's explicit setting.
    if (sameModel && (!effort || (effort === current.reasoningEffort && effort !== 'persistent'))) return
    // An account change can revoke the preset after the phone opened the picker.
    let currentCatalog = effort === 'persistent' ? await loadCatalog()
      : provider === 'openai-codex' && effort ? await loadCatalog().catch(() => catalog)
        : catalog ?? await loadCatalog().catch(() => undefined)
    let modelEntry = findCatalogModel(currentCatalog, provider, model)
    if (!modelEntry && currentCatalog && effort !== 'persistent') {
      currentCatalog = await loadCatalog().catch(() => currentCatalog)
      modelEntry = findCatalogModel(currentCatalog, provider, model)
    }
    const reasoningEffort = resolveReasoningEffort(modelEntry, effort, current.reasoningEffort, sameModel)
    if (effort === 'persistent' && reasoningEffort !== effort) {
      throw Object.assign(new Error('Persistent reasoning effort is unavailable for this model'), { code: 'session/model-unavailable' })
    }
    const next = { provider, model, ...(reasoningEffort !== undefined ? { reasoningEffort } : {}) }
    if (next.provider === current.provider && next.model === current.model && next.reasoningEffort === current.reasoningEffort) return
    try {
      await service().selectModel({ sessionId, ...next })
      pickedBy.set(sessionId, { selection: next, was: recorded(agent) })
      if (pickedBy.size > 500) pickedBy.delete(pickedBy.keys().next().value)
    } catch (error) {
      const effortRejected = next.reasoningEffort !== undefined
        && canFallbackTo(next.reasoningEffort)
        && error?.code === 'session/model-unavailable'
        && /reasoning effort/iu.test(String(error?.message ?? ''))
      if (effortRejected) {
        const fallback = { provider: next.provider, model: next.model }
        phoneLog('reasoning effort dropped for incompatible model', { sessionId, provider, model, effort: next.reasoningEffort }, 'warn')
        if (fallback.provider === current.provider && fallback.model === current.model && current.reasoningEffort === undefined) return
        await service().selectModel({ sessionId, ...fallback })
        pickedBy.set(sessionId, { selection: fallback, was: recorded(agent) })
        if (pickedBy.size > 500) pickedBy.delete(pickedBy.keys().next().value)
        return
      }
      throw error
    }
  }

  const listModels = async () => {
    const value = await loadCatalog()
    const defaultKey = value.default ? modelKey(value.default) : undefined
    const groups = value.groups ?? []
    const groupModalities = await Promise.all(groups.map(async group => new Map(await Promise.all((group.models ?? []).map(async model => {
      // The phone only offers photo attachments for a model that says it reads images.
      const info = await Promise.resolve(llm()?.resolveModelInfo?.(group.id, model.id)).catch(() => undefined)
      return [model.id, (Array.isArray(info?.inputModalities) ? info.inputModalities : ['text']).filter(kind => kind === 'text' || kind === 'image')]
    })))))
    const data = []
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i]
      const modalities = groupModalities[i]
      for (const model of group.models ?? []) {
        const key = modelKey({ provider: group.id, model: model.id })
        const efforts = phoneEfforts(model).map(effort => ({ reasoningEffort: phoneLevel(group.id, effort.id), description: effort.name ?? effort.id }))
        const supported = efforts.length > 0 ? efforts : [{ reasoningEffort: 'medium', description: 'Default' }]
        const preferred = phoneLevel(group.id, model.reasoning?.defaultEffort)
        const defaultReasoningEffort = preferred && canFallbackTo(preferred) ? preferred
          : supported.find(entry => canFallbackTo(entry.reasoningEffort))?.reasoningEffort ?? 'medium'
        data.push({
          id: key, model: key, displayName: model.name ?? model.id, description: group.name ?? '', hidden: false, isDefault: key === defaultKey,
          supportedReasoningEfforts: supported, defaultReasoningEffort,
          inputModalities: modalities.get(model.id)?.length ? modalities.get(model.id) : ['text'], supportsPersonality: false, additionalSpeedTiers: tiersOf(group.id, model.id).map(tier => tier.id), ...phoneModelUpgrade(modelMetadata(group.id, model.id), target => modelKey({ provider: group.id, model: target })), availabilityNux: null, serviceTiers: tiersOf(group.id, model.id), defaultServiceTier: null,
        })
      }
    }
    return { data, nextCursor: null }
  }

  const ensureCatalog = () => (catalog ? Promise.resolve(catalog) : loadCatalog().catch(() => undefined))

  return { loadCatalog, ensureCatalog, selection, tiersOf, shownTier, applySpeed, releaseTurnSpeed, applySelection, listModels }
}
