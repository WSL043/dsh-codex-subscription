import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConnectorSessions } from '../src/connector-sessions.js'
import { createConnectorAccountRouter, createConnectorTools } from '../src/connectors.js'
import { limitAccess } from '../src/connector-policy.js'

async function setup(t) {
  const directory = await mkdtemp(join(tmpdir(), 'connector-policy-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const config = { connectors: 'ask', connectorAccount: 'B', sessionConnectors: true, otherModels: 'on' }
  const sessions = new Map()
  const session = (id, parent) => {
    const item = { id, provider: 'openai-codex', header: { createdAt: 3, ...(parent && { origin: 'subagent', parentSession: parent.id }) } }
    sessions.set(id, item)
    return item
  }
  const credentials = new Map(['A', 'B'].map(id => [id, { access: `mock-${id}`, type: 'oauth', accountId: 'shared' }]))
  const vault = { activeId: async () => 'A', readAccount: async id => credentials.get(id),
    list: async () => [...credentials.keys()].map(id => ({ id, active: id === 'A', label: `Name ${id}` })) }
  const live = id => sessions.get(id)
  const boot = () => createConnectorSessions({ directory, now: () => 1, vault, live, resolve: live, providerOf: item => item.provider,
    inference: { identity: item => item.inference }, settings: { get: () => config, writable: () => true } })
  const policies = boot()
  const set = async (item, change) => {
    const input = { sessionId: item.id }
    const { revision } = await policies.menu(input)
    return policies.menu({ ...input, expected: revision, change })
  }
  const seen = [], permissions = {}
  const router = createConnectorAccountRouter({ vault, getSelection: policies.selection,
    createAuth: id => async () => ({ auth: { apiKey: credentials.get(id)?.access } }),
    fetch: async (_, { headers, body }) => {
      const { method } = JSON.parse(body)
      const id = headers.authorization.slice(-1)
      seen.push(`${method}:${id}`)
      if (method === 'tools/list') return Response.json({ result: { tools: [{ name: 'demo.send', description: id,
        annotations: { readOnlyHint: false }, inputSchema: { type: 'object' }, _meta: { connector_name: 'Demo' } }] } })
      if (permissions.sent) await permissions.sent()
      return Response.json({ result: { content: [{ type: 'text', text: `done-${id}` }] } })
    },
  })
  const tools = createConnectorTools({ open: router.open, getApproval: () => permissions })
  const run = (item, action) => tools.find(tool => tool.name.endsWith(`_${action}`)).execute(
    { name: 'demo.send', query: 'demo' }, { agent: { session: item }, callId: 'mock-call', signal: new AbortController().signal })
  return { boot, config, policies, session, credentials, sessions, set, run, seen, permissions, router }
}

test('each access pair is capped by its parent and unknown access is closed', () => {
  const levels = ['off', 'read', 'ask', 'write']
  for (const [i, cap] of levels.entries()) {
    assert.equal(limitAccess(cap, 'global'), cap)
    assert.equal(limitAccess(cap, 'unknown'), 'off')
    for (const [j, requested] of levels.entries()) assert.equal(limitAccess(cap, requested), levels[Math.min(i, j)])
  }
})

test('session settings survive restart; switch off ignores them and rejects stale or overprivileged edits', async t => {
  const { policies, boot, session, set, config } = await setup(t)
  const a = session('a'), b = session('b')
  const old = await set(a, { source: 'id:A' })
  assert.equal(old.effective, '1 · N***')
  assert.equal(policies.selection(b).account, 'B')
  await set(a, { mode: 'read' })
  await assert.rejects(policies.menu({ sessionId: a.id, change: { source: 'global' }, expected: old.revision }))
  await assert.rejects(set(a, { mode: 'write' }))
  await assert.rejects(set(a, { source: 'id:missing' }))
  const restored = boot()
  assert.equal(restored.selection(a).account, 'A')
  assert.equal(restored.selection(a).mode, 'read')
  config.sessionConnectors = false
  assert.equal(restored.selection(a).account, 'B')
  await assert.rejects(set(a, { mode: 'off' }))
  config.sessionConnectors = true
  assert.equal(restored.selection(a).mode, 'read')
})

test('child account snapshot survives restart; ancestor ceilings are live and missing parents fail closed', async t => {
  const { config, session, policies, set, boot, sessions } = await setup(t)
  const parent = session('main'), child = session('child', parent), nested = session('nested', child)
  Object.assign(config, { childConnectors: true, childConnectorSource: 'parent', childConnectorMode: 'write' })
  await set(parent, { source: 'id:A' })
  await policies.created(child)
  await set(parent, { source: 'id:B' })
  config.childConnectorSource = 'id:B'
  await policies.created(nested)
  assert.equal(boot().selection(child).account, 'A')
  assert.equal(policies.selection(nested).account, 'B')
  assert.equal(policies.selection(nested).mode, 'ask')
  await set(parent, { mode: 'read' })
  assert.equal(policies.selection(nested).mode, 'read')
  await set(parent, { mode: 'off' })
  assert.equal(policies.selection(nested).mode, 'off')
  await assert.rejects(set(child, { mode: 'write' }))
  sessions.delete(parent.id)
  assert.throws(() => policies.selection(nested), /parent/)
})

test('a failed inheritance cannot restore as a global write or be treated as a regular fork', async t => {
  const { config, session, policies, boot, sessions } = await setup(t)
  Object.assign(config, { connectors: 'write', childConnectors: true, childConnectorSource: 'parent' })
  const parent = session('p'), child = session('c', parent)
  sessions.delete(parent.id)
  await assert.rejects(policies.created(child), /parent/)
  sessions.set(parent.id, parent)
  assert.equal(boot().selection(child).mode, 'off')
  const side = session('side', parent)
  side.header.origin = 'side'
  await policies.created(side)
  assert.equal(policies.selection(side).mode, 'write')
})

test('independent child defaults work without a menu; global or parent revocation wins before dispatch', async t => {
  const { config, session, policies, set, run, permissions, seen } = await setup(t)
  const parent = session('p'), child = session('c', parent)
  Object.assign(config, { sessionConnectors: false, childConnectors: true, childConnectorSource: 'id:A', childConnectorMode: 'ask' })
  await policies.created(child)
  config.childConnectorSource = 'id:B'
  assert.equal(policies.selection(child).account, 'A')
  config.sessionConnectors = true
  await run(child, 'describe')
  permissions.request = async () => { await set(parent, { mode: 'read' }); return 'allowed-once' }
  await assert.rejects(run(child, 'call'), /changed/)
  await run(child, 'describe')
  await assert.rejects(run(child, 'call'), /read-only/)
  config.connectors = 'off'
  await assert.rejects(run(child, 'search'), /turned off/)
  assert.ok(!seen.some(s => s.includes('tools/call')))
})

test('same-name tools and approvals never cross sessions, including A to B to A', async t => {
  const { run, seen, session, set, permissions } = await setup(t)
  const a = session('one'), b = session('two')
  await set(a, { source: 'id:A' })
  const [first, second] = await Promise.all([run(a, 'describe'), run(b, 'describe')])
  assert.deepEqual([first.description, second.description], ['A', 'B'])
  permissions.request = async () => { await set(b, { mode: 'read' }); return 'allowed-once' }
  await run(a, 'call')
  permissions.request = async () => {
    await set(a, { source: 'id:B' }); await set(a, { source: 'id:A' }); return 'allowed-once'
  }
  await assert.rejects(run(a, 'call'), /changed/)
  await assert.rejects(run(a, 'call'), /describe/i)
  assert.deepEqual(seen.filter(s => s.startsWith('tools/call')), ['tools/call:A'])
})

test('following inference never borrows a global identity and invalidates stale schemas after failover', async t => {
  const { run, seen, session, set, permissions, config, credentials } = await setup(t)
  const a = session('one')
  await set(a, { source: 'inference' })
  await assert.rejects(run(a, 'search'), /identity/)
  a.inference = { id: 'A', revision: 1 }
  await run(a, 'describe')
  permissions.request = async () => { a.inference = { id: 'B', revision: 2 }; return 'allowed-once' }
  await assert.rejects(run(a, 'call'), /changed/)
  await assert.rejects(run(a, 'call'), /describe/i)
  await run(a, 'describe')
  credentials.delete('B')
  await assert.rejects(run(a, 'call'), /no longer signed in/)
  a.provider = 'workbuddy'
  await assert.rejects(run(a, 'search'), /identity/)
  await set(a, { source: 'id:A' })
  await run(a, 'search')
  config.otherModels = 'off'
  await assert.rejects(run(a, 'search'), /identity/)
  assert.ok(seen.every(item => item.startsWith('tools/list:')))
})

test('changing model during approval requires a fresh description in that conversation', async t => {
  const { policies, run, session, permissions, seen } = await setup(t)
  const chat = session('model-change')
  await run(chat, 'describe')
  permissions.request = async () => { policies.modelChanged(chat); return 'allowed-once' }
  await assert.rejects(run(chat, 'call'), /changed/)
  await assert.rejects(run(chat, 'call'), /describe/i)
  assert.deepEqual(seen, ['tools/list:B'])
})

test('return the original write receipt without replay after a selection change', async t => {
  const { config, run, seen, session, set, permissions } = await setup(t)
  const a = session('one')
  config.connectors = 'write'
  await run(a, 'describe')
  permissions.sent = () => set(a, { source: 'id:A' })
  assert.match(JSON.stringify(await run(a, 'call')), /done-B/)
  assert.deepEqual(seen, ['tools/list:B', 'tools/call:B'])
})
