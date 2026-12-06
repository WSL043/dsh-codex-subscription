// Helpers for running isolated official DSH hosts, probing their authenticated RPC
// endpoints, scanning startup logs, and terminating child process trees cleanly.
import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { delimiter, dirname, join, resolve } from 'node:path'

const DEFAULT_MAX_LOG_BYTES = 512 * 1024

export function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(error => error ? reject(error) : resolvePort(port))
    })
  })
}

export function redactTokens(text) {
  return String(text ?? '').replace(/(\btoken=)[A-Za-z0-9._~-]+/gu, '$1<redacted>')
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function sleep(ms) {
  return new Promise(done => setTimeout(done, ms))
}

function execFileAsync(file, args, options = {}) {
  return new Promise(resolveExec => {
    execFile(file, args, { windowsHide: true, ...options }, (error, stdout, stderr) => {
      resolveExec({ error, stdout: stdout ?? '', stderr: stderr ?? '' })
    })
  })
}

export async function killProcessTree(pid, { timeoutMs = 10_000 } = {}) {
  if (!Number.isInteger(pid) || pid <= 0) return
  if (process.platform === 'win32') {
    await execFileAsync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { timeout: timeoutMs })
    const deadline = Date.now() + Math.min(timeoutMs, 5000)
    while (Date.now() < deadline && isProcessAlive(pid)) {
      await sleep(100)
    }
    return
  }

  for (const target of [-pid, pid]) {
    try { process.kill(target, 'SIGTERM') } catch {}
  }
  const softDeadline = Date.now() + Math.min(timeoutMs, 3000)
  while (Date.now() < softDeadline && isProcessAlive(pid)) {
    await sleep(100)
  }
  if (!isProcessAlive(pid)) return
  for (const target of [-pid, pid]) {
    try { process.kill(target, 'SIGKILL') } catch {}
  }
  const hardDeadline = Date.now() + Math.min(timeoutMs, 2000)
  while (Date.now() < hardDeadline && isProcessAlive(pid)) {
    await sleep(100)
  }
}

function mergePathEnv(prefixDir, baseEnv = process.env) {
  const result = {}
  let existingPath = ''
  for (const [key, value] of Object.entries(baseEnv ?? {})) {
    if (/^path$/iu.test(key)) {
      if (typeof value === 'string' && value.length > 0) existingPath = value
      continue
    }
    result[key] = value
  }
  if (!prefixDir) {
    if (existingPath) result.PATH = existingPath
    return result
  }
  const parts = existingPath ? existingPath.split(delimiter).filter(Boolean) : []
  const normalizedPrefix = resolve(prefixDir)
  const filtered = parts.filter(part => resolve(part).toLowerCase() !== normalizedPrefix.toLowerCase())
  result.PATH = [normalizedPrefix, ...filtered].join(delimiter)
  return result
}

