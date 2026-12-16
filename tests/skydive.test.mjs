import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createPreferenceController } from '../src/preference-controller.js'
import { createSkydiveCli, locateSkydiveCli } from '../src/skydive-cli.js'
import { watchSkydive } from '../src/skydive-tool.js'

const idle = { state: 'idle', composer: false, screen_access: true }
const text = { id: 'ZK123456', state: 'result', source: 'overlay_ocr', text: '383' }
const task = { action: 'run', task: 'Add 246 and 137 in Calculator' }
const frame = { ...task, action: 'frame', target: 'com.apple.calculator' }
const exec = { callId: 'one', agent: { session: { requestContext: () => ({ provider: 'deepseek' }) } }, signal: new AbortController().signal }

// A fake executable boundary exercises the real approval, argv, receipt and attachment paths.
function harness({ platform = 'darwin', home, run, approve, saveImage } = {}) {
  const config = {}
  const calls = [], prompts = [], tools = new Set()
  let listener
  const settings = {
    get: () => config,
    watch(fn) { listener = fn; return () => { listener = undefined } },
  }
  const ctx = {
    tools: { register(tool) { tools.add(tool); return () => tools.delete(tool) } },
    attachments: { imageLimits: { mediaTypes: ['image/png'], maxImageBytes: 1024, maxMessageImageBytes: 512 }, saveImage },
    get: name => name === 'approval' ? { request(req) { prompts.push(req); return approve ? approve(req) : 'allowed-once' } } : undefined,
  }
  const cli = createSkydiveCli({
    home, locate: () => '/test/skydive',
    async execute(file, args, options) {
      calls.push({ file, args, options })
      const value = run ? await run(args, options) : args[0] === 'status' ? idle : text
      return { stdout: JSON.stringify(value) }
    },
  })
  const dispose = watchSkydive(ctx, settings, { platform, cli })
  const set = patch => { Object.assign(config, patch); listener?.(config) }
  assert.equal(tools.size, 0)
  set({ skydive: 'on' })
  return { ctx, calls, prompts, tools, set, dispose, tool: [...tools][0] }
}

test('the Homebrew resolver follows only the supported keg; the process boundary preserves argv and exit 2', { skip: process.platform === 'win32' }, async t => {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'skydive-keg-')))
  t.after(() => rm(home, { recursive: true, force: true }))
  const opt = join(home, 'opt', 'skydive-cli')
  const keg = join(home, 'Cellar', 'skydive-cli', '0.1.1')
  const bin = join(keg, 'bin', 'skydive')
  await mkdir(join(home, 'opt'))
  await mkdir(join(keg, 'bin'), { recursive: true })
  const locate = () => locateSkydiveCli([home])
  assert.equal(await locate(), undefined)
  await symlink(keg, opt)
  await writeFile(bin, [
    '#!/bin/sh',
    'if [ "$1" = status ]; then',
    `  echo '${JSON.stringify(idle)}'`,
    "elif [ \"$#\" = 2 ] && [ \"$1\" = run ] && [ \"$2\" = 'literal $HOME; echo' ]; then",
    `  echo '{"id":"ZK123456","state":"timeout"}'`,
    '  exit 2',
    'else exit 1; fi',
  ].join('\n'), { mode: 0o700 })
  assert.equal(await locate(), bin)
  const cli = createSkydiveCli({ home, locate })
  assert.deepEqual(await cli.status(exec.signal), idle)
  const result = await cli.submit({ ...task, task: 'literal $HOME; echo' }, null, exec.signal)
  assert.equal(result.state, 'timeout')
  await chmod(bin, 0o777)
  assert.equal(await locate(), undefined)
  await rm(opt)
  await symlink(home, opt)
  await mkdir(join(home, 'bin'))
  await writeFile(join(home, 'bin', 'skydive'), 'not a keg', { mode: 0o700 })
  assert.equal(await locate(), undefined)
})

test('only Mac hosts advertise the tool; disabling and unloading invalidate retained calls', async () => {
  assert.equal(harness({ platform: 'win32' }).tools.size, 0)
  const h = harness()
  assert.equal(h.tool.name, 'chatgpt_skydive')
  h.set({ otherModels: 'off' })
  assert.equal(h.tools.size, 1)
  await assert.rejects(h.tool.execute({ action: 'status' }, exec), /not enabled/)
  await assert.rejects(h.tool.execute(task, { ...exec, agent: undefined }), /not enabled/)
  h.set({ skydive: 'off' })
  assert.equal(h.tools.size, 0)
  h.set({ skydive: 'on', otherModels: 'on' })
  await assert.rejects(h.tool.execute(task, exec), { name: 'AbortError' })
  h.dispose()
  h.set({ skydive: 'on' })
  assert.equal(h.tools.size, 0)
  assert.equal(h.calls.length, 0)
})

