import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { request as httpsRequest } from 'node:https'
import { HttpsProxyAgent } from 'https-proxy-agent'
import {
  accountKeyForAccessTokenSync,
  accountKeyForChatgptIdSync,
  activeAccountKeySync,
  loadProxyAccountVault,
} from './account-vault.js'

const execFileAsync = promisify(execFile)
const CODEX_AUTH_HOST = 'auth.openai.com'
const ACCOUNT_PROXY_FILE_NAME = 'codex-subscription.account-proxies.json'
const ACCOUNT_PROXY_VERSION = 1
export const PROXY_CONNECT_TIMEOUT_MS = 8_000
const PROXY_COOLDOWN_BASE_MS = 30_000
const PROXY_COOLDOWN_MAX_MS = 300_000
const proxyHealth = new Map()

export function normalizeProxy(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined
  const value = raw.trim().includes('://') ? raw.trim() : `http://${raw.trim()}`
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.hostname === '') return undefined
    return url.toString()
  } catch {
    return undefined
  }
}

const stripBrackets = host => (host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host)
const defaultPortOf = target => target.port || (target.protocol === 'http:' ? '80' : '443')

export function bypassesProxy(hostname, port, rawNoProxy) {
  if (typeof rawNoProxy !== 'string' || rawNoProxy.trim() === '') return false
  const targetHost = stripBrackets(String(hostname ?? '').toLowerCase())
  return rawNoProxy.split(/[\s,]+/u).some(raw => {
    const entry = raw.trim().toLowerCase()
    if (entry === '*') return true
    if (entry === '') return false
    let host, entryPort
    if (entry.startsWith('[')) {
      const bracketed = /^\[([^\]]+)\](?::(\d+))?$/u.exec(entry)
      if (!bracketed) return false
      host = bracketed[1]
      entryPort = bracketed[2]
    } else if ((entry.match(/:/gu) ?? []).length > 1) {
      // Bare IPv6 address (e.g. ::1) has multiple colons and no port suffix.
      host = entry
    } else {
      const match = /^(.*?)(?::(\d+))?$/u.exec(entry)
      host = match?.[1]?.replace(/^\./u, '')
      entryPort = match?.[2]
    }
    if (!host || (entryPort && entryPort !== port)) return false
    return targetHost === host || targetHost.endsWith(`.${host}`)
  })
}

export function proxyFromEnvironment(env = process.env, target = new URL(`https://${CODEX_AUTH_HOST}/`)) {
  if (bypassesProxy(target.hostname.toLowerCase(), defaultPortOf(target), env.NO_PROXY ?? env.no_proxy)) return undefined
  return normalizeProxy(env.HTTPS_PROXY ?? env.https_proxy ?? env.ALL_PROXY ?? env.all_proxy)
}

function selectWindowsProxy(value) {
  if (typeof value !== 'string') return undefined
  const entries = value.split(';').map(item => item.trim()).filter(Boolean)
  const https = entries.find(item => /^https=/iu.test(item))
  const http = entries.find(item => /^http=/iu.test(item))
  const selected = (https ?? http ?? entries.find(item => !item.includes('=')))?.replace(/^[^=]+=/u, '')
  return normalizeProxy(selected)
}

