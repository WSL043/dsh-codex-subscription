import test from 'node:test'
import assert from 'node:assert/strict'
import { Context, Service } from '@deepseek-ai/cordis'
import { createNativeMonitor, installNativeActivityBridge } from '../src/subagent-activity.js'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'
import { createSubagentDefaults, readModelSelection } from '../src/subagent-defaults.js'

function start(monitor, id, parent = 'root') {
  const controller = new AbortController()
  const watch = monitor.begin({ parent: { session: { id: parent } } }, controller, controller.signal)
  watch.bind(id)
  return watch
}

test('external activity crosses Cordis scopes without changing native, diagnostic or unrelated rows', async () => {
  const monitor = createNativeMonitor(), ctx = new Context()
  const child = { kind: 'child', mode: 'external', activity: 'inactive', parentId: 'root', id: 'x' }
  const rows = Object.freeze([{}, { mode: 'continuable' }, { kind: 'diagnostic' }, { parentId: 'other' }, { id: 'y' }]
    .map(fields => Object.freeze({ ...child, ...fields })))
  class Catalog extends Service {
    constructor() { super(ctx, 'subagents', true) }
    async listDescendants(root, signal) {
      assert.equal(root, 'root')
      signal?.throwIfAborted()
      return rows
    }
  }
  const catalog = new Catalog(), sidebar = ctx.extend({}).get('subagents')
  const stop = installNativeActivityBridge(ctx.extend({}).subagents, monitor, assert.fail)
  const watch = start(monitor, 'x')
  const live = await sidebar.listDescendants('root')
  assert.equal(live[0].activity, 'running')
  rows.slice(1).forEach((row, i) => assert.equal(live[i+1], row))
  await assert.rejects(sidebar.listDescendants('root', AbortSignal.abort()), { name: 'AbortError' })
  watch.end({ stopReason: 'completed' })
  assert.equal(await sidebar.listDescendants('root'), rows)
  stop()
  assert(!Object.hasOwn(catalog, 'listDescendants'))
})

test('bridge fails soft and does not remove a later wrapper', async () => {
  const monitor = createNativeMonitor(), service = { listDescendants: async () => [] }
  let warned = false
  installNativeActivityBridge(Object.freeze({ ...service }), monitor, () => { warned = true })()
  assert(warned)
  const stop = installNativeActivityBridge(service, monitor, assert.fail)
  const later = service.listDescendants.bind(service)
  service.listDescendants = later
  stop()
  assert.equal(service.listDescendants, later)
})

test('RPC isolates cancellation, output and tool details; input is not cumulative', async () => {
  const nativeMonitor = createNativeMonitor()
  const api = createSubscriptionRpcHandler({ nativeMonitor, liveSession: id => ({ id }) })
  const call = async (action, payload) => (await api('activity/native' + action, payload, new AbortController().signal)).value
  const a = start(nativeMonitor, 'a'), b = start(nativeMonitor, 'b', 'other')
  const item = { type: 'commandExecution', id: 1, command: 'python private-argument' }
  a.notify('item/started', { item: { type: 'reasoning' } })
  assert.equal(nativeMonitor.read('root')[0].phase, 'nativeThinking')
  a.notify('item/started', { item })
  a.notify('item/completed', { item })
  a.notify('thread/tokenUsage/updated', { tokenUsage: { total: { totalTokens: 510, inputTokens: 410, outputTokens: 100, cachedInputTokens: 0 }, last: { inputTokens: 200 }, modelContextWindow: 400 } })
  a.notify('thread/tokenUsage/updated', { tokenUsage: { total: { outputTokens: -1 } } })
  const [badge] = await call('-badges', { ids: ['a'] })
  assert.deepEqual([badge.inputTokens, badge.outputTokens, badge.cachedInputTokens], [410,100,0])
  assert.deepEqual([badge.calls, badge.tokens, badge.lastInput, badge.modelWindow], [1, 510, 200, 400])
  assert.deepEqual(await call('-badges', { ids: Array(129).fill('a') }), [])
  const [row] = await call('', { sessionId: 'root' })
  assert(!JSON.stringify(row).includes('private-argument'))
  const id = row.id
  assert.equal(await call('-stop', { sessionId: 'other', id }), false)
  assert.equal(await call('-stop', { sessionId: 'root', id }), true)
  a.end(null, Error('aborted'))
  assert.equal(nativeMonitor.read('root')[0].status, 'task_cancelled')
  assert(nativeMonitor.ownsRunning('other', 'b'))
  b.end({ stopReason: 'completed', output: [{ type: 'text', text: 'answer token=private-value' }] })
  const other = nativeMonitor.read('other')[0].id
  assert.equal(await call('-result', { sessionId: 'root', id: other }), '')
  assert.equal(await call('-result', { sessionId: 'other', id: other }), 'answer [已隐藏]')
  assert(!JSON.stringify(nativeMonitor.badges(['b'])).includes('answer'))
})

test('live model routes are sampled each time and invalid policies fail closed', () => {
  const id = 'gpt-6.3-astra', parent = { session: {} }
  let routes = [{ provider: 'openai-codex', model: id }]
  const defaults = createSubagentDefaults({ readSettings: () => ({ subagentDefaultModel: id }),
    catalog: { getModels: () => [{ id }], metadata: () => ({}) },
    modelSelection: () => readModelSelection({ allowedRoutes: () => routes }) })
  assert.equal(defaults.resolve(parent).model, id)
  routes = []
  assert.deepEqual(defaults.resolve(parent), {})
  routes = 'invalid'
  assert.deepEqual(defaults.resolve(parent), {})
})
