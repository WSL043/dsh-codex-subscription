import { watchFile, unwatchFile } from 'node:fs'
import { WebError } from '@deepseek-ai/dsh-web'
import { readCapabilitySettings } from './capability-settings.js'
import {
  CODEX_FETCH_FALLBACK_PROVIDER_ID,
  CODEX_FETCH_PROVIDER_ID,
  configuredFetchProviderId,
  createCodexFallbackFetchProvider,
  createCodexFetchProvider,
  createCodexFetchRouter,
  resolveDshFetchProvider,
} from './codex-fetch.js'
import {
  CODEX_AUTO_SEARCH_PROVIDER_ID,
  CODEX_SEARCH_PROVIDER_ID,
  createCodexAutoSearchProvider,
  createCodexSearchProvider,
} from './codex-search.js'
import { DSH_SEARCH_PROVIDER_ID, createDshSearchProvider } from './dsh-search.js'
import { createFetchChainProvider } from './fetch-chain.js'
import { FETCH_CHAIN_PROVIDER_ID, FETCH_ORDER_FIELD } from './fetch-order.js'
import { createFetchOrderSettings } from './fetch-order-settings.js'
import { createSearchRouter, gateSearchProvider } from './search-router.js'
import {
  FETCH_PROVIDER_CODEX,
  FETCH_PROVIDER_CODEX_FALLBACK,
  FETCH_PROVIDER_FIELD,
  SEARCH_PROVIDER_AUTO,
  SEARCH_PROVIDER_CODEX,
  SEARCH_PROVIDER_FIELD,
  normalizeFetchProvider,
} from './settings-contract.js'
import { createWebProviderSettings } from './web-provider-settings.js'

const WEB_ENTRY_ID = 'web'
const DSH_SEARCH_PROVIDER_FALLBACK = 'deepseek-official'
const SUBSCRIPTION_SEARCH_PROVIDER_IDS = new Set([
  CODEX_SEARCH_PROVIDER_ID,
  CODEX_AUTO_SEARCH_PROVIDER_ID,
  DSH_SEARCH_PROVIDER_ID,
])

export function createSearchProviderSwitcher(loader) {
  const webEntry = () => [...loader.entries()].find(entry => entry.options?.id === WEB_ENTRY_ID)
  // Cordis 4.1 separates active validated config from raw input.
  const current = () => {
    const fiber = webEntry()?.fiber
    const value = (fiber?.effectiveConfig ?? fiber?.config)?.searchProvider
    return typeof value === 'string' ? value : value?.get?.()
  }
  const dshProviderId = () => {
    const active = current()
    const saved = webEntry()?.options?.config?.searchProvider
    return [active, saved].find(id => typeof id === 'string' && id.length > 0 && !SUBSCRIPTION_SEARCH_PROVIDER_IDS.has(id))
      ?? DSH_SEARCH_PROVIDER_FALLBACK
  }
  const writeProvider = async provider => {
    const entry = webEntry()
    const fiber = entry?.fiber
    if (entry === undefined || fiber === undefined || typeof fiber.update !== 'function') {
      throw new Error('DSH web runtime is unavailable')
    }
    if (current() === provider) return
    // Fiber.update takes the raw config and restarts web with it (noSave: the user's settings are untouched).
    // The restart reloads this plugin, which then finds the provider already selected.
    await fiber.update({ ...(entry.options?.config ?? {}), searchProvider: provider }, true)
  }
  // "dsh" uses only the provider the host has configured.
  const select = selection => writeProvider(selection === SEARCH_PROVIDER_CODEX
    ? CODEX_SEARCH_PROVIDER_ID
    : selection === SEARCH_PROVIDER_AUTO ? CODEX_AUTO_SEARCH_PROVIDER_ID : DSH_SEARCH_PROVIDER_ID)
  return Object.freeze({
    dshProviderId,
    current,
    select,
  })
}