export async function windowsSystemProxy(options = {}) {
  const run = options.execFile ?? execFileAsync
  const reg = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\reg.exe`
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
  try {
    const enabled = await run(reg, ['query', key, '/v', 'ProxyEnable'], { windowsHide: true, encoding: 'utf8', timeout: 10_000, signal: options.signal })
    if (!/REG_DWORD\s+0x1\b/iu.test(enabled.stdout)) return undefined
    const configured = await run(reg, ['query', key, '/v', 'ProxyServer'], { windowsHide: true, encoding: 'utf8', timeout: 10_000, signal: options.signal })
    const match = /^\s*ProxyServer\s+REG_\w+\s+(.+)$/imu.exec(configured.stdout)
    return selectWindowsProxy(match?.[1])
  } catch {
    return undefined
  }
}

export async function macSystemProxy(options = {}) {
  const run = options.execFile ?? execFileAsync
  try {
    const result = await run('/usr/sbin/scutil', ['--proxy'], { encoding: 'utf8', timeout: 10_000, signal: options.signal })
    if (!/^\s*HTTPSEnable\s*:\s*1\s*$/imu.test(result.stdout)) return undefined
    const host = /^\s*HTTPSProxy\s*:\s*(\S+)\s*$/imu.exec(result.stdout)?.[1]
    const port = /^\s*HTTPSPort\s*:\s*(\d+)\s*$/imu.exec(result.stdout)?.[1]
    return normalizeProxy(host && port ? `${host}:${port}` : undefined)
  } catch {
    return undefined
  }
}

export function codexSubscriptionProxyFile(env = process.env) {
  return env.DSH_CODEX_SUBSCRIPTION_PROXY_FILE ?? join(env.DSH_HOME ?? join(homedir(), '.dsh'), 'codex-subscription.proxy')
}

export function codexAccountProxyFile(env = process.env) {
  return env.DSH_CODEX_SUBSCRIPTION_ACCOUNT_PROXIES_FILE ?? join(env.DSH_HOME ?? join(homedir(), '.dsh'), ACCOUNT_PROXY_FILE_NAME)
}

/** Current global proxy setting without throwing on missing or invalid material. */
export function dedicatedProxySnapshot(env = process.env) {
  const envRaw = env.DSH_CODEX_SUBSCRIPTION_PROXY
  const envOverride = typeof envRaw === 'string' && envRaw.trim() !== ''
  const proxyFile = codexSubscriptionProxyFile(env)
  let fileRaw = ''
  let fileExists = true
  try {
    fileRaw = readFileSync(proxyFile, 'utf8').trim()
  } catch {
    fileExists = false
  }
  const envNormalized = envOverride ? normalizeProxy(envRaw) : undefined
  const fileNormalized = fileRaw !== '' ? normalizeProxy(fileRaw) : undefined
  const effective = envOverride ? envNormalized : fileNormalized
  const source = envOverride ? 'env' : fileRaw !== '' ? 'file' : 'none'
  return {
    url: effective ?? null,
    raw: envOverride ? String(envRaw).trim() : fileRaw,
    source,
    valid: effective !== undefined,
    envOverride,
    envValid: envOverride ? envNormalized !== undefined : undefined,
    fileExists,
    fileValid: fileRaw === '' ? undefined : fileNormalized !== undefined,
    filePath: proxyFile,
  }
}

export async function saveDedicatedProxy(raw, env = process.env) {
  const normalized = normalizeProxy(raw)
  if (normalized === undefined) throw Object.assign(new Error('Invalid proxy URL'), { code: 'invalid-proxy' })
  const proxyFile = codexSubscriptionProxyFile(env)
  await mkdir(dirname(proxyFile), { recursive: true })
  const temporary = `${proxyFile}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(temporary, `${normalized}\n`, { mode: 0o600 })
    await chmod(temporary, 0o600).catch(() => {})
    await rename(temporary, proxyFile)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
  return normalized
}

export function readAccountProxyConfig(env = process.env) {
  const filePath = codexAccountProxyFile(env)
  let raw = ''
  let exists = true
  try {
    raw = readFileSync(filePath, 'utf8')
  } catch {
    exists = false
  }
  const result = {
    filePath,
    exists,
    valid: true,
    error: undefined,
    version: ACCOUNT_PROXY_VERSION,
    allowHostNetworkFallback: false,
    accounts: {},
  }
  if (!exists || raw.trim() === '') return result
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    result.valid = false
    result.error = 'invalid JSON'
    return result
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    result.valid = false
    result.error = 'not an object'
    return result
  }
  if (value.version !== undefined && value.version !== ACCOUNT_PROXY_VERSION) {
    result.valid = false
    result.error = 'unsupported version'
    return result
  }
  if (value.allowHostNetworkFallback !== undefined && typeof value.allowHostNetworkFallback !== 'boolean') {
    result.valid = false
    result.error = 'invalid host fallback flag'
    return result
  }
  result.allowHostNetworkFallback = value.allowHostNetworkFallback === true
  if (value.accounts === undefined || value.accounts === null) return result
  if (typeof value.accounts !== 'object' || Array.isArray(value.accounts)) {
    result.valid = false
    result.error = 'invalid accounts'
    return result
  }
  for (const [id, entry] of Object.entries(value.accounts)) {
    if (typeof id !== 'string' || id.length === 0 || id.length > 128) {
      result.valid = false
      result.error = result.error ?? 'invalid account id'
      continue
    }
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      result.valid = false
      result.error = result.error ?? 'invalid account entry'
      continue
    }
    const primaryRaw = entry.primary === undefined || entry.primary === null ? '' : typeof entry.primary === 'string' ? entry.primary.trim() : null
    const fallbacksRaw = entry.fallbacks === undefined || entry.fallbacks === null ? [] : Array.isArray(entry.fallbacks) ? entry.fallbacks.map(item => (typeof item === 'string' ? item.trim() : null)) : null
    if (primaryRaw === null || fallbacksRaw === null || fallbacksRaw.some(item => item === null)) {
      result.valid = false
      result.error = result.error ?? 'invalid account proxy'
      continue
    }
    const primary = primaryRaw === '' ? undefined : normalizeProxy(primaryRaw)
    const fallbacks = []
    let entryValid = primaryRaw === '' || primary !== undefined
    for (const item of fallbacksRaw) {
      if (item === '') continue
      const normalized = normalizeProxy(item)
      if (normalized === undefined) {
        entryValid = false
        continue
      }
      fallbacks.push(normalized)
    }
    result.accounts[id] = { primaryRaw, fallbacksRaw, primary, fallbacks, valid: entryValid }
  }
  return result
}

