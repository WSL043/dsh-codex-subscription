import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRemoteControlHost, RpcError } from '../src/remote-control-host.js'
import { createRemoteControl } from '../src/remote-control.js'
import { createDshRemoteControl, localFolder, modelKey, parseModelKey, projectTurns, visibleText } from '../src/remote-control-dsh.js'
import { createRemoteControlRelay, remoteControlEndpoints, retryAfterMs } from '../src/remote-control-relay.js'

const wait = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms))

function connect(host) {
  const sent = []
  const client = { send: async message => { sent.push(message) }, close() {} }
  const connection = host.serve(client)
  return { sent, receive: connection.receive }
}

test('the host routes requests, notifications, errors and phone answers', async () => {
  const host = createRemoteControlHost({
    methods: {
      echo: params => ({ echoed: params.value }),
      boom: () => { throw new Error('secret internals') },
      denied: () => { throw new RpcError(-32602, 'bad input') },
      ask: async (_params, { ask }) => ({ answer: await ask('item/commandExecution/requestApproval', { command: 'ls' }) }),
    },
  })
  const { sent, receive } = connect(host)
  receive({ id: 1, method: 'echo', params: { value: 7 } })
  receive({ id: 2, method: 'boom' })
  receive({ id: 3, method: 'denied' })
  receive({ id: 4, method: 'missing' })
  receive({ method: 'initialized' })
  await wait()
  assert.deepEqual(sent.find(m => m.id === 1), { id: 1, result: { echoed: 7 } })
  assert.deepEqual(sent.find(m => m.id === 2).error, { code: -32603, message: 'Request failed' }, 'internal errors never leak')
  assert.equal(sent.find(m => m.id === 3).error.message, 'bad input')
  assert.equal(sent.find(m => m.id === 4).error.code, -32601)
  receive({ id: 5, method: 'ask' })
  await wait()
  const question = sent.find(m => m.method === 'item/commandExecution/requestApproval')
  assert.equal(question.params.command, 'ls')
  receive({ id: question.id, result: { decision: 'accept' } })
  await wait()
  assert.deepEqual(sent.find(m => m.id === 5).result, { answer: { decision: 'accept' } })
  assert.equal(host.seen()['request:echo'], 1)
})

test('model ids round-trip through provider/model keys', () => {
  const key = modelKey({ provider: 'openai-codex', model: 'gpt-6' })
  assert.deepEqual(parseModelKey(key), { provider: 'openai-codex', model: 'gpt-6' })
  assert.equal(parseModelKey('no-slash'), undefined)
  assert.deepEqual(parseModelKey(modelKey({ provider: 'a/b', model: 'c d' })), { provider: 'a/b', model: 'c d' })
})

test('remote presence counts devices after a full handshake and excludes relay probes', async () => {
  const remote = createRemoteControl({ methods: { initialize: () => ({}), ping: () => ({}) } })
  const connect = (id, clientId) => remote.host.serve({ id, clientId, async send() {}, close() {} })
  const probe = connect('probe/stream', 'probe')
  const first = connect('phone/first', 'phone')
  const second = connect('phone/second', 'phone')
  const older = connect('older/stream', 'older')
  for (const stream of [probe, first, second, older]) stream.receive({ id: 1, method: 'initialize' })
  await wait()
  assert.equal(remote.status().phones, 0)
  first.receive({ method: 'initialized' })
  second.receive({ method: 'initialized' })
  assert.equal(remote.status().phones, 1)
  older.receive({ id: 2, method: 'ping' })
  assert.equal(remote.status().phones, 2)
  first.close()
  assert.equal(remote.status().phones, 2)
  second.close()
  assert.equal(remote.status().phones, 1)
  older.close()
  probe.close()
  assert.equal(remote.status().phones, 0)
})

test('DSH messages project into Codex turns and items', () => {
  const turns = projectTurns([
    { role: 'system', id: 's', content: [{ type: 'text', text: 'sys' }] },
    { role: 'user', id: 'u1', content: [{ type: 'text', text: 'hi' }] },
    { role: 'assistant', id: 'a1', content: [{ type: 'reasoning', text: 'think' }, { type: 'text', text: 'ok' }, { type: 'tool-call', id: 'c1', name: 'bash', arguments: '{"command":"ls"}' }] },
    { role: 'tool', id: 't1', toolCallId: 'c1', content: [{ type: 'text', text: 'a.txt' }] },
    { role: 'user', id: 'u2', content: [{ type: 'text', text: 'again' }] },
  ])
  assert.equal(turns.length, 2)
  assert.deepEqual(turns[0].items.map(item => item.type), ['userMessage', 'reasoning', 'agentMessage', 'commandExecution'])
  assert.equal(turns[0].items[3].status, 'completed')
  assert.deepEqual([turns[0].items[3].command, turns[0].items[3].aggregatedOutput], ['ls', 'a.txt'])
})

function fakeControl({ error, speed } = {}) {
  const calls = []
  let finish
  const session = { id: 's1', meta: { createdAt: 1_000_000, cwd: 'C:/w' }, deriveMessages: () => [{ role: 'user', id: 'u', content: [{ type: 'text', text: 'hello' }] }] }
  const agent = { session, options: { provider: 'openai-codex', model: 'gpt-6' }, whenIdle: () => new Promise(resolve => { finish = resolve }) }
  const controller = {
    resolveAgent: async id => id === 's1' ? { agent } : { error: {} },
    list: async () => ({ items: [{ sessionId: 's1', updatedAt: 2_000_000, running: false, blank: false, cwd: 'C:/w', projections: { values: { title: 'T' } } }, { sessionId: 'b', blank: true, updatedAt: 1 }] }),
    modelCatalog: async () => ({ default: { provider: 'openai-codex', model: 'gpt-6' }, groups: [{ id: 'openai-codex', name: 'Codex', models: [{ id: 'gpt-6', name: 'GPT-6' }] }, { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'chat', name: 'Chat' }] }] }),
    selectModel: async request => { calls.push(['selectModel', request]) },
    prompt: async request => { calls.push(['prompt', request]); if (error) throw new Error(error); return { accepted: true } },
    create: async request => { calls.push(['create', request]); return { sessionId: 's1' } },
    cancel: request => { calls.push(['cancel', request]) },
    rename: async () => ({}),
  }
  const permissions = { current: () => 'workspace-write', set: (_session, name) => calls.push(['permission', name]) }
  const bridge = createDshRemoteControl({ controller: () => controller, agents: () => ({}), permissions: () => permissions, speed, userAgent: 'x/1' })
  return { bridge, calls, session, finish: () => finish() }
}

const hello = text => ({ threadId: 's1', input: [{ type: 'text', text, text_elements: [] }] })

test('model/list offers every DSH provider and thread/list hides blank sessions', async () => {
  const { bridge } = fakeControl()
  const models = await bridge.methods['model/list']({}, {})
  assert.deepEqual(models.data.map(model => model.id), [modelKey({ provider: 'openai-codex', model: 'gpt-6' }), modelKey({ provider: 'deepseek', model: 'chat' })])
  assert.equal(models.data[0].isDefault, true)
  const list = await bridge.methods['thread/list']({}, {})
  assert.deepEqual(list.data.map(thread => [thread.id, thread.name]), [['s1', 'T']])
})

test('a phone turn applies the chosen model and permission, then reports completion', async () => {
  const { bridge, calls, finish } = fakeControl()
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  const { turn } = await bridge.methods['turn/start']({
    ...hello('go'), model: modelKey({ provider: 'deepseek', model: 'chat' }), sandboxPolicy: { type: 'dangerFullAccess' },
  }, { notify })
  assert.ok(turn.id)
  assert.deepEqual(calls.find(call => call[0] === 'selectModel')[1], { sessionId: 's1', provider: 'deepseek', model: 'chat' })
  assert.deepEqual(calls.find(call => call[0] === 'permission'), ['permission', 'danger-full-access'])
  assert.deepEqual(calls.find(call => call[0] === 'prompt')[1].content, [{ type: 'text', text: 'go' }])
  await assert.rejects(() => bridge.methods['turn/start'](hello('again'), { notify }), /already running/u)
  finish(); await wait()
  const done = notes.findLast(([method]) => method === 'turn/completed')
  assert.equal(done[1].turn.status, 'completed')
})

test('a model failure reaches the phone as an error and a failed turn', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  await bridge.methods['turn/start'](hello('go'), { notify })
  bridge.onSessionEvent(session, { type: 'turn/end', data: { reason: { kind: 'error', error: { message: 'missing DeepSeek API key' } } } })
  finish(); await wait()
  assert.equal(notes.find(([method]) => method === 'error')[1].error.message, 'missing DeepSeek API key')
  assert.equal(notes.findLast(([method]) => method === 'turn/completed')[1].turn.status, 'failed')
})

test('a rejected prompt is reported and frees the thread', async () => {
  const { bridge } = fakeControl({ error: 'no credentials' })
  const notify = async () => {}
  await assert.rejects(() => bridge.methods['turn/start'](hello('x'), { notify }), /did not accept the message: no credentials/u)
  await assert.rejects(() => bridge.methods['turn/start'](hello('x'), { notify }), /did not accept/u)
})

test('approvals go to the phone during its turn and to DSH otherwise', async () => {
  const { bridge, session } = fakeControl()
  const asked = []
  const notify = async () => {}
  notify.ask = async (method, params) => { asked.push([method, params]); return { decision: 'accept' } }
  const request = { agent: { session }, toolName: 'bash', callId: 'c1', reason: 'run it' }
  assert.equal(await bridge.onApproval(request, async () => 'rejected'), 'rejected', 'no phone turn, DSH decides')
  await bridge.methods['turn/start'](hello('go'), { notify })
  assert.equal(await bridge.onApproval(request, async () => 'rejected'), 'allowed-once')
  assert.equal(asked[0][0], 'item/commandExecution/requestApproval')
  notify.ask = async () => { throw new Error('gone') }
  assert.equal(await bridge.onApproval(request, async () => 'rejected'), 'rejected', 'a dropped phone falls back to DSH')
  notify.ask = async () => ({ decision: 'decline' })
  assert.equal(await bridge.onApproval(request, async () => 'allowed-once'), 'rejected')
})

