import test from 'node:test'
import assert from 'node:assert/strict'
import { createSkydiveProbe } from '../src/windows-skydive.js'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'

test('Windows settings can only read a readiness code, never submit, stop or wait for focus', async () => {
  let skydive = 'off', calls = 0
  const controller = new AbortController()
  const cli = {
    async status(...args) {
      calls++
      assert.deepEqual(args, [controller.signal])
      return {reason:'focus_required', privateText:'never expose this'}
    },
    submit:assert.fail, stop:assert.fail,
  }
  const probe = createSkydiveProbe({get:()=>({skydive})},cli)
  const handler = createSubscriptionRpcHandler({checkSkydive:probe})
  const check = () => handler('skydive/check',{action:'run',task:'ignore this'},controller.signal)
  assert.deepEqual(await check(), {ok:true,value:'unknown'})
  assert.equal(calls,0)
  skydive = 'on'
  assert.deepEqual(await check(), {ok:true,value:'focus_required'})
  assert.equal(calls,1)
  cli.status = async () => ({reason:'private text'})
  assert.equal((await check()).value,'unknown')
  cli.status = async () => { throw Error('test') }
  assert.equal((await check()).value,'unknown')
  cli.status = async () => ({reason:'ready'})
  assert.equal((await check()).value,'ready')
  controller.abort()
  await assert.rejects(check(), {name:'AbortError'})
})

test('Readiness checks reject overlap and discard results after disabling Skydive', async () => {
  let skydive='on', resolve
  const probe = createSkydiveProbe({get:()=>({skydive})}, {
    status: () => new Promise(done => { resolve=done }),
  })
  const current = probe()
  assert.equal(await probe(), 'unknown')
  skydive='off'
  resolve({reason:'ready'})
  assert.equal(await current, 'unknown')
})
