#!/usr/bin/env node
// End-to-end real-macOS acceptance for the packed dsh-codex-subscription .tgz:
// installs into an isolated official @deepseek-ai/dsh host on macOS, verifies the
// Skydive on Mac UI toggle in headless Chrome via CDP, verifies persistence across
// server restart, boots runProfile to confirm chatgpt_skydive registration and
// on-demand Swift Mach-O helper compilation (0700), and verifies clean unregistration.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChrome } from './support/cdp.mjs'
import {
  assertCleanLogs,
  connectDshRpc,
  killProcessTree,
  redactTokens,
  resolveDshRunner,
  runDshCli,
  startDshWeb,
} from './support/dsh-host.mjs'

if (process.platform !== 'darwin') {
  console.error('verify-macos-skydive.mjs requires macOS (darwin)')
  process.exit(2)
}

const ALLOW_BUILDS = [
  '--allow-build=@deepseek-ai/dsh-subprocess-local',
  '--allow-build=@google/genai',
  '--allow-build=fs-ext',
  '--allow-build=koffi',
  '--allow-build=node-pty',
  '--allow-build=protobufjs',
]

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

async function runToolCommand(command, args, { cwd, env, timeoutMs = 240_000 } = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, {
      cwd,
      env,
      shell: false,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    child.stdout?.on('data', chunk => { stdout += chunk.toString('utf8') })
    child.stderr?.on('data', chunk => { stderr += chunk.toString('utf8') })
    const timer = setTimeout(() => {
      timedOut = true
      void killProcessTree(child.pid)
    }, timeoutMs)
    child.on('error', error => { clearTimeout(timer); rejectRun(error) })
    child.on('close', code => {
      clearTimeout(timer)
      if (timedOut) {
        rejectRun(new Error(`Command timed out: ${command} ${args.join(' ')}\n${stderr.slice(-1200)}`))
        return
      }
      if (code !== 0) {
        rejectRun(new Error(`Command failed (${code}): ${command} ${args.join(' ')}\n${`${stdout}\n${stderr}`.slice(-1200)}`))
        return
      }
      resolveRun({ stdout, stderr })
    })
  })
}

