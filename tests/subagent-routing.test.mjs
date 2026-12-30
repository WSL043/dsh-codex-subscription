import assert from 'node:assert/strict'
import test from 'node:test'
import { createSubagentBackendSwitcher, SUBAGENT_PROVIDER } from '../src/subagent-backend.js'
import { installMixedRouting } from '../src/subagent-routing.js'
import { createPreferenceController } from '../src/preference-controller.js'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'

test('routes explicit authorized non-Codex subtasks to native spawn while keeping Codex and fork untouched (#337)', async () => {
  const provider = { name: SUBAGENT_PROVIDER }
  const entryA = { options: { name: '@deepseek-ai/dsh-tool-subagent' } }
  entryA.fiber = { entry: entryA, config: { provider: 'spawn', maxDepth: 3 }, update(config) { this.config = config } }
  const entryB = { options: { name: '@deepseek-ai/dsh-tool-subagent' } }
  entryB.fiber = { entry: entryB, config: { provider: 'spawn', maxDepth: 2 }, update(config) { this.config = config } }

  const switcher = createSubagentBackendSwitcher({
    entries: () => [entryA, entryB],
    prepare() {},
    hostVersion: '0.4.1-alpha.1',
  })
  await switcher.select('codex')

  const calls = []
  const service = {
    getProvider: name => name === provider.name ? provider : name === 'spawn' ? { name: 'spawn', continuable: true } : undefined,
    resolveMaxDepth: (value = 4) => typeof value === 'number' ? value : undefined,
    startActivation(spec) { calls.push(spec); return spec },
  }
  const originalStart = service.startActivation

  const seenParentSelections = []
  const routes = [
    { provider: 'deepseek-official', model: 'deepseek-chat' },
    { provider: 'openrouter-free', model: 'openrouter/free' },
  ]
  let defaultRoute
  let enabled = true
  const modelSelection = {
    allowedRoutes(parentSelection) {
      seenParentSelections.push(parentSelection)
      return routes
    },
    defaultRoute() {
      return defaultRoute
    },
  }

  const dispose = installMixedRouting(
    service,
    provider,
    switcher,
    () => modelSelection,
    msg => assert.fail(`unexpected warning: ${msg}`),
    () => enabled,
  )

  const parentSelection = { provider: 'openai-codex', model: 'gpt-6.3-astra' }
  const parent = { id: 'agent-root', model: { current: () => parentSelection } }
  const base = { delivery: 'parent', provider: provider.name, parent, signal: new AbortController().signal, prompt: [] }

  const requests = [
    base,
    { ...base, agentOptions: { provider: 'openai-codex', model: 'gpt-6.3-astra' } },
    { ...base, agentOptions: routes[0] },
    { ...base, agentOptions: routes[1], maxDepth: 'provider-managed' },
    { ...base, provider: 'fork', agentOptions: routes[0] },
    { ...base, delivery: 'background', agentOptions: routes[0] },
  ]

  const results = await Promise.all(requests.map(spec => service.startActivation(spec)))
  assert.deepEqual(results.map(r => r.provider), [provider.name, provider.name, 'spawn', 'spawn', 'fork', provider.name])
  // Strictest native depth across entryA (3) and entryB (2) is 2; 'provider-managed' must never produce NaN.
  assert.equal(results[2].maxDepth, 2)
  assert.equal(results[3].maxDepth, 2)
  assert.deepEqual(seenParentSelections, [parentSelection, parentSelection])

  // Stricter numeric cap on spec (including 0) is preserved.
  const zeroCap = await service.startActivation({ ...base, agentOptions: routes[0], maxDepth: 0 })
  assert.equal(zeroCap.provider, 'spawn')
  assert.equal(zeroCap.maxDepth, 0)

  // Same model id under a non-Codex provider routes to spawn; openai-codex stays on Codex.
  const copilotRoute = { provider: 'github-copilot', model: 'gpt-6.3-astra' }
  routes.push(copilotRoute)
  assert.equal((await service.startActivation({ ...base, agentOptions: copilotRoute })).provider, 'spawn')
  assert.equal((await service.startActivation(requests[1])).provider, provider.name)

  // Host defaultRoute() must NEVER override an explicit allowlist denial (even []).
  defaultRoute = { provider: 'deepseek-official', model: 'deepseek-reasoner' }
  await assert.rejects(
    service.startActivation({ ...base, agentOptions: defaultRoute }),
    /not authorized/,
  )
  // When allowedRoutes returns undefined (no explicit allowlist array), host defaultRoute() is honored.
  const origAllowed = modelSelection.allowedRoutes
  modelSelection.allowedRoutes = () => undefined
  const viaDefault = await service.startActivation({ ...base, agentOptions: defaultRoute })
  assert.equal(viaDefault.provider, 'spawn')
  assert.equal(viaDefault.maxDepth, 2)
  modelSelection.allowedRoutes = origAllowed
  defaultRoute = undefined

  // Turning off subagentNativeFallback restores Codex-only routing.
  enabled = false
  assert.equal((await service.startActivation(requests[2])).provider, provider.name)
  enabled = true

  // Unauthorized route fails closed before invoking original startActivation.
  const callsBeforeReject = calls.length
  await assert.rejects(
    service.startActivation({ ...base, agentOptions: { provider: 'unlisted', model: 'evil-model' } }),
    /not authorized/,
  )
  assert.equal(calls.length, callsBeforeReject)

  // Switching backend back to DSH fails closed on stale Codex-provider specs.
  await switcher.select('dsh')
  await assert.rejects(service.startActivation(requests[2]), /changed/)

  // Disposal cleanly restores original startActivation property.
  dispose()
  assert.equal(service.startActivation, originalStart)
})

