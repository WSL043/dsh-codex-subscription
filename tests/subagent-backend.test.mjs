import test from 'node:test'
import assert from 'node:assert/strict'
import { createSubagentTokens } from '../src/subagent-auth.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { CHILD_DISABLED_FEATURES, createSubscriptionSubagent, createSubagentBackendSwitcher, presetEntries, subagentConfigListener, SUBAGENT_PROVIDER, subagentThreadPolicy } from '../src/subagent-backend.js'
import { Context } from '@deepseek-ai/cordis'
import { createSubagentDefaults } from '../src/subagent-defaults.js'

test('subscription subagent pins account and serializes concurrent token rotation', async () => {
  let current = { type: 'oauth', accountId: 'a', access: 'old' }
  let rotations = 0
  let tail = Promise.resolve()
  const store = { read: async () => current, modify: (_, fn) => {
    const next = tail.then(async () => current = await fn(current)); tail = next.catch(() => {}); return next
  } }
  const tokens = await createSubagentTokens({ store, resolveAuth: async () => {}, signal: new AbortController().signal,
    refresh: async value => { rotations++; return { ...value, access: 'new' } } })
  const results = await Promise.all([tokens('a'), tokens('a')])
  assert.equal(rotations, 1)
  assert.deepEqual(results[0], { accessToken: 'new', chatgptAccountId: 'a' })
  current = { ...current, accountId: 'b' }
  await assert.rejects(tokens(), /authorization failed/)
  await assert.rejects(tokens('b'), /authorization failed/)
})

const childFeatures = Object.fromEntries(CHILD_DISABLED_FEATURES.map(name => [name, false]))
assert.equal(childFeatures.hooks, false, 'workspace hooks.json shell execution must stay disabled under approvalPolicy=never')
assert.equal(childFeatures.goals, false, 'persisted thread goals must stay disabled in bounded subtasks')
if (process.platform === 'win32') childFeatures.prefer_mxc = true
test('subagent policy takes parent model effort and sandbox, never user Codex defaults', () => {
  assert.deepEqual(subagentThreadPolicy({ session: { requestHeader: () => ({ config: {
    provider: 'openai-codex', model: 'gpt-5.6-luna', reasoningEffort: 'max',
  } }) } }, { mode: 'read-only' }), {
    model: 'gpt-5.6-luna', modelProvider: 'openai', approvalPolicy: 'never', sandbox: 'read-only',
    config: { features: childFeatures, model_reasoning_effort: 'max' },
  })
  assert.throws(() => subagentThreadPolicy({}, {}), /sandbox/)
})

function entry(provider, extra = {}) {
  return { options: { name: '@deepseek-ai/dsh-tool-subagent' }, fiber: {
    config: { provider, ...extra }, async update(value, transient) { assert.equal(transient, true); this.config = value },
  } }
}

test('global config middleware preserves configless runtime plugins and delayed injections', async () => {
  const ctx = new Context()
  const switcher = createSubagentBackendSwitcher({ entries: () => [], prepare: async () => {} })
  const off = ctx.on('internal/config', subagentConfigListener(switcher), { global: true })
  let pluginApplied = 0, injectionApplied = 0
  const runtime = ctx.plugin({ name: 'configless-runtime', apply() { pluginApplied++ } })
  const injection = ctx.inject(['issue240Dependency'], () => { injectionApplied++ })
  let unprovide
  try {
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(pluginApplied, 1, 'runtime plugin must activate without a Loader entry or config')
    assert.equal(injectionApplied, 0)
    unprovide = ctx.provide('issue240Dependency', {})
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(injectionApplied, 1, 'pending injection must activate when its dependency arrives')
  } finally {
    off()
    await Promise.all([runtime.dispose(), injection.dispose()])
    unprovide?.()
    await switcher.dispose()
  }
})

