import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { launchChrome } from '../scripts/support/cdp.mjs'
import {
  assertCleanLogs,
  connectDshRpc,
  freePort,
  killProcessTree,
  redactTokens,
  resolveDshRunner,
  runDshCli,
  startDshWeb,
} from '../scripts/support/dsh-host.mjs'
import { testFiles, testGroup } from '../scripts/test-groups.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function sleep(ms) {
  return new Promise(done => setTimeout(done, ms))
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

test('freePort returns an ephemeral loopback port that can be bound immediately', async () => {
  const port = await freePort()
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535)
  const server = createServer()
  try {
    await new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen)
      server.listen(port, '127.0.0.1', resolveListen)
    })
  } finally {
    if (server.listening) {
      await new Promise((resolveClose, rejectClose) => server.close(error => error ? rejectClose(error) : resolveClose()))
    }
  }
})

test('redactTokens strips query and log tokens while keeping URLs readable', () => {
  const input = 'dsh web: http://127.0.0.1:18432/?token=AbC_123-xyz&foo=bar\nother token=secretValue99'
  const output = redactTokens(input)
  assert.equal(output, 'dsh web: http://127.0.0.1:18432/?token=<redacted>&foo=bar\nother token=<redacted>')
  assert.equal(output.includes('AbC_123-xyz'), false)
  assert.equal(output.includes('secretValue99'), false)
})

test('assertCleanLogs accepts clean startup logs and rejects host/plugin failures with redacted tokens', () => {
  assert.doesNotThrow(() => {
    assertCleanLogs('dsh web: http://127.0.0.1:4321/?token=abc\nplugin ready\n', '')
  })

  for (const badLog of [
    'dsh: skipping profile bundle dsh-codex-subscription',
    'slots: slot "tool.call.toolview" already has an entry for key "codex_image_generate"',
    'UnhandledRejection: boom at http://127.0.0.1:4321/?token=secretTokenValue',
    'Failed to load plugin dsh-codex-subscription',
    'Error: failed to initialize subscription transport',
  ]) {
    assert.throws(
      () => assertCleanLogs(badLog, ''),
      error => {
        assert.equal(error.message.includes('secretTokenValue'), false)
        return /DSH logs reported/u.test(error.message)
      },
      badLog,
    )
  }
})

