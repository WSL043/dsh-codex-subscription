import { zh } from '../src/locales/zh.js'
const t = k => zh[k]
import test from 'node:test'
import assert from 'node:assert/strict'
import { CHANNEL } from '../src/rpc-contract.js'
import {
  createNativeActivity, createNativeBadgeStore, nativeAction, nativeBadgeView, nativeTime, nativeUsageText,
} from '../src/client-native-activity.js'

function browser(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const page = globalThis.document = new EventTarget()
  t.after(() => { delete globalThis.document })
  return {
    visible(value) {
      page.hidden = !value
      page.dispatchEvent(new Event('visibilitychange'))
    },
    async tick(ms) {
      t.mock.timers.tick(ms)
      await new Promise(resolve => setImmediate(resolve))
    },
  }
}

test('usage separates cumulative tokens, last input and model window, including zero', () => {
  assert.equal(nativeUsageText({}, t), '')
  assert.equal(nativeUsageText({ tokens: 42, lastInput: 0, modelWindow: 512 }, t),
    '累计 42 tokens · 最近请求输入 0 · 模型窗口 512')
  assert.equal(nativeTime(-1), '0:00')
  assert.equal(nativeTime(3661999), '61:01')
})

test('sidebar distinguishes active, quiet, stopping, offline and terminal tasks', () => {
  const row = { phase: 'nativeRead', elapsed: 62000, calls: 2, silent: 100, lastInput: 5 }
  const badge = fields => nativeBadgeView({ ...row, ...fields }, t)
  assert.equal(nativeBadgeView(null), null)
  assert.equal(badge().text, '● 读取文件 1:02')
  assert.match(badge().title, /最近请求输入 5/)
  assert.match(badge({ silent: 60000 }).text, /无更新/)
  assert.match(badge({ silent: 60000, stopping: true }).text, /取消中/)
  assert.match(badge({ offline: true }).text, /状态暂不可用/)
  assert.match(badge({ end: 1, status: 'task_done' }).text, /完成/)
})

test('stop and preview use the parent and task IDs and unwrap errors', async () => {
  const calls = []
  const rpc = { call(channel, endpoint, payload, signal) {
    assert.equal(channel, CHANNEL)
    assert.deepEqual(payload, { sessionId: 'parent', id: 'task' })
    assert.ok(signal instanceof AbortSignal)
    calls.push(endpoint)
    return { ok: true, value: endpoint.endsWith('stop') ? false : 'result' }
  } }
  assert.equal(await nativeAction(rpc, 'parent', 'task', true), false)
  assert.equal(await nativeAction(rpc, 'parent', 'task', false), 'result')
  assert.deepEqual(calls, ['activity/native-stop', 'activity/native-result'])
  await assert.rejects(nativeAction({ call: () => ({ ok: false }) }, 'p', 't', true), /RPC failed/)
})

test('shared parent polling pauses while hidden, preserves stale rows and recovers', async t => {
  const { visible, tick } = browser(t)
  const rows = [{ id: 'task' }]
  const call = t.mock.fn(() => ({ ok: true, value: rows }))
  const store = createNativeActivity({ call })
  const first = store.subscribe('p', () => {})
  const second = store.subscribe('p', () => {})
  await tick(0)
  assert.equal(call.mock.callCount(), 1)
  assert.deepEqual(call.mock.calls[0].arguments.slice(0, 3), [CHANNEL, 'activity/native', { sessionId: 'p', id: undefined }])
  first()
  call.mock.mockImplementationOnce(() => ({ ok: false }))
  await tick(1500)
  assert.equal(store.read('p').error, true)
  assert.equal(store.read('p').rows, rows)
  visible(false)
  await tick(10000)
  assert.equal(call.mock.callCount(), 2)
  visible(true)
  await tick(0)
  assert.ok(!store.read('p').error)
  second()
  await tick(5000)
  assert.equal(call.mock.callCount(), 3)
  assert.equal(store.read('p').loading, true)
})

test('refresh coalesces in flight and last unsubscribe aborts pending work', async t => {
  const { tick } = browser(t)
  const signals = []
  let finish
  const store = createNativeActivity({ call(channel, endpoint, payload, signal) {
    signals.push(signal)
    return new Promise(resolve => { finish = resolve })
  } })
  const unsubscribe = store.subscribe('p', () => {})
  await tick(0)
  store.refresh('p')
  store.refresh('p')
  await tick(0)
  assert.equal(signals.length, 1)
  finish({ ok: true, value: [] })
  await tick(0)
  await tick(0)
  assert.equal(signals.length, 2)
  unsubscribe()
  assert.ok(signals[1].aborted)
  finish({ ok: true, value: [{ id: 'late' }] })
  await tick(0)
  assert.deepEqual(store.read('p').rows, [])
})

test('sidebar deduplicates cards, batches 128 IDs and retires finished tasks', async t => {
  const { tick } = browser(t)
  const batches = []
  const store = createNativeBadgeStore({ call(channel, endpoint, { ids }) {
    batches.push([channel, endpoint, ids])
    if (batches.length === 3) throw Error('offline')
    return { ok: true, value: ids.map(child => ({ child, end: child === '0' && batches.length === 1 ? null : 1 })) }
  } })
  for (let i = 0; i < 129; i++) store.subscribe(String(i), () => {})
  const remove = store.subscribe('0', () => {})
  await tick(50)
  assert.deepEqual(batches.map(batch => batch[2].length), [128, 1])
  remove()
  await tick(1500)
  assert.deepEqual(batches[2], [CHANNEL, 'activity/native-badges', ['0']])
  assert.equal(store.read('0').offline, true)
  await tick(5000)
  assert.equal(store.read('0').end, 1)
  await tick(5000)
  assert.equal(batches.length, 4)
  store.dispose()
  assert.equal(store.read('0'), undefined)
})