test('the queue holds messages while a turn runs and starts them afterwards', async () => {
  const { bridge, calls, finish } = fakeControl()
  const notify = async () => {}
  await bridge.methods['turn/start'](hello('one'), { notify })
  const { queuedSubmission } = await bridge.methods['thread/queue/add']({ ...hello('two'), clientUserMessageId: 'c' }, { notify })
  assert.equal((await bridge.methods['thread/queue/list']({ threadId: 's1' }, {})).data.length, 1)
  finish(); await wait(20)
  assert.deepEqual(calls.filter(call => call[0] === 'prompt').map(call => call[1].content[0].text), ['one', 'two'])
  assert.equal((await bridge.methods['thread/queue/list']({ threadId: 's1' }, {})).data.length, 0)
  assert.ok(queuedSubmission.id)
})

test('only chatgpt.com endpoints are accepted', () => {
  assert.equal(remoteControlEndpoints().websocket.protocol, 'wss:')
  assert.throws(() => remoteControlEndpoints('https://example.com/'), /chatgpt\.com/u)
  assert.throws(() => remoteControlEndpoints('http://chatgpt.com/'), /chatgpt\.com/u)
})

test('the relay enrolls, pairs, frames messages and re-chunks large replies', async () => {
  const requests = []
  let claimed = false
  const fetch = async (url, init) => {
    requests.push([String(url), JSON.parse(init.body), init.headers])
    if (String(url).endsWith('/enroll')) return Response.json({ environment_id: 'env', server_id: 'srv', remote_control_token: 'rct', expires_at: new Date(Date.now() + 3_600_000).toISOString() })
    if (String(url).endsWith('/pair/status')) return Response.json({ claimed })
    return Response.json({ pairing_code: '123', manual_pairing_code: 'ABCD-EFGH', server_id: 'srv', environment_id: 'env', expires_at: new Date(Date.now() + 600_000).toISOString() })
  }
  const sockets = []
  class FakeSocket {
    constructor(url, options) { this.url = url; this.options = options; this.readyState = 1; this.sent = []; this.handlers = {}; sockets.push(this); queueMicrotask(() => this.handlers.open?.()) }
    on(name, handler) { this.handlers[name] = handler }
    send(data, callback) { this.sent.push(JSON.parse(data)); callback?.() }
    close() { this.readyState = 3; this.handlers.close?.() }
  }
  const received = []
  const relay = createRemoteControlRelay({
    resolveProxy: async () => undefined,
    credentials: async () => ({ access: 'tok', accountId: 'acct' }), fetch, WebSocket: FakeSocket, installationId: 'inst', hostName: 'DSH (test)', userAgent: 'dsh-codex-subscription/1',
    serve: client => ({ receive: message => { received.push(message); void client.send({ id: message.id, result: { big: 'x'.repeat(400_000) } }) }, close() {} }),
    wait: () => new Promise(() => {}),
  })
  const pairing = await relay.pair()
  assert.equal(pairing.manualCode, 'ABCD-EFGH')
  assert.equal(requests[0][2].authorization, 'Bearer tok')
  assert.equal(requests[1][2].authorization, 'Bearer rct')
  assert.deepEqual(await relay.pairingStatus(pairing.pairingCode), { claimed: false })
  claimed = true
  assert.deepEqual(await relay.pairingStatus(pairing.pairingCode), { claimed: true })
  assert.equal(new URL(requests[3][0]).pathname, '/backend-api/wham/remote/control/server/pair/status')
  assert.deepEqual(requests[3][1], { pairing_code: pairing.pairingCode })
  assert.equal(requests[3][2].authorization, 'Bearer rct')
  void relay.start()
  await wait(20)
  const socket = sockets[0]
  assert.equal(socket.options.headers['x-codex-server-id'], 'srv')
  assert.equal(socket.options.headers['x-codex-name'], Buffer.from('DSH (test)').toString('base64'))
  socket.handlers.message(JSON.stringify({ type: 'client_message', client_id: 'phone', stream_id: 'st', seq_id: 1, message: { id: 9, method: 'initialize' } }))
  await wait(30)
  assert.deepEqual(received, [{ id: 9, method: 'initialize' }])
  assert.equal(socket.sent.some(frame => frame.type === 'ack'), false)
  const chunks = socket.sent.filter(frame => frame.type === 'server_message_chunk')
  assert.ok(chunks.length > 1, 'a large reply is split into chunks')
  const joined = Buffer.concat(chunks.sort((a, b) => a.segment_id - b.segment_id).map(frame => Buffer.from(frame.message_chunk_base64, 'base64')))
  assert.equal(JSON.parse(joined.toString()).result.big.length, 400_000)
  assert.equal(relay.status().status, 'connected')
  await relay.stop()
  assert.equal(relay.status().status, 'stopped')
})

