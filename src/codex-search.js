import { domainAllowed } from './capability-settings.js'
import { countActivity, recordActivity } from './activity-summary.js'
import { fedrampHeaders } from './account-vault.js'
import { readSubscriptionCredentials, subscriptionCredentialReady } from './subscription-credentials.js'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { diagnosticLog } from './diagnostic-log.js'

import { WebError } from '@deepseek-ai/dsh-web'
import { USER_AGENT } from './version.js'
import { readCapabilitySettings } from './capability-settings.js'
import { authFailureMessage, SIGN_IN_RENEW } from './http-failure.js'

export const CODEX_SEARCH_PROVIDER_ID = 'codex-subscription'
export const CODEX_AUTO_SEARCH_PROVIDER_ID = 'codex-subscription-auto'
export const CODEX_SEARCH_URL = 'https://chatgpt.com/backend-api/codex/alpha/search'

const DEFAULT_MODEL = 'gpt-6-luna'
const MAX_OUTPUT_TOKENS = 4096
const MAX_SOURCE_DATE = 64
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504])

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonEmpty = value => typeof value === 'string' && value.length > 0 ? value : undefined
const displayText = value => {
  const text = nonEmpty(value)?.replace(/\s+/gu, ' ').trim()
  if (text === undefined || text.length === 0) return undefined
  return text
}
const boundedDisplayText = (value, maximum) => {
  const text = displayText(value)
  if (text === undefined || text.length <= maximum) return text
  return `${text.slice(0, maximum - 1)}…`
}

function sourceOf(value) {
  if (!record(value) || value.type === 'error' || value.title === 'Internal Error') return undefined
  const url = nonEmpty(value.url)
  if (url === undefined) return undefined
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
  const title = displayText(value.title) ?? parsed.hostname
  const snippet = displayText(value.snippet)
  const publishedAt = boundedDisplayText(value.published_at, MAX_SOURCE_DATE)
    ?? boundedDisplayText(value.publishedAt, MAX_SOURCE_DATE)
  return {
    url,
    title,
    ...(snippet === undefined ? {} : { snippet }),
    ...(publishedAt === undefined ? {} : { publishedAt }),
  }
}

function parseSearchResponse(value) {
  const results = record(value) && value.results == null && typeof value.output === 'string'
    ? []
    : value?.results
  if (!record(value) || !Array.isArray(results)) {
    throw new Error('Codex returned a malformed search response')
  }
  const seen = new Set()
  const sources = []
  for (const result of results) {
    const source = sourceOf(result)
    if (source === undefined || seen.has(source.url)) continue
    seen.add(source.url)
    sources.push(source)
  }
  return {
    sources,
    truncated: false,
  }
}

/** Create the DSH web provider backed only by the ChatGPT subscription search endpoint. */
export function createCodexSearchProvider(options) {
  const fetchSearch = options.fetch ?? fetch
  return Object.freeze({
    id: CODEX_SEARCH_PROVIDER_ID,
    available: () => true,
    ready: () => readCapabilitySettings(options.resolvePreferences?.()).searchMode === 'disabled'
      ? false : subscriptionCredentialReady(options.readCredential),
    async search(request, signal, automatic = false) {
      const started = Date.now()
      signal?.throwIfAborted()
      const preferences = readCapabilitySettings(options.resolvePreferences?.())
      if (preferences.searchMode === 'disabled') throw new WebError('Codex search is disabled in subscription settings', 'WEB_PROVIDER_UNAVAILABLE')
      const { access, accountId } = await readSubscriptionCredentials(options.getAuth, options.readCredential, signal)
      if (typeof access !== 'string' || access.length === 0
        || typeof accountId !== 'string' || accountId.length === 0) {
        throw new WebError('ChatGPT subscription is not signed in', 'WEB_PROVIDER_CREDENTIAL_MISSING')
      }
      const model = nonEmpty(options.resolveModel?.()) ?? DEFAULT_MODEL
      const id = nonEmpty(options.resolveSessionId?.()) ?? randomUUID()
      let response, authFailure
      try {
        const init = {
          method: 'POST',
          redirect: 'error',
          headers: {
            authorization: `Bearer ${access}`,
            'chatgpt-account-id': accountId,
            ...fedrampHeaders(access),
            accept: 'application/json',
            'content-type': 'application/json',
            originator: 'pi',
            'user-agent': USER_AGENT,
          },
          body: JSON.stringify({
            id,
            model,
            input: request.query,
            commands: {
              search_query: [{ q: request.query }],
              response_length: 'short',
            },
            settings: {
              allowed_callers: ['direct'],
              external_web_access: preferences.searchMode === 'indexed' ? 'indexed' : preferences.searchMode === 'live',
              ...(preferences.searchDomains.length > 0 ? { filters: { allowed_domains: preferences.searchDomains } } : {}),
            },
            max_output_tokens: MAX_OUTPUT_TOKENS,
          }),
          signal,
        }
        for (let attempt = 0; attempt < 2; attempt++) {
          response = await fetchSearch(CODEX_SEARCH_URL, init)
          signal?.throwIfAborted()
          authFailure = response.ok ? undefined : await authFailureMessage(response)
          const requestId = response.headers?.get?.('x-request-id') ?? response.headers?.get?.('cf-ray')
          const detail = `model=${model}, mode=${preferences.searchMode}, attempt=${attempt + 1}${typeof requestId === 'string' && /^[a-zA-Z0-9._:-]{1,128}$/u.test(requestId) ? `, requestId=${requestId}` : ''}`
          const retry = authFailure === undefined && attempt === 0 && RETRYABLE_STATUSES.has(response.status)
          diagnosticLog.log(response.ok ? 'info' : 'warn', 'search', `Codex search HTTP ${response.status}${retry ? '; retrying once on the same source' : ''}`, detail)
          if (!retry) break
          try { void response.body?.cancel().catch(() => {}) } catch { /* best-effort release of the failed response */ }
          await wait(300, undefined, { signal })
        }
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError') {
          throw new WebError('Codex search aborted', 'WEB_ABORTED', { cause: error })
        }
        throw new WebError('Codex search request failed', 'WEB_PROVIDER_ERROR', { cause: error })
      }
      if (!response.ok) {
        if (signal?.aborted) throw new WebError('Codex search aborted', 'WEB_ABORTED', { cause: signal.reason })
        throw authFailure === SIGN_IN_RENEW
          ? new WebError(authFailure, 'WEB_PROVIDER_CREDENTIAL_MISSING')
          : authFailure !== undefined ? new WebError(authFailure, 'WEB_PROVIDER_ERROR')
          : new WebError(`Codex search request failed (HTTP ${response.status})`, 'WEB_PROVIDER_ERROR')
      }
      let value
      try {
        value = await response.json()
        signal?.throwIfAborted()
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError') throw new WebError('Codex search aborted', 'WEB_ABORTED', { cause: error })
        throw new WebError('Codex returned an unreadable search response', 'WEB_PROVIDER_ERROR', { cause: error })
      }
      try {
        const result = parseSearchResponse(value)
        if (preferences.searchDomains.length > 0) {
          const previous = result.sources.length
          result.sources = result.sources.filter(source => domainAllowed(source.url,preferences.searchDomains))
          countActivity('searchFiltered',previous-result.sources.length)
        }
        if (!automatic) {
          countActivity('searchCodex')
          countActivity('searchSources',result.sources?.length ?? 0)
          recordActivity(result.sources?.length ? 'searchDone' : 'searchEmpty', Date.now()-started, 'Codex',result.sources?.length ?? 0)
        }
        return result
      } catch (error) {
        throw new WebError('Codex returned a malformed search response', 'WEB_PROVIDER_ERROR', { cause: error })
      }
    },
  })
}

