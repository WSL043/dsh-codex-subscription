import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CODEX_AUTO_SEARCH_PROVIDER_ID, CODEX_SEARCH_PROVIDER_ID } from './codex-search.js'
import { DSH_SEARCH_PROVIDER_ID } from './dsh-search.js'
import { CODEX_FETCH_PROVIDER_ID, CODEX_FETCH_FALLBACK_PROVIDER_ID } from './codex-fetch.js'
import { FETCH_CHAIN_PROVIDER_ID, FETCH_ORDER_FIELD, isCompositeFetchProvider, validateFetchOrder } from './fetch-order.js'

const WEB = 'web'
const BUNDLE_NAME = 'dsh-codex-subscription'
const FIBER_ACTIVE_STATE = 2
const subscriptionSearchIds = new Set([CODEX_SEARCH_PROVIDER_ID, CODEX_AUTO_SEARCH_PROVIDER_ID, DSH_SEARCH_PROVIDER_ID])
const subscriptionFetchIds = new Set([CODEX_FETCH_PROVIDER_ID, CODEX_FETCH_FALLBACK_PROVIDER_ID, FETCH_CHAIN_PROVIDER_ID])
const isNativeSearch = id => typeof id === 'string' && id !== '' && !subscriptionSearchIds.has(id)
const isNativeFetch = id => typeof id === 'string' && id !== '' && id !== CODEX_FETCH_PROVIDER_ID && !isCompositeFetchProvider(id)
const isProviderRegistered = (registry, id, baseId) => {
  if (typeof id !== 'string' || !id) return false
  if (id === baseId) return true
  if (typeof registry?.has === 'function') return registry.has(id)
  if (typeof registry?.get === 'function') return registry.get(id) !== undefined
  return true
}

function nativeDefaults(row, legacy) {
  const values = {}
  const search = row.user?.searchProvider ?? row.value?.searchProvider
  const fetch = row.user?.fetchProvider ?? row.value?.fetchProvider
  if (isNativeSearch(search) && search !== legacy.webSearchFallbackProvider) values.webSearchFallbackProvider = search
  if (isNativeFetch(fetch) && fetch !== legacy.webFetchFallbackProvider) values.webFetchFallbackProvider = fetch
  return values
}