for (const modern of [false, true]) test(`config waterfall preserves owner, next and restoration on ${modern ? 'new' : 'legacy'} Cordis events`, async () => {
  const ctx = new Context()
  const dormant = { options: { name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'spawn' } } }
  const switcher = createSubagentBackendSwitcher({ entries: () => [dormant], prepare: async () => {} })
  const off = ctx.on('internal/config', subagentConfigListener(switcher), { global: true })
  let calls = 0
  const resolve = (item, config) => {
    const next = () => { calls++; return config }
    return modern ? ctx.waterfall('internal/config', item.fiber, next) : ctx.waterfall(item.fiber, 'internal/config', config, next)
  }
  try {
    const spawn = entry('spawn'), fork = entry('fork'), custom = entry('spawn', { persona: 'custom' }), unrelated = entry('spawn')
    for (const item of [spawn, fork, custom]) item.fiber.entry = item
    unrelated.fiber.entry = { options: { name: 'unrelated' } }
    const original = spawn.fiber.config
    assert.equal(resolve(spawn, original), original, 'default backend passes the original through')
    await switcher.select('codex')
    spawn.fiber.config = resolve(spawn, original)
    assert.equal(spawn.fiber.config.provider, SUBAGENT_PROVIDER)
    for (const item of [fork, custom, unrelated]) assert.equal(resolve(item, item.fiber.config), item.fiber.config)
    assert.equal(calls, 5, 'each middleware continuation runs exactly once')
    await switcher.select('dsh')
    assert.deepEqual(spawn.fiber.config, original)
  } finally { off(); await switcher.dispose() }
})
test('explicit child route overrides inheritance without silently changing effort or permissions', () => {
  const parent = { session: { requestHeader: () => ({config: {provider:'openai-codex',model:'gpt-6-astra',reasoningEffort:'ultra'}}) } }
  const policy = {mode:'read-only'}
  const chosen = subagentThreadPolicy(parent, policy, {provider:'openai-codex',model:'gpt-5.6-luna',reasoningEffort:'low'})
  assert.equal(chosen.model, 'gpt-5.6-luna')
  assert.equal(chosen.config.model_reasoning_effort, 'low')
  assert.equal(chosen.sandbox, 'read-only')
  assert.deepEqual(subagentThreadPolicy(parent,policy,{model:'gpt-5.6-luna'}).config,{ features: childFeatures })
  const other = {session:{requestHeader:()=>({config:{provider:'deepseek',model:'deepseek'}})}}
  assert.throws(()=>subagentThreadPolicy(other,policy), /Select an openai-codex model/)
  assert.equal(subagentThreadPolicy(other,policy,{provider:'openai-codex',model:'gpt-5.6-luna'}).model,'gpt-5.6-luna')
  assert.throws(()=>subagentThreadPolicy(parent,policy,{provider:'deepseek',model:'deepseek'}), /require the openai-codex/)
  assert.throws(()=>subagentThreadPolicy(parent,policy,{sandbox:'danger-full-access'}), /Unsupported Codex child option/)
  const persistentParent = { session: { requestHeader: () => ({ config: { provider: 'openai-codex', model: 'gpt-6.3-astra', reasoningEffort: 'persistent' } }) } }
  const fromPersistent = subagentThreadPolicy(persistentParent, policy)
  assert.equal(fromPersistent.model, 'gpt-6.3-astra')
  assert.equal(fromPersistent.config.model_reasoning_effort, undefined)
  assert.throws(() => subagentThreadPolicy(persistentParent, policy, { reasoningEffort: 'persistent' }), /root conversations/)
})