async function verifyChromeSkydiveToggle(url) {
  const chrome = await launchChrome({ width: 1280, height: 860 })
  try {
    await chrome.goto(url, { waitMs: 2500 })
    await chrome.until('document.body && document.body.innerText.trim().length > 0', 20_000, 'DSH web app root')
    await chrome.wait(1200)

    // Dismiss first-run preview notice if shown
    await chrome.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(el => /^(Continue|続ける|继续)$/iu.test((el.textContent || '').trim()));
      if (btn) btn.click();
    })()`)
    await chrome.wait(500)

    const openedSettings = await chrome.eval(`(async () => {
      const matchesAny = (el, re) => [
        el.textContent,
        el.getAttribute('aria-label'),
        el.getAttribute('title'),
      ].some(value => re.test((value || '').trim()));
      const findBtn = re => [...document.querySelectorAll('button, a, [role="button"], [role="menuitem"]')].find(el => matchesAny(el, re));
      const dismissNotice = () => {
        const btn = [...document.querySelectorAll('button')].find(el => /^(Continue|続ける|继续)$/iu.test((el.textContent || '').trim()));
        if (btn) btn.click();
      };
      const deadline = Date.now() + 15_000;
      let target;
      while (Date.now() < deadline) {
        dismissNotice();
        target = findBtn(/^(Settings|设置|設定)$/iu);
        if (target) break;
        const triggers = [
          ...document.querySelectorAll('button[aria-label="Account menu"]'),
          ...[...document.querySelectorAll('button, [role="button"]')].filter(el => matchesAny(el, /^(More|更多|その他)$/iu)).reverse(),
        ].filter((el, i, arr) => arr.indexOf(el) === i);
        for (const trigger of triggers) {
          trigger.click();
          const pollUntil = Date.now() + 2000;
          while (Date.now() < pollUntil) {
            target = findBtn(/Settings|设置|設定/iu);
            if (target) break;
            await new Promise(r => setTimeout(r, 150));
          }
          if (target) break;
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await new Promise(r => setTimeout(r, 150));
        }
        if (target) break;
        await new Promise(r => setTimeout(r, 300));
      }
      if (!target) return { found: false };
      target.click();
      return { found: true };
    })()`)
    assert.equal(openedSettings.found, true, 'Could not open Settings in DSH Web UI on macOS')
    await chrome.wait(1200)

    // Poll for Codex nav inside Settings and re-click until the 5 Codex settings tabs mount
    const tabsResult = await chrome.eval(`(async () => {
      const readTabs = () => [...document.querySelectorAll('.codexSettingsTabs button[role="tab"], [role="tablist"] button[role="tab"]')]
        .map(t => (t.textContent || '').trim())
        .filter(Boolean);
      const deadline = Date.now() + 25_000;
      let clicked = false;
      while (Date.now() < deadline) {
        const existing = readTabs();
        if (existing.length >= 5) return { ok: true, tabs: existing };
        const roots = [...document.querySelectorAll('[role="dialog"]'), document];
        let codexNav = null;
        for (const scope of roots) {
          codexNav = [...scope.querySelectorAll('button, a, [role="tab"], [role="menuitem"], [role="button"]')]
            .find(el => /^Codex(?:\\s*(?:Subscription|订阅|サブスクリプション))?$/iu.test((el.textContent || '').trim()));
          if (codexNav) break;
        }
        if (codexNav) {
          clicked = true;
          codexNav.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          codexNav.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          codexNav.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          codexNav.click();
        }
        await new Promise(r => setTimeout(r, 500));
      }
      return {
        ok: false,
        clicked,
        sample: (document.body.innerText || '').slice(0, 600),
      };
    })()`)
    assert.equal(
      tabsResult.ok,
      true,
      `Codex settings tabs did not mount on macOS (clicked=${tabsResult.clicked}, sample=${JSON.stringify(tabsResult.sample ?? '')})`,
    )
    const tabs = tabsResult.tabs
    await chrome.clickElement('.codexSettingsTabs button[role="tab"], [role="tablist"] button[role="tab"]', tabs[2])
    await chrome.wait(600)

    const toggleOutcome = await chrome.eval(`(async () => {
      const section = [...document.querySelectorAll('section.codexSubscriptionCard')]
        .find(el => /Skydive/iu.test(el.getAttribute('aria-label') || el.textContent || ''));
      if (!section) return { foundSection: false };
      const sw = section.querySelector('button[role="switch"], input[type="checkbox"]');
      if (!sw) return { foundSection: true, foundSwitch: false };
      const before = sw.getAttribute('aria-checked') ?? String(Boolean(sw.checked));
      sw.click();
      for (let i = 0; i < 40; i++) {
        const now = sw.getAttribute('aria-checked') ?? String(Boolean(sw.checked));
        if (now === 'true') return { foundSection: true, foundSwitch: true, before, after: now };
        await new Promise(r => setTimeout(r, 150));
      }
      return { foundSection: true, foundSwitch: true, before, after: sw.getAttribute('aria-checked') };
    })()`)
    assert.equal(toggleOutcome.foundSection, true, 'Skydive on Mac card did not render in Web & tools on macOS')
    assert.equal(toggleOutcome.foundSwitch, true, 'Skydive switch control not found')
    assert.equal(toggleOutcome.before, 'false')
    assert.equal(toggleOutcome.after, 'true', 'Clicking Skydive switch in Chrome did not persist true state')

    assert.deepEqual(chrome.problems, [], `Browser reported exceptions/errors on macOS: ${JSON.stringify(chrome.problems)}`)
    const localNetworkFailures = chrome.networkFailures.filter(item => item.url.startsWith(new URL(url).origin))
    assert.deepEqual(localNetworkFailures, [], `Local DSH HTTP failures on macOS: ${JSON.stringify(localNetworkFailures)}`)
    return toggleOutcome
  } finally {
    await chrome.close()
  }
}

async function probeLiveDshSkydiveTool(runner, { profile, env, expectRegistered }) {
  const realPackageRoot = realpathSync(runner.packageRoot)
  const profileBootPath = join(realPackageRoot, 'lib', 'profile-boot.js')
  const dshRequire = createRequire(join(realPackageRoot, 'package.json'))
  const appBootPath = dshRequire.resolve('@deepseek-ai/dsh-app-boot')

  const probeScript = `
    import { pathToFileURL } from 'node:url';
    const [bootUrl, appBootUrl, profile, expectRegistered] = process.argv.slice(1);
    const { runProfile } = await import(bootUrl);
    const { loadLayeredEnv } = await import(appBootUrl);
    const { ctx, shutdown } = await runProfile({
      environment: loadLayeredEnv('dsh'),
      profile,
      patchFiles: [],
      args: ['--no-open', '--port', '0'],
    });
    try {
      let tools;
      let skydiveTool;
      for (let i = 0; i < 60; i++) {
        tools = ctx.get?.('tools') ?? ctx.tools;
        skydiveTool = tools?.get?.('chatgpt_skydive');
        if (expectRegistered === 'true' ? skydiveTool : tools) break;
        await new Promise(r => setTimeout(r, 100));
      }
      if (!tools) throw new Error('DSH tools service unavailable');
      if (expectRegistered !== 'true') {
        console.log(JSON.stringify({ registered: Boolean(skydiveTool) }));
      } else {
        if (!skydiveTool) throw new Error('chatgpt_skydive tool was not registered in live DSH host on macOS');
        let statusError = '';
        try {
          await skydiveTool.execute(
            { action: 'status' },
            {
              callId: 'macos-e2e-1',
              agent: { session: { requestContext: () => ({ provider: 'openai-codex' }) } },
              signal: new AbortController().signal,
            },
          );
        } catch (err) {
          statusError = String(err?.message ?? err);
        }
        let blockedOtherModelError = '';
        try {
          await skydiveTool.execute(
            { action: 'run', task: 'line1\\nline2' },
            {
              callId: 'macos-e2e-2',
              agent: { session: { requestContext: () => ({ provider: 'openai-codex' }) } },
              signal: new AbortController().signal,
            },
          );
        } catch (err) {
          blockedOtherModelError = String(err?.message ?? err);
        }
        console.log(JSON.stringify({
          registered: true,
          toolName: skydiveTool.name,
          statusError,
          blockedOtherModelError,
        }));
      }
    } finally {
      await shutdown.shutdown(0);
    }
  `

  return new Promise((resolveProbe, rejectProbe) => {
    const child = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        probeScript,
        pathToFileURL(profileBootPath).href,
        pathToFileURL(appBootPath).href,
        profile,
        String(expectRegistered),
      ],
      {
        cwd: realPackageRoot,
        env: runner.envWithPath(env),
        shell: false,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      void killProcessTree(child.pid)
      rejectProbe(new Error(`Live DSH Skydive tool probe timed out\n${redactTokens(stderr.slice(-1200))}`))
    }, 120_000)
    child.stdout.on('data', chunk => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', chunk => { stderr += chunk.toString('utf8') })
    child.on('error', err => { clearTimeout(timer); rejectProbe(err) })
    child.on('close', code => {
      clearTimeout(timer)
      if (code !== 0) {
        rejectProbe(new Error(`Live DSH Skydive tool probe failed (${code})\n${redactTokens(`${stdout}\n${stderr}`.slice(-1200))}`))
        return
      }
      const line = stdout.trim().split(/\r?\n/u).filter(Boolean).at(-1)
      resolveProbe(JSON.parse(line))
    })
  })
}

const work = mkdtempSync(join(tmpdir(), 'dsh-macos-skydive-'))
const dshHome = join(work, 'dsh-home')
const isolatedUserHome = join(work, 'user-home')
const packDir = join(work, 'pack')
mkdirSync(dshHome, { recursive: true })
mkdirSync(isolatedUserHome, { recursive: true, mode: 0o700 })
mkdirSync(packDir, { recursive: true })

const env = {
  ...process.env,
  HOME: isolatedUserHome,
  DSH_HOME: dshHome,
  OPENAI_CODEX_SUBSCRIPTION_OAUTH: '',
  WSL043_OPENAI_CODEX_OAUTH: '',
}

let server
try {
  console.log('# 1. Pack candidate .tgz on macOS')
  await runToolCommand('pnpm', ['pack', '--pack-destination', packDir], { cwd: root, env })
  const tarball = readdirSync(packDir).find(name => name.endsWith('.tgz'))
  assert.ok(tarball, 'pnpm pack did not produce a .tgz archive')
  const packagePath = join(packDir, tarball)

  console.log('# 2. Materialize isolated @deepseek-ai/dsh@latest host on macOS')
  const runnerRoot = join(work, 'runner')
  mkdirSync(runnerRoot, { recursive: true })
  writeFileSync(join(runnerRoot, 'package.json'), '{"private":true}\n')
  await runToolCommand(
    'pnpm',
    ['--dir', runnerRoot, '--config.minimum-release-age=0', 'add', '--save-exact', ...ALLOW_BUILDS, '@deepseek-ai/dsh@latest'],
    { cwd: work, env, timeoutMs: 300_000 },
  )
  const runner = resolveDshRunner({ runnerBin: join(runnerRoot, 'node_modules', '.bin') })

  console.log('# 3. Install candidate plugin into isolated macOS DSH host')
  await runDshCli(
    runner,
    ['plugin', '--profile', 'web', 'add', packagePath, '--allow-build=@google/genai', '--allow-build=protobufjs', '--reporter', 'append-only'],
    { env },
  )

  console.log('# 4. Start DSH Web on macOS and verify skydiveAvailable === true + Chrome CDP UI toggle')
  server = await startDshWeb(runner, { profile: 'web', env })
  assertCleanLogs(server.logs().stdout, server.logs().stderr)

  const client = await connectDshRpc(server.url)
  const initial = await client.waitReady()
  assert.equal(initial.preferences.skydiveAvailable, true, 'macOS DSH host must advertise skydiveAvailable === true')
  assert.equal(initial.preferences.skydive, 'off', 'Skydive must default to off on fresh install')

  let chromeToggle = { skipped: true }
  if (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') || process.env.CHROME_PATH) {
    chromeToggle = await verifyChromeSkydiveToggle(server.url)
  } else {
    await client.rpc('preferences/update', { skydive: 'on' })
  }

  const afterToggle = await client.waitReady()
  assert.equal(afterToggle.preferences.skydive, 'on', 'Skydive preference must be on after UI toggle')
  const stoppedLogs = await server.stop()
  server = undefined
  assertCleanLogs(stoppedLogs.stdout, stoppedLogs.stderr)

  console.log('# 5. Verify Skydive preference persistence across full DSH restart on macOS')
  server = await startDshWeb(runner, { profile: 'web', env })
  const restartedClient = await connectDshRpc(server.url)
  const persisted = await restartedClient.waitReady()
  assert.equal(persisted.preferences.skydiveAvailable, true)
  assert.equal(persisted.preferences.skydive, 'on', 'Skydive preference did not persist across DSH restart on macOS')
  await server.stop()
  server = undefined

  console.log('# 6. Boot real DSH runProfile on macOS, execute chatgpt_skydive status, and verify on-demand 0700 Swift Mach-O compilation')
  const liveOn = await probeLiveDshSkydiveTool(runner, { profile: 'web', env, expectRegistered: true })
  assert.equal(liveOn.registered, true)
  assert.equal(liveOn.toolName, 'chatgpt_skydive')
  assert.match(liveOn.statusError, /Cannot read Skydive status/u)
  assert.doesNotMatch(liveOn.statusError, /user-home|dsh-macos-skydive/u)
  assert.match(liveOn.blockedOtherModelError, /single-line Skydive task/u)

  const nativeCacheDir = join(isolatedUserHome, 'Library', 'Caches', 'dsh-codex-subscription', 'skydive-native')
  assert.equal(existsSync(nativeCacheDir), true, 'Expected on-demand Skydive native cache directory to be created')
  const cacheStat = lstatSync(nativeCacheDir)
  assert.equal(cacheStat.mode & 0o077, 0, 'Skydive native cache directory must be 0700')
  const compiledHelpers = readdirSync(nativeCacheDir).filter(name => /^macos-skydive-helper-[0-9a-f]{24}$/u.test(name))
  assert.equal(compiledHelpers.length, 1, `Expected 1 compiled Mach-O helper in cache, found ${JSON.stringify(compiledHelpers)}`)
  const helperStat = lstatSync(join(nativeCacheDir, compiledHelpers[0]))
  assert.equal(helperStat.mode & 0o777, 0o700, 'Compiled Mach-O helper must have exact 0700 permissions')
  const residualScratch = readdirSync(nativeCacheDir).filter(name => name.startsWith('task-'))
  assert.deepEqual(residualScratch, [], 'Zero task-* scratch residue allowed in native cache directory')

  console.log('# 7. Toggle skydive off and verify chatgpt_skydive is unregistered in DSH host')
  server = await startDshWeb(runner, { profile: 'web', env })
  const offClient = await connectDshRpc(server.url)
  await offClient.waitReady()
  await offClient.rpc('preferences/update', { skydive: 'off' })
  const afterOff = await offClient.waitReady()
  assert.equal(afterOff.preferences.skydive, 'off')
  await server.stop()
  server = undefined

  const liveOff = await probeLiveDshSkydiveTool(runner, { profile: 'web', env, expectRegistered: false })
  assert.equal(liveOff.registered, false, 'chatgpt_skydive must not remain registered when skydive is off')

  console.log('\nMACOS SKYDIVE E2E HOST ACCEPTANCE PASSED:')
  console.log(JSON.stringify({
    chromeToggle,
    compiledHelper: compiledHelpers[0],
    liveOn,
    liveOff,
  }, null, 2))
} finally {
  await server?.stop().catch(() => {})
  rmSync(work, { recursive: true, force: true })
}