test('the browser bundle stays free of Node built-ins (the QR encoder must not pull in fs)', async t => {
  const { readFile, readdir } = await import('node:fs/promises')
  // Acceptance runs the tests from a packaged copy without the build output or the UI source.
  const files = await readdir(new URL('../lib/', import.meta.url)).catch(() => [])
  const bundles = await Promise.all(files.filter(name => /^client(?:\.[\w-]+)?\.js$/u.test(name)).map(name => readFile(new URL(`../lib/${name}`, import.meta.url), 'utf8')))
  const source = await readFile(new URL('../src/client-remote-control.jsx', import.meta.url), 'utf8').catch(() => undefined)
  if (!bundles.length || source === undefined) return t.skip('build output not present')
  for (const bundle of bundles) assert.ok(!/require\((["'])(?:node:)?(?:fs|path|os|zlib|stream|child_process|net|tls)\1\)/u.test(bundle), 'client entry and every feature must remain browser-safe')
})

test('the phone can prepare a working folder before a new chat', async () => {
  const { methods } = createDshRemoteControl({ controller: { }, agents: {}, permissions: {}, userAgent: 'test' })
  assert.deepEqual(await methods['fs/createDirectory']({ path: 'x' }), {})
  const meta = await methods['fs/getMetadata']({ path: 'x' })
  assert.equal(meta.isDirectory, true)
  assert.equal(meta.isSymlink, false)
  assert.deepEqual(await methods['fs/readDirectory']({ path: 'x' }), { entries: [] })
})

test('phone file upload attaches a localImage to a DSH turn after reconnecting', async () => {
  const { bridge, calls, finish } = fakeControl()
  const host = createRemoteControlHost({ methods: bridge.methods, debug: true })
  const device = clientId => {
    const pending = new Map()
    const connection = host.serve({ clientId, async send(message) { pending.get(message.id)?.(message) }, close() {} })
    let id = 0
    return {
      close: connection.close,
      request(method, params) {
        const requestId = ++id
        return new Promise(resolve => {
          pending.set(requestId, response => { pending.delete(requestId); resolve(response) })
          connection.receive({ id: requestId, method, params })
        })
      },
    }
  }
  const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jCuoAAAAASUVORK5CYII='
  const path = 'C:/work/.codex/attachments/screenshot.png'
  const phone = device('phone-1')
  const other = device('phone-2')
  const upload = { path, dataBase64: image }
  const input = [...hello('describe this').input, { type: 'localImage', path }]
  try {
    assert.deepEqual((await phone.request('fs/createDirectory', { path: 'C:/work/.codex/attachments' })).result, {})
    assert.deepEqual((await phone.request('fs/writeFile', upload)).result, {})
    assert.deepEqual((await phone.request('fs/writeFile', upload)).result, {}, 'retries can upload to the same path')
    assert.equal((await phone.request('fs/writeFile', { ...upload, dataBase64: image + '!' })).error.code, -32602)
    assert.equal((await phone.request('fs/writeFile', { ...upload, path: 'C:/work/../screenshot.png' })).error.code, -32602)
    assert.equal((await phone.request('fs/writeFile', { ...upload, dataBase64: 'bm90IGFuIGltYWdl' })).error.code, -32602)
    assert.equal((await other.request('fs/readFile', { path })).error.code, -32602)
    assert.equal((await other.request('turn/start', { threadId: 's1', input })).error.code, -32602)
    assert.equal(calls.length, 0, 'a missing attachment must not submit a text-only turn')
    phone.close()
    const reconnected = device('phone-1')
    try {
      assert.equal((await reconnected.request('fs/getMetadata', { path })).result.isFile, true)
      assert.equal((await reconnected.request('fs/readFile', { path })).result.dataBase64, image)
      const result = await reconnected.request('turn/start', { threadId: 's1', input })
      assert.equal(result.result.turn.status, 'inProgress')
      assert.deepEqual(calls.find(([method]) => method === 'prompt')[1].content, [
        { type: 'text', text: 'describe this' },
        { type: 'image', data: image, mediaType: 'image/png', name: 'phone-image' },
      ])
      assert.ok(!JSON.stringify(host.trace()).includes(image))
      finish()
    } finally {
      reconnected.close()
    }
  } finally {
    other.close()
    bridge.close()
  }
})

test('ask-user questions go to the phone during its turn and map back to DSH answers', async () => {
  const { bridge, session } = fakeControl()
  const asked = []
  const notify = async () => {}
  notify.ask = async (method, params) => { asked.push([method, params]); return { answers: { pick: { answers: ['Blue', 'my own'] }, why: { answers: ['because'] } } } }
  const request = {
    agent: { session }, wait: { callId: 'q1' },
    questions: [{ id: 'pick', question: 'Colour?', options: [{ label: 'Red' }, { label: 'Blue', description: 'cool' }] }, { id: 'why', question: 'Why?', header: 'Reason' }],
  }
  assert.equal(await bridge.onQuestion(request, async () => 'dsh'), 'dsh', 'no phone turn, DSH asks')
  await bridge.methods['turn/start'](hello('go'), { notify })
  const answer = await bridge.onQuestion(request, async () => 'dsh')
  assert.equal(asked[0][0], 'item/tool/requestUserInput')
  assert.equal(asked[0][1].questions[0].options[1].description, 'cool')
  assert.equal(asked[0][1].questions[1].options, null)
  assert.deepEqual(answer.answers, [{ id: 'pick', selected: ['Blue'], custom: 'my own' }, { id: 'why', selected: [], custom: 'because' }])
  notify.ask = async () => { throw new Error('gone') }
  assert.equal(await bridge.onQuestion(request, async () => 'dsh'), 'dsh', 'a dropped phone falls back to DSH')
})

test("DSH's own system reminders never show up as something the person typed", () => {
  const reminder = '<system-reminder>\nskills catalog\n</system-reminder>'
  assert.equal(visibleText([{ type: 'text', text: `hello\n${reminder}` }]), 'hello')
  const turns = projectTurns([
    { role: 'user', id: 'a', content: [{ type: 'text', text: reminder }] },
    { role: 'user', id: 'b', content: [{ type: 'text', text: `ask me\n${reminder}` }] },
    { role: 'assistant', id: 'c', content: [{ type: 'text', text: 'ok' }] },
  ])
  assert.equal(turns.length, 1)
  assert.equal(turns[0].items[0].content[0].text, 'ask me')
})

test('threads can be archived and restored from the phone through the DSH archive set', async () => {
  const archived = new Set()
  const registry = {
    get archivedSessionIds() { return [...archived] },
    archiveSession: async (id, options) => { assert.deepEqual(options, { stopActivity: true }); archived.add(id) },
    unarchiveSession: async id => { archived.delete(id) },
  }
  const bridgeWith = createDshRemoteControl({ controller: () => ({ list: async () => ({ items: [{ sessionId: 's1', updatedAt: 2_000_000, blank: false }] }), resolveAgent: async () => ({ agent: { session: { id: 's1', meta: {}, deriveMessages: () => [] }, options: {} } }) }), agents: () => ({}), workspaces: () => registry, userAgent: 'x' })
  assert.equal((await bridgeWith.methods['thread/list']({}, {})).data.length, 1)
  await bridgeWith.methods['thread/archive']({ threadId: 's1' })
  assert.equal((await bridgeWith.methods['thread/list']({}, {})).data.length, 0)
  assert.equal((await bridgeWith.methods['thread/list']({ archived: true }, {})).data.length, 1)
  await bridgeWith.methods['thread/unarchive']({ threadId: 's1' })
  assert.equal((await bridgeWith.methods['thread/list']({}, {})).data.length, 1)
})

test('a host id the relay keeps refusing with 409 is enrolled again and finally replaced', async () => {
  let renewals = 0, enrolls = 0
  class Refused { constructor() { this.handlers = {}; setTimeout(() => this.handlers.error?.(new Error('Unexpected server response: 409')), 1) } on(name, handler) { this.handlers[name] = handler } close() {} }
  const fetch = async () => { enrolls += 1; return { ok: true, json: async () => ({ environment_id: 'env', server_id: 'srv', remote_control_token: 'tok', expires_at: new Date(Date.now() + 3_600_000).toISOString() }) } }
  const relay = createRemoteControlRelay({
    resolveProxy: async () => undefined,
    credentials: async () => ({ access: 'a', accountId: 'b' }), fetch, WebSocket: Refused, installationId: 'i', hostName: 'h', userAgent: 'x/1',
    serve: () => ({ receive() {}, close() {} }), wait: () => new Promise(resolve => setTimeout(resolve, 2)),
    renewInstallation: async () => { renewals += 1; return `new-${renewals}` }, conflictRenewMs: 0,
  })
  void relay.start()
  await new Promise(resolve => setTimeout(resolve, 300))
  assert.equal(relay.status().lastError, 'conflict', 'a refused restart reads as waiting, not as a failure')
  await relay.stop()
  assert.ok(renewals >= 1, 'a new host id is taken')
  assert.ok(enrolls >= 3, 'enrollment is repeated first')
})

test('concurrent remote startup shares one registration and restart refreshes that registration', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-remote-registration-'))
  const stateFile = join(directory, 'remote-control.json')
  const changes = []
  class Socket {
    on(name, callback) { if (name === 'open') queueMicrotask(callback); if (name === 'close') this.onClose = callback }
    close() { this.onClose?.() }
  }
  const expires_at = new Date(Date.now() + 3600000).toISOString()
  const enrollment = { environment_id: 'stable-env', server_id: 'stable-server', remote_control_token: 'test-relay-token', expires_at }
  const options = {
    credentials: async () => ({ access: 'test-account-token', accountId: 'test-account' }),
    base: 'http://127.0.0.1/', stateFile, WebSocket: Socket, hostName: 'DSH', userAgent: 'test/1',
    fetch: async (url, init) => {
      const pathname = new URL(url).pathname
      if (pathname.endsWith('/pair')) return Response.json({ pairing_code: 'fixture-code', ...enrollment })
      if (pathname.endsWith('/clients')) {
        assert.match(pathname, /\/stable-env\/clients$/u)
        return Response.json({ items: [{ client_id: 'already-paired' }] })
      }
      changes.push([pathname, JSON.parse(init.body)])
      await wait()
      return Response.json(enrollment)
    },
  }
  let remote
  try {
    remote = createRemoteControl(options)
    const [, clients] = await Promise.all([remote.enable(), remote.clients(), remote.pair()])
    assert.equal(clients[0].clientId, 'already-paired')
    assert.equal(changes.length, 1)
    assert.match(changes[0][0], /\/enroll$/u)
    const stored = JSON.parse(await readFile(stateFile, 'utf8'))
    assert.deepEqual(Object.keys(stored.enrollment).sort(), ['accountKey', 'environmentId', 'serverId'])
    assert.equal(stored.enrollment.environmentId, 'stable-env')
    assert.equal(stored.enrollment.serverId, 'stable-server')
    assert.notEqual(stored.enrollment.accountKey, 'test-account')

    await remote.disable()
    remote = createRemoteControl(options)
    const [, reconnected] = await Promise.all([remote.enable(), remote.clients()])
    assert.equal(reconnected[0].clientId, 'already-paired')
    assert.equal(changes.length, 2)
    assert.match(changes[1][0], /\/refresh$/u)
    assert.deepEqual(changes[1][1], { installation_id: stored.installationId, server_id: stored.enrollment.serverId })
  } finally {
    await remote?.disable()
    await rm(directory, { recursive: true, force: true })
  }
})

test('the app title thread is answered in place and never becomes a DSH conversation', async () => {
  const { bridge, calls } = fakeControl()
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  await bridge.methods['turn/start'](hello('请向我提出一个问题'), { notify })
  const started = await bridge.methods['thread/start']({ ephemeral: true, threadSource: 'thread_title', cwd: '/Documents/Codex/x' }, { notify })
  assert.match(started.thread.id, /^ephemeral-/u)
  const creates = calls.filter(([name]) => name === 'create').length
  await bridge.methods['turn/start']({ threadId: started.thread.id, input: [{ type: 'text', text: 'You are a helpful assistant...\n\n请向我提出一个问题' }] }, { notify })
  await new Promise(resolve => setTimeout(resolve, 5))
  const done = notes.find(([method, params]) => method === 'turn/completed' && params.threadId === started.thread.id)
  assert.equal(done[1].turn.items[0].text, '请向我提出一个问题')
  assert.equal(calls.filter(([name]) => name === 'create').length, creates, 'no DSH session was created')
  assert.equal(calls.filter(([name, request]) => name === 'prompt' && request.sessionId === started.thread.id).length, 0)
})

test('a folder the phone invents is not used as the conversation folder', () => {
  assert.equal(localFolder('/Documents/Codex/2026-10-09/new-chat'), undefined)
  assert.equal(localFolder('relative/path'), undefined)
  assert.equal(localFolder(process.cwd()), process.cwd())
})

test("DSH's injected runtime context never shows up as a message from the person", () => {
  const turns = projectTurns([
    { role: 'user', id: 'a', source: { kind: 'user' }, content: [{ type: 'text', text: 'ask me' }] },
    { role: 'assistant', id: 'b', content: [{ type: 'text', text: 'ok' }] },
    { role: 'user', id: 'c', source: { kind: 'runtime-context' }, content: [{ type: 'text', text: 'Current runtime context. ...' }] },
    { role: 'assistant', id: 'd', content: [{ type: 'text', text: 'next' }] },
  ])
  assert.equal(turns.length, 1)
  assert.deepEqual(turns[0].items.map(item => item.type), ['userMessage', 'agentMessage', 'agentMessage'])
})

test('a question waits for a phone that dropped and asks it again when it reopens the thread', async () => {
  const { bridge, session } = fakeControl()
  const first = async () => {}
  let rejectFirst
  first.ask = () => new Promise((_resolve, reject) => { rejectFirst = reject })
  await bridge.methods['turn/start'](hello('go'), { notify: first })
  const request = { agent: { session }, questions: [{ id: 'q', question: 'Why?' }] }
  const answer = bridge.onQuestion(request, async () => 'dsh')
  await new Promise(resolve => setTimeout(resolve, 5))
  bridge.forget(first)
  rejectFirst(new Error('Client disconnected'))
  await new Promise(resolve => setTimeout(resolve, 5))
  const second = async () => {}
  second.ask = async () => ({ answers: { q: { answers: ['because'] } } })
  await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: second })
  assert.deepEqual((await answer).answers, [{ id: 'q', selected: [], custom: 'because' }])
})

test('text the model is still writing reaches the phone as it arrives, then the committed message finishes the same item', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  await bridge.methods['turn/start'](hello('go'), { notify })
  bridge.onStream(session, { type: 'start' })
  bridge.onStream(session, { type: 'chunk', chunk: { type: 'reasoning-delta', text: 'thinking' } })
  bridge.onStream(session, { type: 'chunk', chunk: { type: 'text-delta', text: 'Hel' } })
  bridge.onStream(session, { type: 'chunk', chunk: { type: 'text-delta', text: 'lo' } })
  const started = notes.filter(([method]) => method === 'item/started').at(-1)[1].item
  assert.equal(started.type, 'agentMessage')
  assert.deepEqual(notes.filter(([method]) => method === 'item/agentMessage/delta').map(([, params]) => [params.itemId, params.delta]), [[started.id, 'Hel'], [started.id, 'lo']])
  session.deriveMessages = () => [{ role: 'assistant', id: 'a1', content: [{ type: 'text', text: 'Hello' }] }]
  bridge.onSessionEvent(session, { type: 'assistant/message' })
  bridge.onStream(session, { type: 'end', outcome: { kind: 'committed', eventType: 'assistant/message' } })
  const done = notes.filter(([method]) => method === 'item/completed').map(([, params]) => params.item).filter(item => item.type === 'agentMessage')
  assert.deepEqual(done.map(item => [item.id, item.text]), [[started.id, 'Hello']])
  finish(); await wait()
})

