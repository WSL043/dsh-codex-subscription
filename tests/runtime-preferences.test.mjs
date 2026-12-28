import test from 'node:test'
import assert from 'node:assert/strict'
import { createPreferenceController } from '../src/preference-controller.js'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'
import { createPluginPreferencesService } from '../src/plugin-preferences-service.js'
import { globalCli, runtimePreferences } from '../src/subagent-runtime.js'
import { createSettingsAdapter } from '../src/settings-adapter.js'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const off = { subagentAutoAdapter: false, subagentPreferGlobal: false, subagentGlobalPath: '' }

test('settings round trip through the controller, RPC and profile update; explicit off overrides environment', async t => {
  const before = process.env
  process.env = { ...before, DSH_CODEX_AUTO_PREPARE_ADAPTER: '1', DSH_CODEX_GLOBAL_CLI: '/example/bin/codex.js' }
  t.after(() => { process.env = before })
  let profile = {}
  const ctx = { fiber: { entry: { id: 'subscription' }, get config() { return profile } }, effect() {},
    settings: { configure() {}, update(id, patch) { assert.equal(id, 'subscription'); profile = { ...profile, ...patch } } } }
  const settings = createSettingsAdapter(ctx, {})
  const service = createPluginPreferencesService({ settings, getSubagentBackend: () => undefined,
    fetchRoutingAvailable: () => true, nativeWebSettings: () => false })
  const api = createSubscriptionRpcHandler({ preferences: { update: service.update, status: () => ({ ...runtimePreferences(settings.get()), writable: true }) } })
  const open = async () => {
    const controller = createPreferenceController({ call: (_, endpoint, payload) => api(endpoint, payload, new AbortController().signal) })
    await controller.load()
    return controller
  }
  const first = await open()
  assert.equal(first.getSnapshot().subagentAutoAdapter, true)
  assert.equal(first.getSnapshot().subagentPreferGlobal, true)
  assert.equal(first.getSnapshot().subagentRuntimeInherited, true)
  assert.equal(await first.set(off), true)
  assert.deepEqual(profile, off)
  assert.equal(first.getSnapshot().subagentPreferGlobal, false)
  assert.equal(first.getSnapshot().subagentRuntimeInherited, false)
  assert.equal(await first.set({ subagentAutoAdapter: 'yes' }), undefined)
  assert.equal(await first.set({ ...off, subagentPreferGlobal: true, subagentGlobalPath: 'relative' }), undefined)
  assert.deepEqual(profile, off)
  assert.equal(await first.set({ ...off, subagentAutoAdapter: true }), true)
  first.dispose()
  delete process.env.DSH_CODEX_AUTO_PREPARE_ADAPTER
  delete process.env.DSH_CODEX_GLOBAL_CLI
  const reopened = await open()
  assert.equal(reopened.getSnapshot().subagentAutoAdapter, true)
  assert.equal(reopened.getSnapshot().subagentPreferGlobal, false)
  reopened.dispose()
})

test('a package in a project cannot be selected as a global executable', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'codex-path-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const pkg = join(dir, 'node_modules/@openai/codex')
  await mkdir(join(pkg, 'bin'), { recursive: true })
  await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: '@openai/codex', version: '0.180.0', bin: { codex: 'bin/codex.js' } }))
  await writeFile(join(pkg, 'bin/codex.js'), '')
  assert.equal(globalCli(process.platform, join(pkg, 'package.json')), undefined)
  assert.equal(globalCli(process.platform, join(pkg, 'bin/codex.js')), undefined)
})