function accountProxyConfigPayload(config) {
  const accounts = {}
  for (const [id, entry] of Object.entries(config?.accounts ?? {})) {
    if (entry === null || typeof entry !== 'object') continue
    const primary = normalizeProxy(entry.primary)
    const fallbacks = []
    if (Array.isArray(entry.fallbacks)) {
      for (const item of entry.fallbacks) {
        const normalized = normalizeProxy(item)
        if (normalized !== undefined && !fallbacks.includes(normalized)) fallbacks.push(normalized)
      }
    }
    if (primary === undefined && fallbacks.length === 0) continue
    accounts[id] = {
      ...(primary === undefined ? {} : { primary }),
      ...(fallbacks.length === 0 ? {} : { fallbacks }),
    }
  }
  return {
    version: ACCOUNT_PROXY_VERSION,
    allowHostNetworkFallback: config?.allowHostNetworkFallback === true,
    accounts,
  }
}

export async function writeAccountProxyConfig(config, env = process.env) {
  const proxyFile = codexAccountProxyFile(env)
  await mkdir(dirname(proxyFile), { recursive: true })
  const temporary = `${proxyFile}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(temporary, `${JSON.stringify(accountProxyConfigPayload(config), null, 2)}\n`, { mode: 0o600 })
    await chmod(temporary, 0o600).catch(() => {})
    await rename(temporary, proxyFile)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

export function globalDefaultProxyState(env = process.env) {
  const envRaw = env.DSH_CODEX_SUBSCRIPTION_PROXY
  if (typeof envRaw === 'string' && envRaw.trim() !== '') {
    const normalized = normalizeProxy(envRaw)
    return normalized
      ? { override: true, url: normalized, source: 'env' }
      : { override: true, url: undefined, source: 'env', error: new Error('No proxy available: DSH_CODEX_SUBSCRIPTION_PROXY is invalid') }
  }
  let raw
  try {
    raw = readFileSync(codexSubscriptionProxyFile(env), 'utf8')
  } catch {
    return { override: false, url: undefined, source: 'none', error: new Error('No proxy available: codex subscription proxy is not configured') }
  }
  if (raw.trim() === '') return { override: false, url: undefined, source: 'none', error: new Error('No proxy available: codex subscription proxy is empty') }
  const normalized = normalizeProxy(raw)
  return normalized
    ? { override: false, url: normalized, source: 'file' }
    : { override: false, url: undefined, source: 'file', error: new Error('No proxy available: codex subscription proxy is invalid') }
}

/**
 * Legacy environment/OS proxy resolution stays the default for users who have
 * not configured plugin proxies, preserving existing DSH behavior and tests.
 */
function resolveLegacyCodexProxy(options = {}) {
  return (async () => {
    const target = options.target ?? new URL(`https://${CODEX_AUTH_HOST}/`)
    const env = options.env ?? process.env
    if (bypassesProxy(target.hostname.toLowerCase(), defaultPortOf(target), env.NO_PROXY ?? env.no_proxy)) {
      return { url: undefined, source: 'bypass' }
    }
    const envProxy = proxyFromEnvironment(env, target)
    if (envProxy) return { url: envProxy, source: 'environment' }
    const platform = options.platform ?? process.platform
    const system = platform === 'win32'
      ? await windowsSystemProxy(options)
      : platform === 'darwin'
        ? await macSystemProxy(options)
        : undefined
    return system ? { url: system, source: 'system' } : { url: undefined, source: 'direct' }
  })()
}