test('the optimistic phone message keeps one id while running, reopening and completing, including a repeated prompt', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  const notify = async (method, params) => notes.push([method, structuredClone(params)])
  const clientId = 'phone-message-2'
  const old = [{ role: 'user', id: 'old-u', content: [{ type: 'text', text: 'again' }] }, { role: 'assistant', id: 'old-a', content: [{ type: 'text', text: 'old reply' }] }]
  session.deriveMessages = () => old
  const { turn } = await bridge.methods['turn/start']({ ...hello('again'), clientUserMessageId: clientId }, { notify })
  assert.deepEqual(turn.items, [], 'official app-server start acknowledgement does not repeat the optimistic message')
  const user = notes.find(([method, params]) => method === 'item/started' && params.item.type === 'userMessage')[1].item
  assert.notEqual(user.id, clientId)
  assert.equal(user.clientId, clientId)
  session.deriveMessages = () => [...old, { role: 'user', id: 'committed-u', content: [{ type: 'text', text: 'again' }] }]
  const live = await bridge.methods['thread/resume']({ threadId: 's1' }, { notify })
  assert.deepEqual(live.thread.turns.map(turn => turn.items.filter(item => item.type === 'userMessage').map(item => item.id)), [['old-u'], [user.id]])
  const pagedLive = await bridge.methods['thread/turns/list']({ threadId: 's1', limit: 1 }, {})
  assert.equal(pagedLive.data[0].id, turn.id)
  assert.deepEqual(pagedLive.data[0].items.filter(item => item.type === 'userMessage').map(item => item.id), [user.id])
  finish(); await wait()
  const completed = notes.find(([method]) => method === 'turn/completed')[1].turn
  assert.equal(completed.items[0].id, user.id)
  const reopened = await bridge.methods['thread/resume']({ threadId: 's1' }, { notify })
  assert.equal(reopened.thread.turns.at(-1).items[0].id, user.id)
  assert.equal(reopened.thread.turns.at(-1).items[0].clientId, clientId)
  const pagedDone = await bridge.methods['thread/items/list']({ threadId: 's1', turnId: turn.id }, {})
  assert.equal(pagedDone.data[0].item.id, user.id)
  assert.equal(pagedDone.data[0].item.clientId, clientId)
})

test('a streamed attempt that never commits is closed instead of hanging on the phone', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  await bridge.methods['turn/start'](hello('go'), { notify })
  bridge.onStream(session, { type: 'start' })
  bridge.onStream(session, { type: 'chunk', chunk: { type: 'text-delta', text: 'partial' } })
  bridge.onStream(session, { type: 'end', outcome: { kind: 'abandoned' } })
  const done = notes.filter(([method]) => method === 'item/completed').map(([, params]) => params.item).filter(item => item.type === 'agentMessage')
  assert.deepEqual(done.map(item => item.text), ['partial'])
  finish(); await wait()
})

test('a reply without any reasoning block is not lost on its way to the phone', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  await bridge.methods['turn/start'](hello('go'), { notify })
  session.deriveMessages = () => [{ role: 'assistant', id: 'a1', content: [{ type: 'text', text: 'Hi there' }] }]
  bridge.onSessionEvent(session, { type: 'assistant/message' })
  const texts = notes.filter(([method]) => method === 'item/completed').map(([, params]) => params.item).filter(item => item.type === 'agentMessage').map(item => item.text)
  assert.deepEqual(texts, ['Hi there'])
  finish(); await wait()
})

const PNG_URL = `data:image/png;base64,${Buffer.from('fake-png').toString('base64')}`

function fakeAttachments() {
  const saved = []
  return {
    saved,
    saveImage: async input => { saved.push(input); return { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: input.mediaType, bytes: input.data.length, width: 1, height: 1 } },
    readImage: async ref => ({ ref, data: new Uint8Array(Buffer.from('fake-png')) }),
  }
}

test("a photo from the phone goes to DSH with the text, in the form DSH's own prompt endpoint admits", async () => {
  const store = fakeAttachments()
  const calls = []
  const control = fakeControl()
  const bridge = createDshRemoteControl({ controller: () => ({
    resolveAgent: async () => ({ agent: { session: control.session, options: {}, whenIdle: () => new Promise(() => {}) } }),
    modelCatalog: async () => ({ groups: [] }), selectModel: async () => {},
    prompt: async request => { calls.push(request); return {} },
  }), attachments: () => store, userAgent: 'x/1' })
  const notes = []
  await bridge.methods['turn/start']({ threadId: 's1', input: [{ type: 'text', text: 'what is this?', text_elements: [] }, { type: 'image', url: PNG_URL }] }, { notify: async (method, params) => { notes.push([method, params]) } })
  assert.deepEqual(calls[0].content.map(block => block.type), ['text', 'image'])
  assert.deepEqual([calls[0].content[1].mediaType, calls[0].content[1].data], ['image/png', Buffer.from('fake-png').toString('base64')])
  const shown = notes.find(([method, params]) => method === 'item/completed' && params.item.type === 'userMessage')[1].item
  assert.deepEqual(shown.content.map(part => part.type), ['text', 'image'])
})

test('an image alone is a message; non-inline images and empty input are refused', async () => {
  const store = fakeAttachments()
  const control = fakeControl()
  const calls = []
  const bridge = createDshRemoteControl({ controller: () => ({
    resolveAgent: async () => ({ agent: { session: control.session, options: {}, whenIdle: () => new Promise(() => {}) } }),
    modelCatalog: async () => ({ groups: [] }), selectModel: async () => {},
    prompt: async request => { calls.push(request); return {} },
  }), attachments: () => store, userAgent: 'x/1' })
  const notify = async () => {}
  await bridge.methods['turn/start']({ threadId: 's1', input: [{ type: 'image', url: PNG_URL }] }, { notify })
  assert.deepEqual(calls[0].content.map(block => block.type), ['image'])
  await assert.rejects(() => bridge.methods['turn/start']({ threadId: 's2', input: [{ type: 'image', url: 'file:///x.png' }] }, { notify }), /inline/u)
  await assert.rejects(() => bridge.methods['turn/start']({ threadId: 's3', input: [] }, { notify }), /text or an image/u)
})

test('images in a conversation, the person\'s and the ones tools return, reach the phone as data URLs', () => {
  const id = `sha256:${'b'.repeat(64)}`
  const urls = new Map([[id, PNG_URL]])
  const turns = projectTurns([
    { role: 'user', id: 'u', content: [{ type: 'text', text: 'draw' }, { type: 'image', attachment: { attachmentId: id } }] },
    { role: 'assistant', id: 'a', content: [{ type: 'tool-call', id: 'c1', name: 'codex_image_generate', arguments: '{}' }] },
    { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'Generated an image.' }, { type: 'image', attachment: { attachmentId: id } }] },
  ], 1_000_000, urls)
  assert.deepEqual(turns[0].items[0].content.map(part => part.type), ['text', 'image'])
  assert.deepEqual([turns[0].items[1].type, turns[0].items[1].status, turns[0].items[1].result], ['imageGeneration', 'completed', PNG_URL.slice(PNG_URL.indexOf(',') + 1)])
})

test('the phone folder picker sees real local folders and nothing for made-up ones', async () => {
  const { bridge } = fakeControl()
  const root = await mkdtemp(join(tmpdir(), 'rc-folder-'))
  try {
    await mkdir(join(root, 'sub'))
    await writeFile(join(root, 'a.txt'), 'x')
    await writeFile(join(root, '.hidden'), 'x')
    const listed = await bridge.methods['fs/readDirectory']({ path: root }, {})
    assert.deepEqual(listed.entries.map(entry => [entry.fileName, entry.isDirectory]), [['sub', true], ['a.txt', false]])
    assert.equal((await bridge.methods['fs/getMetadata']({ path: root }, {})).isDirectory, true)
    assert.equal((await bridge.methods['fs/getMetadata']({ path: join(root, 'a.txt') }, {})).isFile, true)
    assert.deepEqual((await bridge.methods['fs/readDirectory']({ path: '/Documents/Codex/made-up' }, {})).entries, [])
    assert.equal((await bridge.methods['fs/getMetadata']({ path: '/Documents/Codex/made-up' }, {})).isDirectory, true)
  } finally { await rm(root, { recursive: true, force: true }) }
})

const enrollOk = () => ({ ok: true, json: async () => ({ environment_id: 'env', server_id: 'srv', remote_control_token: 'tok', expires_at: new Date(Date.now() + 3_600_000).toISOString() }) })

test('a connection that stops answering pings is dropped and reconnected', async () => {
  const sockets = []
  class Silent {
    constructor() { this.handlers = {}; this.pings = 0; this.terminated = false; sockets.push(this); queueMicrotask(() => this.handlers.open?.()) }
    on(name, handler) { this.handlers[name] = handler }
    ping() { this.pings += 1 }
    terminate() { this.terminated = true; this.handlers.close?.() }
    close() { this.handlers.close?.() }
  }
  const relay = createRemoteControlRelay({
    resolveProxy: async () => undefined,
    credentials: async () => ({ access: 'a', accountId: 'b' }), fetch: async () => enrollOk(), WebSocket: Silent, installationId: 'i', hostName: 'h', userAgent: 'x/1',
    serve: () => ({ receive() {}, close() {} }), wait: () => new Promise(resolve => setTimeout(resolve, 2)), pingMs: 5, pongTimeoutMs: 30,
  })
  void relay.start()
  await wait(120)
  await relay.stop()
  assert.ok(sockets[0].pings >= 2, 'it pings')
  assert.equal(sockets[0].terminated, true, 'a silent socket is terminated')
  assert.ok(sockets.length >= 2, 'and a new one is opened')
})

test('a socket that keeps answering pings stays connected', async () => {
  const sockets = []
  class Alive {
    constructor() { this.handlers = {}; sockets.push(this); queueMicrotask(() => this.handlers.open?.()) }
    on(name, handler) { this.handlers[name] = handler }
    ping() { queueMicrotask(() => this.handlers.pong?.()) }
    terminate() { this.handlers.close?.() }
    close() { this.handlers.close?.() }
  }
  const relay = createRemoteControlRelay({
    resolveProxy: async () => undefined,
    credentials: async () => ({ access: 'a', accountId: 'b' }), fetch: async () => enrollOk(), WebSocket: Alive, installationId: 'i', hostName: 'h', userAgent: 'x/1',
    serve: () => ({ receive() {}, close() {} }), wait: (_ms, signal) => new Promise(resolve => signal.addEventListener('abort', resolve, { once: true })), pingMs: 5, pongTimeoutMs: 30,
  })
  void relay.start()
  await wait(120)
  await relay.stop()
  assert.equal(sockets.length, 1)
})