export function createWebProviderSettings(ctx, settings) {
  const forms = ctx.settings
  // These versions expose the native provider picker and live Web settings.
  if (typeof ctx.web.listProviders !== 'function' || typeof forms.describe !== 'function') return undefined
  const describe = () => forms.describe({ redactSecrets: true })
  const web = () => describe().find(row => row.ns === WEB)
  const nativeSearch = () => {
    const { value, base } = web() ?? {}
    return [value?.searchProvider, settings.get().webSearchFallbackProvider, base?.searchProvider]
      .find(isNativeSearch)
  }
  const nativeFetch = () => {
    const { value, base } = web() ?? {}
    return [value?.fetchProvider, settings.get().webFetchFallbackProvider, base?.fetchProvider]
      .find(isNativeFetch)
  }
  const managed = () => settings.get().webProvidersManagedByDsh === true

  async function remember() {
    if (!managed() || forms.writable !== true) return
    const rows = describe()
    const web = rows.find(row => row.ns === WEB)
    const plugin = rows.find(row => row.ns === settings.id)
    if (!web || !plugin) return
    const patch = nativeDefaults(web, settings.get())
    if (Object.keys(patch).length) await settings.update(patch, plugin.revision)
  }

  let migrating
  const migrate = () => {
    if (!migrating) migrating = migrateOnce().finally(() => { migrating = undefined })
    return migrating
  }
  async function migrateOnce() {
    if (managed() || forms.writable !== true) return
    const rows = describe()
    const web = rows.find(row => row.ns === WEB)
    const plugin = rows.find(row => row.ns === settings.id)
    if (!web || !plugin) return
    const currentSearch = web.value?.searchProvider
    const currentFetch = web.value?.fetchProvider
    const legacy = settings.get()
    const patch = {}
    // A saved plugin section distinguishes existing profiles from a clean install.
    // The old router intercepted the configured native id, while explicit plugin ids won.
    if (Object.keys(plugin.user ?? {}).length && currentSearch && !subscriptionSearchIds.has(currentSearch)) {
      if (legacy.searchProvider === 'codex') patch.searchProvider = CODEX_SEARCH_PROVIDER_ID
      if (legacy.searchProvider === 'auto') patch.searchProvider = CODEX_AUTO_SEARCH_PROVIDER_ID
    }
    let fetchId
    if (legacy[FETCH_ORDER_FIELD] !== undefined) {
      validateFetchOrder(legacy[FETCH_ORDER_FIELD])
      fetchId = FETCH_CHAIN_PROVIDER_ID
    } else fetchId = legacy.fetchProvider === 'codex-fallback' ? CODEX_FETCH_FALLBACK_PROVIDER_ID
      : legacy.fetchProvider === 'codex' ? CODEX_FETCH_PROVIDER_ID : undefined
    if (fetchId && currentFetch !== fetchId) patch.fetchProvider = fetchId
    const previous = nativeDefaults(web, legacy)
    if (Object.keys(previous).length) await settings.update(previous, plugin.revision)
    if (Object.keys(patch).length) await forms.update(WEB, patch, web.revision)
    // Read again after the Web edit, which can advance this entry's revision.
    const currentPlugin = describe().find(row => row.ns === settings.id)
    if (currentPlugin) await settings.update({ webProvidersManagedByDsh: true }, currentPlugin.revision)
  }

  function restoreOnBundleRemoval() {
    const profileDir = ctx.get?.('profileContext')?.dir
    if (typeof profileDir !== 'string' || !profileDir) return Promise.resolve(false)
    if (forms.writable !== true) return Promise.resolve(false)
    if (ctx.root?.fiber?.state !== FIBER_ACTIVE_STATE) return Promise.resolve(false)

    const restore = async () => {
      let pkg
      try {
        pkg = JSON.parse(await readFile(join(profileDir, 'package.json'), 'utf8'))
      } catch {
        return false
      }
      const bundles = pkg?.dsh?.profile?.bundles
      if (!Array.isArray(bundles) || bundles.includes(BUNDLE_NAME)) return false
      if (forms.writable !== true || ctx.root?.fiber?.state !== FIBER_ACTIVE_STATE) return false

      const webRow = web()
      if (!webRow) return false

      const patch = {}
      const unsets = []

      const currentFetch = webRow.value?.fetchProvider
      if (subscriptionFetchIds.has(currentFetch)) {
        const baseFetch = webRow.base?.fetchProvider
        const fallbackFetch = nativeFetch()
        const targetFetch = isProviderRegistered(ctx.web?.fetchProviders, fallbackFetch, baseFetch)
          ? fallbackFetch
          : (isNativeFetch(baseFetch) ? baseFetch : undefined)
        if (targetFetch !== undefined && targetFetch !== currentFetch) {
          if (targetFetch === baseFetch && typeof forms.mutate === 'function') {
            unsets.push({ op: 'unset', path: ['fetchProvider'] })
          } else {
            patch.fetchProvider = targetFetch
          }
        } else if (typeof forms.mutate === 'function') {
          unsets.push({ op: 'unset', path: ['fetchProvider'] })
        }
      }

      const currentSearch = webRow.value?.searchProvider
      if (subscriptionSearchIds.has(currentSearch)) {
        const baseSearch = webRow.base?.searchProvider
        const fallbackSearch = nativeSearch()
        const targetSearch = isProviderRegistered(ctx.web?.searchProviders, fallbackSearch, baseSearch)
          ? fallbackSearch
          : (isNativeSearch(baseSearch) ? baseSearch : undefined)
        if (targetSearch !== undefined && targetSearch !== currentSearch) {
          if (targetSearch === baseSearch && typeof forms.mutate === 'function') {
            unsets.push({ op: 'unset', path: ['searchProvider'] })
          } else {
            patch.searchProvider = targetSearch
          }
        } else if (typeof forms.mutate === 'function') {
          unsets.push({ op: 'unset', path: ['searchProvider'] })
        }
      }

      if (Object.keys(patch).length === 0 && unsets.length === 0) return false
      if (Object.keys(patch).length > 0) {
        await forms.update(WEB, patch, webRow.revision)
      }
      if (unsets.length > 0) {
        const latestWeb = Object.keys(patch).length > 0 ? web() : webRow
        if (!latestWeb) return false
        await forms.mutate(WEB, unsets, latestWeb.revision)
      }
      return true
    }

    const warn = error => {
      ctx.logger?.warn?.('could not restore Web providers after bundle removal: %s', error?.message ?? error)
      return false
    }
    const run = () => restore().catch(warn)
    const hmr = ctx.get?.('hmr')
    if (typeof hmr?.executing?.exit === 'function') return hmr.executing.exit(run)
    return run()
  }

  return { managed, migrate, nativeSearch, nativeFetch, remember, restoreOnBundleRemoval }
}
