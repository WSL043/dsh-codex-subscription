import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inferenceAccounts } from '../src/inference-account.js'
import { createSubscriptionConnection } from '../src/subscription-connection.js'

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'codex-routing-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const sessions = new Map()
  const session = (id, header = {}) => {
    const value = { id, header: { createdAt: 2, ...header }, requestContext: () => ({ provider: 'openai-codex' }) }
    sessions.set(id, value)
    return value
  }
  const lookup = id => sessions.get(id)
  let active = 'a'
  const vault = { activeId: async () => active, list: async () => ['a','b'].map(id => ({ id, label: 'private label', active: active === id })) }
  const boot = () => inferenceAccounts({ directory, vault, live: lookup, resolve: lookup, writable: () => true, now: () => 1,
    authorized: async id => {
      if (!(await vault.list()).some(a => a.id === id)) throw new Error('missing account')
      return { access: `token-${id}` }
    },
  })
  return { boot, session, vault, change: id => { active = id } }
}

test('direct and prepared streams freeze the selected identity across five overlapping conversations', async t => {
  const { boot, session, change } = await fixture(t)
  const accounts = boot()
  const gate = Promise.withResolvers()
  const source = {
    async *stream() {
      yield accounts.current()?.access
      await gate.promise
      yield accounts.current()?.access
    },
    async prepareCall() { return { stream: this.stream } },
  }
  const adapter = accounts.wrap(source)
  const streams = await Promise.all(['a','b','b','a','b'].map(async (account, index) => {
    const sessionId = session(`chat-${index}`).id
    const result = await accounts.menu({ sessionId, account })
    assert.ok(result.accounts.every(item => item.label === 'private label' && !('credential' in item)))
    const call = index % 2 ? await adapter.prepareCall() : adapter
    const stream = call.stream({ sessionId })
    assert.equal((await stream.next()).value, `token-${account}`)
    return { stream, account }
  }))
  change('b')
  await accounts.menu({ sessionId: 'chat-0', account: 'b' })
  gate.resolve()
  for (const { stream, account } of streams) {
    assert.equal((await stream.next()).value, `token-${account}`)
    await stream.return()
  }
  assert.equal(accounts.current(), undefined)
  assert.equal((await boot().menu({ sessionId: 'chat-0' })).account, 'b')
})

test('children inherit once; deleted accounts never fall back to the active one', async t => {
  const { boot, session, vault } = await fixture(t)
  const routing = boot()
  const parent = session('parent')
  await routing.menu({ sessionId: parent.id, account: 'b' })
  await routing.menu({ account: 'inherit' })
  const child = session('child', { origin: 'subagent', parentSession: parent.id })
  await routing.created(child)
  await routing.menu({ account: 'global' })
  await routing.menu({ sessionId: parent.id, account: '' })
  assert.equal((await routing.menu({ sessionId: child.id })).account, 'b')
  assert.equal(await routing.pickChild(parent), 'a')
  await assert.rejects(routing.menu({ sessionId: child.id, account: 'global' }))
  vault.list = async () => [{ id: 'a' }]
  const adapter = routing.wrap({ stream() { assert.fail('no dispatch') } })
  await assert.rejects(adapter.stream({ sessionId: child.id }).next(), /missing account/)
})

test('global switch drains the unbound WebSocket but not an unrelated pinned session', async () => {
  const closed = []
  let pinned = true
  const connection = createSubscriptionConnection({ resolveMode: () => 'websocket', resolveProxy: async () => undefined,
    isPinned: () => pinned, sdk: { stats: () => ({}), close: key => closed.push(key), reset() {} },
  })
  const first = await connection.prepare({ sessionId: 'first', apiKey: 'a' })
  first.finish()
  pinned = false
  const second = await connection.prepare({ sessionId: 'second', apiKey: 'b' })
  second.finish()
  connection.dispose({ drain: true, preservePinned: true })
  assert.ok(!closed.includes(first.options.sessionId))
  assert.ok(closed.includes(second.options.sessionId))
  connection.dispose()
  assert.ok(closed.includes(first.options.sessionId))
})