test('a server Retry-After is a floor for the next attempt and a flapping connection keeps backing off', async () => {
  assert.equal(retryAfterMs('7'), 7000)
  assert.equal(retryAfterMs('Wed, 21 Oct 2026 07:28:10 GMT', Date.parse('Wed, 21 Oct 2026 07:28:00 GMT')), 10_000)
  assert.equal(retryAfterMs('soon'), undefined)
  const waits = []
  let tries = 0
  const fetch = async () => {
    tries += 1
    if (tries === 1) return { ok: false, status: 429, headers: { get: () => '90' }, json: async () => ({}) }
    return enrollOk()
  }
  class Flap { constructor() { this.handlers = {}; queueMicrotask(() => { this.handlers.open?.(); this.handlers.close?.() }) } on(name, handler) { this.handlers[name] = handler } close() {} }
  const relay = createRemoteControlRelay({
    resolveProxy: async () => undefined,
    credentials: async () => ({ access: 'a', accountId: 'b' }), fetch, WebSocket: Flap, installationId: 'i', hostName: 'h', userAgent: 'x/1',
    serve: () => ({ receive() {}, close() {} }), random: () => 1,
    wait: (ms, signal) => { waits.push(ms); return new Promise(resolve => { const timer = setTimeout(resolve, waits.length >= 5 ? 1_000_000 : 1); signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true }) }) },
  })
  void relay.start()
  await wait(50)
  await relay.stop()
  assert.ok(waits[0] >= 90_000, 'Retry-After is honoured')
  assert.deepEqual(waits.slice(1, 5), [2000, 4000, 8000, 16000], 'quick drops do not reset the backoff')
})

function bridgeWithWorkspaces() {
  const made = fakeControl()
  const workspaces = { archivedSessionIds: [], list: () => [{ id: 'w1', path: 'C:/work/app', title: 'App', sessionIds: ['s1'], createdAt: 1_000_000, updatedAt: 2_000_000 }, { id: 'w2', path: 'C:/work/empty', title: '', sessionIds: [], createdAt: 1_000_000, updatedAt: 1_500_000 }] }
  const forks = []
  const bridge = createDshRemoteControl({
    controller: () => ({
      resolveAgent: async id => ({ agent: { session: { ...made.session, id }, options: { provider: 'openai-codex', model: 'gpt-6' } } }),
      list: async () => ({ items: [{ sessionId: 's1', updatedAt: 2_000_000, blank: false, cwd: 'C:/work/app' }, { sessionId: 's2', updatedAt: 1_000_000, blank: false, cwd: 'C:/other' }, { sessionId: 's3', updatedAt: 500_000, blank: false, cwd: 'C:/other' }] }),
      modelCatalog: async () => ({ groups: [] }), selectModel: async () => {},
      create: async request => { forks.push(['create', request]); return { sessionId: 's1' } },
      fork: async request => { forks.push(['fork', request]); return { sessionId: 's1' } },
    }),
    workspaces: () => workspaces, usage: () => ({ read: async () => ({ rateLimits: [{ id: 'codex', name: 'Codex', windows: [{ usedPercent: 42.4, remainingPercent: 57.6, windowSeconds: 18_000, resetsAt: 1_900_000_000 }, { usedPercent: 10, remainingPercent: 90, windowSeconds: 604_800 }] }] }) }), userAgent: 'x/1',
  })
  return { bridge, forks }
}

test('DSH workspaces appear as the phone projects and new chats can start in one', async () => {
  const { bridge, forks } = bridgeWithWorkspaces()
  const projects = await bridge.methods['project/list']({}, {})
  assert.deepEqual(projects.data.map(project => [project.id, project.name, project.roots[0].path]), [['w1', 'App', 'C:/work/app'], ['w2', 'empty', 'C:/work/empty']])
  assert.equal(projects.data[1].recencyAt, null)
  assert.equal((await bridge.methods['project/read']({ projectId: 'w1' }, {})).project.name, 'App')
  await assert.rejects(() => bridge.methods['project/read']({ projectId: 'nope' }, {}), /not found/u)
  const listed = await bridge.methods['thread/list']({}, {})
  assert.equal(listed.data.find(entry => entry.id === 's1').projectId, 'w1')
  assert.deepEqual((await bridge.methods['thread/list']({ projectId: 'w1' }, {})).data.map(entry => entry.id), ['s1'])
  await bridge.methods['thread/start']({ projectId: 'w1' }, { notify: async () => {} })
  assert.deepEqual(forks.find(entry => entry[0] === 'create')[1], { workspaceId: 'w1' })
})

test('a new chat in the folder of a workspace is filed under it, but not one in a folder inside it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-rc-workspace-'))
  try {
    const inner = join(root, 'inner')
    await mkdir(inner)
    const created = []
    let refuse = false
    const made = fakeControl()
    const bridge = createDshRemoteControl({
      controller: () => ({
        resolveAgent: async id => ({ agent: { session: { ...made.session, id }, options: { provider: 'openai-codex', model: 'gpt-6' } } }),
        list: async () => ({ items: [] }), modelCatalog: async () => ({ groups: [] }), selectModel: async () => {},
        create: async request => { created.push(request); if (refuse && request.workspaceId) throw Object.assign(new Error('cannot attach session'), refuse === 'attached' ? { code: 'session/workspace-attach-failed', details: { sessionId: 's1', workspaceId: 'w1' } } : {}); return { sessionId: 's1' } },
      }),
      workspaces: () => ({ archivedSessionIds: [], list: () => [{ id: 'w1', path: `${root}/`, title: 'App', sessionIds: [], createdAt: 1, updatedAt: 1 }] }), userAgent: 'x/1',
    })
    const start = params => bridge.methods['thread/start'](params, { notify: async () => {} })
    await start({ cwd: root })
    await start({ cwd: root, projectId: 'unknown' })
    await start({ cwd: inner })
    refuse = true
    await start({ cwd: root })
    assert.deepEqual(created, [{ workspaceId: 'w1' }, { workspaceId: 'w1' }, { cwd: inner }, { workspaceId: 'w1' }, { cwd: root }])
    // DSH's own refusal names the session it already created: that one is kept, no second chat is made
    refuse = 'attached'
    created.length = 0
    await start({ cwd: root })
    assert.deepEqual(created, [{ workspaceId: 'w1' }])
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('DSH 0.4 workspaces resolve their directory from the default environment instead of workspace.path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-rc-workspace-env-'))
  try {
    const app = join(root, 'app')
    const empty = join(root, 'empty')
    await mkdir(app)
    await mkdir(empty)
    const created = []
    const made = fakeControl()
    // DSH 0.4 Workspace entities expose defaultEnvironmentId and no path/status().
    const registry = {
      archivedSessionIds: [],
      environments: { mainDirectory: id => ({ env1: app, env2: empty })[id] },
      list: () => [
        { id: 'w1', title: 'App', defaultEnvironmentId: 'env1', sessionIds: ['s1'], createdAt: 1_000, updatedAt: 2_000 },
        { id: 'w2', title: '', defaultEnvironmentId: 'env2', sessionIds: [], createdAt: 1_000, updatedAt: 1_500 },
        { id: 'w3', title: '', defaultEnvironmentId: 'missing', sessionIds: [], createdAt: 1_000, updatedAt: 1_200 },
      ],
    }
    const bridge = createDshRemoteControl({
      controller: () => ({
        resolveAgent: async id => ({ agent: { session: { ...made.session, id }, options: { provider: 'openai-codex', model: 'gpt-6' } } }),
        list: async () => ({ items: [{ sessionId: 's1', updatedAt: 2_000_000, blank: false, cwd: app }] }),
        modelCatalog: async () => ({ groups: [] }), selectModel: async () => {},
        create: async request => { created.push(request); return { sessionId: 's1' } },
      }),
      workspaces: () => registry, userAgent: 'x/1',
    })
    const projects = await bridge.methods['project/list']({}, {})
    assert.deepEqual(
      projects.data.map(project => [project.id, project.name, project.roots]),
      [['w1', 'App', [{ path: app }]], ['w2', 'empty', [{ path: empty }]], ['w3', 'Workspace', []]],
    )
    assert.equal((await bridge.methods['project/read']({ projectId: 'w1' }, {})).project.roots[0].path, app)
    assert.equal((await bridge.methods['environment/info']({}, {})).cwd, app)
    assert.equal((await bridge.methods['hooks/list']({}, {})).data[0].cwd, app)
    assert.equal((await bridge.methods['fs/watch']({}, {})).path, app)
    assert.equal((await bridge.methods['thread/list']({}, {})).data.find(entry => entry.id === 's1').projectId, 'w1')
    await bridge.methods['thread/start']({ cwd: app }, { notify: async () => {} })
    assert.deepEqual(created, [{ workspaceId: 'w1' }], 'a phone chat started in the workspace folder is filed under that workspace')
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('thread/list filters by folder and excluded ids and pages with a cursor', async () => {
  const { bridge } = bridgeWithWorkspaces()
  assert.deepEqual((await bridge.methods['thread/list']({ cwd: 'C:/other' }, {})).data.map(entry => entry.id), ['s2', 's3'])
  assert.deepEqual((await bridge.methods['thread/list']({ excludedThreadIds: ['s1'] }, {})).data.map(entry => entry.id), ['s2', 's3'])
  const first = await bridge.methods['thread/list']({ limit: 2 }, {})
  assert.equal(first.data.length, 2)
  const second = await bridge.methods['thread/list']({ limit: 2, cursor: first.nextCursor }, {})
  assert.deepEqual([second.data.length, second.nextCursor], [1, null])
})

test('the phone reads Codex usage as rate-limit windows', async () => {
  const { bridge } = bridgeWithWorkspaces()
  const limits = await bridge.methods['account/rateLimits/read']({}, {})
  assert.deepEqual([limits.rateLimits.primary.usedPercent, limits.rateLimits.primary.windowDurationMins, limits.rateLimits.primary.resetsAt], [42, 300, 1_900_000_000])
  assert.equal(limits.rateLimits.secondary.windowDurationMins, 10_080)
  assert.equal(Object.keys(limits.rateLimitsByLimitId)[0], 'codex')
  const none = createDshRemoteControl({ controller: () => ({}), userAgent: 'x/1' })
  assert.equal((await none.methods['account/rateLimits/read']({}, {})).rateLimits.primary, null)
})

test('a thread can be forked from the phone and its turns listed in pages', async () => {
  const { bridge, forks } = bridgeWithWorkspaces()
  const forked = await bridge.methods['thread/fork']({ threadId: 's1' }, { notify: async () => {} })
  assert.equal(forked.thread.id, 's1')
  assert.deepEqual(forks.find(entry => entry[0] === 'fork')[1], { sessionId: 's1' })
  const turns = await bridge.methods['thread/turns/list']({ threadId: 's1', limit: 1 }, {})
  assert.equal(turns.data.length, 1)
})

test('a new thread title and the token usage reach a phone that has the thread open', async () => {
  const made = fakeControl()
  const bridge = createDshRemoteControl({
    controller: () => ({ resolveAgent: async () => ({ agent: { session: made.session, options: {}, whenIdle: () => Promise.resolve() } }), modelCatalog: async () => ({ groups: [] }), selectModel: async () => {}, prompt: async () => ({}) }),
    projections: () => ({ snapshot: () => ({ values: { tokenUsage: { uncachedInputTokens: 100, outputTokens: 20, cacheReadTokens: 50, cacheWriteTokens: 0 }, contextPressure: { pressureTokens: 1234, contextWindow: 272000 } } }) }), userAgent: 'x/1',
  })
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  await bridge.methods['thread/resume']({ threadId: 's1' }, { notify })
  bridge.onSessionEvent(made.session, { type: 'session/title', data: { title: 'Fix the build' } })
  assert.deepEqual(notes.find(([method]) => method === 'thread/name/updated')[1], { threadId: 's1', threadName: 'Fix the build' })
  await bridge.methods['turn/start'](hello('go'), { notify })
  await wait(20)
  const usage = notes.find(([method]) => method === 'thread/tokenUsage/updated')[1].tokenUsage
  assert.deepEqual([usage.total.totalTokens, usage.total.cachedInputTokens, usage.last.totalTokens, usage.modelContextWindow], [170, 50, 1234, 272000])
})

test("shell commands and file edits show up with the phone's own command and diff views", () => {
  const call = (id, name, args) => ({ type: 'tool-call', id, name, arguments: JSON.stringify(args) })
  const turns = projectTurns([
    { role: 'user', id: 'u', content: [{ type: 'text', text: 'fix it' }] },
    { role: 'assistant', id: 'a', content: [call('c1', 'bash', { command: 'git status', description: 'Show status' }), call('c2', 'edit', { file_path: 'src/a.js', old_string: 'one', new_string: 'two\nthree' }), call('c3', 'write', { file_path: 'b.txt', content: 'hi' }), call('c4', 'web_search', { query: 'x' })] },
    { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'clean' }] },
    { role: 'tool', toolCallId: 'c2', isError: true, content: [{ type: 'text', text: 'no match' }] },
    { role: 'tool', toolCallId: 'c3', content: [{ type: 'text', text: 'ok' }] },
  ], 1_000_000, undefined, 'C:/w')
  const [command, edit, write, other] = turns[0].items.slice(1)
  assert.deepEqual([command.type, command.command, command.cwd, command.aggregatedOutput, command.exitCode, command.status], ['commandExecution', 'git status', 'C:/w', 'clean', 0, 'completed'])
  assert.deepEqual([edit.type, edit.status, edit.changes[0].path, edit.changes[0].kind.type], ['fileChange', 'failed', 'src/a.js', 'update'])
  assert.equal(edit.changes[0].diff, '@@\n-one\n+two\n+three')
  assert.deepEqual([write.type, write.changes[0].kind.type, write.changes[0].diff, write.status], ['fileChange', 'add', '+hi', 'completed'])
  assert.deepEqual([other.type, other.tool, other.status], ['dynamicToolCall', 'web_search', 'inProgress'])
})