export function registerPluginWebWiring({
  ctx,
  settings,
  store,
  resolveAuth,
  network,
  resolveWebModel,
  currentAgent,
  providerId = 'openai-codex',
  diagnosticLog,
}) {
  const searchProvider = createSearchProviderSwitcher(ctx.loader)
  const webSettings = createWebProviderSettings(ctx, settings)
  const nativeWebSettings = () => webSettings?.managed() === true

  let fetchRouted = false
  let fetchActive = true
  ctx.effect(() => () => { fetchActive = false }, 'codex-subscription: fetch lifetime')

  const fetchAllowed = llmProvider => fetchActive
    && (nativeWebSettings() || fetchRouted)
    && (settings.get().otherModels !== 'off' || (llmProvider ?? currentAgent()?.session.requestContext?.()?.provider) === providerId)

  const codexFetch = createCodexFetchProvider({
    allowed: fetchAllowed,
    getAuth: resolveAuth,
    readCredential: options => store.read(providerId, options),
    resolveModel: resolveWebModel,
    resolveSessionId: () => currentAgent()?.session.id,
    fetch: (input, init) => network.fetch('search', input, init),
  })

  const realFetchProviders = ctx.web.fetchProviders
  const fetchConfiguredId = () => configuredFetchProviderId(ctx.web, ctx.loader.entries())
  const fetchOrderSettings = createFetchOrderSettings({
    settings,
    forms: ctx.settings,
    registry: realFetchProviders,
    codex: codexFetch,
    configuredId: fetchConfiguredId,
    managed: nativeWebSettings,
    available: () => fetchActive && realFetchProviders instanceof Map && (nativeWebSettings() || fetchRouted),
    supportsManagedWeb: Boolean(webSettings),
  })

  let syncQueue = Promise.resolve()
  const serializeSync = operation => {
    const result = syncQueue.then(operation, operation)
    syncQueue = result.catch(() => {})
    return result
  }
  const syncWebSettings = () => serializeSync(async () => {
    if (!fetchActive) return
    if (webSettings) {
      if (nativeWebSettings()) await webSettings.remember()
      else await webSettings.migrate()
      if (fetchActive && nativeWebSettings()) await fetchOrderSettings.initialize()
      return
    }
    await fetchOrderSettings.initialize()
  })

  const chainFetch = createFetchChainProvider({
    order: () => fetchOrderSettings.order(),
    resolveProvider: id => id === CODEX_FETCH_PROVIDER_ID ? codexFetch : realFetchProviders?.get(id),
    allowed: () => fetchActive && (nativeWebSettings() || fetchRouted),
    authorize: (id, llmProvider) => {
      if (id === CODEX_FETCH_PROVIDER_ID && !fetchAllowed(llmProvider)) {
        throw new WebError('Codex webpage reading is disabled for this model', 'WEB_PROVIDER_UNAVAILABLE')
      }
    },
    report: record => diagnosticLog.info('fetch', 'webpage reading order', JSON.stringify(record)),
  })

  const fallbackFetch = createCodexFallbackFetchProvider({
    codex: codexFetch,
    resolveDshProvider: () => resolveDshFetchProvider(realFetchProviders, webSettings?.nativeFetch()),
    allowed: llmProvider => fetchAllowed(llmProvider) && (nativeWebSettings()
      ? configuredFetchProviderId(ctx.web, ctx.loader.entries()) === CODEX_FETCH_FALLBACK_PROVIDER_ID
      : fetchRouted && normalizeFetchProvider(settings.get()[FETCH_PROVIDER_FIELD]) === FETCH_PROVIDER_CODEX_FALLBACK),
  })

  for (const [provider, selection] of [[codexFetch, FETCH_PROVIDER_CODEX], [fallbackFetch, FETCH_PROVIDER_CODEX_FALLBACK]]) {
    ctx.web.registerFetchProvider?.({
      ...provider,
      available: () => nativeWebSettings()
        ? configuredFetchProviderId(ctx.web, ctx.loader.entries()) === provider.id
        : fetchRouted && normalizeFetchProvider(settings.get()[FETCH_PROVIDER_FIELD]) === selection,
    })
  }
  ctx.web.registerFetchProvider?.({
    ...chainFetch,
    available: () => fetchActive && (nativeWebSettings()
      ? fetchConfiguredId() === FETCH_CHAIN_PROVIDER_ID
      : fetchRouted && settings.get()[FETCH_ORDER_FIELD] !== undefined),
  })

  ctx.effect(() => {
    if (nativeWebSettings()) return undefined
    const web = ctx.web
    const configuredId = () => configuredFetchProviderId(web, ctx.loader.entries())
    const router = createCodexFetchRouter({
      registry: realFetchProviders,
      configuredId,
      mode: () => fetchRouted && !nativeWebSettings() ? normalizeFetchProvider(settings.get()[FETCH_PROVIDER_FIELD]) : 'dsh',
      codex: codexFetch,
      allowed: fetchAllowed,
      chain: chainFetch,
      orderEnabled: () => fetchActive && fetchRouted && !nativeWebSettings() && settings.get()[FETCH_ORDER_FIELD] !== undefined,
    })
    if (router !== undefined) {
      try { web.fetchProviders = router } catch { /* A host without a writable registry cannot opt in. */ }
      fetchRouted = web.fetchProviders === router
    }
    if (!fetchRouted) {
      diagnosticLog.warn('fetch', 'Codex webpage reading is unavailable: DSH does not support fetch routing')
      if (settings.get()[FETCH_ORDER_FIELD] !== undefined || [FETCH_PROVIDER_CODEX, FETCH_PROVIDER_CODEX_FALLBACK].includes(normalizeFetchProvider(settings.get()[FETCH_PROVIDER_FIELD]))) {
        diagnosticLog.error('fetch', 'Configured Codex webpage reading could not be activated; select DSH or update the host')
        throw new Error('Configured Codex webpage reading could not be activated; select DSH or update the host')
      }
      return undefined
    }
    diagnosticLog.info('fetch', 'webpage reading is routed without replacing the configured DSH provider')
    return () => { fetchRouted = false; if (web.fetchProviders === router) web.fetchProviders = realFetchProviders }
  }, 'codex-subscription: fetch router')

  ctx.effect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      if (webSettings) await syncWebSettings()
      else await fetchOrderSettings.initialize()
    })
      .catch(error => ctx.logger?.warn?.('could not migrate webpage reading order: %s', error.message))
    return () => { active = false }
  }, 'codex-subscription: fetch order migration')

  // With "other models" switched off, subscription search, images and connectors serve conversations on this plugin's own models only.
  const servesCurrentModel = () => {
    if (settings.get().otherModels !== 'off') return true
    const provider = currentAgent()?.session.requestContext?.()?.provider
    return provider === undefined || provider === providerId
  }

  const realSearchProviders = ctx.web.searchProviders
  const resolveDshSearch = () => realSearchProviders?.get(nativeWebSettings() ? webSettings.nativeSearch() ?? DSH_SEARCH_PROVIDER_FALLBACK : searchProvider.dshProviderId())
  const gateSearch = provider => gateSearchProvider(provider, {
    allowed: llmProvider => settings.get().otherModels !== 'off' || (llmProvider ?? currentAgent()?.session.requestContext?.()?.provider) === providerId,
    resolveDshProvider: resolveDshSearch,
  })
  const codexSearch = createCodexSearchProvider({
    resolvePreferences: () => readCapabilitySettings(settings.get()),
    getAuth: resolveAuth,
    readCredential: options => store.read(providerId, options),
    resolveModel: resolveWebModel,
    resolveSessionId: () => currentAgent()?.session.id,
    fetch: (input, init) => network.fetch('search', input, init),
  })
  const searchTrace = route => diagnosticLog.info('search', `web search: ${route}`)
  const tracedCodexSearch = gateSearch({
    id: codexSearch.id,
    title: 'Codex Subscription',
    available: () => codexSearch.available(),
    ready: llmProvider => codexSearch.ready(llmProvider),
    async search(request, signal) {
      const result = await codexSearch.search(request, signal)
      searchTrace('answered by Codex subscription')
      return result
    },
  })
  ctx.web.registerSearchProvider(tracedCodexSearch)
  // The registry as DSH built it: the search router below stands in for it, and the DSH provider is always looked up here.
  const dshSearch = gateSearch(createDshSearchProvider({
    report: searchTrace,
    resolveDshProvider: resolveDshSearch,
  }))
  ctx.web.registerSearchProvider(dshSearch)
  const autoSearch = gateSearch(createCodexAutoSearchProvider({
    codex: tracedCodexSearch,
    resolveModelProvider: () => currentAgent()?.session.requestContext?.()?.provider,
    resolveDshProvider: () => dshSearch,
  }))
  ctx.web.registerSearchProvider(autoSearch)

  // Search is routed at lookup time, so the provider DSH has configured (and its settings page shows) is never replaced.
  let searchRouted = false
  ctx.effect(() => {
    if (nativeWebSettings()) return undefined
    const web = ctx.web
    const router = createSearchRouter({
      registry: realSearchProviders,
      configuredId: () => searchProvider.current(),
      // Each provider enforces the model switch at request time, including legacy hosts.
      mode: () => settings.get()[SEARCH_PROVIDER_FIELD],
      enabled: () => !nativeWebSettings(),
      providers: { codex: tracedCodexSearch, auto: autoSearch, dsh: dshSearch },
    })
    if (router === undefined) return undefined
    try { web.searchProviders = router } catch { return undefined }
    if (web.searchProviders !== router) return undefined
    searchRouted = true
    diagnosticLog.info('search', 'web search is routed without replacing the configured provider')
    return () => { searchRouted = false; if (web.searchProviders === router) web.searchProviders = realSearchProviders }
  }, 'codex-subscription: search router')

  ctx.effect(() => {
    const select = async value => {
      if (nativeWebSettings()) return
      // Hosts that do not let the registry be stood in for fall back to pointing DSH's web runtime at a provider of this plugin.
      if (searchRouted) { diagnosticLog.info('search', `web search source is ${value[SEARCH_PROVIDER_FIELD]}`); return }
      try {
        await searchProvider.select(value[SEARCH_PROVIDER_FIELD])
        diagnosticLog.info('search', `web search source is ${searchProvider.current()}`)
      } catch (error) {
        ctx.logger?.warn?.('could not select the configured web search provider: %s', error.message)
        diagnosticLog.warn('search', 'could not select the web search provider', error.message)
      }
    }
    void select(settings.get())
    return settings.watch(select)
  }, 'codex-subscription: search provider selection')

  if (webSettings) {
    ctx.effect(() => {
      // Document notifications can precede the running fiber's new configuration.
      let timer
      const runSync = () => {
        void syncWebSettings().catch(error => {
          ctx.logger?.warn?.('could not sync Web Search and Fetch settings: %s', error.message)
        })
      }
      const sync = () => {
        clearTimeout(timer)
        timer = setTimeout(runSync, 75)
      }
      const disposeReady = typeof ctx.on === 'function' ? ctx.on('ready', runSync) : undefined
      if (ctx.fiber?.state === 2) queueMicrotask(runSync)
      const documentPath = ctx.settings.documentPath
      if (typeof documentPath === 'string') watchFile(documentPath, { persistent: false, interval: 250 }, sync)
      sync()
      return () => {
        disposeReady?.()
        clearTimeout(timer)
        if (typeof documentPath === 'string') unwatchFile(documentPath, sync)
      }
    }, 'codex-subscription: migrate web provider settings')

    ctx.effect(() => () => {
      webSettings.restoreOnBundleRemoval?.()
    }, 'codex-subscription: restore web providers on bundle removal')
  }

  return Object.freeze({
    webSettings,
    nativeWebSettings,
    fetchOrderSettings,
    fetchRoutingAvailable: () => fetchRouted,
    searchProvider,
    servesCurrentModel,
    runWithWebSyncLock: operation => serializeSync(operation),
    ensureWebSettingsReady: () => syncWebSettings(),
  })
}
