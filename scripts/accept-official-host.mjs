#!/usr/bin/env node
// Credential-free real-machine acceptance of a packed dsh-codex-subscription .tgz
// against an isolated official DSH host and headless Chrome CDP.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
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

const ALLOW_BUILDS = [
  '--allow-build=@deepseek-ai/dsh-subprocess-local',
  '--allow-build=@google/genai',
  '--allow-build=fs-ext',
  '--allow-build=koffi',
  '--allow-build=node-pty',
  '--allow-build=protobufjs',
]

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function parseArgs(argv) {
  const valueOf = flag => {
    const index = argv.indexOf(flag)
    return index >= 0 ? argv[index + 1] : undefined
  }
  return {
    packagePath: valueOf('--package'),
    runnerBin: valueOf('--runner-bin'),
    dshVersion: valueOf('--dsh-version'),
    profile: valueOf('--profile') ?? 'web',
    skipChrome: argv.includes('--skip-chrome'),
    keep: argv.includes('--keep'),
    help: argv.includes('--help') || argv.includes('-h'),
  }
}

function usage() {
  console.error(
    'usage: node scripts/accept-official-host.mjs ' +
    '[--package <tgz>] (--runner-bin <dir> | --dsh-version <ver>) ' +
    '[--profile <name>] [--skip-chrome] [--keep]',
  )
}

function readTarPackageJson(tgzPath) {
  const tar = gunzipSync(readFileSync(tgzPath))
  let offset = 0
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every(byte => byte === 0)) break
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')
    const sizeText = header.subarray(124, 136).toString('utf8').replace(/\0.*$/u, '').trim()
    const size = Number.parseInt(sizeText || '0', 8)
    const contentStart = offset + 512
    const contentEnd = contentStart + size
    if (name === 'package/package.json' || name === './package/package.json') {
      return JSON.parse(tar.subarray(contentStart, contentEnd).toString('utf8'))
    }
    offset = contentStart + Math.ceil(size / 512) * 512
  }
  throw new Error(`Could not find package/package.json inside ${tgzPath}`)
}