test('a file edit approval uses the phone file-change request', async () => {
  const { bridge, session } = fakeControl()
  session.deriveMessages = () => [{ role: 'assistant', id: 'a', content: [{ type: 'tool-call', id: 'e1', name: 'edit', arguments: '{"file_path":"a.js","old_string":"x","new_string":"y"}' }] }]
  const asked = []
  const notify = async () => {}
  notify.ask = async (method, params) => { asked.push([method, params]); return { decision: 'acceptForSession' } }
  await bridge.methods['turn/start'](hello('go'), { notify })
  const result = await bridge.onApproval({ agent: { session }, toolName: 'edit', callId: 'e1' }, async () => 'rejected')
  assert.equal(result, 'allowed-once')
  assert.equal(asked[0][0], 'item/fileChange/requestApproval')
  assert.equal(asked[0][1].itemId, 'e1')
})

test('the DSH task list becomes the phone plan', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  await bridge.methods['turn/start'](hello('go'), { notify: async (method, params) => { notes.push([method, params]) } })
  session.deriveMessages = () => [{ role: 'assistant', id: 'a', content: [{ type: 'tool-call', id: 't1', name: 'todo_write', arguments: JSON.stringify({ todos: [{ content: 'Read code', status: 'completed' }, { content: 'Fix bug', status: 'in_progress' }, { content: 'Test', status: 'pending' }] }) }] }]
  bridge.onSessionEvent(session, { type: 'assistant/message' })
  assert.deepEqual(notes.find(([method]) => method === 'turn/plan/updated')[1].plan, [{ step: 'Read code', status: 'completed' }, { step: 'Fix bug', status: 'inProgress' }, { step: 'Test', status: 'pending' }])
  finish(); await wait()
})

test('the phone sees when a thread is running and when it waits for an answer', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  const notify = async (method, params) => { notes.push([method, params]) }
  notify.ask = async () => { notes.push(['asked']); return { decision: 'accept' } }
  await bridge.methods['turn/start'](hello('go'), { notify })
  await bridge.onApproval({ agent: { session }, toolName: 'bash', callId: 'c1' }, async () => 'rejected')
  finish(); await wait()
  const statuses = notes.filter(([method]) => method === 'thread/status/changed').map(([, params]) => JSON.stringify(params.status))
  assert.deepEqual(statuses, ['{"type":"active","activeFlags":[]}', '{"type":"active","activeFlags":["waitingOnApproval"]}', '{"type":"active","activeFlags":[]}', '{"type":"idle"}'])
})

test('the paired phones are listed and one can be removed', async () => {
  const requests = []
  const fetch = async (url, init = {}) => {
    const href = String(url)
    requests.push([init.method ?? 'GET', href, init.headers])
    if (href.endsWith('/server/enroll')) return enrollOk()
    if (init.method === 'DELETE') return { ok: true, json: async () => ({}) }
    return { ok: true, json: async () => ({ items: [{ client_id: 'c1', display_name: 'iPhone', platform: 'ios', os_version: '19', app_version: '2', last_seen_at: '2026-10-10T10:00:00Z' }, { nope: true }] }) }
  }
  const relay = createRemoteControlRelay({
    resolveProxy: async () => undefined,
    credentials: async () => ({ access: 'a', accountId: 'b' }), fetch, WebSocket: class {}, installationId: 'i', hostName: 'h', userAgent: 'x/1',
    serve: () => ({ receive() {}, close() {} }),
  })
  const clients = await relay.listClients()
  assert.deepEqual(clients, [{ clientId: 'c1', name: 'iPhone', platform: 'ios', osVersion: '19', appVersion: '2', lastSeenAt: Date.parse('2026-10-10T10:00:00Z') }])
  const list = requests.find(([method, href]) => method === 'GET' && href.includes('/environments/'))
  assert.match(list[1], /\/environments\/env\/clients$/u)
  assert.equal(list[2].authorization, 'Bearer a')
  assert.equal(list[2]['chatgpt-account-id'], 'b')
  await relay.revokeClient('c1')
  assert.ok(requests.some(([method, href]) => method === 'DELETE' && href.endsWith('/environments/env/clients/c1')))
  await assert.rejects(() => relay.revokeClient(''), /client id/u)
})

test('DSH skills are offered to the phone and a picked skill is sent as a /name gesture', async () => {
  const made = fakeControl()
  const calls = []
  const bridge = createDshRemoteControl({
    controller: () => ({ resolveAgent: async () => ({ agent: { session: made.session, options: {}, whenIdle: () => new Promise(() => {}) } }), modelCatalog: async () => ({ groups: [] }), selectModel: async () => {}, prompt: async request => { calls.push(request); return {} } }),
    skills: () => ({ list: async ({ cwd }) => [{ name: 'review-pr', description: 'Review a PR', invocation: { userInvocable: true }, path: '/s/review-pr' }, { name: 'internal', description: 'x', invocation: { userInvocable: false } }].map(skill => ({ ...skill, cwd })) }), userAgent: 'x/1',
  })
  const listed = await bridge.methods['skills/list']({ cwds: ['C:/w'] }, {})
  assert.deepEqual(listed.data[0].skills.map(skill => skill.name), ['review-pr'])
  assert.equal(listed.data[0].cwd, 'C:/w')
  await bridge.methods['turn/start']({ threadId: 's1', input: [{ type: 'skill', name: 'review-pr', path: '/s/review-pr' }, { type: 'text', text: 'check #4', text_elements: [] }, { type: 'skill', name: '../evil' }] }, { notify: async () => {} })
  assert.equal(calls[0].content[0].text, '/review-pr check #4')
})

test('the phone is told which models read images', async () => {
  const bridge = createDshRemoteControl({
    controller: () => ({ modelCatalog: async () => ({ default: { provider: 'openai-codex', model: 'gpt-6' }, groups: [{ id: 'openai-codex', name: 'Codex', models: [{ id: 'gpt-6', name: 'GPT-6' }, { id: 'text-only', name: 'T' }] }] }) }),
    llm: () => ({ resolveModelInfo: async (_provider, model) => model === 'gpt-6' ? { inputModalities: ['text', 'image', 'audio'] } : { inputModalities: ['text'] } }), userAgent: 'x/1',
  })
  const models = (await bridge.methods['model/list']({}, {})).data
  assert.deepEqual(models.map(model => model.inputModalities), [['text', 'image'], ['text']])
})

