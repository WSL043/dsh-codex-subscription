import assert from 'node:assert/strict'
import { spawn as nodeSpawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createPreferenceController } from '../src/preference-controller.js'
import { createSkydiveCli, createSkydiveHelperBuilder } from '../src/skydive-cli.js'
import { watchSkydive } from '../src/skydive-tool.js'

const idle = { state: 'idle', composer: false, screen_access: true }
const textReceipt = { id: 'ZK123456', state: 'result', source: 'overlay_ocr', text: '383' }
const runTask = { action: 'run', task: 'Add 246 and 137 in Calculator' }
const frameTask = { ...runTask, action: 'frame', target: 'com.apple.calculator' }
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const execCtx = {
  callId: 'call-1',
  agent: { session: { requestContext: () => ({ provider: 'deepseek' }) } },
  signal: new AbortController().signal,
}

async function makeTempDir(t, prefix = 'dsh-skydive-') {
  const dir = await realpath(await mkdtemp(join(tmpdir(), prefix)))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function harness({ platform = 'darwin', home, cacheRoot, run, approve, saveImage } = {}) {
  const config = {}
  const calls = []
  const prompts = []
  const tools = new Set()
  let listener
  const settings = {
    get: () => config,
    watch(fn) {
      listener = fn
      return () => { listener = undefined }
    },
  }
  const ctx = {
    tools: {
      register(tool) {
        tools.add(tool)
        return () => tools.delete(tool)
      },
    },
    attachments: {
      imageLimits: { mediaTypes: ['image/png'], maxImageBytes: 1024, maxMessageImageBytes: 512 },
      saveImage,
    },
    get: key => (key === 'approval'
      ? {
          request(req) {
            prompts.push(req)
            return approve ? approve(req) : 'allowed-once'
          },
        }
      : undefined),
  }
  const cli = createSkydiveCli({
    home,
    platform,
    resolveHelper: async () => ({
      binaryPath: '/native/macos-skydive-helper',
      cacheDir: cacheRoot ?? home ?? tmpdir(),
    }),
    async run(file, args, options) {
      calls.push({ file, args, options })
      if (run) return await run(args, options)
      if (args[0] === 'status') return { code: 0, stdout: JSON.stringify(idle) }
      if (args[0] === 'stop') return { code: 0, stdout: JSON.stringify({ stopped: true, state: 'idle' }) }
      return { code: 0, stdout: JSON.stringify(textReceipt) }
    },
  })
  const dispose = watchSkydive(ctx, settings, { platform, cli })
  const set = patch => {
    Object.assign(config, patch)
    listener?.(config)
  }
  assert.equal(tools.size, 0)
  set({ skydive: 'on' })
  return { ctx, calls, prompts, tools, set, dispose, tool: [...tools][0] }
}

test('helper builder compiles once per content digest, deduplicates concurrent builds, sweeps stale binaries, and enforces permissions', async t => {
  const root = await makeTempDir(t, 'skydive-builder-')
  const sourcePath = join(root, 'helper.swift')
  const cacheRoot = join(root, 'cache')
  await writeFile(sourcePath, '// first version\n')
  await mkdir(cacheRoot, { recursive: true, mode: 0o700 })
  const stalePath = join(cacheRoot, 'macos-skydive-helper-000000000000000000000000')
  await writeFile(stalePath, 'stale')

  const compiles = []
  const builder = createSkydiveHelperBuilder({
    sourcePath,
    cacheRoot,
    home: root,
    async compile(command, args, options) {
      compiles.push({ command, args, options })
      const outIdx = args.indexOf('-o')
      assert.ok(outIdx !== -1)
      await new Promise(resolve => setTimeout(resolve, 20))
      await writeFile(args[outIdx + 1], '#!/bin/sh\nexit 0\n', { mode: 0o700 })
    },
  })

  const [first, second] = await Promise.all([builder(), builder()])
  assert.equal(first.binaryPath, second.binaryPath)
  assert.equal(compiles.length, 1)
  assert.equal(compiles[0].command, '/usr/bin/xcrun')
  assert.equal(compiles[0].options.shell, false)
  assert.deepEqual(Object.keys(compiles[0].options.env).sort(), ['HOME', 'PATH', 'TMPDIR'])

  const third = await builder()
  assert.equal(third.binaryPath, first.binaryPath)
  assert.equal(compiles.length, 1)

  const cachedFiles = await readdir(cacheRoot)
  assert.equal(cachedFiles.includes('macos-skydive-helper-000000000000000000000000'), false)

  if (process.platform !== 'win32') {
    await chmod(first.binaryPath, 0o777)
    const rebuilt = await builder()
    assert.equal(rebuilt.binaryPath, first.binaryPath)
    assert.equal(compiles.length, 2)
  }

  const failingBuilder = createSkydiveHelperBuilder({
    sourcePath,
    cacheRoot: join(root, 'failing-cache'),
    home: root,
    async compile() {
      throw new Error('sensitive compiler path /private/secret')
    },
  })
  await assert.rejects(
    failingBuilder(),
    error => /xcode-select --install/.test(error.message) && !/secret/.test(error.message),
  )
})

test('real child-process boundary preserves literal argv, cleans ephemeral scratch directories, and propagates stdin-EOF cancellation to stop Skydive', async t => {
  const root = await makeTempDir(t, 'skydive-proc-')
  const cacheDir = join(root, 'cache')
  await mkdir(cacheDir, { recursive: true, mode: 0o700 })
  const stopLogPath = join(root, 'stops.log')
  const fakeHelperScript = join(root, 'fake-helper.mjs')

  await writeFile(fakeHelperScript, [
    "import { appendFileSync, writeFileSync } from 'node:fs'",
    'const args = process.argv.slice(2)',
    'const cmd = args[0]',
    "if (cmd === 'status') {",
    "  process.stdout.write(JSON.stringify({ state: 'idle', composer: true, screen_access: true }) + '\\n')",
    '  process.exit(0)',
    '}',
    "if (cmd === 'stop') {",
    `  appendFileSync(${JSON.stringify(stopLogPath)}, 'explicit-stop\\n')`,
    "  process.stdout.write(JSON.stringify({ stopped: true, state: 'idle' }) + '\\n')",
    '  process.exit(0)',
    '}',
    "if (cmd === 'run' && args[1] === 'literal $HOME; $(echo unsafe)') {",
    "  process.stdout.write(JSON.stringify({ id: 'ZK123456', state: 'timeout', stopped: true }) + '\\n')",
    '  process.exit(2)',
    '}',
    "if (cmd === 'run' && args[1] === 'hang-until-cancelled') {",
    '  process.stdin.resume()',
    "  process.stdin.on('end', () => {",
    `    appendFileSync(${JSON.stringify(stopLogPath)}, 'stdin-eof-stop\\n')`,
    "    process.stdout.write(JSON.stringify({ id: 'ZK654321', cancelled: true, stopped: true, state: 'idle' }) + '\\n')",
    '    process.exit(2)',
    '  })',
    '  setInterval(() => {}, 1000)',
    '}',
    "if (cmd === 'frame') {",
    '  const [target, outPath] = [args[1], args[2]]',
    `  writeFileSync(outPath, Buffer.from(${JSON.stringify(ONE_PIXEL_PNG.toString('base64'))}, 'base64'))`,
    "  process.stdout.write(JSON.stringify({ id: 'ZK222222', state: 'frame_ready', source: 'macos_snapshot', target, path: outPath }) + '\\n')",
    '  process.exit(0)',
    '}',
  ].join('\n'))

  const cli = createSkydiveCli({
    home: root,
    resolveHelper: async () => ({ binaryPath: fakeHelperScript, cacheDir }),
    spawn: (file, args, options) => nodeSpawn(process.execPath, [file, ...args], options),
  })

  assert.deepEqual(await cli.status(execCtx.signal), { state: 'idle', composer: true, screen_access: true })

  const literalOutcome = await cli.submit({ action: 'run', task: 'literal $HOME; $(echo unsafe)' }, null, execCtx.signal)
  assert.equal(literalOutcome.state, 'timeout')
  assert.equal(literalOutcome.stopped, true)
  assert.match(literalOutcome.warning, /asked to stop/)

  const savedImages = []
  const frameOutcome = await cli.submit(
    frameTask,
    {
      imageLimits: { mediaTypes: ['image/png'], maxImageBytes: 2048, maxMessageImageBytes: 2048 },
      saveImage(img) {
        savedImages.push(img)
        return { attachmentId: 'sha256:' + 'b'.repeat(64), mediaType: 'image/png', bytes: img.data.length }
      },
    },
    execCtx.signal,
  )
  assert.equal(savedImages.length, 1)
  assert.deepEqual(savedImages[0].data, ONE_PIXEL_PNG)
  assert.equal(frameOutcome.target, 'com.apple.calculator')
  // Zero temporary task-* capture residue left in cacheDir!
  assert.deepEqual((await readdir(cacheDir)).filter(name => name.startsWith('task-')), [])

  const abortController = new AbortController()
  const hanging = cli.submit({ action: 'run', task: 'hang-until-cancelled' }, null, abortController.signal)
  setTimeout(() => abortController.abort(), 120)
  await assert.rejects(hanging, { name: 'AbortError' })
  const { readFile } = await import('node:fs/promises')
  const stopEvents = await readFile(stopLogPath, 'utf8')
  assert.match(stopEvents, /stdin-eof-stop/)
  assert.deepEqual((await readdir(cacheDir)).filter(name => name.startsWith('task-')), [])
})

test('native macOS Swift helper compiles cleanly and passes Security + Vision OCR self-test', { skip: process.platform !== 'darwin' }, async t => {
  const root = await makeTempDir(t, 'skydive-swiftc-')
  const realSource = fileURLToPath(new URL('../native/macos-skydive-helper.swift', import.meta.url))
  const builder = createSkydiveHelperBuilder({
    sourcePath: realSource,
    cacheRoot: join(root, 'native-cache'),
    home: root,
  })
  const { binaryPath } = await builder()
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const run = promisify(execFile)
  const versionOut = JSON.parse((await run(binaryPath, ['--version'])).stdout)
  assert.equal(versionOut.protocol, 1)
  const selfTestOut = JSON.parse((await run(binaryPath, ['--self-test'])).stdout)
  assert.equal(selfTestOut.self_test, 'ok')
  assert.equal(selfTestOut.requirement, true)
  assert.equal(selfTestOut.ocr, '383')
})

test('only Mac hosts advertise the tool; disabling and unloading invalidate retained calls', async t => {
  const home = await makeTempDir(t)
  assert.equal(harness({ platform: 'win32', home }).tools.size, 0)
  const h = harness({ home })
  assert.equal(h.tool.name, 'chatgpt_skydive')
  h.set({ otherModels: 'off' })
  assert.equal(h.tools.size, 1)
  await assert.rejects(h.tool.execute({ action: 'status' }, execCtx), /not enabled/)
  await assert.rejects(h.tool.execute(runTask, { ...execCtx, agent: undefined }), /not enabled/)
  h.set({ skydive: 'off' })
  assert.equal(h.tools.size, 0)
  h.set({ skydive: 'on', otherModels: 'on' })
  await assert.rejects(h.tool.execute(runTask, execCtx), { name: 'AbortError' })
  h.dispose()
  h.set({ skydive: 'on' })
  assert.equal(h.tools.size, 0)
  assert.equal(h.calls.length, 0)
})

test('status and stop run without approval prompts; stop aborts an in-flight task immediately', async t => {
  const home = await makeTempDir(t)
  const started = Promise.withResolvers()
  const h = harness({
    home,
    run(args, { signal }) {
      if (args[0] === 'status') return { code: 0, stdout: JSON.stringify({ ...idle, extra: 'private' }) }
      if (args[0] === 'stop') return { code: 0, stdout: JSON.stringify({ stopped: true, state: 'idle' }) }
      started.resolve()
      return new Promise(resolve => {
        signal.addEventListener('abort', () => {
          resolve({ code: 2, stdout: JSON.stringify({ id: 'ZK999999', cancelled: true, stopped: true, state: 'idle' }), aborted: true })
        }, { once: true })
      })
    },
  })
  assert.deepEqual(await h.tool.execute({ action: 'status' }, execCtx), idle)
  assert.equal(h.prompts.length, 0)

  const inFlight = h.tool.execute(runTask, execCtx)
  await started.promise
  const stopResult = await h.tool.execute({ action: 'stop' }, execCtx)
  assert.deepEqual(stopResult, { stopped: true, state: 'idle' })
  await assert.rejects(inFlight, { name: 'AbortError' })
  assert.equal(h.prompts.length, 1)

  for (const badStatus of [null, { ...idle, screen_access: 'false' }, { ...idle, state: 'working' }, { ...idle, screen_access: false }]) {
    const blocked = harness({ home, run: () => ({ code: 0, stdout: JSON.stringify(badStatus) }) })
    await assert.rejects(blocked.tool.execute(runTask, execCtx), /status|idle/)
    assert.deepEqual(blocked.calls.map(c => c.args), [['status']])
  }
})

test('reject invalid requests before asking for approval or invoking the native helper', async t => {
  const home = await makeTempDir(t)
  const h = harness({ home })
  for (const args of [
    { action: 'send' },
    { ...runTask, action: 'status' },
    { ...runTask, action: 'stop' },
    { ...runTask, task: ' ' },
    { ...runTask, task: 'x\u200dy' },
    { ...frameTask, target: 'com.example.\u212A' },
    { ...runTask, task: 'one\ntwo' },
    { ...runTask, task: 'x\u202ey' },
    { ...runTask, task: 'a'.repeat(801) },
    { ...runTask, target: frameTask.target },
    { ...frameTask, target: 'screen' },
    { ...frameTask, target: '../private.png' },
    { action: 'frame', task: 'test' },
  ]) {
    await assert.rejects(h.tool.execute(args, execCtx))
  }
  assert.equal(h.calls.length, 0)
  assert.equal(h.prompts.length, 0)
})

test('only allowed-once can dispatch; the task and target are visible to the approving session', async t => {
  const home = await makeTempDir(t)
  for (const decision of ['denied', 'cancelled', 'unavailable', undefined]) {
    const h = harness({ home, approve: () => decision })
    await assert.rejects(h.tool.execute(frameTask, execCtx), /did not approve/)
    assert.equal(h.prompts[0].agent, execCtx.agent)
    assert.equal(h.prompts[0].callId, execCtx.callId)
    assert.ok(h.prompts[0].displayReason.en.includes(frameTask.task))
    assert.ok(!h.prompts[0].reason.includes(frameTask.task))
    assert.ok(h.prompts[0].reason.includes(frameTask.target))
    assert.match(h.prompts[0].reason, /entire Mac desktop/)
    assert.equal(h.calls.length, 0)
  }
  const missing = harness({ home })
  missing.ctx.get = () => undefined
  await assert.rejects(missing.tool.execute(runTask, execCtx), /approval is unavailable/)
  assert.equal(missing.calls.length, 0)
})

test('approval does not survive cancellation or a model-policy change, and a second session cannot queue a task', async t => {
  const home = await makeTempDir(t)
  const gate = Promise.withResolvers()
  const h = harness({ home, approve: () => gate.promise })
  const pending = h.tool.execute(runTask, execCtx)
  await assert.rejects(h.tool.execute(runTask, { ...execCtx, agent: { session: {} } }), /pending/)
  h.set({ otherModels: 'off' })
  gate.resolve('allowed-once')
  await assert.rejects(pending, /not enabled/)
  assert.equal(h.calls.length, 0)

  const controller = new AbortController()
  const cancelled = harness({
    home,
    approve() {
      controller.abort()
      return 'allowed-once'
    },
  })
  await assert.rejects(cancelled.tool.execute(runTask, { ...execCtx, signal: controller.signal }), { name: 'AbortError' })
  assert.equal(cancelled.calls.length, 0)
})

test('run passes clean minimal environment without inherited credentials and redacts malformed receipts', async t => {
  const home = await makeTempDir(t)
  const h = harness({ home })
  h.set({ otherModels: 'off' })
  const agent = { session: { requestContext: () => ({ provider: 'openai-codex' }) } }
  const literal = 'show "$HOME"; $(echo demo) 👋'
  const result = await h.tool.execute({ ...runTask, task: literal }, { ...execCtx, agent })
  assert.deepEqual(result, textReceipt)
  assert.deepEqual(h.calls.map(c => c.args), [['status'], ['run', literal]])
  const { options, file } = h.calls[1]
  assert.equal(file, '/native/macos-skydive-helper')
  assert.deepEqual(
    Object.keys(options.env).sort(),
    ['HOME', 'PATH', 'SKYDIVE_HELPER_LOCK', 'SKYDIVE_HELPER_SCRATCH', 'SKYDIVE_WATCH_STDIN'],
  )

  const failures = [
    { code: 2, stdout: JSON.stringify({ id: textReceipt.id, state: 'timeout', stopped: true, detail: 'secret' }) },
    { code: 1, stdout: 'secret' },
    { code: 2, stdout: JSON.stringify(textReceipt) },
  ]
  for (const failure of failures) {
    const fh = harness({
      home,
      run: args => (args[0] === 'status' ? { code: 0, stdout: JSON.stringify(idle) } : failure),
    })
    const pending = fh.tool.execute(runTask, execCtx)
    if (failure === failures[0]) {
      const outcome = await pending
      assert.equal(outcome.state, 'timeout')
      assert.equal(outcome.stopped, true)
      assert.match(outcome.warning, /Do not resubmit/)
      assert.doesNotMatch(JSON.stringify(outcome), /secret/)
    } else {
      await assert.rejects(pending, error => /Do not resubmit/.test(error.message) && !/secret/.test(error.message))
    }
    assert.equal(fh.calls.length, 2)
  }
})

test('frame only imports the approved app’s own bounded PNG from the ephemeral scratch directory and wipes scratch afterwards', async t => {
  const home = await makeTempDir(t)
  const image = {
    attachmentId: 'sha256:' + 'a'.repeat(64),
    mediaType: 'image/png',
    bytes: ONE_PIXEL_PNG.length,
    width: 1,
    height: 1,
  }
  const saved = []
  let mode = 'valid'

  const h = harness({
    home,
    async run(args) {
      if (args[0] === 'status') return { code: 0, stdout: JSON.stringify(idle) }
      const [, target, outPath] = args
      if (mode === 'valid') {
        await writeFile(outPath, ONE_PIXEL_PNG)
        return {
          code: 0,
          stdout: JSON.stringify({ id: textReceipt.id, target, state: 'frame_ready', path: outPath, source: 'macos_snapshot' }),
        }
      }
      if (mode === 'wrong-target') {
        await writeFile(outPath, ONE_PIXEL_PNG)
        return {
          code: 0,
          stdout: JSON.stringify({ id: textReceipt.id, target: 'com.apple.finder', state: 'frame_ready', path: outPath, source: 'macos_snapshot' }),
        }
      }
      if (mode === 'wrong-path') {
        const external = join(home, 'private.png')
        await writeFile(external, ONE_PIXEL_PNG)
        return {
          code: 0,
          stdout: JSON.stringify({ id: textReceipt.id, target, state: 'frame_ready', path: external, source: 'macos_snapshot' }),
        }
      }
      if (mode === 'oversized') {
        await writeFile(outPath, Buffer.alloc(513))
        return {
          code: 0,
          stdout: JSON.stringify({ id: textReceipt.id, target, state: 'frame_ready', path: outPath, source: 'macos_snapshot' }),
        }
      }
      if (mode === 'symlink') {
        const other = join(home, 'other.png')
        await writeFile(other, ONE_PIXEL_PNG)
        await symlink(other, outPath)
        return {
          code: 0,
          stdout: JSON.stringify({ id: textReceipt.id, target, state: 'frame_ready', path: outPath, source: 'macos_snapshot' }),
        }
      }
      return { code: 1, stdout: '' }
    },
    saveImage(input) {
      saved.push(input)
      return image
    },
  })

  const result = await h.tool.execute(frameTask, execCtx)
  assert.equal(h.calls[1].args[0], 'frame')
  assert.equal(h.calls[1].args[1], frameTask.target)
  assert.equal(h.calls[1].args[3], frameTask.task)
  assert.deepEqual(saved[0].data, ONE_PIXEL_PNG)
  assert.deepEqual(result.image, image)
  assert.equal(Object.hasOwn(result, 'path'), false)
  assert.deepEqual(h.tool.output.render(frameTask, result)[1], { type: 'image', attachment: image })

  mode = 'wrong-target'
  await assert.rejects(h.tool.execute(frameTask, execCtx), /Do not resubmit/)

  mode = 'wrong-path'
  await assert.rejects(h.tool.execute(frameTask, execCtx), /Could not attach/)

  mode = 'oversized'
  await assert.rejects(h.tool.execute(frameTask, execCtx), /Could not attach/)

  if (process.platform !== 'win32') {
    mode = 'symlink'
    await assert.rejects(h.tool.execute(frameTask, execCtx), /Could not attach/)
  }

  assert.equal(saved.length, 1)
  assert.deepEqual((await readdir(home)).filter(name => name.startsWith('task-')), [])
})

test('the settings controller uses host availability, preserves on/off saves, and hides the feature on non-Mac hosts', async () => {
  const state = { writable: true }
  const controller = createPreferenceController({
    async call(_channel, _method, patch) {
      return { ok: true, value: Object.assign(state, patch) }
    },
  })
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