function findDshBinJs(startDir) {
  if (!startDir) return undefined
  const direct = resolve(startDir, '..', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  if (existsSync(direct)) return direct
  let current = resolve(startDir)
  for (let depth = 0; depth < 4; depth += 1) {
    const candidate = join(current, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
    if (existsSync(candidate)) return candidate
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return undefined
}

function findCommandInPath(names) {
  const pathValue = Object.entries(process.env).find(([key]) => /^path$/iu.test(key))?.[1] ?? ''
  for (const dir of pathValue.split(delimiter).filter(Boolean)) {
    for (const name of names) {
      const candidate = join(dir, name)
      if (existsSync(candidate)) return candidate
    }
  }
  return undefined
}

export function resolveDshRunner({ runnerBin, dshCmd } = {}) {
  let resolvedCmd = dshCmd ? resolve(dshCmd) : undefined
  let resolvedBin = runnerBin ? resolve(runnerBin) : (resolvedCmd ? dirname(resolvedCmd) : undefined)

  if (!resolvedCmd && resolvedBin) {
    const candidates = process.platform === 'win32'
      ? ['dsh.cmd', 'dsh.exe', 'dsh']
      : ['dsh']
    for (const name of candidates) {
      const candidate = join(resolvedBin, name)
      if (existsSync(candidate)) {
        resolvedCmd = candidate
        break
      }
    }
  }

  if (!resolvedCmd && !resolvedBin) {
    const names = process.platform === 'win32' ? ['dsh.cmd', 'dsh.exe', 'dsh'] : ['dsh']
    resolvedCmd = findCommandInPath(names)
    if (resolvedCmd) resolvedBin = dirname(resolvedCmd)
  }

  let binJs
  if (resolvedCmd && /bin\.js$/iu.test(resolvedCmd) && existsSync(resolvedCmd)) {
    binJs = resolvedCmd
  } else {
    binJs = findDshBinJs(resolvedBin) ?? (resolvedCmd ? findDshBinJs(dirname(resolvedCmd)) : undefined)
  }

  if (!binJs && (!resolvedCmd || !existsSync(resolvedCmd))) {
    throw new Error('Could not resolve DSH runner; provide runnerBin or dshCmd')
  }

  return Object.freeze({
    runnerBin: resolvedBin,
    dshCmd: resolvedCmd,
    binJs,
    packageRoot: binJs ? resolve(binJs, '..', '..') : undefined,
    envWithPath: env => mergePathEnv(resolvedBin, env),
  })
}

function appendBounded(buffer, chunk, limit = DEFAULT_MAX_LOG_BYTES) {
  const next = buffer + chunk
  return next.length > limit ? next.slice(-limit) : next
}

function buildCliInvocation(runner, args) {
  if (runner.binJs) {
    return { command: process.execPath, argv: [runner.binJs, ...args] }
  }
  if (process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(runner.dshCmd ?? '')) {
    return { command: process.env.ComSpec || 'cmd.exe', argv: ['/d', '/c', runner.dshCmd, ...args] }
  }
  return { command: runner.dshCmd, argv: args }
}

export async function runDshCli(runner, args, { env, cwd, timeoutMs = 120_000, allowFailure = false } = {}) {
  const resolved = typeof runner?.envWithPath === 'function' ? runner : resolveDshRunner(runner)
  const { command, argv } = buildCliInvocation(resolved, args)
  const mergedEnv = resolved.envWithPath(env ?? process.env)

  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, argv, {
      cwd,
      env: mergedEnv,
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false

    child.stdout?.on('data', chunk => { stdout = appendBounded(stdout, chunk.toString('utf8')) })
    child.stderr?.on('data', chunk => { stderr = appendBounded(stderr, chunk.toString('utf8')) })

    const timer = setTimeout(() => {
      timedOut = true
      void killProcessTree(child.pid)
    }, timeoutMs)

    child.on('error', error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      rejectRun(error)
    })

    child.on('close', code => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (timedOut) {
        rejectRun(new Error(`DSH CLI timed out after ${timeoutMs}ms: ${args.join(' ')}\n${redactTokens(`${stdout}\n${stderr}`.slice(-2000))}`))
        return
      }
      if (!allowFailure && code !== 0) {
        rejectRun(new Error(`DSH CLI failed (${code}): ${args.join(' ')}\n${redactTokens(`${stdout}\n${stderr}`.slice(-2000))}`))
        return
      }
      resolveRun({ status: code ?? 1, stdout, stderr })
    })
  })
}

const LOG_FAILURE_PATTERNS = [
  { label: 'skipped profile bundle', pattern: /skipping profile bundle/iu },
  { label: 'duplicate slot entry', pattern: /already has an entry for key/iu },
  { label: 'unhandled error', pattern: /\bUnhandled(?:Rejection|Exception|Error)?\b/u },
  { label: 'plugin load failure', pattern: /(?:Uncaught|Failed to load plugin|Error loading plugin|Plugin load failed)/iu },
  { label: 'runtime error line', pattern: /(?:^|\r?\n)\s*(?:Error|TypeError|ReferenceError|SyntaxError|RangeError):/u },
]

export function assertCleanLogs(stdout = '', stderr = '') {
  const combined = `${stdout}\n${stderr}`
  const matched = LOG_FAILURE_PATTERNS.filter(({ pattern }) => pattern.test(combined))
  if (matched.length > 0) {
    const labels = matched.map(item => item.label).join(', ')
    throw new Error(`DSH logs reported ${labels}:\n${redactTokens(combined.trim().slice(-2000))}`)
  }
}

