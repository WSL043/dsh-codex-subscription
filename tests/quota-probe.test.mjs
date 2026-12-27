import test from 'node:test'
import assert from 'node:assert/strict'
import { createQuotaProbe } from '../src/quota-probe.js'
import { applyAccountTransition } from '../src/account-transition.js'
import { recoveryCall } from '../src/client-recovery.js'

const input = { confirmed: true, ids: ['a'] }
function fixture(send) {
  const calls = [], reads = [], scopes = []
  const service = createQuotaProbe({
    vault: { list: async () => ['a','b','c','d','expired'].map(id => ({ id, needsRenewal: id === 'expired' })) },
    network: {
      withAccount(id, run) { scopes.push(id); return run() },
      async fetch(area, url, init, options) {
        calls.push({ area, url, init, options })
        return send(init.signal)
      },
    },
    accountBinding: id => ({
      catalog: { snapshotTime: Date.now, getModels: () => ['gpt-reserve','gpt-large','gpt-mini'].map(id => ({ id, input: ['text'] })) },
      resolveAuth: async () => ({ auth: { apiKey: 'secret-' + id } }),
      store: { read: async () => ({ type: 'oauth', access: 'secret-' + id, accountId: 'account-' + id }) },
    }),
    accountUsageReader: { readAccount: async (id, opts) => {
      reads.push([id,opts.force])
      return { rateLimits: [{ id: 'codex', windows: [{ windowSeconds: 18000, remainingPercent: 0, note: 'secret' }] }] }
    } },
  })
  return { service, calls, reads, scopes }
}

test('manual probe validates the entire batch before sending anything', async () => {
  const f = fixture()
  for (const ids of [[], ['a','a'], ['a','expired'], ['unknown'], ['a','b','c','d','e']]) {
    await assert.rejects(f.service.run({ confirmed: true, ids }))
  }
  await assert.rejects(f.service.run({ ids: ['a'] }))
  await assert.rejects(f.service.run({ ...input, model: 'other' }))
  assert.equal(f.calls.length, 0)
})

test('one bounded request per account, no global switch, only safe quota fields returned', async () => {
  const f = fixture(() => new Response('data: {"type":"response.completed"}\r\n\r\n'))
  const ids = ['a','b','c','d']
  const result = await f.service.run({ confirmed: true, ids })
  assert.deepEqual(f.scopes, ids)
  assert.equal(f.calls.length, 4)
  for (const { init, options } of f.calls) {
    assert.equal(init.headers.authorization, 'Bearer secret-' + options.accountId)
    assert.equal(init.headers['chatgpt-account-id'], 'account-' + options.accountId)
    assert.equal(init.redirect, 'error')
    assert.equal(JSON.parse(init.body).model, 'gpt-mini')
    assert.equal(JSON.parse(init.body).store, false)
  }
  assert.deepEqual(f.reads, ids.map(id => [id,true]))
  assert.deepEqual(result.results, ids.map(id => ({ id, status: 'completed', windows: [{ windowSeconds: 18000, remainingPercent: 0 }] })))
})

test('incomplete, oversized, failed and misleading SSE never count as success or retry', async () => {
  for (const [send,status] of [
    [() => new Response('data: {"type":"response.completed"}'), 'unknown'],
    [() => new Response('data: {"text":"response.completed"}\n\n'), 'unknown'],
    [() => new Response(' '.repeat(262145) + 'data: {"type":"response.completed"}\n\n'), 'unknown'],
    [() => new Response('secret',{status:429}), 'limited'],
    [() => new Response('data: {"type":"error","code":"usage_limit_reached"}\n\n'), 'limited'],
    [() => { throw Object.assign(Error('secret'), {code:'ERR_PROXY_UNAVAILABLE'}) }, 'proxy'],
  ]) {
    const f = fixture(send)
    const result = await f.service.run(input)
    assert.equal(result.results[0].status,status)
    assert.ok(!JSON.stringify(result).includes('secret'))
    assert.equal(f.calls.length,1)
    assert.equal(f.reads.length,1)
  }
})

for (const endpoint of ['logout','account/remove','cancel']) test(endpoint + ' stops a pending probe and blocks duplicate submissions', async () => {
  const f = fixture(() => new Response(new ReadableStream({})))
  const controller = new AbortController()
  const pending = assert.rejects(f.service.run(input,controller.signal), {name:'AbortError'})
  await new Promise(resolve => setImmediate(resolve))
  await assert.rejects(f.service.run(input))
  if (endpoint === 'cancel') controller.abort()
  else await applyAccountTransition({ endpoint, quotaProbe: f.service })
  await pending
  assert.equal(f.calls.length,1)
  assert.equal(f.reads.length,0)
})

test('manual probe deadline allows a slow POST plus usage refresh', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let signal
  const result = assert.rejects(recoveryCall({ call(...args) {
    signal = args[3]
    return new Promise(() => {})
  } }, 'usage/probe', input), {code:'timeout'})
  await Promise.resolve()
  t.mock.timers.tick(74_999)
  assert.equal(signal.aborted,false)
  t.mock.timers.tick(1)
  await result
  assert.equal(signal.aborted,true)
})