const UNAVAILABLE_CODES = new Set(['WEB_PROVIDER_CREDENTIAL_MISSING', 'WEB_PROVIDER_UNAVAILABLE', 'WEB_PROVIDER_CONFIGURED_MISSING', 'WEB_PROVIDER_CONFIGURED_UNAVAILABLE'])
const unavailable = error => typeof error?.code === 'string' && UNAVAILABLE_CODES.has(error.code)

/** Route each request by its initiating model; when that side has no sign-in or key, use the other one. */
export function createCodexAutoSearchProvider(options) {
  const dsh = () => {
    const provider = options.resolveDshProvider?.()
    if (provider === undefined || provider.id === CODEX_AUTO_SEARCH_PROVIDER_ID || provider.id === CODEX_SEARCH_PROVIDER_ID || provider.available() !== true) {
      throw new WebError('DSH default search is unavailable', 'WEB_PROVIDER_UNAVAILABLE')
    }
    return provider
  }
  const viaDsh = (request, signal) => {
    try {
      return Promise.resolve(dsh().search(request, signal))
    } catch (error) {
      return Promise.reject(error)
    }
  }
  const viaCodex = (request, signal) => options.codex.search(request, signal, true)
  return Object.freeze({
    id: CODEX_AUTO_SEARCH_PROVIDER_ID,
    title: 'Codex Subscription (Auto)',
    available: () => true,
    async ready(llmProvider) {
      if (await options.codex.ready?.(llmProvider) ?? true) return true
      try { return await dsh().ready?.(llmProvider) ?? true } catch { return false }
    },
    async search(request, signal) {
      const started = Date.now()
      const codexFirst = options.resolveModelProvider?.() === 'openai-codex'
      const [first, second] = codexFirst ? [viaCodex, viaDsh] : [viaDsh, viaCodex]
      try {
        const result = await first(request, signal)
        signal?.throwIfAborted()
        countActivity(codexFirst ? 'searchCodex' : 'searchHost')
        countActivity('searchSources',result?.sources?.length ?? 0)
        recordActivity(result?.sources?.length ? 'searchDone' : 'searchEmpty', Date.now()-started, codexFirst ? 'Codex' : 'DSH',result?.sources?.length ?? 0)
        return result
      } catch (error) {
        if (!unavailable(error) || signal?.aborted) throw error
        try {
          const result = await second(request, signal)
          signal?.throwIfAborted()
          countActivity(codexFirst ? 'searchHost' : 'searchCodex')
          countActivity('searchSources',result?.sources?.length ?? 0)
          recordActivity('searchFallback',Date.now()-started,codexFirst ? 'DSH' : 'Codex',result?.sources?.length ?? 0)
          return result
        } catch (fallbackError) {
          if (!signal?.aborted) recordActivity('searchUnavailable', Date.now()-started, codexFirst ? 'Codex' : 'DSH')
          // Report the preferred side's reason: it is the one the conversation's model expects to work.
          throw unavailable(fallbackError) ? error : fallbackError
        }
      }
    },
  })
}