test('status returns only readiness, and missing installations and invalid responses fail closed', async () => {
  const h = harness({ run: () => ({ ...idle, extra: 'private' }) })
  assert.deepEqual(await h.tool.execute({ action: 'status' }, exec), idle)
  assert.equal(h.prompts.length, 0)
  assert.deepEqual(h.calls[0].args, ['status'])
  await assert.rejects(createSkydiveCli({ locate: () => undefined }).status(exec.signal), /Homebrew/)
  for (const status of [null, { ...idle, screen_access: 'false' }, { ...idle, state: 'working' }, { ...idle, screen_access: false }]) {
    const blocked = harness({ run: () => status })
    await assert.rejects(blocked.tool.execute(task, exec), /status|idle/)
    assert.deepEqual(blocked.calls.map(c => c.args), [['status']])
  }
})

test('reject invalid requests before asking or invoking a process', async () => {
  const h = harness()
  for (const args of [{ action: 'send' }, { ...task, action: 'status' }, { ...task, task: ' ' },
    { ...task, task: 'x\u200dy' }, { ...frame, target: 'com.example.\u212A' },
    { ...task, task: 'one\ntwo' }, { ...task, task: 'x\u202ey' }, { ...task, task: 'a'.repeat(801) },
    { ...task, target: frame.target }, { ...frame, target: 'screen' }, { ...frame, target: '../private.png' }, { action: 'frame', task: 'test' }]) {
    await assert.rejects(h.tool.execute(args, exec))
  }
  assert.equal(h.calls.length, 0)
  assert.equal(h.prompts.length, 0)
})

test('only allowed-once can dispatch; the task and target are visible to the approving session', async () => {
  for (const decision of ['denied', 'cancelled', 'unavailable', undefined]) {
    const h = harness({ approve: () => decision })
    await assert.rejects(h.tool.execute(frame, exec), /did not approve/)
    assert.equal(h.prompts[0].agent, exec.agent)
    assert.equal(h.prompts[0].callId, exec.callId)
    assert.ok(h.prompts[0].displayReason.en.includes(frame.task))
    assert.ok(!h.prompts[0].reason.includes(frame.task))
    assert.ok(h.prompts[0].reason.includes(frame.target))
    assert.match(h.prompts[0].reason, /entire Mac desktop/)
    assert.equal(h.calls.length, 0)
  }
  const missing = harness()
  missing.ctx.get = () => undefined
  await assert.rejects(missing.tool.execute(task, exec), /approval is unavailable/)
  assert.equal(missing.calls.length, 0)
})

test('approval does not survive cancellation or a model-policy change, and a second session cannot queue a task', async () => {
  const gate = Promise.withResolvers()
  const h = harness({ approve: () => gate.promise })
  const pending = h.tool.execute(task, exec)
  await assert.rejects(h.tool.execute(task, { ...exec, agent: { session: {} } }), /pending/)
  h.set({ otherModels: 'off' })
  gate.resolve('allowed-once')
  await assert.rejects(pending, /not enabled/)
  assert.equal(h.calls.length, 0)
  const controller = new AbortController()
  const cancelled = harness({ approve() { controller.abort(); return 'allowed-once' } })
  await assert.rejects(cancelled.tool.execute(task, { ...exec, signal: controller.signal }), { name: 'AbortError' })
  assert.equal(cancelled.calls.length, 0)
})

test('run uses one argument per value, no shell or inherited credentials, and only returns the OCR receipt', async () => {
  const h = harness()
  h.set({ otherModels: 'off' })
  const agent = { session: { requestContext: () => ({ provider: 'openai-codex' }) } }
  const literal = 'show "$HOME"; $(echo demo) 👋'
  const result = await h.tool.execute({ ...task, task: literal }, { ...exec, agent })
  assert.deepEqual(result, text)
  assert.deepEqual(h.calls.map(c => c.args), [['status'], ['run', literal]])
  const { options, file } = h.calls[1]
  assert.equal(file, '/test/skydive')
  assert.equal(options.shell, false)
  assert.deepEqual(Object.keys(options.env).sort(), ['HOME', 'PATH'])
  assert.ok(options.maxBuffer && options.timeout && options.signal)
})