test('native Codex children send the inherited supported tier or an explicit Standard fallback on thread/start', async t => {
  const nativeHome = await mkdtemp(join(tmpdir(), 'codex-native-child-tier-'))
  t.after(() => rm(nativeHome, { recursive: true, force: true }))
  const choices = [ ['fast', 'supported', 'priority'], ['fast', 'unsupported', 'default'],
    ['ultrafast', 'ultra', 'ultrafast'], ['standard', 'supported', 'default'], [undefined, 'supported', undefined] ]
  for (const [parentTier, model, wanted] of choices) {
    const parent = { session: { requestHeader: () => ({ config: { provider: parentTier === undefined ? 'deepseek' : 'openai-codex' } }) } }
    const transport = []
    const calls = []
    class Transport {
      constructor() { transport.push(this) }
      onRequest(fn) { this.handle = fn }
      onNotification() {}
      start() {}
      close() {}
      async request(method, params) { calls.push({ method, params }); return { model } }
    }
    const official = {
      apply(ctx) {
        ctx.subagents.registerProvider({ async start() {
          ctx.subprocess.spawn({})
          await transport[0].handle('initialize', {})
          await transport[0].handle('thread/start', {})
          return { result: Promise.resolve(), dispose: async () => {} }
        } })
      },
    }
    const child = createSubscriptionSubagent({
      ctx: { sandboxPolicy: { resolve: () => ({ mode: 'read-only' }) }, subprocess: { spawn: () => ({
        stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), done: new Promise(() => {}),
      }) } },
      nativeHome, resolveAuth: async () => {}, store: { read: async () => ({ type: 'oauth', access: 'test-token', accountId: 'test' }) },
      loadRuntime: async () => ({ official, Transport, argv: [] }), parentSpeed: actual => { assert.equal(actual, parent); return parentTier },
      modelMetadata: id => ({ supportsFast: id === 'supported', supportsUltrafast: id === 'ultra' }),
    })
    const run = await child.provider.start({ parent, agentOptions: { provider: 'openai-codex', model }, signal: new AbortController().signal })
    await run.result
    assert.equal(calls.find(call => call.method === 'thread/start').params.serviceTier, wanted)
    child.dispose()
  }
})

test('saved Codex subtask defaults honor explicit requests and both allowlists', () => {
  const parent = { session: { requestHeader: () => ({ config: { provider: 'openai-codex', model: 'gpt-6.1-sol', reasoningEffort: 'high' } }) } }
  const settings = { subagentDefaultModel: 'gpt-6-luna', subagentDefaultEffort: 'low' }
  const route = model => ({ provider: 'openai-codex', model })
  let host = { enabled: true, allowedModels: [route('gpt-6-luna')] }
  let savedRoutes = [route('gpt-6-luna')]
  const defaults = createSubagentDefaults({
    readSettings: () => settings, modelSelection: () => host,
    projections: () => ({ stateOf: () => savedRoutes }),
    catalog: { getModels: () => [{ id: 'gpt-6-luna' }, { id: 'gpt-6.1-sol' }],
      metadata: () => ({ thinkingLevelMap: { low: 'low' } }) },
  })
  const resolve = requested => subagentThreadPolicy(parent, { mode: 'read-only' }, defaults.resolve(parent, requested))
  assert.deepEqual(defaults.list().map(x => x.id), ['gpt-6-luna'])
  assert.deepEqual([resolve().model, resolve().config.model_reasoning_effort], ['gpt-6-luna', 'low'])
  assert.deepEqual([resolve({ reasoningEffort: 'xhigh' }).model, resolve({ reasoningEffort: 'xhigh' }).config.model_reasoning_effort], ['gpt-6.1-sol', 'xhigh'])
  assert.equal(resolve({ model: 'gpt-6.1-sol' }).config.model_reasoning_effort, undefined)
  settings.subagentDefaultEffort = 'max'
  assert.equal(resolve().model, 'gpt-6-luna')
  assert.equal(resolve().config.model_reasoning_effort, undefined)
  savedRoutes = [route('gpt-6.1-sol')]
  assert.deepEqual([resolve().model, resolve().config.model_reasoning_effort], ['gpt-6.1-sol', 'high'])
  savedRoutes = [route('gpt-6-luna')]
  host = { enabled: true, allowedModels: [route('gpt-6.1-sol')] }
  assert.equal(resolve().model, 'gpt-6.1-sol')
  host = { enabled: false }
  settings.disabledModels = ['gpt-6-luna']
  assert.equal(resolve().model, 'gpt-6.1-sol')
  settings.subagentDefaultModel = ''
  settings.subagentDefaultEffort = 'low'
  savedRoutes = undefined
  assert.deepEqual([resolve().model, resolve().config.model_reasoning_effort], ['gpt-6.1-sol', 'low'])
})
test('backend switches independent tool and restores it without changing fork or custom tools', async () => {
  const spawn = entry('spawn'), fork = entry('fork'), custom = entry('spawn', { persona: 'custom' })
  const switcher = createSubagentBackendSwitcher({ entries: () => [spawn, fork, custom], prepare: async () => {} })
  await switcher.select('codex')
  assert.equal(spawn.fiber.config.provider, SUBAGENT_PROVIDER)
  assert.equal(spawn.fiber.config.modelSelectionSettings, true)
  assert.equal(fork.fiber.config.provider, 'fork')
  assert.equal(custom.fiber.config.provider, 'spawn')
  await switcher.select('dsh')
  assert.deepEqual(spawn.fiber.config, { provider: 'spawn' })
  await switcher.select('codex')
  await switcher.dispose()
  assert.deepEqual(spawn.fiber.config, { provider: 'spawn' })
  await assert.rejects(switcher.select('codex'), /unavailable/)
})
test('modern DSH enables child model selection with the host field and restores prior settings', async () => {
  const spawn = entry('spawn', { modelSelection: false })
  const switcher = createSubagentBackendSwitcher({ entries: () => [spawn], prepare: async () => {}, hostVersion: '0.2.2-rc.2' })
  await switcher.select('codex')
  assert.deepEqual(spawn.fiber.config, { provider: SUBAGENT_PROVIDER, modelSelection: true, maxDepth: 'provider-managed' })
  await switcher.dispose()
  assert.deepEqual(spawn.fiber.config, { provider: 'spawn', modelSelection: false })
})