test('fails closed when native spawn is missing/non-continuable or depth cap is unavailable (#337)', async () => {
  const provider = { name: SUBAGENT_PROVIDER }
  const entry = { options: { name: '@deepseek-ai/dsh-tool-subagent' } }
  entry.fiber = { entry, config: { provider: 'spawn' }, update(config) { this.config = config } }
  const switcher = createSubagentBackendSwitcher({ entries: () => [entry], prepare() {}, hostVersion: '0.4.1-alpha.1' })
  await switcher.select('codex')

  let spawnProvider = { name: 'spawn', continuable: false }
  let hostDepth = 3
  const service = {
    getProvider: name => name === provider.name ? provider : name === 'spawn' ? spawnProvider : undefined,
    resolveMaxDepth: value => value === undefined ? hostDepth : value,
    startActivation: spec => spec,
  }
  const route = { provider: 'deepseek-official', model: 'deepseek-chat' }
  const dispose = installMixedRouting(service, provider, switcher, () => ({ allowedRoutes: () => [route] }), () => {}, () => true)
  const spec = { delivery: 'parent', provider: provider.name, agentOptions: route }

  await assert.rejects(service.startActivation(spec), /spawn unavailable/)
  spawnProvider = { name: 'spawn', continuable: true }
  hostDepth = undefined
  await assert.rejects(service.startActivation(spec), /depth limit unavailable/)

  dispose()
})

test('subagentNativeFallback toggles independently through controller and RPC validation (#337)', async () => {
  let stored = {
    subagentBackend: 'codex',
    subagentNativeFallback: true,
    subagentAutoAdapter: false,
    subagentPreferGlobal: false,
    subagentGlobalPath: '',
    subagentRuntimeInherited: false,
    writable: true,
  }
  const handler = createSubscriptionRpcHandler({
    auth: { status: async () => ({ authenticated: false }) },
    coordinator: { status: () => ({ status: 'idle' }) },
    preferences: {
      status: () => ({ ...stored }),
      update: async patch => { stored = { ...stored, ...patch }; return { ...stored } },
    },
  })
  const rpc = {
    call: (_method, endpoint, payload) => handler(endpoint, payload, new AbortController().signal),
  }
  const controller = createPreferenceController(rpc)
  await controller.load()
  assert.equal(controller.getSnapshot().subagentNativeFallback, true)

  // Non-boolean values are rejected cleanly without mutating state.
  assert.equal(await controller.set({ subagentNativeFallback: 'false' }), undefined)
  assert.equal(stored.subagentNativeFallback, true)

  // Independent toggle persists cleanly without touching runtime adapter fields.
  assert.equal(await controller.set({ subagentNativeFallback: false }), true)
  assert.equal(stored.subagentNativeFallback, false)
  assert.equal(controller.getSnapshot().subagentNativeFallback, false)

  assert.equal(await controller.set({ subagentNativeFallback: true }), true)
  assert.equal(stored.subagentNativeFallback, true)
  controller.dispose()
})