test('resolveDshRunner prefers @deepseek-ai/dsh/lib/bin.js, preserves single PATH entry, and runs shell-free CLI args', async () => {
  const work = mkdtempSync(join(tmpdir(), 'dsh-runner-test-'))
  try {
    const runnerBin = join(work, 'node_modules', '.bin')
    const binJs = join(work, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
    mkdirSync(runnerBin, { recursive: true })
    mkdirSync(dirname(binJs), { recursive: true })
    writeFileSync(join(runnerBin, process.platform === 'win32' ? 'dsh.cmd' : 'dsh'), '@echo off\n')
    writeFileSync(
      binJs,
      `
      if (process.argv.includes('--fail')) {
        console.error('token=cliSecretToken boom');
        process.exit(3);
      }
      console.log(JSON.stringify({ argv: process.argv.slice(2), pathFirst: (process.env.PATH || process.env.Path || '').split(${JSON.stringify(process.platform === 'win32' ? ';' : ':')})[0] }));
      `,
    )

    const runner = resolveDshRunner({ runnerBin })
    assert.equal(runner.binJs, binJs)
    assert.equal(runner.packageRoot, join(work, 'node_modules', '@deepseek-ai', 'dsh'))

    const mergedEnv = runner.envWithPath({ Path: 'C:\\Existing', PATH: 'C:\\Dup' })
    const pathKeys = Object.keys(mergedEnv).filter(key => /^path$/iu.test(key))
    assert.deepEqual(pathKeys, ['PATH'])

    const trickyArgs = ['plugin', '--profile', 'my profile', 'echo "a & b"']
    const result = await runDshCli(runner, trickyArgs, { cwd: work })
    const parsed = JSON.parse(result.stdout.trim())
    assert.deepEqual(parsed.argv, trickyArgs)
    assert.equal(parsed.pathFirst.toLowerCase(), runnerBin.toLowerCase())

    await assert.rejects(
      () => runDshCli(runner, ['--fail'], { cwd: work }),
      error => {
        assert.equal(error.message.includes('cliSecretToken'), false)
        assert.match(error.message, /token=<redacted>/u)
        return /DSH CLI failed \(3\)/u.test(error.message)
      },
    )
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
})

test('startDshWeb and connectDshRpc perform cookie auth, clientRequestSchema RPC polling, and clean stop', async () => {
  const work = mkdtempSync(join(tmpdir(), 'dsh-web-rpc-test-'))
  let server
  try {
    const runnerBin = join(work, 'node_modules', '.bin')
    const binJs = join(work, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
    mkdirSync(runnerBin, { recursive: true })
    mkdirSync(dirname(binJs), { recursive: true })
    writeFileSync(join(runnerBin, process.platform === 'win32' ? 'dsh.cmd' : 'dsh'), '')
    writeFileSync(
      binJs,
      `
      import { createServer } from 'node:http';
      const portArgIndex = process.argv.indexOf('--port');
      const requestedPort = portArgIndex >= 0 ? Number(process.argv[portArgIndex + 1]) : 0;
      let statusCalls = 0;
      const server = createServer(async (req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (req.method === 'GET' && url.pathname === '/' && url.searchParams.get('token') === 'loopbackSecret123') {
          res.writeHead(200, {
            'content-type': 'text/html',
            'set-cookie': 'dsh_session=cookie_ok; HttpOnly; Path=/',
          });
          res.end('<html><title>DeepSeek Harness</title></html>');
          return;
        }
        if (req.method === 'POST' && url.pathname.startsWith('/api/codex-subscription/')) {
          if (req.headers.cookie !== 'dsh_session=cookie_ok') {
            res.writeHead(401); res.end('unauthorized'); return;
          }
          if (!req.headers.origin || req.headers['content-type'] !== 'application/json') {
            res.writeHead(400); res.end('bad headers'); return;
          }
          let body = '';
          for await (const chunk of req) body += chunk;
          const envelope = JSON.parse(body);
          const endpoint = url.pathname.slice('/api/codex-subscription/'.length);
          if (envelope.type !== 'client-request' || envelope.method !== 'codex-subscription/' + endpoint || typeof envelope.rpcId !== 'string') {
            res.writeHead(400); res.end('bad envelope'); return;
          }
          if (endpoint === 'status' && ++statusCalls === 1) {
            res.writeHead(503); res.end('warming up'); return;
          }
          const responses = {
            status: { ok: true, value: { authenticated: false } },
            'preferences/status': { ok: true, value: { otherModels: 'off', fetchProviderOrder: ['http'], fetchSources: [], connectionMode: 'sse' } },
            diagnostics: { ok: true, value: { package: 'dsh-codex-subscription', version: '3.2.39', runtime: { dsh: '0.2.2-rc.5' }, issues: [] } },
            failing: { ok: false, error: { code: 'invalid-input', message: 'synthetic failure' } },
          };
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ type: 'server-response', rpcId: envelope.rpcId, result: responses[endpoint] }));
          return;
        }
        res.writeHead(404); res.end('not found');
      });
      server.listen(requestedPort, '127.0.0.1', () => {
        const { port } = server.address();
        console.log('dsh web: http://127.0.0.1:' + port + '/?token=loopbackSecret123');
      });
      `,
    )

    const runner = resolveDshRunner({ runnerBin })
    server = await startDshWeb(runner, { profile: 'web', port: 0, cwd: work, timeoutMs: 15_000 })
    assert.equal(server.redactedUrl.includes('loopbackSecret123'), false)
    assert.match(server.redactedUrl, /\?token=<redacted>$/u)

    const client = await connectDshRpc(server.url)
    const ready = await client.waitReady({ timeoutMs: 10_000, intervalMs: 50 })
    assert.equal(ready.status.authenticated, false)
    assert.equal(ready.preferences.otherModels, 'off')
    assert.equal(ready.diagnostics.version, '3.2.39')
    assert.deepEqual(ready.diagnostics.issues, [])

    await assert.rejects(() => client.rpc('failing'), /RPC failing failed \(invalid-input\): synthetic failure/u)

    const stopped = await server.stop()
    server = undefined
    assert.equal(stopped.redactedStdout.includes('loopbackSecret123'), false)
    assertCleanLogs(stopped.stdout, stopped.stderr)
  } finally {
    await server?.stop().catch(() => {})
    rmSync(work, { recursive: true, force: true })
  }
})

test('killProcessTree terminates a process and its spawned grandchild process', async () => {
  const script = `
    import { spawn } from 'node:child_process';
    const grand = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    console.log(String(grand.pid));
    setInterval(() => {}, 1000);
  `
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let stdout = ''
  child.stdout.on('data', chunk => { stdout += chunk.toString('utf8') })
  const deadline = Date.now() + 5000
  let grandchildPid
  while (Date.now() < deadline) {
    const parsed = Number.parseInt(stdout.trim(), 10)
    if (Number.isInteger(parsed) && parsed > 0) {
      grandchildPid = parsed
      break
    }
    await sleep(50)
  }
  assert.ok(grandchildPid, 'expected grandchild PID from child process')
  assert.equal(isPidAlive(child.pid), true)
  assert.equal(isPidAlive(grandchildPid), true)

  await killProcessTree(child.pid)
  const checkDeadline = Date.now() + 3000
  while (Date.now() < checkDeadline && (isPidAlive(child.pid) || isPidAlive(grandchildPid))) {
    await sleep(100)
  }
  assert.equal(isPidAlive(child.pid), false)
  assert.equal(isPidAlive(grandchildPid), false)
})

test('cdp.mjs exports launchChrome with init scripts, warnings, network tracking, and tree-kill close', () => {
  assert.equal(typeof launchChrome, 'function')
  const source = readFileSync(join(root, 'scripts', 'support', 'cdp.mjs'), 'utf8')
  assert.match(source, /Page\.addScriptToEvaluateOnNewDocument/u)
  assert.match(source, /addInitScript\(/u)
  assert.match(source, /Network\.enable/u)
  assert.match(source, /warnings/u)
  assert.match(source, /networkFailures/u)
  assert.match(source, /killProcessTree/u)
  assert.match(source, /goto\(url,\s*\{\s*waitMs\s*=\s*4000\s*\}/u)
})

test('accept-official-release.ps1 preserves CI contracts and adds RunnerPath, SkipRuntimeTests, and authenticated RPC probing', () => {
  const ps1 = readFileSync(join(root, '.github', 'scripts', 'accept-official-release.ps1'), 'utf8')
  assert.match(ps1, /\[string\]\s+\$RunnerPath/u)
  assert.match(ps1, /\[switch\]\s+\$SkipRuntimeTests/u)
  assert.match(ps1, /\$previousPath\s*=\s*\$env:PATH/u)
  assert.match(ps1, /\$env:PATH\s*=\s*\$previousPath/u)
  assert.match(ps1, /if\s*\(\$RunnerPath\)\s*\{\s*return\s*\}/u)
  assert.match(ps1, /client-request/u)
  assert.match(ps1, /\/api\/codex-subscription\/\$Endpoint/u)
  assert.match(ps1, /Invoke-SubscriptionRpc\s+-Port\s+\$port\s+-Endpoint\s+'status'/u)
  assert.match(ps1, /Invoke-SubscriptionRpc\s+-Port\s+\$port\s+-Endpoint\s+'diagnostics'/u)
  assert.match(ps1, /Assert-CleanWebLogs/u)
  assert.match(ps1, /Format-RedactedLog/u)
  assert.match(ps1, /if\s*\(-not\s*\$SkipRuntimeTests\)/u)
})

test('dsh-host-support is registered in delivery tests and accept-official-host prints usage cleanly when arguments are omitted', () => {
  assert.equal(testGroup('tests/dsh-host-support.test.mjs'), 'delivery')
  assert.equal(testFiles('delivery').includes('tests/dsh-host-support.test.mjs'), true)
  assert.equal(testFiles('behavior').includes('tests/dsh-host-support.test.mjs'), false)

  const result = spawnSync(process.execPath, [join(root, 'scripts', 'accept-official-host.mjs')], {
    cwd: root,
    encoding: 'utf8',
    timeout: 5000,
  })
  assert.equal(result.status, 2)
  assert.match(result.stderr, /accept-official-host\.mjs/u)
  assert.equal(existsSync(join(root, 'scripts', 'accept-real-release.mjs')), true)
})
