import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { adapterInstaller, prepareAdapter, selectAdapter, SUBAGENT_RUNTIME_PACKAGE as provider } from '../src/subagent-adapter.js'
import { inspectSubagentRuntime, loadSubagentRuntime } from '../src/subagent-runtime.js'

const version = '0.2.2-rc.3'
const protocol = '@deepseek-ai/dsh-sdk-protocol'
const cli = { inspect: () => ({ installed: true, version: '0.190.0', wrapper: 'profile.js' }) }

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'codex-adapter-')))
  for (const key of ['DSH_HOME', 'DSH_CODEX_AUTO_PREPARE_ADAPTER', 'DSH_CODEX_GLOBAL_CLI']) {
    const value = process.env[key]
    delete process.env[key]
    t.after(() => {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    })
  }
  t.after(() => rm(root, { recursive: true, force: true }))
  process.env.DSH_HOME = root
  await pkg(root, '@deepseek-ai/dsh-llm')
  return { root, resolve: createRequire(join(root, 'package.json')).resolve }
}

async function pkg(root, id, fields = {}) {
  const dir = join(root, 'node_modules', id)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: id, version, main: 'index.js', ...fields }))
  await writeFile(join(dir, 'index.js'), '')
  return dir
}

test('private preparation requires explicit opt-in and inspection never installs', async t => {
  const { root, resolve } = await fixture(t)
  let calls = 0
  const run = () => { calls++ }
  for (const flag of ['', '0', 'true']) {
    process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER = flag
    await assert.rejects(loadSubagentRuntime({ resolve, cli, run }), /not prepared/)
    assert.equal(await prepareAdapter(resolve, version, run), undefined)
  }
  process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER = '1'
  assert.equal(inspectSubagentRuntime(resolve, cli).installed, false)
  await assert.rejects(prepareAdapter(resolve, '../invalid', run), /Unsupported/)
  assert.equal(calls, 0)
  assert.deepEqual(await readdir(root), ['node_modules'])
})

test('official and aliased adapters require exact package identities and protocol versions', async t => {
  const { root, resolve } = await fixture(t)
  await pkg(root, provider, { version: '0.2.2-rc.2' })
  await pkg(root, protocol)
  const alias = await pkg(root, 'codex-monitor-adapter')
  assert.equal(selectAdapter(resolve, version), undefined)
  await pkg(root, 'codex-monitor-adapter', { name: provider })
  assert.equal(selectAdapter(resolve, version).entry, join(alias, 'index.js'))
  const official = await pkg(root, provider)
  assert.equal(selectAdapter(resolve, version).entry, join(official, 'index.js'))
  await pkg(root, protocol, { version: '0.2.2-rc.4' })
  assert.equal(selectAdapter(resolve, version), undefined)
})

test('protocol entry cannot escape its package directory', async t => {
  const { root, resolve } = await fixture(t)
  await pkg(root, provider)
  await pkg(root, protocol, { main: '../../outside.js' })
  await writeFile(join(root, 'node_modules', 'outside.js'), '')
  assert.equal(selectAdapter(resolve, version), undefined)
})

test('isolated preparation retries after failure, shares one install and loads only the verified cache', async t => {
  const { root, resolve } = await fixture(t)
  process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER = '1'
  const cache = join(root, 'state', 'codex-subscription', 'adapters')
  await pkg(root, protocol)
  await assert.rejects(prepareAdapter(resolve, version, async (_, __, { cwd }) => {
    await pkg(cwd, provider) // Ancestor protocol must not satisfy the private install.
  }), /preparation failed/)
  assert.deepEqual(await readdir(cache), [])
  let installs = 0
  const run = async (command, args, options) => {
    assert.equal(command, process.execPath)
    if (args[1] !== 'install') return { stdout: args[1] === '--version' ? 'codex-cli 0.190.0' : '--listen' }
    installs++
    assert.ok(args.includes('--ignore-scripts') && args.includes('--omit=optional'))
    assert.equal(options.shell, undefined)
    assert.equal(options.env.HOME, options.cwd)
    assert.deepEqual(JSON.parse(await readFile(join(options.cwd, 'package.json'), 'utf8')).dependencies,
      { [provider]: version, [protocol]: version })
    await pkg(options.cwd, provider)
    await pkg(options.cwd, protocol)
  }
  const urls = []
  const load = () => loadSubagentRuntime({ resolve, cli, run, importModule: async url => { urls.push(url); return {} } })
  await Promise.all([load(), load()])
  assert.equal(inspectSubagentRuntime(resolve, cli).source, 'profile')
  await load()
  assert.equal(installs, 1)
  const expected = [provider, protocol].map(id => pathToFileURL(join(cache, version, 'node_modules', id, 'index.js')).href)
  assert.deepEqual(urls, [...expected, ...expected, ...expected])
})

test('only an explicit absolute, verified global CLI outranks a newer profile CLI', async t => {
  const { root, resolve } = await fixture(t)
  await pkg(root, provider)
  const dir = await pkg(root, '@openai/codex', { version: '0.170.0', bin: { codex: 'bin/codex.js' } })
  const wrapper = join(dir, 'bin', 'codex.js')
  const source = () => inspectSubagentRuntime(resolve, cli).source
  process.env.DSH_CODEX_GLOBAL_CLI = 'bin/codex.js'
  assert.equal(source(), 'profile')
  process.env.DSH_CODEX_GLOBAL_CLI = join(dir, 'package.json')
  assert.equal(source(), 'profile')
  await mkdir(join(dir, 'bin'))
  await writeFile(wrapper, '')
  assert.equal(source(), 'global')
  process.env.DSH_CODEX_GLOBAL_CLI = wrapper
  assert.equal(source(), 'global')
  if (process.platform !== 'win32') {
    await rm(wrapper)
    await symlink(join(dir, 'index.js'), wrapper)
    assert.equal(source(), 'profile')
  }
})

test('desktop installer uses bundled pnpm without shell or lifecycle scripts', () => {
  const args = adapterInstaller(join('app','host.exe'),true)
  assert.equal(args[0],join('app','resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.cjs'))
  assert(args.includes('--ignore-scripts'))
  assert(args.includes('--config.auto-install-peers=true'))
  assert(!args.includes('--no-optional'))
})
