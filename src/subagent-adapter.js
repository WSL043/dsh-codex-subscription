import { execFile } from 'node:child_process'
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, sep } from 'node:path'
import { promisify } from 'node:util'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'

export const SUBAGENT_RUNTIME_PACKAGE = '@deepseek-ai/dsh-subagent-codex'
const protocolPackage = '@deepseek-ai/dsh-sdk-protocol'
const flights = new Map()
const execute = promisify(execFile)
const cacheRoot = () => dshHomePath('state', 'codex-subscription', 'adapters')
const validVersion = version => typeof version === 'string' && /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/u.test(version)

function checkedPackage(resolve, id, name, version, modules) {
  const manifestPath = realpathSync(resolve(`${id}/package.json`))
  if (modules && manifestPath !== join(modules, name, 'package.json')) throw Error('Unexpected cache path')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (manifest.name !== name || manifest.version !== version) throw Error('Unexpected package or version')
  const entry = realpathSync(resolve(id))
  if (!entry.startsWith(dirname(manifestPath) + sep) || !statSync(entry).isFile()) throw Error('Invalid package entry')
  return { manifestPath, entry }
}

function checkedAdapter(resolve, id, version, modules) {
  const adapter = checkedPackage(resolve, id, SUBAGENT_RUNTIME_PACKAGE, version, modules)
  const local = createRequire(adapter.entry)
  const protocol = checkedPackage(local.resolve, protocolPackage, protocolPackage, version, modules)
  return { ...adapter, protocol: protocol.entry, privateCache: Boolean(modules) }
}

function cachedAdapter(dir, version) {
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid cache directory')
  const root = realpathSync(dir)
  return checkedAdapter(createRequire(join(root, 'package.json')).resolve, SUBAGENT_RUNTIME_PACKAGE, version, join(root, 'node_modules'))
}

// Inspection is read-only, even when automatic preparation is enabled.
export function selectAdapter(resolve, version) {
  if (!validVersion(version)) return
  for (const id of [SUBAGENT_RUNTIME_PACKAGE, 'codex-monitor-adapter']) {
    try { return checkedAdapter(resolve, id, version) } catch {}
  }
  try { return cachedAdapter(join(cacheRoot(), version), version) } catch {}
}

// Desktop ships Electron and its own pnpm instead of a system node/npm pair.
export function adapterInstaller(executable, desktop) {
  const bin = dirname(executable)
  if (desktop) {
    const entry = join(bin, 'resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.cjs')
    return [entry, 'install', '--ignore-scripts', '--config.node-linker=hoisted',
      '--config.auto-install-peers=true', '--config.registry=https://registry.npmjs.org/']
  }
  const npm = join(bin, process.platform === 'win32' ? '.' : '../lib', 'node_modules/npm/bin/npm-cli.js')
  return [npm, 'install', '--ignore-scripts', '--omit=optional', '--no-audit', '--no-fund',
    '--registry=https://registry.npmjs.org/', '--fetch-retries=1']
}

async function installAdapter(target, version, run) {
  const root = dirname(target)
  await mkdir(root, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(root, '.prepare-'))
  try {
    const dependencies = { [SUBAGENT_RUNTIME_PACKAGE]: version, [protocolPackage]: version }
    await writeFile(join(stage, 'package.json'), JSON.stringify({ private: true, dependencies }), { mode: 0o600 })
    const bin = dirname(process.execPath)
    const env = { HOME: stage, PATH: bin, LANG: 'C.UTF-8' }
    for (const key of ['HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SystemRoot']) {
      if (process.env[key]) env[key] = process.env[key]
    }
    const desktop = !!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE === '1'
    const args = adapterInstaller(process.execPath, desktop)
    if (desktop) {
      env.ELECTRON_RUN_AS_NODE = '1'
      env.USERPROFILE = env.LOCALAPPDATA = env.APPDATA = stage
      env.CI = 'true'
      args.push('--store-dir', join(root, '.pnpm-store'))
    } else args.push('--prefix', stage, '--cache', join(root, '.npm'))
    await run(process.execPath, args, { cwd: stage, env, timeout: 90000, maxBuffer: 524288, windowsHide: true })
    cachedAdapter(stage, version)
    try { await rename(stage, target) } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error
    }
    return cachedAdapter(target, version)
  } catch (error) {
    throw Error(`Codex adapter ${version} preparation failed (${error.killed ? 'timeout' : 'check npm, registry or cache'})`)
  } finally {
    await rm(stage, { recursive: true, force: true }).catch(() => {})
  }
}

export async function prepareAdapter(resolve, version, run = execute, enabled = process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER === '1') {
  if (!enabled) return
  if (!validVersion(version)) throw Error('Unsupported DSH host version')
  const existing = selectAdapter(resolve, version)
  if (existing) return existing
  const target = join(cacheRoot(), version)
  if (!flights.has(target)) {
    flights.set(target, installAdapter(target, version, run).finally(() => flights.delete(target)))
  }
  return flights.get(target)
}