/** Whether the user configured any plugin proxy policy instead of legacy env/OS mode. */
export function isExplicitProxyMode(env = process.env) {
  const global = dedicatedProxySnapshot(env)
  if (global.envOverride || global.source === 'file') return true
  const accounts = readAccountProxyConfig(env)
  return !accounts.valid || Object.keys(accounts.accounts).length > 0 || accounts.allowHostNetworkFallback === true
}

function headerValueOf(headers, name) {
  if (!headers) return undefined
  if (typeof headers.get === 'function') return headers.get(name)
  const lower = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return Array.isArray(value) ? value[0] : value
  }
  return undefined
}

export function resolveAccountKeyForRequestSync(options = {}) {
  if (options.accountId === null || options.noAccountProxy === true) return undefined
  if (typeof options.proxyAccountId === 'string' && options.proxyAccountId !== '') return options.proxyAccountId
  if (typeof options.accountId === 'string' && options.accountId !== '') return options.accountId
  if (options.area === 'login') return undefined
  const headers = options.headers
  if (headers) {
    const auth = headerValueOf(headers, 'authorization')
    if (typeof auth === 'string') {
      const match = /^Bearer\s+(.+)$/iu.exec(auth.trim())
      if (match) {
        const hit = accountKeyForAccessTokenSync(match[1])
        if (hit !== undefined) return hit
      }
    }
    const chatgptId = headerValueOf(headers, 'chatgpt-account-id')
    if (typeof chatgptId === 'string') {
      const hit = accountKeyForChatgptIdSync(chatgptId.trim())
      if (hit !== undefined) return hit
    }
  }
  if (typeof options.apiKey === 'string' && options.apiKey !== '') {
    const hit = accountKeyForAccessTokenSync(options.apiKey)
    if (hit !== undefined) return hit
  }
  return activeAccountKeySync()
}

export async function resolveAccountKeyForRequest(options = {}) {
  const sync = resolveAccountKeyForRequestSync(options)
  if (sync !== undefined || options.accountId === null || options.noAccountProxy === true || options.area === 'login' || (typeof options.accountId === 'string' && options.accountId !== '')) return sync
  await loadProxyAccountVault()
  return resolveAccountKeyForRequestSync(options)
}

export function buildProxyPlanSync(options = {}, accountId) {
  const env = options.env ?? process.env
  const config = readAccountProxyConfig(env)
  const allowHost = config.allowHostNetworkFallback === true
  const resolvedAccountId = accountId !== undefined ? accountId : resolveAccountKeyForRequestSync(options)
  const candidates = []
  const errors = []
  const add = (raw, source) => {
    const normalized = normalizeProxy(raw)
    if (normalized === undefined) return false
    if (!candidates.some(candidate => candidate.type === 'proxy' && candidate.url === normalized)) {
      candidates.push({ type: 'proxy', url: normalized, source })
    }
    return true
  }
  const envRaw = env.DSH_CODEX_SUBSCRIPTION_PROXY
  if (typeof envRaw === 'string' && envRaw.trim() !== '') {
    if (!add(envRaw, 'env')) errors.push(new Error('No proxy available: DSH_CODEX_SUBSCRIPTION_PROXY is invalid'))
  } else {
    if (!config.valid) errors.push(new Error(`No proxy available: account proxy configuration is ${config.error ?? 'invalid'}`))
    if (config.valid && typeof resolvedAccountId === 'string' && resolvedAccountId !== '') {
      const entry = config.accounts[resolvedAccountId]
      if (entry !== undefined) {
        if (entry.primary !== undefined) add(entry.primary, 'account-primary')
        else if (entry.primaryRaw !== '') errors.push(new Error('No proxy available: account proxy is invalid'))
        for (const fallback of entry.fallbacks) add(fallback, 'account-fallback')
        for (const item of entry.fallbacksRaw) {
          if (item !== '' && normalizeProxy(item) === undefined) errors.push(new Error('No proxy available: account fallback proxy is invalid'))
        }
      }
    }
    const globalState = globalDefaultProxyState(env)
    if (globalState.url !== undefined) add(globalState.url, 'global')
    else if (globalState.error) errors.push(globalState.error)
  }
  if (allowHost) candidates.push({ type: 'host', url: undefined, source: 'host' })
  return {
    accountId: typeof resolvedAccountId === 'string' ? resolvedAccountId : undefined,
    candidates,
    allowHostNetworkFallback: allowHost,
    error: candidates.length === 0 ? errors[0] ?? new Error('No proxy available: the Codex subscription proxy is unavailable') : undefined,
  }
}