export async function startDshWeb(runner, { profile = 'web', port, env, cwd, timeoutMs = 90_000 } = {}) {
  const resolved = typeof runner?.envWithPath === 'function' ? runner : resolveDshRunner(runner)
  const listenPort = port ?? await freePort()
  const { command, argv } = buildCliInvocation(resolved, ['--profile', profile, '--no-open', '--port', String(listenPort)])
  const mergedEnv = resolved.envWithPath(env ?? process.env)

  const child = spawn(command, argv, {
    cwd,
    env: mergedEnv,
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let stdout = ''
  let stderr = ''
  let exited = false
  let exitCode = null
  const exitWaiters = []

  child.stdout?.on('data', chunk => { stdout = appendBounded(stdout, chunk.toString('utf8')) })
  child.stderr?.on('data', chunk => { stderr = appendBounded(stderr, chunk.toString('utf8')) })
  child.on('exit', code => {
    exited = true
    exitCode = code
    for (const done of exitWaiters.splice(0)) done(code)
  })

  const waitExit = (waitMs = 5000) => {
    if (exited) return Promise.resolve(exitCode)
    return new Promise(resolveExit => {
      const timer = setTimeout(() => resolveExit(exitCode), waitMs)
      exitWaiters.push(code => {
        clearTimeout(timer)
        resolveExit(code)
      })
    })
  }

  let stopping
  const stop = () => {
    if (!stopping) {
      stopping = (async () => {
        if (!exited && child.pid) {
          await killProcessTree(child.pid)
          await waitExit(5000)
        }
        return {
          stdout,
          stderr,
          redactedStdout: redactTokens(stdout),
          redactedStderr: redactTokens(stderr),
        }
      })()
    }
    return stopping
  }

  const pattern = listenPort === 0
    ? /dsh web:\s+(http:\/\/127\.0\.0\.1:(\d+)\/(?:\?token=[A-Za-z0-9._~-]+)?)/u
    : new RegExp(`dsh web:\\s+(http://127\\.0\\.0\\.1:(${listenPort})/(?:\\?token=[A-Za-z0-9._~-]+)?)`, 'u')

  const deadline = Date.now() + timeoutMs
  let url
  let actualPort = listenPort
  try {
    while (Date.now() < deadline) {
      const match = pattern.exec(stdout)
      if (match) {
        url = match[1]
        actualPort = Number(match[2])
        break
      }
      if (exited) {
        throw new Error(`DSH web exited early (${exitCode}):\n${redactTokens(`${stdout}\n${stderr}`.trim().slice(-2000))}`)
      }
      await sleep(150)
    }
    if (!url) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for DSH web:\n${redactTokens(`${stdout}\n${stderr}`.trim().slice(-2000))}`)
    }
  } catch (error) {
    await stop()
    throw error
  }

  return {
    url,
    redactedUrl: redactTokens(url),
    port: actualPort,
    pid: child.pid,
    logs: () => ({
      stdout,
      stderr,
      redactedStdout: redactTokens(stdout),
      redactedStderr: redactTokens(stderr),
    }),
    stop,
  }
}

function extractCookies(response) {
  if (typeof response.headers?.getSetCookie === 'function') {
    return response.headers.getSetCookie().map(value => value.split(';', 1)[0]).filter(Boolean).join('; ')
  }
  const single = response.headers?.get?.('set-cookie')
  if (!single) return ''
  return single.split(/,(?=[^;,\s]+=)/u).map(value => value.split(';', 1)[0].trim()).filter(Boolean).join('; ')
}

export async function connectDshRpc(url, { timeoutMs = 15_000 } = {}) {
  const origin = new URL(url).origin
  let cookie = ''
  const authDeadline = Date.now() + Math.min(timeoutMs, 5000)
  for (;;) {
    try {
      const authResponse = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
      cookie = extractCookies(authResponse)
      break
    } catch (error) {
      if (Date.now() >= authDeadline) throw error
      await sleep(150)
    }
  }

  async function rawRpc(method, payload = {}, { timeoutMs: callTimeout = timeoutMs } = {}) {
    const response = await fetch(`${origin}/api/codex-subscription/${method}`, {
      method: 'POST',
      signal: AbortSignal.timeout(callTimeout),
      headers: {
        origin,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify({
        type: 'client-request',
        rpcId: randomUUID(),
        method: `codex-subscription/${method}`,
        payload,
      }),
    })
    const text = await response.text()
    let body
    try { body = text ? JSON.parse(text) : undefined } catch {}
    return { status: response.status, body, result: body?.result, text }
  }

  async function rpc(method, payload = {}, options = {}) {
    const response = await rawRpc(method, payload, options)
    if (response.status !== 200) {
      throw new Error(`RPC ${method} HTTP ${response.status}: ${redactTokens(response.text.slice(0, 300))}`)
    }
    const result = response.result
    if (result?.ok !== true) {
      const code = result?.error?.code ?? 'unknown'
      const message = result?.error?.message ?? 'RPC returned not-ok'
      throw new Error(`RPC ${method} failed (${code}): ${message}`)
    }
    return result.value
  }

  async function waitReady({ timeoutMs: readyTimeout = 20_000, intervalMs = 250 } = {}) {
    const deadline = Date.now() + readyTimeout
    let status
    for (;;) {
      try {
        status = await rpc('status')
        break
      } catch (error) {
        if (Date.now() >= deadline) throw error
        await sleep(intervalMs)
      }
    }
    const preferences = await rpc('preferences/status')
    const diagnostics = await rpc('diagnostics')
    return { status, preferences, diagnostics }
  }

  return { origin, cookie, rawRpc, rpc, waitReady }
}