test('a timeout or malformed receipt never retries, echoes stderr or reports success', async () => {
  const failures = [{ code: 2, stdout: JSON.stringify({ id: text.id, state: 'timeout', detail: 'secret' }) },
    { code: 1, stdout: 'secret' }, { code: 2, stdout: JSON.stringify(text) }, { code: 'ABORT_ERR' }]
  for (const failure of failures) {
    const h = harness({ run: args => {
      if (args[0] === 'status') return idle
      throw Object.assign(new Error('secret CLI argument'), { ...failure, stderr: 'secret' })
    } })
    const pending = h.tool.execute(task, exec)
    if (failure === failures[0]) {
      const result = await pending
      assert.equal(result.state, 'timeout')
      assert.match(result.warning, /Do not resubmit/)
      assert.doesNotMatch(JSON.stringify(result), /secret/)
    } else await assert.rejects(pending, error => /Do not resubmit/.test(error.message) && !/secret/.test(error.message))
    assert.equal(h.calls.length, 2)
  }
})

test('disabling the bridge aborts an in-flight wait without attempting another task', async () => {
  const started = Promise.withResolvers()
  const h = harness({ run(args, { signal }) {
    if (args[0] === 'status') return idle
    started.resolve()
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  } })
  const pending = h.tool.execute(task, exec)
  await started.promise
  h.set({ skydive: 'off' })
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(h.calls.length, 2)
})

test('frame only imports the approved app’s own bounded PNG as a DSH attachment', async t => {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'dsh-skydive-')))
  t.after(() => rm(home, { recursive: true, force: true }))
  const dir = join(home, 'Library', 'Application Support', 'SkydiveAXCLI')
  await mkdir(dir, { recursive: true })
  const path = join(dir, `${text.id}.png`)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  await writeFile(path, png)
  const receipt = { id: text.id, target: frame.target, state: 'frame_ready', path, source: 'macos_snapshot' }
  const image = { attachmentId: 'sha256:' + 'a'.repeat(64), mediaType: 'image/png', bytes: png.length, width: 1, height: 1 }
  const saved = []
  const h = harness({ home, run: args => args[0] === 'status' ? idle : receipt, saveImage(input) { saved.push(input); return image } })
  const result = await h.tool.execute(frame, exec)
  assert.deepEqual(h.calls[1].args, ['frame', frame.target, frame.task])
  assert.deepEqual(saved[0].data, png)
  assert.deepEqual(result.image, image)
  assert.equal(Object.hasOwn(result, 'path'), false)
  assert.deepEqual(h.tool.output.render(frame, result)[1], { type: 'image', attachment: image })
  for (const patch of [{ target: 'com.apple.finder' }, { path: join(home, 'private.png') }, { source: 'cached_snapshot' }, { id: '../private' }]) {
    const original = { ...receipt }
    Object.assign(receipt, patch)
    await assert.rejects(h.tool.execute(frame, exec), /Do not resubmit/)
    Object.assign(receipt, original)
  }
  await writeFile(path, Buffer.alloc(513))
  await assert.rejects(h.tool.execute(frame, exec), /Could not attach/)
  if (process.platform !== 'win32') {
    const other = join(home, 'other.png')
    await writeFile(other, png)
    await rm(path)
    await symlink(other, path)
    await assert.rejects(h.tool.execute(frame, exec), /Could not attach/)
  }
  assert.equal(saved.length, 1)
})

test('the settings controller uses host availability, preserves on/off saves and hides the feature on older hosts', async () => {
  const state = { writable: true }
  const controller = createPreferenceController({ async call(_channel, _method, patch) {
    return { ok: true, value: Object.assign(state, patch) }
  } })
  await controller.load()
  assert.equal(controller.getSnapshot().skydiveAvailable, false)
  state.skydiveAvailable = true
  await controller.load()
  for (const skydive of ['on', 'off']) {
    await controller.set({ skydive })
    assert.equal(controller.getSnapshot().skydiveAvailable, true)
    assert.equal(controller.getSnapshot().skydive, skydive)
    assert.equal(state.skydive, skydive)
  }
  controller.dispose()
})