export async function buildProxyPlan(options = {}) {
  const accountId = options.accountId !== undefined ? options.accountId : await resolveAccountKeyForRequest(options)
  return buildProxyPlanSync(options, accountId)
}

function proxyHealthDown(url, now = Date.now()) {
  const item = proxyHealth.get(url)
  return item !== undefined && item.downUntil > now
}

export function markProxyFailure(url, error) {
  if (typeof url !== 'string' || url === '') return
  const now = Date.now()
  const previous = proxyHealth.get(url)
  const failures = (previous?.failures ?? 0) + 1
  const cooldown = Math.min(PROXY_COOLDOWN_MAX_MS, PROXY_COOLDOWN_BASE_MS * 2 ** Math.min(failures - 1, 4))
  proxyHealth.set(url, { failures, downUntil: now + cooldown, lastError: error?.message ?? String(error ?? 'proxy failure') })
}

export function markProxySuccess(url) {
  if (typeof url === 'string' && url !== '') proxyHealth.delete(url)
}

function orderProxyCandidates(candidates, now = Date.now()) {
  const healthy = []
  const host = []
  const down = []
  for (const candidate of candidates) {
    if (candidate.type === 'host') host.push(candidate)
    else if (candidate.type === 'proxy' && proxyHealthDown(candidate.url, now)) down.push(candidate)
    else healthy.push(candidate)
  }
  return [...healthy, ...host, ...down]
}

async function resolveHostNetworkProxy(options = {}) {
  const target = options.target ?? new URL(`https://${CODEX_AUTH_HOST}/`)
  const env = options.env ?? process.env
  if (bypassesProxy(target.hostname.toLowerCase(), defaultPortOf(target), env.NO_PROXY ?? env.no_proxy)) {
    return { url: undefined, source: 'direct' }
  }
  const envProxy = normalizeProxy(env.HTTPS_PROXY ?? env.https_proxy ?? env.ALL_PROXY ?? env.all_proxy)
  if (envProxy !== undefined) return { url: envProxy, source: 'environment' }
  const platform = options.platform ?? process.platform
  const system = platform === 'win32' ? await windowsSystemProxy(options) : platform === 'darwin' ? await macSystemProxy(options) : undefined
  return system !== undefined ? { url: system, source: 'system' } : { url: undefined, source: 'direct' }
}

export async function materializeProxyCandidates(plan, options = {}) {
  const out = []
  for (const candidate of orderProxyCandidates(plan.candidates)) {
    if (candidate.type !== 'host') {
      out.push(candidate)
      continue
    }
    const host = await resolveHostNetworkProxy({ ...options, target: options.target, env: options.env ?? process.env })
    if (host.url !== undefined) out.push({ type: 'proxy', url: host.url, source: host.source, host: true })
    else out.push({ type: 'direct', url: undefined, source: 'direct', host: true })
  }
  return out
}

export async function selectProxyRoute(plan, options = {}) {
  const candidates = await materializeProxyCandidates(plan, options)
  const first = candidates[0]
  if (first === undefined) throw plan.error ?? new Error('No proxy available: the Codex subscription proxy is unavailable')
  return first
}

/**
 * Candidate chain for explicit WebSocket connections. Legacy mode returns the
 * single environment/system/direct route so existing proxy behavior is kept.
 */
export async function resolveWebSocketProxyCandidates(options = {}) {
  const target = options.target
  if (!(target instanceof URL) || target.protocol !== 'wss:') {
    throw new Error(`No proxy available: the Codex subscription proxy only allows secure WebSocket (wss://) connections (${target?.protocol ?? 'unknown'})`)
  }
  const env = options.env ?? process.env
  if (!isExplicitProxyMode(env)) {
    const route = await resolveLegacyCodexProxy({ ...options, target, env })
    return [route.url === undefined ? { type: 'direct', url: undefined, source: 'direct' } : { type: 'proxy', url: route.url, source: route.source }]
  }
  const plan = await buildProxyPlan({ ...options, target, env })
  const candidates = await materializeProxyCandidates(plan, { ...options, target, env })
  if (candidates.length === 0) throw plan.error ?? new Error('No proxy available: the Codex subscription proxy is unavailable')
  return candidates
}