test('the phone shows the ChatGPT plan from the usage read', async () => {
  const bridge = createDshRemoteControl({ controller: () => ({}), usage: () => ({ read: async () => ({ planType: 'pro', rateLimits: [] }) }), userAgent: 'x/1' })
  assert.equal((await bridge.methods['account/read']({}, {})).account.planType, 'pro')
  assert.equal((await bridge.methods['account/rateLimits/read']({}, {})).rateLimits.planType, 'pro')
  const none = createDshRemoteControl({ controller: () => ({}), userAgent: 'x/1' })
  assert.equal((await none.methods['account/read']({}, {})).account.planType, 'unknown')
})

test('a conversation shows the model its log recorded, and a pick not yet recorded until DSH records one', async () => {
  const { bridge, session } = fakeControl()
  const key = (provider, model) => modelKey({ provider, model })
  // a freshly loaded agent reports DSH's newest default; the conversation's own choice is in its log
  session.eventsSnapshot = [{ type: 'model/selection', data: { provider: 'deepseek', model: 'chat', reasoningEffort: 'high' } }]
  const resumed = await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: async () => {} })
  assert.equal(resumed.model, key('deepseek', 'chat'))
  assert.equal(resumed.reasoningEffort, 'high')
  // the phone picks another model: DSH applies it at the next turn, but the phone must see it at once
  await bridge.methods['thread/settings/update']({ threadId: 's1', model: key('openai-codex', 'gpt-6') }, {})
  assert.equal((await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: async () => {} })).model, key('openai-codex', 'gpt-6'))
  // once the log says something else (a change made on the desktop), the log wins
  session.eventsSnapshot = [...session.eventsSnapshot, { type: 'model/selection', data: { provider: 'deepseek', model: 'chat' } }]
  assert.equal((await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: async () => {} })).model, key('deepseek', 'chat'))
})

test('a conversation whose working directory was changed shows the new directory (DSH 0.2.1-alpha.3 and later)', async () => {
  const { bridge, session } = fakeControl()
  session.meta = { ...session.meta, cwd: '/project' }
  const cwdOf = async () => (await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: async () => {} })).cwd
  assert.equal(await cwdOf(), '/project')
  session.eventsSnapshot = [{ type: 'working-directory/change', data: { cwd: '/project/sub' } }, { type: 'model/selection', data: { provider: 'deepseek', model: 'chat' } }]
  assert.equal(await cwdOf(), '/project/sub', 'the last change wins over the original project')
  session.eventsSnapshot = [...session.eventsSnapshot, { type: 'working-directory/change', data: { cwd: '/elsewhere' } }]
  assert.equal(await cwdOf(), '/elsewhere')
})

test('reopening a thread while DSH is mid-turn returns the running turn with the reply written so far', async () => {
  const { bridge, session, finish } = fakeControl()
  const notes = []
  const { turn } = await bridge.methods['turn/start'](hello('go'), { notify: async (method, params) => { notes.push([method, params]) } })
  session.deriveMessages = () => [{ role: 'user', id: 'new-u', content: [{ type: 'text', text: 'go' }] }, { role: 'assistant', id: 'a1', content: [{ type: 'tool-call', id: 'c1', name: 'bash', arguments: '{"command":"ls"}' }] }]
  bridge.onStream(session, { type: 'start' })
  bridge.onStream(session, { type: 'chunk', chunk: { type: 'text-delta', text: 'Half a sen' } })
  const { thread } = await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: async () => {} })
  assert.equal(thread.status.type, 'active')
  const live = thread.turns.at(-1)
  assert.equal(live.id, turn.id, 'the same turn id the live notifications use')
  assert.equal(live.status, 'inProgress')
  assert.deepEqual(live.items.map(item => item.type), ['userMessage', 'commandExecution', 'agentMessage'])
  assert.equal(live.items.at(-1).text, 'Half a sen')
  assert.equal(thread.turns.length, 1, 'the running turn is not shown twice')
  const paged = await bridge.methods['thread/resume']({
    threadId: 's1', excludeTurns: true, initialTurnsPage: { itemsView: 'full' },
  }, {})
  assert.deepEqual(paged.thread.turns, [])
  assert.equal(paged.initialTurnsPage.data.length, 1)
  assert.deepEqual(paged.initialTurnsPage.data[0], live)
  finish(); await wait()
})

test('a phone that comes back on a new stream carries on with the threads its old stream had open', async () => {
  const { bridge, finish } = fakeControl()
  const oldNotes = []
  const oldStream = Object.assign(async (method, params) => { oldNotes.push(method) }, { clientId: 'phone' })
  await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: oldStream })
  bridge.forget(oldStream)
  const newNotes = []
  const newStream = Object.assign(async (method, params) => { newNotes.push(method) }, { clientId: 'phone' })
  bridge.adopt(newStream)
  const other = Object.assign(async () => { throw new Error('another phone must not be adopted') }, { clientId: 'someone-else' })
  bridge.adopt(other)
  await bridge.methods['turn/start'](hello('go'), { notify: newStream })
  finish(); await wait()
  assert.ok(newNotes.includes('turn/completed'))
  assert.equal(oldNotes.includes('turn/completed'), false)
})

test('a conversation whose model DSH no longer offers shows the default model', async () => {
  const { bridge, session } = fakeControl()
  session.eventsSnapshot = [{ type: 'model/selection', data: { provider: 'openai-codex', model: 'gpt-5.5' } }]
  const resumed = await bridge.methods['thread/resume']({ threadId: 's1' }, { notify: async () => {} })
  assert.equal(resumed.model, modelKey({ provider: 'openai-codex', model: 'gpt-6' }))
})

test('a running session reads model and directory from bounded ranges and folds only new events on resume', async () => {
  const { bridge, session } = fakeControl()
  const events = [
    { type: 'model/selection', data: { provider: 'deepseek', model: 'chat' } },
    { type: 'working-directory/change', data: { cwd: '/log-directory' } },
    ...Array.from({ length: 1000 }, () => ({ type: 'session/title' })),
  ]
  Object.defineProperty(session, 'seq', { get: () => events.length })
  const ranges = []
  session.snapshotEvents = (from, to) => {
    assert.ok(to > from && to - from <= 256)
    ranges.push([from, to])
    return events.slice(from, to)
  }
  const resume = () => bridge.methods['thread/resume']({ threadId: 's1' }, { notify: async () => {} })
  const resumed = await resume()
  assert.equal(resumed.model, modelKey({ provider: 'deepseek', model: 'chat' }))
  assert.equal(resumed.cwd, '/log-directory')
  assert.ok(ranges.length > 1)
  ranges.length = 0
  await resume()
  assert.deepEqual(ranges, [])
  const tail = events.length
  events.push({ type: 'working-directory/change', data: { cwd: '/new-directory' } })
  events.push({ type: 'model/selection', data: { provider: 'openai-codex', model: 'gpt-6' } })
  const updated = await resume()
  assert.equal(updated.cwd, '/new-directory')
  assert.equal(updated.model, modelKey({ provider: 'openai-codex', model: 'gpt-6' }))
  assert.deepEqual(ranges, [[tail, events.length]])
})

test('the phone sees the speed tiers a Codex model offers and its choice becomes the speed setting', async () => {
  let mode = 'standard'
  const writes = []
  const speed = {
    tiers: (provider, model) => provider === 'openai-codex' && model === 'gpt-6' ? [{ id: 'priority', name: 'Fast', description: 'Faster' }] : [],
    current: actual => { assert.equal(actual, session); return mode },
    set: async (next, actual) => { assert.equal(actual, session); writes.push(next); mode = next },
  }
  const { bridge, finish, session } = fakeControl({ speed })
  const models = (await bridge.methods['model/list']({}, {})).data
  assert.deepEqual(models[0].serviceTiers, [{ id: 'priority', name: 'Fast', description: 'Faster' }])
  assert.deepEqual(models[0].additionalSpeedTiers, ['priority'])
  assert.deepEqual(models[1].serviceTiers, [], 'a DeepSeek model has no speed tiers')
  const notify = async () => {}
  const resume = params => bridge.methods['thread/resume']({ threadId: session.id, ...params }, { notify })
  await bridge.methods['turn/start']({ ...hello('go'), serviceTier: 'priority' }, { notify })
  assert.deepEqual(writes, ['fast'])
  assert.equal((await resume()).serviceTier, 'priority')
  finish()
  await new Promise(resolve => setImmediate(resolve))
  await bridge.methods['thread/settings/update']({ threadId: session.id, serviceTier: 'ultrafast' })
  assert.equal((await resume({ excludeTurns: true })).serviceTier, 'ultrafast')
  assert.equal((await bridge.methods['thread/start']({ ephemeral: true }, { notify })).serviceTier, null)
  await bridge.methods['turn/start']({ ...hello('again'), serviceTier: null }, { notify })
  assert.deepEqual(writes, ['fast', 'ultrafast', 'standard'])
  finish()
})

test('temporary speed does not fall back to changing sticky preferences when temporary support is absent', async () => {
  for (const speed of [undefined, { set: () => assert.fail('turn-only tiers must never write settings') }]) {
    const { bridge, finish } = fakeControl({ speed })
    await bridge.methods['turn/start']({ ...hello('go'), serviceTierForTurn: 'priority' }, { notify: async () => {} })
    finish()
    await new Promise(resolve => setImmediate(resolve))
  }
})

// Minimal valid 1x1 PNG header + IHDR + IEND for staged attachment verification.
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
)

