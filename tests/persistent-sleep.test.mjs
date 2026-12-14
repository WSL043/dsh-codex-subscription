import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { installPersistentSleep } from '../src/persistent-sleep.js'

const name = 'codex_sleep'
const agent = () => ({ inbox: { nextStep: [], nextTurn: [] }, persistent: true })

function harness(t, legacy = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const root = agent()
  const hooks = {}
  const attach = (key, value) => { hooks[key] = value; return () => { delete hooks[key] } }
  const tools = {
    guard: guard => attach('guard', guard),
    ...(legacy ? {
      resolve() {},
      register: (definition, options) => attach('conditional', { definition, ...options }),
    } : { include: registry => attach('registry', registry) }),
  }
  const dispose = installPersistentSleep({ get: key => key === 'tools' && tools, on: attach }, a => a.persistent)
  t.after(dispose)
  const tool = legacy ? hooks.conditional.definition : hooks.registry.get(name, root)
  const controller = new AbortController()
  const call = (a = root, seconds = 1) => tool.execute({ seconds }, { agent: a, signal: controller.signal })
  return { root, hooks, controller, tool, call, dispose }
}

test('only live Persistent scopes see and can execute the captured definition', async t => {
  const { root, hooks: { registry, guard }, tool, call } = harness(t)
  assert.deepEqual(registry.getAll(root), [tool])
  assert.equal(registry.get('other', root), undefined)
  assert.equal(guard({ name: 'other' }), undefined)
  assert.equal(guard({ name, agent: root }), undefined)
  root.persistent = false
  assert.deepEqual(registry.getAll(root), [])
  assert.equal(registry.get(name, root), undefined)
  assert.ok(guard({ name, agent: root }))
  assert.ok(guard({ name }))
  await assert.rejects(call(), /Persistent/)
  await assert.rejects(tool.execute({ seconds: 1 }, { signal: new AbortController().signal }), /Persistent/)
})

test('old step conditions also track mode; unsupported services expose nothing', t => {
  const { root, hooks: { conditional } } = harness(t, true)
  assert.equal(conditional.when({ agent: root }), true)
  root.persistent = false
  assert.equal(conditional.when({ agent: root }), false)
  for (const tools of [undefined, { register: assert.fail, guard: assert.fail }, { include: assert.fail }]) {
    installPersistentSleep({ tools, on: assert.fail }, () => true)()
  }
})

test('bounded whole seconds elapse without consuming queued input or leaking abort listeners', async t => {
  const { root, call, controller } = harness(t)
  for (const seconds of [-1, 0, 1.5, 86401]) await assert.rejects(call(root, seconds))
  const done = call()
  t.mock.timers.tick(999)
  assert.equal(getEventListeners(controller.signal, 'abort').length, 1)
  t.mock.timers.tick(1)
  assert.equal(await done, 'elapsed')
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
  for (const queue of Object.values(root.inbox)) {
    queue.push({})
    assert.equal(await call(), 'input')
    assert.equal(queue.length, 1)
    queue.pop()
  }
})

test('new input wakes only the exact waiting agent', async t => {
  const { root, hooks, call } = harness(t)
  const other = agent()
  const first = call(root), second = call(other)
  hooks['agent/inbox/inserted']({ agent: root })
  assert.equal(await first, 'input')
  t.mock.timers.tick(1000)
  assert.equal(await second, 'elapsed')
})

test('caller cancellation interrupts waits and prevents a new wait', async t => {
  const { controller, call } = harness(t)
  const waiting = call()
  controller.abort(new Error('stop'))
  await assert.rejects(waiting, /stop/)
  await assert.rejects(call(), /stop/)
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
})

test('plugin unload interrupts waits and releases registrations', async t => {
  const { controller, call, hooks, dispose } = harness(t)
  const pending = call()
  dispose()
  assert.deepEqual(hooks, {})
  await assert.rejects(pending, /Persistent/)
  await assert.rejects(call(), /Persistent/)
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
})
