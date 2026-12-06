#!/usr/bin/env node
// Real-account (or --skip-account host-only) acceptance of the packed plugin on one official DSH version, in a throwaway home:
//   node scripts/accept-real-release.mjs --dsh-version 0.2.2-rc.5 [--skip-account]
// It packs this checkout, installs that DSH from npm, adds the packed plugin with DSH's own
// `plugin add`, starts DSH Web (with signed-in acceptance credentials unless --skip-account),
// verifies RPC readiness + logs (and runs the scripted phone suite when signed in), and removes everything.
// Credentials are copied from %LOCALAPPDATA%/dsh-codex-acceptance/home (or --credentials <home>) and
// are never printed. Needs network and Node on PATH (plus a signed-in ChatGPT account unless --skip-account).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertCleanLogs,
  connectDshRpc,
  freePort,
  killProcessTree,
  redactTokens,
  resolveDshRunner,
  runDshCli,
  startDshWeb,
} from './support/dsh-host.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argument = name => { const index = process.argv.indexOf(name); return index < 0 ? undefined : process.argv[index + 1] }
const dshVersion = argument('--dsh-version')
const skipAccount = process.argv.includes('--skip-account')
const keep = process.argv.includes('--keep')

if (dshVersion === undefined) {
  console.error('usage: node scripts/accept-real-release.mjs --dsh-version <version> [--credentials <home>] [--skip-account] [--keep]')
  process.exit(2)
}

const credentialsHome = argument('--credentials') ?? join(process.env.LOCALAPPDATA ?? join(homedir(), '.local', 'share'), 'dsh-codex-acceptance', 'home')
if (!skipAccount) {
  for (const file of ['.credentials.yaml', '.anonymous-user-id']) {
    if (!existsSync(join(credentialsHome, file))) {
      console.error(`missing ${file} in ${credentialsHome}; sign in once in the acceptance home first (or pass --skip-account)`)
      process.exit(2)
    }
  }
}

const work = mkdtempSync(join(tmpdir(), 'dsh-real-accept-'))
const home = join(work, 'home')
const tools = join(work, 'tools')
const pack = join(work, 'pack')
const toolsBin = join(tools, 'node_modules', '.bin')

function buildEnv(baseEnv = process.env) {
  const result = {}
  let existingPath = ''
  for (const [key, value] of Object.entries(baseEnv)) {
    if (/^path$/iu.test(key)) {
      if (typeof value === 'string' && value.length > 0) existingPath = value
      continue
    }
    result[key] = value
  }
  result.PATH = existingPath ? `${toolsBin}${delimiter}${existingPath}` : toolsBin
  result.DSH_HOME = home
  return result
}

const env = buildEnv()
let server
let activeChildPid

const step = label => console.log(`\n# ${label}`)

function runCommand(command, args, options = {}) {
  const isWinCmd = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(command)
  const resolvedCommand = process.platform === 'win32' && !/\.(?:cmd|bat|exe)$/iu.test(command)
    ? `${command}.cmd`
    : command
  const execCmd = (isWinCmd || (process.platform === 'win32' && /\.cmd$/iu.test(resolvedCommand)))
    ? (process.env.ComSpec || 'cmd.exe')
    : command
  const execArgs = execCmd === (process.env.ComSpec || 'cmd.exe')
    ? ['/d', '/c', resolvedCommand, ...args]
    : args

  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(execCmd, execArgs, {
      cwd: options.cwd ?? work,
      env: options.env ?? env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    activeChildPid = child.pid
    let stdout = ''
    let stderr = ''
    let timedOut = false
    child.stdout?.on('data', chunk => { stdout += chunk.toString('utf8') })
    child.stderr?.on('data', chunk => { stderr += chunk.toString('utf8') })
    const timeoutMs = options.timeoutMs ?? 300_000
    const timer = setTimeout(() => {
      timedOut = true
      void killProcessTree(child.pid)
    }, timeoutMs)
    child.on('error', error => {
      clearTimeout(timer)
      if (activeChildPid === child.pid) activeChildPid = undefined
      rejectRun(error)
    })
    child.on('close', code => {
      clearTimeout(timer)
      if (activeChildPid === child.pid) activeChildPid = undefined
      if (timedOut) {
        rejectRun(new Error(`${command} ${args.join(' ')} timed out after ${timeoutMs}ms\n${redactTokens(`${stdout}${stderr}`.split('\n').slice(-12).join('\n'))}`))
        return
      }
      if (!options.allowFailure && code !== 0) {
        rejectRun(new Error(`${command} ${args.join(' ')} failed (${code})\n${redactTokens(`${stdout}${stderr}`.split('\n').slice(-12).join('\n'))}`))
        return
      }
      resolveRun({ status: code ?? 1, stdout, stderr })
    })
  })
}

async function removeWorkWithRetry(target, attempts = 8, delayMs = 200) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      rmSync(target, { recursive: true, force: true })
      return
    } catch (error) {
      if (attempt === attempts - 1) {
        console.error(`could not remove ${target}: ${error.message}`)
        return
      }
      await new Promise(done => setTimeout(done, delayMs))
    }
  }
}