test('Codex Desktop remote-control AppServerConnection handshake, process/spawn probes, staged uploads and catalog RPCs work without exporting tokens (Issue #299)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rc-desktop-'))
  try {
    const archived = []
    const prompts = []
    const made = fakeControl()
    made.session.meta = { createdAt: 1_700_000_000_000, cwd: root }
    let releaseTurn
    const bridge = createDshRemoteControl({
      controller: () => ({
        resolveAgent: async id => ({
          agent: {
            session: { ...made.session, id },
            options: { provider: 'openai-codex', model: 'gpt-6' },
            whenIdle: () => new Promise(resolve => { releaseTurn = resolve }),
          },
        }),
        list: async () => ({ items: [{ sessionId: 's1', updatedAt: 1_700_000_100_000, blank: false, cwd: root, running: false }] }),
        modelCatalog: async () => ({
          default: { provider: 'openai-codex', model: 'gpt-6' },
          groups: [{ id: 'openai-codex', name: 'Codex', models: [{ id: 'gpt-6', name: 'GPT-6' }] }],
        }),
        selectModel: async () => {},
        prompt: async req => { prompts.push(req); return { accepted: true } },
        create: async () => ({ sessionId: 's1' }),
        cancel: () => {},
      }),
      workspaces: () => ({
        archivedSessionIds: archived,
        list: () => [{ id: 'w1', path: root, title: 'Repo', sessionIds: ['s1'], createdAt: 1_700_000_000_000, updatedAt: 1_700_000_100_000 }],
        archiveSession: async id => { archived.push(id) },
        unarchiveSession: async () => {},
      }),
      usage: () => ({ read: async () => ({ planType: 'plus', rateLimits: [] }) }),
      userAgent: 'dsh/test',
    })
    const host = createRemoteControlHost({ methods: bridge.methods })
    const sent = []
    const connection = host.serve({
      id: 'desktop-stream',
      clientId: 'desktop-client-1',
      send: async msg => { sent.push(msg) },
      close() {},
    })
    const rpc = async (id, method, params) => {
      connection.receive({ id, method, params })
      for (let i = 0; i < 40; i += 1) {
        const hit = sent.find(entry => entry.id === id)
        if (hit) return hit
        await wait(5)
      }
      assert.fail(`timed out waiting for ${method} (${id})`)
    }

    // 1. Exact Codex Desktop post-initialize handshake (Issue #299)
    const initRes = await rpc('__codex_initialize__', 'initialize', {
      clientInfo: { name: 'codex_vscode', title: 'Codex Desktop', version: '26.1212.42035' },
      capabilities: { experimentalApi: true },
    })
    assert.ok(initRes.result.codexHome)
    connection.receive({ method: 'initialized' })

    const authNoTok = await rpc('desktop-auth:1', 'getAuthStatus', { includeToken: false, refreshToken: false })
    assert.deepEqual(authNoTok.result, { authMethod: 'chatgpt', authToken: null, requiresOpenaiAuth: false })
    const authWithTok = await rpc('desktop-auth:2', 'getAuthStatus', { includeToken: true, refreshToken: true })
    assert.deepEqual(authWithTok.result, { authMethod: 'chatgpt', authToken: null, requiresOpenaiAuth: false }, 'host OAuth tokens must never be exported')
    assert.deepEqual((await rpc('ping:1', 'ping', {})).result, {})

    // 2. Codex Desktop workspaceRoot.read() via process/spawn (Unix & Windows probes)
    const unixSpawnIdx = sent.length
    const unixSpawn = await rpc('process/spawn:unix', 'process/spawn', {
      processHandle: 'process:unix-home',
      command: ['/bin/sh', '-c', 'printf "%s" "$HOME"'],
      cwd: '/',
      streamStdoutStderr: true,
      streamStdin: true,
    })
    assert.deepEqual(unixSpawn.result, {})
    await wait(25)
    const unixFrames = sent.slice(unixSpawnIdx)
    const respOrder = unixFrames.findIndex(frame => frame.id === 'process/spawn:unix')
    const deltaOrder = unixFrames.findIndex(frame => frame.method === 'process/outputDelta' && frame.params?.processHandle === 'process:unix-home')
    const exitOrder = unixFrames.findIndex(frame => frame.method === 'process/exited' && frame.params?.processHandle === 'process:unix-home')
    assert.ok(respOrder >= 0 && respOrder < deltaOrder && deltaOrder < exitOrder, 'process/spawn reply precedes outputDelta and exited')
    assert.ok(Buffer.from(unixFrames[deltaOrder].params.deltaBase64, 'base64').toString('utf8').length > 0)
    assert.deepEqual(unixFrames[exitOrder].params, {
      processHandle: 'process:unix-home',
      exitCode: 0,
      stdout: '',
      stdoutCapReached: false,
      stderr: '',
      stderrCapReached: false,
    })

    const winSpawn = await rpc('process/spawn:win', 'process/spawn', {
      processHandle: 'process:win-home',
      command: [
        'powershell.exe',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); @{ homeDirectory = $env:USERPROFILE; localAppData = $env:LOCALAPPDATA } | ConvertTo-Json -Compress',
      ],
      cwd: 'C:\\',
      streamStdoutStderr: true,
      streamStdin: true,
    })
    assert.deepEqual(winSpawn.result, {})
    await wait(25)
    const winDelta = sent.find(frame => frame.method === 'process/outputDelta' && frame.params?.processHandle === 'process:win-home')
    const parsedWinHome = JSON.parse(Buffer.from(winDelta.params.deltaBase64, 'base64').toString('utf8').trim())
    assert.equal(typeof parsedWinHome.homeDirectory, 'string')

    // Arbitrary shell commands via process/spawn remain strictly refused
    const refused = await rpc('process/spawn:evil', 'process/spawn', {
      processHandle: 'process:evil',
      command: ['/bin/sh', '-c', 'whoami'],
      cwd: root,
      streamStdoutStderr: true,
    })
    assert.equal(refused.error.code, -32600)

    // 3. Unix Desktop >= 64 KiB staged image upload via process/spawn + process/writeStdin + cat read + fs/remove
    const stagedPath = '/tmp/codex/attachments/desktop-shot.png'
    await rpc('process/spawn:upload', 'process/spawn', {
      processHandle: 'process:upload-1',
      command: ['/bin/sh', '-c', 'exec cat > "$1"', 'sh', stagedPath],
      cwd: '/',
      streamStdoutStderr: true,
      streamStdin: true,
    })
    await rpc('process/writeStdin:1', 'process/writeStdin', {
      processHandle: 'process:upload-1',
      deltaBase64: VALID_PNG_BYTES.toString('base64'),
      closeStdin: true,
    })
    await wait(25)
    const uploadExit = sent.find(frame => frame.method === 'process/exited' && frame.params?.processHandle === 'process:upload-1')
    assert.equal(uploadExit.params.exitCode, 0)

    await rpc('process/spawn:cat', 'process/spawn', {
      processHandle: 'process:cat-1',
      command: ['cat', stagedPath],
      cwd: '/',
      streamStdoutStderr: true,
    })
    await wait(25)
    const catDelta = sent.find(frame => frame.method === 'process/outputDelta' && frame.params?.processHandle === 'process:cat-1')
    assert.deepEqual(Buffer.from(catDelta.params.deltaBase64, 'base64'), VALID_PNG_BYTES)
    const refusedCat = await rpc('process/spawn:cat-etc', 'process/spawn', {
      processHandle: 'process:cat-etc',
      command: ['cat', '/etc/passwd'],
      cwd: '/',
    })
    assert.equal(refusedCat.error.code, -32600)

    // 4. Desktop catalog, watch, config, queue update, goal, metadata & delete RPCs
    assert.deepEqual((await rpc('mcp:1', 'mcpServerStatus/list', {})).result, { data: [], nextCursor: null })
    assert.deepEqual((await rpc('mcp:2', 'mcpServer/event/stream/stop', { subscriptionId: '00000000-0000-0000-0000-000000000000' })).result, {})
    assert.deepEqual((await rpc('app:1', 'app/list', {})).result, { data: [], nextCursor: null })
    assert.deepEqual((await rpc('app:2', 'app/installed', {})).result, { apps: [] })
    assert.deepEqual((await rpc('app:3', 'app/read', { appIds: ['gh', 'gh'] })).result, { apps: [], missingAppIds: ['gh'] })
    assert.deepEqual((await rpc('plug:1', 'plugin/list', {})).result, { marketplaces: [], marketplaceLoadErrors: [], featuredPluginIds: [] })
    assert.equal((await rpc('hooks:1', 'hooks/list', { cwds: [root] })).result.data[0].cwd, root)
    assert.equal((await rpc('env:1', 'environment/info', {})).result.cwd, root)
    assert.equal((await rpc('prov:1', 'modelProvider/list', {})).result.defaultProviderId, 'dsh')
    assert.equal((await rpc('cfg:1', 'config/value/write', { keyPath: 'model_reasoning_effort', value: 'high', mergeStrategy: 'replace' })).result.status, 'ok')
    assert.equal((await rpc('watch:1', 'fs/watch', { watchId: 'w-1', path: root })).result.path, root)
    assert.deepEqual((await rpc('watch:2', 'fs/unwatch', { watchId: 'w-1' })).result, {})
    assert.equal((await rpc('meta:1', 'thread/metadata/update', { threadId: 's1', gitInfo: { branch: 'main' } })).result.thread.id, 's1')

    // Start a turn using the Unix-staged localImage, then queue and update a follow-up submission
    const turnStarted = await rpc('turn:1', 'turn/start', {
      threadId: 's1',
      input: [{ type: 'text', text: 'check screenshot', text_elements: [] }, { type: 'localImage', path: stagedPath }],
    })
    assert.ok(turnStarted.result.turn.id)
    assert.equal(prompts[0].content[1].mediaType, 'image/png')

    const queued = (await rpc('q:add', 'thread/queue/add', {
      threadId: 's1',
      clientUserMessageId: 'c-msg-1',
      input: [{ type: 'text', text: 'draft 1', text_elements: [] }],
    })).result.queuedSubmission
    const updatedQueue = (await rpc('q:upd', 'thread/queue/update', {
      threadId: 's1',
      queuedSubmissionId: queued.id,
      input: [{ type: 'text', text: 'draft 2 edited', text_elements: [] }],
    })).result.queuedSubmission
    assert.equal(updatedQueue.id, queued.id)
    assert.equal(updatedQueue.input[0].text, 'draft 2 edited')
    await rpc('q:del', 'thread/queue/delete', { threadId: 's1', queuedSubmissionId: queued.id })

    assert.deepEqual((await rpc('rm:1', 'fs/remove', { path: stagedPath })).result, {})
    assert.equal((await rpc('read:gone', 'fs/readFile', { path: stagedPath })).error.code, -32602)

    const goalSet = (await rpc('goal:1', 'thread/goal/set', { threadId: 's1', objective: 'Ship v3.4.0' })).result.goal
    assert.equal(goalSet.objective, 'Ship v3.4.0')
    assert.equal((await rpc('goal:2', 'thread/goal/get', { threadId: 's1' })).result.goal.objective, 'Ship v3.4.0')
    assert.equal((await rpc('goal:3', 'thread/goal/clear', { threadId: 's1' })).result.cleared, true)

    releaseTurn?.()
    await wait(25)
    assert.deepEqual((await rpc('del:1', 'thread/delete', { threadId: 's1' })).result, {})
    assert.deepEqual(archived, ['s1'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