async function runToolCommand(command, args, { cwd, env, timeoutMs = 180_000 } = {}) {
  const useCmdWrapper = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(command)
  const execCmd = useCmdWrapper ? (process.env.ComSpec || 'cmd.exe') : command
  const execArgs = useCmdWrapper ? ['/d', '/c', command, ...args] : args
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(execCmd, execArgs, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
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

function resolvePnpmCommand(runnerBin) {
  if (runnerBin) {
    const names = process.platform === 'win32' ? ['pnpm.cmd', 'pnpm.exe', 'pnpm'] : ['pnpm']
    for (const name of names) {
      const candidate = join(runnerBin, name)
      if (existsSync(candidate)) return candidate
    }
  }
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
}

function findPatchEntry(yamlText, entryId) {
  const blocks = String(yamlText ?? '').split(/\r?\n(?=- )/u)
  return blocks.find(block => new RegExp(`^-\\s+id:\\s*["']?${entryId}["']?\\s*(?:$|\\r?\\n)`, 'mu').test(block))
}

function extractPatchFetchProvider(webEntry) {
  if (!webEntry) return undefined
  const match = /^\s+fetchProvider:\s*["']?([^\s"'#]+)["']?/mu.exec(webEntry)
  return match?.[1]
}

async function verifyNonCodexFetchReady(runner, { profile, env }) {
  if (!runner.packageRoot) return { checked: false, reason: 'no packageRoot' }
  const profileBootPath = join(runner.packageRoot, 'lib', 'profile-boot.js')
  if (!existsSync(profileBootPath)) return { checked: false, reason: 'profile-boot.js unavailable' }

  let realPackageRoot
  let appBootPath
  try {
    realPackageRoot = realpathSync(runner.packageRoot)
    const dshRequire = createRequire(join(realPackageRoot, 'package.json'))
    appBootPath = dshRequire.resolve('@deepseek-ai/dsh-app-boot')
  } catch {
    return { checked: false, reason: '@deepseek-ai/dsh-app-boot unavailable' }
  }

  const probeScript = `
    import { pathToFileURL } from 'node:url';
    const [bootUrl, appBootUrl, profile] = process.argv.slice(1);
    const { runProfile } = await import(bootUrl);
    const { loadLayeredEnv } = await import(appBootUrl);
    const { ctx, shutdown } = await runProfile({
      environment: loadLayeredEnv('dsh'),
      profile,
      patchFiles: [],
      args: ['--no-open', '--port', '0'],
    });
    try {
      let web;
      for (let i = 0; i < 60; i++) {
        web = ctx.get?.('web');
        if (web && typeof web.fetchReady === 'function') break;
        await new Promise(r => setTimeout(r, 100));
      }
      if (!web) throw new Error('web service did not become ready');
      const selected = web.selectFetchProvider?.()?.id;
      const ready = await web.fetchReady('deepseek');
      const modelController = ctx.get?.('modelController');
      const modelCatalogResult = typeof modelController?.catalog === 'function' ? await modelController.catalog() : undefined;
      const attachments = ctx.get?.('attachments');
      const llm = ctx.get?.('llm');
      console.log(JSON.stringify({
        selected,
        readyType: typeof ready,
        ready,
        hasModelControllerCatalog: typeof modelController?.catalog === 'function',
        modelControllerGroups: Array.isArray(modelCatalogResult?.groups) ? modelCatalogResult.groups.length : null,
        hasReadFileStream: typeof attachments?.readFileStream === 'function',
        hasFileRequestText: typeof llm?.fileRequestText === 'function',
      }));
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
      ],
      {
        cwd: realPackageRoot,
        env: runner.envWithPath(env),
        shell: false,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    let stdout = ''
    let stderr = ''
    let timedOut = false
    child.stdout.on('data', chunk => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', chunk => { stderr += chunk.toString('utf8') })
    const timer = setTimeout(() => {
      timedOut = true
      void killProcessTree(child.pid)
    }, 60_000)
    child.on('error', error => { clearTimeout(timer); rejectProbe(error) })
    child.on('close', code => {
      clearTimeout(timer)
      if (timedOut) {
        rejectProbe(new Error(`Non-Codex fetchReady probe timed out\n${redactTokens(`${stdout}\n${stderr}`.slice(-1200))}`))
        return
      }
      if (code !== 0) {
        rejectProbe(new Error(`Non-Codex fetchReady probe failed (${code})\n${redactTokens(`${stdout}\n${stderr}`.slice(-1200))}`))
        return
      }
      const line = stdout.trim().split(/\r?\n/u).filter(Boolean).at(-1)
      resolveProbe({ checked: true, ...JSON.parse(line) })
    })
  })
}

async function runChromeUiVerification(url) {
  const chrome = await launchChrome({ width: 1280, height: 840 })
  try {
    if (process.env.DSH_ACCEPT_LANG === 'zh-CN') {
      await chrome.send('Emulation.setLocaleOverride',{locale:'zh-CN'})
      await chrome.addInitScript("Object.defineProperties(navigator, {language:{get:()=> 'zh-CN'}, languages:{get:()=> ['zh-CN','zh']}})")
    }
    await chrome.addInitScript(`(() => {
      window.__acceptHostWarnings = [];
      const origWarn = console.warn.bind(console);
      console.warn = (...args) => {
        try { window.__acceptHostWarnings.push(args.map(String).join(' ')); } catch {}
        return origWarn(...args);
      };
    })()`)

    await chrome.goto(url, { waitMs: 2500 })
    await chrome.until('document.body && document.body.innerText.trim().length > 0', 20_000, 'DSH web app root')
    await chrome.wait(1200)

    // Dismiss first-run preview notice if shown
    await chrome.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(el => /^(Continue|続ける|继续)$/iu.test((el.textContent || '').trim()));
      if (btn) btn.click();
    })()`)
    await chrome.wait(500)

    // Open Settings (directly or via the bottom-left Account menu / More button),
    // retrying briefly so cold CI runners finish mounting the sidebar and popover.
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
      if (!target) {
        const sample = [...document.querySelectorAll('button, a, [role="button"], [role="menuitem"]')].map(el => (el.textContent || el.getAttribute('aria-label') || '').trim()).filter(Boolean).slice(0, 20);
        return { found: false, sample };
      }
      target.click();
      return { found: true, label: (target.textContent || target.getAttribute('aria-label') || '').trim() };
    })()`)
    assert.equal(openedSettings.found, true, `Could not find Settings button in DSH Web UI (sample: ${JSON.stringify(openedSettings.sample ?? [])})`)
    await chrome.wait(1200)

    const navCheck = await chrome.eval(`(() => {
      const codexNav = [...document.querySelectorAll('button, a, [role="tab"], [role="menuitem"]')]
        .find(el => /^Codex(?:\\s*(?:Subscription|订阅|サブスクリプション))?$/iu.test((el.textContent || '').trim()));
      if (codexNav) codexNav.click();
      return {
        foundCodexSection: Boolean(codexNav),
        codexLabel: codexNav ? (codexNav.textContent || '').trim() : null,
      };
    })()`)
    assert.equal(navCheck.foundCodexSection, true, 'Codex Subscription section did not appear in Settings')
    await chrome.wait(900)

    const tabs = await chrome.until(
      `(() => {
        const list = [...document.querySelectorAll('.codexSettingsTabs button[role="tab"]')].map(t => (t.textContent || '').trim()).filter(Boolean);
        return list.length >= 5 ? list : null;
      })()`,
      15_000,
      'Codex settings tabs',
    )

    // Navigate from the initial tab through search, including a collapsed group.
    const searchPage = await chrome.eval(`(async () => {
      const input = document.querySelector('.codexSettingsSearch input')
      if (!input) return null
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input, 'effortVisibility')
      input.dispatchEvent(new Event('input', {bubbles:true}))
      await new Promise(resolve => setTimeout(resolve, 200))
      document.querySelector('.codexSettingsSearch button')?.click()
      await new Promise(resolve => setTimeout(resolve, 500))
      return {
        disabled: document.querySelector('.codexEffortVisibility button')?.disabled,
        levels: document.querySelectorAll('.codexEffortVisibility input, .codexEffortVisibility summary').length,
        tab: document.querySelector('.codexSettingsTabs [aria-selected=true]')?.textContent?.trim()
      }
    })()`)
    assert.deepEqual(searchPage, {disabled:true,levels:0,tab:tabs[1]}, 'No effort choices without an account catalog')
    console.log('Settings search and signed-out reasoning controls:', searchPage)
    const visitedTabs = []
    for (const label of tabs) {
      const selector = '.codexSettingsTabs button[role="tab"]'
      await chrome.clickElement(selector, label)
      await chrome.wait(350)
      // A cold profile may still be loading its preference and runtime RPCs.
      // Wait for the actual Windows capability before checking its initial state.
      if (process.platform === 'win32' && visitedTabs.length === 2) {
        await chrome.until("!!document.querySelector('[role=tabpanel]:not([hidden]) section[aria-label=Skydive] .dcsSwitch')",
          15000, 'Windows Skydive settings loaded')
      }
      if (process.env.DSH_ACCEPT_SHOTS) await chrome.shot(join(process.env.DSH_ACCEPT_SHOTS, 'tab-' + visitedTabs.length + '.png'))
      assert.deepEqual(chrome.problems, [], 'Settings page errors: ' + JSON.stringify(chrome.problems))
      const selected = await chrome.eval("document.querySelector('.codexSettingsTabs [aria-selected=true]')?.textContent?.trim()")
      assert.equal(selected, label, 'Settings tab must actually open')
      if (process.platform === 'win32' && visitedTabs.length === 2) {
        const toggle = "document.querySelector('[role=tabpanel]:not([hidden]) section[aria-label=Skydive] .dcsSwitch')"
        assert.equal(await chrome.eval(toggle + "?.getAttribute('aria-checked')"), 'false')
        console.log('Windows Skydive switch is present and off by default')
      }
      visitedTabs.push(label)
    }

    // The 5th tab is "Phone & more" where DiagnosticsCard lives.
    const moreTabChecks = await chrome.eval(`(async () => {
      const diagBtn = document.querySelector('.codexSubscriptionDiagnostics .codexSubscriptionActions button');
      let healthItems = 0;
      if (diagBtn && !diagBtn.disabled) {
        diagBtn.click();
        for (let i = 0; i < 40; i += 1) {
          healthItems = document.querySelectorAll('.codexSubscriptionHealthItem').length;
          if (healthItems > 0) break;
          await new Promise(r => setTimeout(r, 200));
        }
      }
      return { foundButton: Boolean(diagBtn), healthItems };
    })()`)
    assert.equal(moreTabChecks.foundButton, true, 'Diagnostics Create report button did not render in More tab')
    assert.ok(moreTabChecks.healthItems >= 6, `Expected >=6 Diagnostics Quick Health Summary items, got ${moreTabChecks.healthItems}`)

    const pluginsPage = await chrome.eval(`(() => {
      const btn = [...document.querySelectorAll('button, a, [role="tab"], [role="menuitem"]')]
        .find(el => /^(Built-in Plugins|組み込みプラグイン|内置插件)$/iu.test((el.textContent || '').trim()));
      if (btn) btn.click();
      return Boolean(btn);
    })()`)
    if (pluginsPage) await chrome.wait(900)

    const bannerCheck = await chrome.eval(`(() => {
      const text = document.body.innerText || '';
      const errors = text.match(/dsh-codex-subscription:.*|already has an entry for key.*/gi) || [];
      return { errors };
    })()`)
    assert.deepEqual(bannerCheck.errors, [], `Plugin error banner found in UI: ${bannerCheck.errors.join('; ')}`)

    const hookWarnings = await chrome.eval('window.__acceptHostWarnings || []')
    const allWarnings = [...hookWarnings, ...chrome.warnings.map(item => item.text)]
    const slotWarnings = allWarnings.filter(text => text.includes('dsh-codex-subscription') || text.includes('tool.call.toolview'))
    assert.deepEqual(slotWarnings, [], `Unexpected plugin/slot warnings: ${slotWarnings.join(' | ')}`)

    assert.deepEqual(chrome.problems, [], `Browser reported exceptions/errors: ${JSON.stringify(chrome.problems)}`)
    const localNetworkFailures = chrome.networkFailures.filter(item => item.url.startsWith(new URL(url).origin))
    assert.deepEqual(localNetworkFailures, [], `Local DSH HTTP/network failures: ${JSON.stringify(localNetworkFailures)}`)

    return {
      foundCodexSection: navCheck.foundCodexSection,
      codexLabel: navCheck.codexLabel,
      visitedTabs,
      moreTabChecks,
      checkedPluginsPage: pluginsPage,
      problems: chrome.problems.length,
      slotWarnings: slotWarnings.length,
      localNetworkFailures: localNetworkFailures.length,
    }
  } finally {
    await chrome.close()
  }
}

async function removeDirWithRetry(targetDir, attempts = 8, delayMs = 200) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      rmSync(targetDir, { recursive: true, force: true })
      return
    } catch {
      if (attempt === attempts - 1) return
      await new Promise(done => setTimeout(done, delayMs))
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || (!args.runnerBin && !args.dshVersion)) {
    usage()
    process.exit(args.help ? 0 : 2)
  }

  const work = mkdtempSync(join(tmpdir(), 'dsh-official-host-'))
  const home = join(work, 'dsh-home')
  const packDir = join(work, 'pack')
  mkdirSync(home, { recursive: true })
  mkdirSync(packDir, { recursive: true })

  const env = {
    ...process.env,
    DSH_HOME: home,
    OPENAI_CODEX_SUBSCRIPTION_OAUTH: '',
    WSL043_OPENAI_CODEX_OAUTH: '',
  }

  let server
  try {
    let runnerBin = args.runnerBin ? resolve(args.runnerBin) : undefined
    if (!runnerBin) {
      console.log(`\n# materialize isolated @deepseek-ai/dsh@${args.dshVersion} runner`)
      const runnerRoot = join(work, 'runner')
      mkdirSync(runnerRoot, { recursive: true })
      writeFileSync(join(runnerRoot, 'package.json'), '{"private":true}\n')
      const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
      const toolsRoot = join(work, 'tools')
      mkdirSync(toolsRoot, { recursive: true })
      writeFileSync(join(toolsRoot, 'package.json'), '{"private":true}\n')
      await runToolCommand(npmCmd, ['install', '--no-audit', '--no-fund', 'pnpm@11.26.0'], { cwd: toolsRoot, env })
      const pnpmCmd = join(toolsRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm')
      await runToolCommand(
        pnpmCmd,
        ['--dir', runnerRoot, '--config.minimum-release-age=0', 'add', '--save-exact', ...ALLOW_BUILDS, `@deepseek-ai/dsh@${args.dshVersion}`],
        { cwd: work, env, timeoutMs: 300_000 },
      )
      runnerBin = join(runnerRoot, 'node_modules', '.bin')
    }

    const runner = resolveDshRunner({ runnerBin })
    const hostManifest = runner.packageRoot && existsSync(join(runner.packageRoot, 'package.json'))
      ? JSON.parse(readFileSync(join(runner.packageRoot, 'package.json'), 'utf8'))
      : undefined
    const expectedDshVersion = hostManifest?.version ?? args.dshVersion

    let packagePath = args.packagePath ? resolve(args.packagePath) : undefined
    if (!packagePath) {
      console.log('\n# pack candidate tarball')
      const pnpmCmd = resolvePnpmCommand(runner.runnerBin)
      await runToolCommand(pnpmCmd, ['pack', '--pack-destination', packDir], { cwd: root, env: runner.envWithPath(env) })
      const tarball = readdirSync(packDir).find(name => name.endsWith('.tgz'))
      assert.ok(tarball, 'pnpm pack did not produce a .tgz archive')
      packagePath = join(packDir, tarball)
    }
    assert.equal(existsSync(packagePath), true, `Package archive not found: ${packagePath}`)
    const candidatePkg = readTarPackageJson(packagePath)

    const profileManifestPath = join(home, 'profiles', args.profile, 'package.json')
    const readProfileDeps = () => (existsSync(profileManifestPath)
      ? JSON.parse(readFileSync(profileManifestPath, 'utf8')).dependencies ?? {}
      : {})

    console.log(`\n# install ${candidatePkg.name}@${candidatePkg.version} into isolated DSH ${expectedDshVersion ?? 'host'} (profile=${args.profile})`)
    await runDshCli(runner, ['plugin', '--profile', args.profile, 'add', packagePath, '--allow-build=@google/genai', '--allow-build=protobufjs', '--reporter', 'append-only'], { env })

    const installedDeps = readProfileDeps()
    assert.equal(typeof installedDeps['dsh-codex-subscription'], 'string', `Candidate package must be recorded in ${profileManifestPath}`)
    const listRes = await runDshCli(runner, ['plugin', '--profile', args.profile, 'list', 'dsh-codex-subscription', '--depth', '0'], { env })
    const listOut = `${listRes.stdout}\n${listRes.stderr}`.trim()
    const listPattern = /\bdsh-codex-subscription(?:@|\s+(?:\d+\.\d+\.\d+|file:))/gu
    if (listOut) {
      assert.equal([...listOut.matchAll(listPattern)].length, 1, `Candidate package must appear once in list output.\nLIST OUTPUT:\n${listOut}`)
    }

    const dumpOut = await runDshCli(runner, ['--profile', args.profile, '--dump-config'], { env })
    assertCleanLogs(dumpOut.stdout, dumpOut.stderr)
    assert.equal([...dumpOut.stdout.matchAll(/id:\s*codex-subscription\b/gu)].length, 1, 'Candidate bundle must be composed exactly once')

    console.log('\n# start DSH Web and probe authenticated RPC')
    server = await startDshWeb(runner, { profile: args.profile, env })
    console.log(`DSH Web ready: ${server.redactedUrl}`)
    assertCleanLogs(server.logs().stdout, server.logs().stderr)

    const client = await connectDshRpc(server.url)
    const { status, preferences, diagnostics } = await client.waitReady()
    assert.equal(status.authenticated, false, 'Isolated host must start signed out')
    assert.equal(typeof preferences.otherModels, 'string')
    assert.equal(Array.isArray(preferences.fetchProviderOrder), true)
    assert.equal(Array.isArray(preferences.fetchSources), true)
    assert.equal(typeof preferences.connectionMode, 'string')
    assert.equal(diagnostics.package, 'dsh-codex-subscription')
    assert.equal(diagnostics.version, candidatePkg.version)
    assert.deepEqual(diagnostics.issues, [], `Unexpected diagnostics issues: ${JSON.stringify(diagnostics.issues)}`)
    if (expectedDshVersion && diagnostics.runtime?.dsh) {
      assert.equal(diagnostics.runtime.dsh, expectedDshVersion)
    }

    // Exercise additional read-only RPC endpoints on the live server.
    for (const ep of ['storage/status', 'default-model/status', 'runtime/status', 'remote/status']) {
      const value = await client.rpc(ep, {})
      assert.ok(value && typeof value === 'object', `RPC ${ep} must return an object`)
    }

    console.log('\n# verify #286 fresh-install cordis.patch.yml and fetchProviderOrder/otherModels invariants')
    const patchPath = join(home, 'profiles', args.profile, 'cordis.patch.yml')
    const freshPatch = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : ''
    const freshWebFetchProvider = extractPatchFetchProvider(findPatchEntry(freshPatch, 'web'))
    assert.notEqual(
      freshWebFetchProvider,
      'codex-subscription-fetch-chain',
      'Fresh install must not hijack web.fetchProvider in cordis.patch.yml before Codex fetch is selected',
    )

    const nativeFetchSource = preferences.fetchSources.find(item => item.id === 'http' && item.available !== false)
      ?? preferences.fetchSources.find(item => item.id !== 'codex-subscription-fetch' && item.available !== false)
    assert.ok(nativeFetchSource, `Expected a native DSH fetch source in ${JSON.stringify(preferences.fetchSources)}`)

    const desiredOrder = ['codex-subscription-fetch', nativeFetchSource.id]
    await client.rpc('preferences/update', { otherModels: 'off', fetchProviderOrder: desiredOrder })
    const { preferences: updatedPrefs } = await client.waitReady()
    assert.equal(updatedPrefs.otherModels, 'off')
    assert.deepEqual(updatedPrefs.fetchProviderOrder, desiredOrder)

    const updatedPatch = readFileSync(patchPath, 'utf8')
    assert.equal(
      extractPatchFetchProvider(findPatchEntry(updatedPatch, 'web')),
      'codex-subscription-fetch-chain',
      'Switching fetchProviderOrder to include codex-subscription-fetch must activate codex-subscription-fetch-chain in cordis.patch.yml',
    )

    let chromeSummary = { skipped: true }
    if (!args.skipChrome) {
      console.log('\n# verify live Web UI in headless Chrome via CDP')
      chromeSummary = await runChromeUiVerification(server.url)
    }

    const stoppedLogs = await server.stop()
    server = undefined
    assertCleanLogs(stoppedLogs.stdout, stoppedLogs.stderr)

    console.log('\n# verify settings persistence across a full DSH server restart')
    server = await startDshWeb(runner, { profile: args.profile, env })
    const restartedClient = await connectDshRpc(server.url)
    const { preferences: persistedPrefs } = await restartedClient.waitReady()
    assert.equal(persistedPrefs.otherModels, 'off', 'otherModels did not persist across DSH restart')
    assert.deepEqual(persistedPrefs.fetchProviderOrder, desiredOrder, 'fetchProviderOrder did not persist across DSH restart')
    const restartedLogs = await server.stop()
    server = undefined
    assertCleanLogs(restartedLogs.stdout, restartedLogs.stderr)

    console.log('\n# verify real DSH WebRuntime.fetchReady("deepseek") with otherModels=off')
    const fetchReadyCheck = await verifyNonCodexFetchReady(runner, { profile: args.profile, env })
    if (fetchReadyCheck.checked) {
      assert.equal(fetchReadyCheck.selected, 'codex-subscription-fetch-chain')
      assert.equal(fetchReadyCheck.readyType, 'boolean')
      assert.equal(fetchReadyCheck.ready, true)
      assert.equal(fetchReadyCheck.hasReadFileStream, true, 'Host attachments service must expose readFileStream for native audio')
      assert.equal(fetchReadyCheck.hasFileRequestText, true, 'Host llm service must expose fileRequestText for native audio')
      if (expectedDshVersion && expectedDshVersion.startsWith('0.3.')) {
        assert.equal(fetchReadyCheck.hasModelControllerCatalog, true, 'DSH 0.3 host must expose modelController.catalog()')
        assert.equal(typeof fetchReadyCheck.modelControllerGroups, 'number', 'DSH 0.3 modelController.catalog() must return groups array')
      }
    }

    console.log('\n# verify clean removal and reinstall')
    await runDshCli(runner, ['plugin', '--profile', args.profile, 'remove', 'dsh-codex-subscription', '--reporter', 'append-only'], { env })
    assert.equal(readProfileDeps()['dsh-codex-subscription'], undefined, 'Plugin still recorded in profile package.json after removal')
    const afterRemoveRes = await runDshCli(runner, ['plugin', '--profile', args.profile, 'list', 'dsh-codex-subscription', '--depth', '0'], { env })
    const afterRemoveList = `${afterRemoveRes.stdout}\n${afterRemoveRes.stderr}`
    assert.equal(listPattern.test(afterRemoveList), false, `Plugin still listed after removal.\nLIST OUTPUT:\n${afterRemoveList}`)

    const afterRemoveDump = await runDshCli(runner, ['--profile', args.profile, '--dump-config'], { env })
    const filteredStderr = afterRemoveDump.stderr
      .split(/\r?\n/u)
      .filter(line => line.trim() && !/^dsh:\s+\[[^\r\n]+[\\/]cordis\.patch\.yml\]\s+patch:\s+entry\s+"codex-subscription"\s+not found$/u.test(line.trim()))
      .join('\n')
    assertCleanLogs(afterRemoveDump.stdout, filteredStderr)
    assert.equal(/id:\s*codex-subscription\b/u.test(afterRemoveDump.stdout), false, 'Bundle still composed after removal')

    await runDshCli(runner, ['plugin', '--profile', args.profile, 'add', packagePath, '--allow-build=@google/genai', '--allow-build=protobufjs', '--reporter', 'append-only'], { env })
    assert.equal(typeof readProfileDeps()['dsh-codex-subscription'], 'string', 'Reinstalled package must be recorded in profile package.json')
    const reinstallRes = await runDshCli(runner, ['plugin', '--profile', args.profile, 'list', 'dsh-codex-subscription', '--depth', '0'], { env })
    const reinstallList = `${reinstallRes.stdout}\n${reinstallRes.stderr}`.trim()
    if (reinstallList) {
      assert.equal([...reinstallList.matchAll(listPattern)].length, 1, `Reinstalled package must appear once in list output.\nLIST OUTPUT:\n${reinstallList}`)
    }

    console.log('\nOFFICIAL HOST ACCEPTANCE PASSED:')
    console.log(JSON.stringify({
      package: `${candidatePkg.name}@${candidatePkg.version}`,
      dshVersion: expectedDshVersion ?? null,
      profile: args.profile,
      nativeFetchSource: nativeFetchSource.id,
      fetchReadyCheck,
      chrome: chromeSummary,
    }, null, 2))
  } finally {
    await server?.stop().catch(() => {})
    if (args.keep) {
      console.log(`kept isolated workspace: ${work}`)
    } else {
      await removeDirWithRetry(work)
    }
  }
}

await main()