test('failed persistence restores tool configuration', async () => {
  const spawn = entry('spawn')
  const switcher = createSubagentBackendSwitcher({ entries: () => [spawn], prepare: async () => {}, persist: async () => { throw Error('disk') } })
  await assert.rejects(switcher.select('codex'), /disk/)
  assert.deepEqual(spawn.fiber.config, { provider: 'spawn' })
})

test('a saved Codex selection stays on Codex when its component needs repair instead of silently using DSH', async () => {
  const spawn = entry('spawn')
  const switcher = createSubagentBackendSwitcher({ entries: () => [spawn], prepare: async () => { throw Error('update required') } })
  await assert.rejects(switcher.select('codex'), /update required/)
  assert.equal(spawn.fiber.config.provider, 'spawn', 'a new invalid choice is refused')
  await switcher.select('codex', { validate: false })
  assert.equal(spawn.fiber.config.provider, SUBAGENT_PROVIDER, 'restoring a saved choice preserves its backend; start still validates the CLI')
  await switcher.dispose()
})

test('the external-auth bridge rejects a server that ignores the selected model or reasoning effort', async () => {
  const { authenticatedSubagentChild } = await import('../src/subagent-auth.js')
  const { PassThrough } = await import('node:stream')
  for (const returned of [{ model: 'different', reasoningEffort: 'high' }, { model: 'selected', reasoningEffort: 'low' }, { model: 'selected', reasoningEffort: 'high' }]) {
    const transports = []
    class Transport {
      constructor() { transports.push(this) }
      onRequest(handler) { this.handler = handler } onNotification() {} start() {} close() {}
      async request(method) { return method === 'thread/start' ? returned : {} }
    }
    const child = { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), done: new Promise(() => {}) }
    authenticatedSubagentChild(child, { Transport, getTokens: async () => ({}), thread: { model: 'selected', config: { model_reasoning_effort: 'high' } }, signal: new AbortController().signal })
    await transports[0].handler('initialize', {})
    const result = transports[0].handler('thread/start', {})
    if (returned.model !== 'selected') await assert.rejects(result, /selected subtask model/)
    else if (returned.reasoningEffort !== 'high') await assert.rejects(result, /selected subtask reasoning/)
    else assert.deepEqual(await result, returned)
  }
})

