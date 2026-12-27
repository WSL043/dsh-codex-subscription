// Headless Chrome over raw CDP (no playwright): one page, JS evaluation, mouse/text input,
// screenshots, init scripts, network failure tracking, and console errors/warnings/exceptions.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freePort, killProcessTree } from './dsh-host.mjs'

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

function resolveChromePath(chromePath) {
  if (chromePath) {
    if (!existsSync(chromePath)) throw new Error(`Chrome not found at ${chromePath}`)
    return chromePath
  }
  const found = candidates.find(path => existsSync(path))
  if (found === undefined) throw new Error('Chrome not found; set CHROME_PATH')
  return found
}

async function removeProfileWithRetry(profileDir, attempts = 10, delayMs = 150) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      rmSync(profileDir, { recursive: true, force: true })
      return
    } catch (error) {
      if (attempt === attempts - 1) return
      await new Promise(done => setTimeout(done, delayMs))
    }
  }
}

export async function launchChrome({ width = 1280, height = 800, captureWarnings = true, chromePath } = {}) {
  const chrome = resolveChromePath(chromePath)
  const port = await freePort()
  const profile = mkdtempSync(join(tmpdir(), 'ui-smoke-chrome-'))
  const child = spawn(chrome, [
    '--headless=new',
    '--mute-audio',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-gpu',
    '--hide-scrollbars',
    'about:blank',
  ], {
    stdio: 'ignore',
    windowsHide: true,
    detached: process.platform !== 'win32',
  })

  let exited = false
  const exitWaiters = []
  child.on('exit', code => {
    exited = true
    for (const done of exitWaiters.splice(0)) done(code)
  })
  const waitExit = (timeoutMs = 5000) => {
    if (exited) return Promise.resolve()
    return new Promise(done => {
      const timer = setTimeout(done, timeoutMs)
      exitWaiters.push(() => { clearTimeout(timer); done() })
    })
  }

  const wait = ms => new Promise(done => setTimeout(done, ms))
  let ws
  try {
    for (let index = 0; ; index++) {
      if (exited) throw new Error('Chrome exited before CDP became ready')
      try { await fetch(`http://127.0.0.1:${port}/json/version`); break } catch {
        if (index > 60) throw new Error('Chrome did not start')
        await wait(200)
      }
    }
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
    ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((done, reject) => {
      ws.addEventListener('open', done, { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
  } catch (error) {
    try { ws?.close() } catch {}
    if (child.pid) await killProcessTree(child.pid)
    await waitExit()
    await removeProfileWithRetry(profile)
    throw error
  }

  let id = 0
  const waiting = new Map()
  const problems = []
  const warnings = []
  const networkFailures = []
  const requests = new Map()

  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.id !== undefined && waiting.has(message.id)) {
      const resolveWait = waiting.get(message.id)
      waiting.delete(message.id)
      resolveWait(message)
      return
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails
      problems.push({
        kind: 'exception',
        text: String(detail.exception?.description ?? detail.text).split('\n')[0],
        url: detail.url ?? detail.stackTrace?.callFrames?.[0]?.url ?? '',
        at: Date.now(),
      })
    } else if (message.method === 'Runtime.consoleAPICalled') {
      const type = message.params.type
      const text = (message.params.args ?? []).map(arg => arg.value ?? arg.description ?? '').join(' ').split('\n')[0]
      const url = message.params.stackTrace?.callFrames?.[0]?.url ?? ''
      if (type === 'error') {
        problems.push({ kind: 'console.error', text, url, at: Date.now() })
      } else if (captureWarnings && type === 'warning') {
        warnings.push({ kind: 'console.warn', text, url, at: Date.now() })
      }
    } else if (message.method === 'Network.requestWillBeSent') {
      const { requestId, request } = message.params
      if (requestId && request?.url) {
        requests.set(requestId, request.url)
        if (requests.size > 500) {
          const oldest = requests.keys().next().value
          if (oldest !== undefined) requests.delete(oldest)
        }
      }
    } else if (message.method === 'Network.responseReceived') {
      const { requestId, response } = message.params
      if (response && response.status >= 500) {
        networkFailures.push({
          kind: 'http-error',
          status: response.status,
          url: response.url ?? requests.get(requestId) ?? '',
          at: Date.now(),
        })
      }
    } else if (message.method === 'Network.loadingFailed') {
      const { requestId, errorText, canceled } = message.params
      if (!canceled) {
        networkFailures.push({
          kind: 'request-failed',
          errorText: errorText ?? 'unknown',
          url: requests.get(requestId) ?? '',
          at: Date.now(),
        })
      }
    }
  })

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id
    waiting.set(n, message => message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result))
    ws.send(JSON.stringify({ id: n, method, params }))
  })

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })

  let closed = false
  const page = {
    send,
    wait,
    problems,
    warnings,
    networkFailures,
    async addInitScript(source) {
      return send('Page.addScriptToEvaluateOnNewDocument', { source })
    },
    async goto(url, { waitMs = 4000 } = {}) {
      await send('Page.navigate', { url })
      if (waitMs > 0) await wait(waitMs)
    },
    async eval(expression) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
      return result.result.value
    },
    async until(expression, timeout = 15_000, label = expression) {
      const end = Date.now() + timeout
      for (;;) {
        let value
        try { value = await page.eval(expression) } catch {}
        if (value) return value
        if (Date.now() > end) throw new Error(`timed out waiting for ${label}`)
        await wait(250)
      }
    },
    async click(x, y) {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
      }
    },
    /** Click the centre of the first element matching a selector whose text matches `text` (optional). */
    async clickElement(selector, text) {
      // Search focuses and scrolls its result on the next frame. Sticky tabs
      // can move between measuring the centre and sending the pointer events.
      const point = await page.eval(`(async () => {
        const want = ${JSON.stringify(text ?? null)}
        const find = () => [...document.querySelectorAll(${JSON.stringify(selector)})].find(n =>
          want === null || n.textContent.trim() === want || n.getAttribute('aria-label') === want)
        let previous, stable = 0
        const deadline = performance.now() + 3000
        while (performance.now() < deadline) {
          await new Promise(resolve => requestAnimationFrame(resolve))
          const el = find()
          if (!el) { previous = undefined; stable = 0; continue }
          if (el !== previous?.el) el.scrollIntoView({block:'nearest', behavior:'instant'})
          const r = el.getBoundingClientRect()
          const x = r.x + r.width / 2, y = r.y + r.height / 2
          const hit = document.elementFromPoint(x, y)
          if (hit && el.contains(hit) && el === previous?.el && x === previous.x && y === previous.y) {
            if (++stable === 2) return { x, y }
          } else stable = 0
          previous = { el, x, y }
        }
        return null
      })()`)
      if (point === null) throw new Error(`No stable, unobstructed target for ${selector}${text ? ` "${text}"` : ''}`)
      await page.click(point.x, point.y)
    },
    async key(key, code, keyCode) {
      for (const type of ['rawKeyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode })
      }
    },
    async shot(file) {
      const result = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(file, Buffer.from(result.data, 'base64'))
    },
    async close() {
      if (closed) return
      closed = true
      try { ws.close() } catch {}
      if (!exited && child.pid) {
        await killProcessTree(child.pid)
        await waitExit(5000)
      }
      await removeProfileWithRetry(profile)
    },
  }
  return page
}
