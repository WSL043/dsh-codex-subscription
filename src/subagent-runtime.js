import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inspectCodexCli } from './subagent-cli.js'
import { compareVersions, declaresDshCompatibility } from './dsh-compatibility.js'
import { prepareAdapter, selectAdapter, SUBAGENT_RUNTIME_PACKAGE } from './subagent-adapter.js'

export { SUBAGENT_RUNTIME_PACKAGE }
const require = createRequire(import.meta.url)
const execute = promisify(execFile)

/** The DSH release this plugin is loaded into, read from the host's own LLM package. */
// A desktop build bundles DSH next to its host entry, not next to this plugin,
// so prefer the actual host entry over an auto-installed plugin peer copy.
export function hostDshVersion(resolve = require.resolve, entry = process.argv[1]) {
  const attempts = []
  if (typeof entry === 'string' && entry) attempts.push(() => require.resolve('@deepseek-ai/dsh-llm/package.json', { paths: [dirname(realpathSync(entry))] }))
  attempts.push(() => resolve('@deepseek-ai/dsh-llm/package.json'))
  for (const attempt of attempts) {
    try {
      const { version } = JSON.parse(readFileSync(attempt(), 'utf8'))
      if (typeof version === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(version)) return version
    } catch {}
  }
  return undefined
}

// The official component declares exact DSH cohort peers. Installing the
// newest component into an older host can appear to succeed but fail at load.
export function matchingSubagentRuntimeVersion(resolve = require.resolve) {
  const version = hostDshVersion(resolve, resolve === require.resolve ? process.argv[1] : '')
  return declaresDshCompatibility(require('../package.json'), version) ? version : undefined
}

// Do not turn a browser preference into permission to execute arbitrary workspace files.
function globalRoots() {
  const home = homedir()
  const roots = [join(dirname(process.execPath), '../lib/node_modules'), join(dirname(process.execPath), 'node_modules'),
    join(home, '.local/lib/node_modules'), join(home, '.npm-global/lib/node_modules')]
  if (process.platform === 'win32') {
    if (process.env.APPDATA) roots.push(join(process.env.APPDATA, 'npm/node_modules'))
  } else roots.push('/usr/lib/node_modules', '/usr/local/lib/node_modules', '/opt/homebrew/lib/node_modules')
  return roots
}

function globalLocation(manifest) {
  const root = dirname(dirname(dirname(manifest)))
  if (manifest !== join(root, '@openai', 'codex', 'package.json')) return false
  const home = homedir()
  if (globalRoots().includes(root)) return true
  const unix = root.replaceAll('\\', '/')
  const prefix = home.replaceAll('\\', '/') + '/'
  return unix.startsWith(prefix) && /^(?:\.local\/share\/fnm\/node-versions\/v[\d.]+\/installation|\.nvm\/versions\/node\/v[\d.]+)\/lib\/node_modules$/u.test(unix.slice(prefix.length))
}

export function globalCli(platform, path) {
  if (path === '') {
    for (const root of globalRoots()) {
      const cli = globalCli(platform, join(root, '@openai', 'codex', 'package.json'))
      if (cli) return cli
    }
    return
  }
  if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) return
  try {
    const manifest = basename(path) === 'package.json' ? path : join(dirname(dirname(path)), 'package.json')
    if (!globalLocation(manifest) && path !== process.env.DSH_CODEX_GLOBAL_CLI) return
    if (realpathSync(manifest) !== manifest || !statSync(manifest).isFile()) return
    const cli = inspectCodexCli(manifest, platform)
    if (!cli || (path !== manifest && path !== cli.wrapper)) return
    if (realpathSync(cli.wrapper) !== cli.wrapper || !statSync(cli.wrapper).isFile()) return
    return { ...cli, source: 'global' }
  } catch {}
}

export function runtimePreferences(settings = {}) {
  const envPath = process.env.DSH_CODEX_GLOBAL_CLI || ''
  return {
    subagentAutoAdapter: settings.subagentAutoAdapter ?? (process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER === '1'),
    subagentPreferGlobal: settings.subagentPreferGlobal ?? Boolean(envPath),
    subagentGlobalPath: settings.subagentGlobalPath ?? envPath,
    subagentRuntimeInherited: settings.subagentAutoAdapter == null || settings.subagentPreferGlobal == null,
  }
}