export async function fetchWithProxyChain(input, init, plan, options = {}) {
  const env = options.env ?? process.env
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  const proxyFetch = options.proxyFetch
  const ordered = await materializeProxyCandidates(plan, { ...options, target: options.target, env })
  if (ordered.length === 0) throw plan.error ?? new Error('No proxy available: the Codex subscription proxy is unavailable')
  let lastError
  for (const candidate of ordered) {
    signal?.throwIfAborted()
    options.onAttempt?.(candidate)
    try {
      if (candidate.type === 'proxy') {
        if (typeof proxyFetch !== 'function') throw new Error('No proxy available: the Codex subscription proxy transport is unavailable')
        const response = await proxyFetch(input, init, candidate.url, options.tls ?? {}, {
          connectTimeoutMs: options.connectTimeoutMs ?? PROXY_CONNECT_TIMEOUT_MS,
          onTransportFailure: () => markProxyFailure(candidate.url),
        })
        markProxySuccess(candidate.url)
        return { response, route: candidate }
      }
      if (candidate.type === 'direct') {
        if (typeof options.directFetch !== 'function') throw new Error('No proxy available: the Codex subscription proxy unavailable')
        const response = await options.directFetch(input, init)
        return { response, route: candidate }
      }
    } catch (error) {
      if (signal?.aborted) throw error
      if (candidate.type === 'proxy') markProxyFailure(candidate.url, error)
      lastError = error
    }
  }
  throw lastError ?? plan.error ?? new Error('No proxy available: the Codex subscription proxy is unavailable')
}

export async function resolveCodexOAuthProxy(options = {}) {
  return (await resolveCodexProxy(options)).url
}

export async function resolveCodexProxy(options = {}) {
  const env = options.env ?? process.env
  if (!isExplicitProxyMode(env)) return resolveLegacyCodexProxy(options)
  const target = options.target ?? new URL(`https://${CODEX_AUTH_HOST}/`)
  const plan = await buildProxyPlan({ ...options, target, env })
  const selection = await selectProxyRoute(plan, { ...options, target, env })
  if (selection.type === 'proxy') return { url: selection.url, source: selection.host ? selection.source : 'proxy' }
  return { url: undefined, source: 'direct' }
}

export function testProxyTarget(proxyUrl, target, timeoutMs, signal) {
  return new Promise((resolve, reject) => {
    const agent = new HttpsProxyAgent(proxyUrl)
    let proxyConnectStatus
    agent.on('proxyConnect', response => { proxyConnectStatus = response?.statusCode })
    const req = httpsRequest(target, {
      method: 'GET',
      agent,
      timeout: timeoutMs,
      headers: {
        'user-agent': 'codex-subscription-proxy-test/1.0',
        accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
      },
    }, res => {
      if (proxyConnectStatus !== undefined && proxyConnectStatus !== 200) {
        res.resume()
        finish(reject, Object.assign(new Error(`Proxy CONNECT failed with HTTP ${proxyConnectStatus}`), { code: 'ERR_PROXY_CONNECT', proxyStatus: proxyConnectStatus }))
        return
      }
      const status = res.statusCode ?? 0
      const chunks = []
      let size = 0
      res.on('data', chunk => {
        if (size >= 2048) return
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        chunks.push(part)
        size += part.byteLength
      })
      res.on('end', () => finish(resolve, { status, body: Buffer.concat(chunks).toString('utf8').slice(0, 2048) }))
      res.on('error', error => finish(reject, error))
    })
    let settled = false
    const finish = (callback, value) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      callback(value)
    }
    req.on('timeout', () => req.destroy(Object.assign(new Error('Proxy test timed out'), { code: 'ETIMEDOUT' })))
    req.on('error', error => finish(reject, error))
    const onAbort = () => req.destroy(Object.assign(new Error('Proxy test aborted'), { name: 'AbortError' }))
    if (signal) {
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    req.end()
  })
}

export async function testDedicatedProxy(proxyUrl, signal) {
  const started = Date.now()
  const main = await testProxyTarget(proxyUrl, 'https://chatgpt.com/', 15_000, signal)
  if (main.status >= 500) throw Object.assign(new Error(`Proxy exit returned HTTP ${main.status}`), { code: 'proxy-bad-status' })
  let egressIp
  try {
    const ip = await testProxyTarget(proxyUrl, 'https://api.ipify.org?format=json', 8_000, signal)
    if (ip.status < 400) {
      const parsed = JSON.parse(ip.body)
      if (typeof parsed?.ip === 'string' && parsed.ip.length > 0 && parsed.ip.length <= 64) egressIp = parsed.ip
    }
  } catch { /* egress IP is optional */ }
  return {
    status: main.status,
    latencyMs: Date.now() - started,
    ...(egressIp === undefined ? {} : { egressIp }),
  }
}
