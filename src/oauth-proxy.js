import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const CODEX_AUTH_HOST = 'auth.openai.com'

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

export async function resolveCodexOAuthProxy(options = {}) {
  return (await resolveCodexProxy(options)).url
}

export async function resolveCodexProxy(options = {}) {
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
}