async function cleanup() {
  try { await server?.stop() } catch {}
  server = undefined
  if (activeChildPid) {
    try { await killProcessTree(activeChildPid) } catch {}
    activeChildPid = undefined
  }
  if (keep) {
    console.log(`kept ${work}`)
    return
  }
  await removeWorkWithRetry(work)
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    void cleanup().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143))
  })
}

try {
  step('prepare a clean DSH home')
  mkdirSync(join(home, 'profiles', 'web'), { recursive: true })
  mkdirSync(pack, { recursive: true })
  mkdirSync(tools, { recursive: true })
  if (!skipAccount) {
    for (const file of ['.credentials.yaml', '.anonymous-user-id']) cpSync(join(credentialsHome, file), join(home, file))
  }
  writeFileSync(join(home, 'profiles', 'package.json'), '{"name":"p","private":true}')
  writeFileSync(join(tools, 'package.json'), '{"name":"t","private":true}')

  step('install pnpm (used by DSH plugin add) and DSH ' + dshVersion)
  await runCommand('npm', ['install', '--no-audit', '--no-fund', 'pnpm@11.26.0'], { cwd: tools })
  await runCommand('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', `@deepseek-ai/dsh@${dshVersion}`], { cwd: join(home, 'profiles') })

  step('pack this checkout')
  await runCommand(join(toolsBin, process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'), ['pack', '--pack-destination', pack], { cwd: root })
  const tarball = readdirSync(pack).find(name => name.endsWith('.tgz'))
  if (tarball === undefined) throw new Error('pnpm pack produced no tarball')

  step('add the packed plugin with DSH')
  const bin = join(home, 'profiles', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  const runner = resolveDshRunner({ runnerBin: toolsBin, dshCmd: bin })
  await runDshCli(runner, ['plugin', '--profile', 'web', 'add', join(pack, tarball), '--allow-build=@google/genai', '--allow-build=protobufjs'], { env })

  step('start DSH Web')
  const webPort = await freePort()
  const serverEnv = {
    ...env,
    ...(skipAccount ? { OPENAI_CODEX_SUBSCRIPTION_OAUTH: '', WSL043_OPENAI_CODEX_OAUTH: '' } : { DSH_CODEX_REMOTE_BASE: 'http://127.0.0.1:18770/backend-api/' }),
    NO_PROXY: '127.0.0.1,localhost',
  }
  server = await startDshWeb(runner, { profile: 'web', port: webPort, env: serverEnv, timeoutMs: 120_000 })
  console.log(`DSH Web ready at ${server.redactedUrl}`)

  const client = await connectDshRpc(server.url)
  const { status, preferences, diagnostics } = await client.waitReady()
  assertCleanLogs(server.logs().stdout, server.logs().stderr)
  assert.deepEqual(diagnostics.issues, [], `Unexpected diagnostics issues: ${JSON.stringify(diagnostics.issues)}`)
  assert.equal(typeof preferences.connectionMode, 'string')

  if (skipAccount) {
    assert.equal(status.authenticated, false)
    console.log(`\nACCEPTED (--skip-account) on DSH ${dshVersion}: plugin ${diagnostics.version}, issues: 0`)
  } else {
    step('run the real-account suite')
    const suite = await runCommand(process.execPath, [join(root, 'scripts', 'phone-acceptance', 'run.mjs')], {
      cwd: root,
      env: { ...serverEnv, DSH_URL: server.url },
      allowFailure: true,
      timeoutMs: 900_000,
    })
    const output = `${suite.stdout ?? ''}${suite.stderr ?? ''}`
    const interesting = output.split('\n').filter(line => !/^\s+ok /u.test(line) && !/delta/u.test(line))
    console.log(interesting.slice(0, 400).join('\n'))
    const summary = /checked (\d+) messages: (\d+) ok, (\d+) problems/u.exec(output)
    if (summary === null) throw new Error('the suite did not finish')
    // The only expected problems are the two refused command/exec probes ("Not available on a DSH host").
    const lines = output.split('\n')
    const problemLines = lines.flatMap((line, index) => /^\s+(ERROR|FAILED|MISMATCH|INVALID)\b/u.test(line) ? [`${line.trim()} | ${(lines[index + 1] ?? '').trim()}`] : [])
    const unexpected = problemLines.filter(line => !/Not available on a DSH host/u.test(line))
    if (unexpected.length > 0 || Number(summary[3]) > problemLines.length) {
      throw new Error(`unexpected results (${summary[3]} problems reported):\n  ${unexpected.join('\n  ') || '(the suite did not say which)'}`)
    }
    console.log(`\nACCEPTED on DSH ${dshVersion}: ${summary[1]} messages, ${summary[2]} ok, ${problemLines.length} expected refusals`)
  }

  const finalLogs = await server.stop()
  server = undefined
  assertCleanLogs(finalLogs.stdout, finalLogs.stderr)
} catch (error) {
  console.error(`\nNOT ACCEPTED on DSH ${dshVersion}: ${redactTokens(error.message)}`)
  process.exitCode = 1
} finally {
  await cleanup()
}