test('backend restoration preserves edits made while Codex is selected', async () => {
  const spawn = entry('spawn', { toolName: 'before', maxDepth: 2 })
  const switcher = createSubagentBackendSwitcher({ entries: () => [spawn], prepare: async () => {} })
  await switcher.select('codex')
  spawn.fiber.config.toolName = 'after'
  spawn.fiber.config.maxDepth = 7
  await switcher.select('dsh')
  assert.equal(spawn.fiber.config.toolName, 'after')
  assert.equal(spawn.fiber.config.maxDepth, 7)
  await switcher.select('codex')
  spawn.fiber.config.toolName = 'latest'
  await switcher.dispose()
  assert.equal(spawn.fiber.config.toolName, 'latest')
  assert.equal(spawn.fiber.config.maxDepth, 7)
})

test('web preset tools mounted after selection receive the chosen backend', async () => {
  const dormant = { options: { name: '@deepseek-ai/dsh-tool-subagent', disabled: true, config: { provider: 'spawn' } } }
  const switcher = createSubagentBackendSwitcher({ entries: () => [dormant], prepare: async () => {} })
  await switcher.select('codex')
  const mounted = entry('spawn', { toolName: 'subagent' })
  mounted.fiber.entry = mounted
  mounted.fiber.config = switcher.configure(mounted.fiber, mounted.fiber.config)
  assert.equal(mounted.fiber.config.provider, SUBAGENT_PROVIDER)
  await switcher.select('dsh')
  assert.equal(mounted.fiber.config.provider, 'spawn')
  await switcher.dispose()
})

test('preset rows mounted by the DSH 0.2 registry are found, and a host without it yields none', () => {
  const rows = [{ options: { name: '@deepseek-ai/dsh-tool-subagent' } }, { options: { name: 'other' } }]
  const ctx = { get: name => name === 'agentPresets' ? { generations: new Map([['a', { mount: { tree: { entries: () => rows } } }], ['b', {}]]) } : undefined }
  assert.deepEqual(presetEntries(ctx), rows)
  assert.deepEqual(presetEntries({ get: () => undefined }), [])
  assert.deepEqual(presetEntries({ get: () => { throw new Error('boom') } }), [])
  assert.deepEqual(presetEntries({}), [])
})

test('a failed Codex start reports why instead of a bare stream error', async () => {
  const { startFailureReason, authenticatedSubagentChild } = await import('../src/subagent-auth.js')
  assert.equal(startFailureReason('WARNING: helper binaries\nError: failed to initialize sqlite state runtime under X\n'), 'failed to initialize sqlite state runtime under X')
  assert.equal(startFailureReason(''), undefined)
  assert.equal(startFailureReason('plain last line\n'), 'plain last line')
  assert.equal(startFailureReason(`Error: ${'x'.repeat(500)}`).length, 300)
  const { PassThrough } = await import('node:stream')
  const stderr = new PassThrough(), stdout = new PassThrough(), stdin = new PassThrough()
  const failure = new Error('stream closed')
  class Transport {
    constructor() { this.handlers = {} }
    onRequest(handler) { this.handler = handler } onNotification() {} start() {} close() {}
    async request() { throw failure }
  }
  const handlers = []
  const Recording = class extends Transport { constructor(...args) { super(...args); handlers.push(this) } }
  const child = { stdout, stdin, stderr, done: new Promise(() => {}) }
  authenticatedSubagentChild(child, { Transport: Recording, getTokens: async () => ({}), thread: {}, signal: new AbortController().signal })
  stderr.write('Error: failed to initialize sqlite state runtime\n')
  await assert.rejects(handlers[0].handler('initialize', { capabilities: {} }), /Codex subtask could not start: failed to initialize sqlite state runtime/)
})