function chooseCli(resolve, manifestPath, cli, platform, prefs) {
  const global = prefs.subagentPreferGlobal && globalCli(platform, prefs.subagentGlobalPath)
  if (global) return global
  let bundled
  try {
    // Private installs omit optional native binaries. Keep the host CLI as fallback.
    const anchor = manifestPath ?? resolve(`${SUBAGENT_RUNTIME_PACKAGE}/package.json`)
    bundled = inspectCodexCli(createRequire(anchor).resolve('@openai/codex/package.json'), platform)
  } catch {}
  const dedicated = cli?.inspect()
  return dedicated?.installed && (!bundled || compareVersions(dedicated.version, bundled.version) > 0)
    ? { version: dedicated.version, wrapper: dedicated.wrapper, source: 'profile' }
    : bundled && { ...bundled, source: 'dsh' }
}

export function inspectSubagentRuntime(resolve = require.resolve, cli, platform = process.platform, settings) {
  try {
    const prefs = runtimePreferences(settings)
    const hostVersion = matchingSubagentRuntimeVersion(resolve)
    let manifestPath
    if (prefs.subagentAutoAdapter) {
      const adapter = selectAdapter(resolve, hostVersion)
      if (!adapter) return { installed: false, present: false }
      if (!adapter.privateCache) manifestPath = adapter.manifestPath
    } else {
      manifestPath = resolve(`${SUBAGENT_RUNTIME_PACKAGE}/package.json`)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (hostVersion === undefined || manifest.version !== hostVersion) return { installed: false, present: true }
    }
    const chosen = chooseCli(resolve, manifestPath, cli, platform, prefs)
    return { installed: Boolean(chosen), present: true, adapterInstalled: true, ...chosen }
  } catch { return { installed: false } }
}

export async function loadSubagentRuntime({ resolve = require.resolve, cli, run = execute, importModule = url => import(url), platform = process.platform, settings } = {}) {
  const prefs = runtimePreferences(settings)
  const adapter = prefs.subagentAutoAdapter
    ? await prepareAdapter(resolve, matchingSubagentRuntimeVersion(resolve), run, prefs.subagentAutoAdapter)
    : undefined
  const runtime = adapter
    ? chooseCli(resolve, adapter.privateCache ? undefined : adapter.manifestPath, cli, platform, prefs)
    : inspectSubagentRuntime(resolve, cli, platform, prefs)
  if (!runtime?.wrapper) throw new Error('Codex subtask runtime is not prepared')
  const entry = adapter?.entry ?? resolve(SUBAGENT_RUNTIME_PACKAGE)
  const { wrapper, version } = runtime
  let transport
  try {
    const { stdout } = await run(process.execPath, [wrapper, '--version'], { timeout: 10000, maxBuffer: 4096, windowsHide: true })
    if (stdout.trim() !== `codex-cli ${version}`) throw new Error('Unexpected CLI version')
    const { stdout: help } = await run(process.execPath, [wrapper, 'app-server', '--help'], { timeout: 10000, maxBuffer: 16384, windowsHide: true })
    transport = help.includes('--listen') ? ['--listen', 'stdio://'] : help.includes('--stdio') ? ['--stdio'] : undefined
    if (!transport) throw new Error('Unsupported app-server transport')
  } catch { throw new Error('Codex subtask runtime is incomplete; prepare it for this platform') }
  const [official, { JsonRpcLineTransport: Transport }] = await Promise.all([
    importModule(pathToFileURL(entry).href),
    importModule(pathToFileURL(adapter?.protocol ?? createRequire(entry).resolve('@deepseek-ai/dsh-sdk-protocol')).href),
  ])
  // Standalone Codex does not enable a Windows sandbox by default. Prefer the
  // official desktop's MXC isolation; unsupported machines retain Codex's own
  // configured legacy sandbox or fail closed. Never disable confinement.
  return { official, Transport, version, source: runtime.source, argv: [process.execPath, wrapper, 'app-server', ...transport, '-c', 'features.apps=false', '-c', 'features.plugins=false', '-c', 'features.hooks=false',
    ...(platform === 'win32' ? ['-c', 'features.prefer_mxc=true'] : [])] }
}
