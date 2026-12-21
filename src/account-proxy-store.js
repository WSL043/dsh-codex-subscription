import { randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpsRequest } from 'node:https'
import { dirname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { HttpsProxyAgent } from 'https-proxy-agent'

const VERSION = 1
const MAX_URL_LENGTH = 512
const MAX_ACCOUNTS = 64
const DEFAULT_PROBE_TARGET = new URL('https://auth.openai.com/')
const DEFAULT_PROBE_TIMEOUT_MS = 6_000
const EMPTY = Object.freeze({ defaultProxy: undefined, accounts: Object.freeze({}) })

/**
 * Validate and canonicalize an explicit HTTP/HTTPS upstream proxy URL.
 * Empty input returns undefined (clears the binding). Invalid input throws.
 */
export function validateProxyUrl(raw) {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') throw Object.assign(new Error('Invalid proxy URL'), { code: 'invalid-proxy' })
  const trimmed = raw.trim()
  if (trimmed === '') return undefined
  if (trimmed.length > MAX_URL_LENGTH || /[\s\p{Cc}]/u.test(trimmed)) {
    throw Object.assign(new Error('Invalid proxy URL'), { code: 'invalid-proxy' })
  }
  const withScheme = trimmed.includes('://') ? trimmed : `http://${trimmed}`
  let url
  try {
    url = new URL(withScheme)
  } catch {
    throw Object.assign(new Error('Invalid proxy URL'), { code: 'invalid-proxy' })
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
    throw Object.assign(new Error('Proxy URL must use http:// or https://'), { code: 'invalid-proxy' })
  }
  if ((url.pathname && url.pathname !== '/') || url.search || url.hash) {
    throw Object.assign(new Error('Proxy URL must not include a path, query, or fragment'), { code: 'invalid-proxy' })
  }
  try {
    if (url.username) decodeURIComponent(url.username)
    if (url.password) decodeURIComponent(url.password)
  } catch {
    throw Object.assign(new Error('Invalid proxy credentials encoding'), { code: 'invalid-proxy' })
  }
  return url.toString()
}

/** Mask embedded proxy credentials so secrets never cross RPC, UI, or logs. */
export function maskProxyUrl(raw) {
  if (typeof raw !== 'string' || raw === '') return ''
  try {
    const url = new URL(raw)
    const auth = url.username || url.password
      ? `${url.username ? `${decodeURIComponent(url.username)}:` : ''}****@`
      : ''
    const port = url.port ? `:${url.port}` : ''
    return `${url.protocol}//${auth}${url.hostname}${port}`
  } catch {
    return ''
  }
}

export function proxySlotView(raw) {
  if (typeof raw !== 'string' || raw === '') return { configured: false, display: '', hasAuth: false }
  let hasAuth = false
  try {
    const url = new URL(raw)
    hasAuth = Boolean(url.username || url.password)
  } catch { /* ignore */ }
  return { configured: true, display: maskProxyUrl(raw), hasAuth }
}

function parseState(raw) {
  let parsed
  try { parsed = JSON.parse(raw) } catch (error) {
    throw Object.assign(new Error('Account proxy configuration is malformed'), { code: 'corrupt-proxy-config', cause: error })
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.version !== VERSION) {
    throw Object.assign(new Error('Account proxy configuration has an unsupported format'), { code: 'corrupt-proxy-config' })
  }
  let defaultProxy
  if (parsed.defaultProxy !== undefined && parsed.defaultProxy !== null && parsed.defaultProxy !== '') {
    try { defaultProxy = validateProxyUrl(parsed.defaultProxy) } catch (error) {
      throw Object.assign(new Error('Account proxy configuration contains an invalid default proxy'), { code: 'corrupt-proxy-config', cause: error })
    }
  }
  const accounts = {}
  if (parsed.accounts !== undefined) {
    if (!parsed.accounts || typeof parsed.accounts !== 'object' || Array.isArray(parsed.accounts)) {
      throw Object.assign(new Error('Account proxy configuration contains malformed accounts'), { code: 'corrupt-proxy-config' })
    }
    const entries = Object.entries(parsed.accounts)
    if (entries.length > MAX_ACCOUNTS) {
      throw Object.assign(new Error(`Account proxy configuration exceeds ${MAX_ACCOUNTS} accounts`), { code: 'corrupt-proxy-config' })
    }
    for (const [id, entry] of entries) {
      if (typeof id !== 'string' || id.length === 0 || id.length > 128 || !entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw Object.assign(new Error('Account proxy configuration contains a malformed account entry'), { code: 'corrupt-proxy-config' })
      }
      let primary, backup
      try {
        primary = validateProxyUrl(entry.primary)
        backup = validateProxyUrl(entry.backup)
      } catch (error) {
        throw Object.assign(new Error('Account proxy configuration contains an invalid account proxy URL'), { code: 'corrupt-proxy-config', cause: error })
      }
      if (backup && backup === primary) backup = undefined
      if (!primary && backup) { primary = backup; backup = undefined }
      if (!primary) {
        throw Object.assign(new Error('Account proxy configuration contains an empty account entry'), { code: 'corrupt-proxy-config' })
      }
      accounts[id] = Object.freeze({ primary, ...(backup ? { backup } : {}) })
    }
  }
  return Object.freeze({ defaultProxy, accounts: Object.freeze(accounts) })
}

function stageWrite(file, state) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${randomUUID()}.tmp`
  const payload = {
    version: VERSION,
    ...(state.defaultProxy ? { defaultProxy: state.defaultProxy } : {}),
    accounts: state.accounts,
  }
  const fd = openSync(temporary, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, `${JSON.stringify(payload, null, 2)}\n`)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
  return temporary
}

/**
 * Bounded, secret-free single-proxy HTTPS CONNECT reachability probe.
 * Never sends account cookies or Bearer tokens and never echoes raw errors.
 */
export function probeUpstreamProxy(proxyUrl, { signal, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS, target = DEFAULT_PROBE_TARGET, now = Date.now } = {}) {
  const canonical = validateProxyUrl(proxyUrl)
  if (!canonical) throw Object.assign(new Error('Invalid proxy URL'), { code: 'invalid-proxy' })
  signal?.throwIfAborted()
  const startedAt = now()
  return new Promise((resolve, reject) => {
    let settled = false
    let timer
    const attempt = new AbortController()
    const combined = signal ? AbortSignal.any([signal, attempt.signal]) : attempt.signal
    const done = (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn(value)
    }
    const agent = new HttpsProxyAgent(canonical, { signal: combined })
    let connectStatus
    agent.on('proxyConnect', res => { connectStatus = res?.statusCode })
    const req = httpsRequest(target, { method: 'HEAD', agent, signal: combined }, res => {
      res.resume()
      if (connectStatus !== undefined && connectStatus !== 200) {
        done(resolve, { ok: false, code: connectStatus === 407 ? 'proxy-auth' : 'connect-failed' })
        return
      }
      done(resolve, { ok: true, latencyMs: Math.max(1, Math.round(now() - startedAt)) })
    })
    timer = setTimeout(() => {
      attempt.abort()
      req.destroy()
      done(resolve, { ok: false, code: 'timeout' })
    }, timeoutMs)
    timer.unref?.()
    req.on('error', error => {
      if (signal?.aborted) { done(reject, signal.reason ?? error); return }
      const code = String(error?.code ?? '')
      if (connectStatus === 407 || /407/.test(String(error?.message ?? ''))) {
        done(resolve, { ok: false, code: 'proxy-auth' })
      } else if (/ETIMEDOUT|TIMEOUT/u.test(code)) {
        done(resolve, { ok: false, code: 'timeout' })
      } else if (/CERT_|TLS|SSL/u.test(code)) {
        done(resolve, { ok: false, code: 'tls-error' })
      } else {
        done(resolve, { ok: false, code: 'connect-failed' })
      }
    })
    req.end()
  })
}

/**
 * Profile-scoped, in-memory cached proxy routing store with strict fail-closed
 * per-account isolation. Zero synchronous disk reads on the request hot path.
 */
export function createAccountProxyStore({ file, writable = () => true, onChanged, probe = probeUpstreamProxy } = {}) {
  let cached
  let writeChain = Promise.resolve()

  const readState = () => {
    if (cached !== undefined) return cached
    if (!file) { cached = EMPTY; return cached }
    let raw
    try {
      raw = readFileSync(file, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') { cached = EMPTY; return cached }
      cached = Object.freeze({ defaultProxy: undefined, accounts: Object.freeze({}), loadError: error })
      return cached
    }
    try {
      cached = parseState(raw)
    } catch (error) {
      cached = Object.freeze({ defaultProxy: undefined, accounts: Object.freeze({}), loadError: error })
    }
    return cached
  }

  const persist = (mutate, signal) => {
    const run = writeChain.catch(() => {}).then(async () => {
      signal?.throwIfAborted()
      if (!writable() || !file) throw Object.assign(new Error('Proxy settings are read-only'), { code: 'read-only' })
      const current = readState()
      if (current.loadError) throw current.loadError
      const next = mutate(current)
      if (next === current) return current
      const temporary = stageWrite(file, next)
      try {
        for (let attempt = 0; ; attempt += 1) {
          signal?.throwIfAborted()
          try { renameSync(temporary, file); break }
          catch (error) {
            if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt >= 10) throw error
            await delay(Math.min(250, 4 * 2 ** attempt), undefined, { signal })
          }
        }
      } finally {
        rmSync(temporary, { force: true })
      }
      cached = next
      try { onChanged?.() } catch { /* observers must not fail persistence */ }
      return next
    })
    writeChain = run.catch(() => {})
    return run
  }

  return Object.freeze({
    /**
     * Resolve routing policy for one account ID (or null for brand-new logins).
     * Account-bound and plugin-default proxies are strictly fail-closed: they
     * never leak traffic back to the host IP or another account's proxy.
     */
    hasAccountProxies() {
      const state = readState()
      return Boolean(state.loadError || Object.keys(state.accounts).length > 0)
    },

    planFor(accountId) {
      const state = readState()
      if (state.loadError) {
        return {
          isolated: true,
          source: 'account-proxy-error',
          candidates: [],
          error: state.loadError,
        }
      }
      if (typeof accountId === 'string' && accountId !== '') {
        const entry = state.accounts[accountId]
        if (entry?.primary) {
          return {
            isolated: true,
            source: 'account-proxy',
            candidates: entry.backup ? [entry.primary, entry.backup] : [entry.primary],
          }
        }
      }
      if (state.defaultProxy) {
        return {
          isolated: true,
          source: 'plugin-proxy',
          candidates: [state.defaultProxy],
        }
      }
      return { isolated: false, source: 'legacy', candidates: [] }
    },

    status(accounts = []) {
      const state = readState()
      const list = Array.isArray(accounts) ? accounts : []
      return {
        writable: Boolean(file) && writable() === true,
        defaultProxy: proxySlotView(state.defaultProxy),
        accounts: list.map(account => {
          const entry = state.accounts[account.id]
          return {
            id: account.id,
            label: account.label,
            ...(account.email ? { email: account.email } : {}),
            active: account.active === true,
            primary: proxySlotView(entry?.primary),
            backup: proxySlotView(entry?.backup),
          }
        }),
      }
    },

    saveDefault(raw, signal) {
      const normalized = validateProxyUrl(raw)
      return persist(current => Object.freeze({
        defaultProxy: normalized,
        accounts: current.accounts,
      }), signal)
    },

    saveAccount(accountId, { primary, backup } = {}, signal) {
      if (typeof accountId !== 'string' || accountId.length === 0 || accountId.length > 128) {
        throw Object.assign(new Error('Invalid account id'), { code: 'invalid-account' })
      }
      const nextPrimary = primary === undefined ? undefined : validateProxyUrl(primary)
      const nextBackup = backup === undefined ? undefined : validateProxyUrl(backup)
      return persist(current => {
        const prev = current.accounts[accountId]
        let resolvedPrimary = primary === undefined ? prev?.primary : nextPrimary
        let resolvedBackup = backup === undefined ? prev?.backup : nextBackup
        if (resolvedBackup && resolvedBackup === resolvedPrimary) resolvedBackup = undefined
        if (!resolvedPrimary && resolvedBackup) { resolvedPrimary = resolvedBackup; resolvedBackup = undefined }
        const accounts = { ...current.accounts }
        if (resolvedPrimary) {
          if (!Object.hasOwn(accounts, accountId) && Object.keys(accounts).length >= MAX_ACCOUNTS) {
            throw Object.assign(new Error(`Cannot configure proxies for more than ${MAX_ACCOUNTS} accounts`), { code: 'too-many-accounts' })
          }
          accounts[accountId] = Object.freeze({ primary: resolvedPrimary, ...(resolvedBackup ? { backup: resolvedBackup } : {}) })
        } else {
          delete accounts[accountId]
        }
        return Object.freeze({ defaultProxy: current.defaultProxy, accounts: Object.freeze(accounts) })
      }, signal)
    },

    removeAccount(accountId, signal) {
      return persist(current => {
        if (!current.accounts[accountId]) return current
        const accounts = { ...current.accounts }
        delete accounts[accountId]
        return Object.freeze({ defaultProxy: current.defaultProxy, accounts: Object.freeze(accounts) })
      }, signal)
    },

    clearAccounts(signal) {
      return persist(current => {
        if (Object.keys(current.accounts).length === 0) return current
        return Object.freeze({
          defaultProxy: current.defaultProxy,
          accounts: Object.freeze({}),
        })
      }, signal)
    },

    async test({ url, scope, accountId, slot } = {}, signal) {
      let targetUrl
      if (typeof url === 'string' && url.trim() !== '') {
        targetUrl = validateProxyUrl(url)
      } else {
        const state = readState()
        if (scope === 'default') targetUrl = state.defaultProxy
        else if (scope === 'account' && typeof accountId === 'string') {
          const entry = state.accounts[accountId]
          targetUrl = slot === 'backup' ? entry?.backup : entry?.primary
        }
      }
      if (!targetUrl) throw Object.assign(new Error('No proxy URL to test'), { code: 'invalid-proxy' })
      return probe(targetUrl, { signal })
    },
  })
}
