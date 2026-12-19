import { execFile as execFileCallback, spawn as spawnProcess } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFileCallback)
const DEFAULT_HELPER_SOURCE = fileURLToPath(new URL('../native/macos-skydive-helper.swift', import.meta.url))
const CLEAN_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'
const MAX_STDOUT_BYTES = 64 * 1024
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex')

const UNKNOWN_OUTCOME = 'Skydive may still be running. Check the Mac desktop or click Stop in Skydive before trying again. Do not resubmit automatically.'
const STOPPED_UNCERTAIN = 'Skydive timed out and was asked to stop. Check the Mac desktop before trying again. Do not resubmit automatically.'

function makeAbortError(reason) {
  if (reason instanceof Error && reason.name === 'AbortError') return reason
  return Object.assign(new Error('Skydive operation was cancelled'), { name: 'AbortError', code: 'ABORT_ERR' })
}

async function isTrustedExecutable(filePath, currentUid, platform) {
  try {
    const info = await lstat(filePath)
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) return false
    if (platform === 'win32') return info.size > 0
    return info.uid === currentUid && (info.mode & 0o077) === 0 && (info.mode & 0o100) !== 0
  } catch {
    return false
  }
}

async function ensureSecureCacheDir(rawDir, currentUid, platform) {
  await mkdir(rawDir, { recursive: true, mode: 0o700 })
  const preInfo = await lstat(rawDir)
  if (!preInfo.isDirectory() || preInfo.isSymbolicLink()) {
    throw new Error('Skydive native cache path must be a regular directory')
  }
  const canonical = await realpath(rawDir)
  if (platform !== 'win32') {
    if (preInfo.uid !== currentUid) {
      throw new Error('Skydive native cache directory is not owned by the current user')
    }
    if ((preInfo.mode & 0o077) !== 0) {
      await chmod(canonical, 0o700)
    }
    const postInfo = await lstat(canonical)
    if (!postInfo.isDirectory() || postInfo.isSymbolicLink() || postInfo.uid !== currentUid || (postInfo.mode & 0o077) !== 0) {
      throw new Error('Skydive native cache directory permissions could not be secured')
    }
  }
  return canonical
}

export function createSkydiveHelperBuilder({
  sourcePath = DEFAULT_HELPER_SOURCE,
  cacheRoot,
  home = homedir(),
  compile = execFileAsync,
  platform = process.platform,
  getuid = () => process.getuid?.() ?? 0,
} = {}) {
  const inflight = new Map()
  const targetCacheRoot = cacheRoot ?? join(home, 'Library', 'Caches', 'dsh-codex-subscription', 'skydive-native')

  return async function resolveHelper(signal) {
    signal?.throwIfAborted?.()
    const currentUid = getuid()
    const cacheDir = await ensureSecureCacheDir(targetCacheRoot, currentUid, platform)
    const source = await readFile(sourcePath)
    const digest = createHash('sha256').update(source).digest('hex').slice(0, 24)
    const binaryName = `macos-skydive-helper-${digest}`
    const binaryPath = join(cacheDir, binaryName)

    if (await isTrustedExecutable(binaryPath, currentUid, platform)) {
      return { binaryPath, cacheDir }
    }

    let pending = inflight.get(binaryPath)
    if (!pending) {
      pending = (async () => {
        if (await isTrustedExecutable(binaryPath, currentUid, platform)) {
          return { binaryPath, cacheDir }
        }
        const tempPath = join(cacheDir, `${binaryName}.tmp-${process.pid}-${randomUUID()}`)
        try {
          await compile('/usr/bin/xcrun', ['swiftc', '-O', '-o', tempPath, sourcePath], {
            shell: false,
            cwd: cacheDir,
            env: { HOME: home, PATH: CLEAN_PATH, TMPDIR: cacheDir },
            timeout: 90_000,
            maxBuffer: 256 * 1024,
          })
          await chmod(tempPath, 0o700)
          await rename(tempPath, binaryPath)
          if (!(await isTrustedExecutable(binaryPath, currentUid, platform))) {
            throw new Error('Compiled Skydive helper failed integrity checks')
          }
          const entries = await readdir(cacheDir).catch(() => [])
          await Promise.all(entries.map(name => {
            if (name === binaryName || !name.startsWith('macos-skydive-helper-') || name.includes('.tmp-')) return undefined
            return rm(join(cacheDir, name), { force: true }).catch(() => {})
          }))
          return { binaryPath, cacheDir }
        } catch {
          await rm(tempPath, { force: true }).catch(() => {})
          throw new Error('Cannot build the native macOS Skydive helper. Install Xcode Command Line Tools (`xcode-select --install`) on the Mac running DSH.')
        }
      })().finally(() => {
        inflight.delete(binaryPath)
      })
      inflight.set(binaryPath, pending)
    }

    if (!signal) return pending
    let onAbort
    const abortPromise = new Promise((_, reject) => {
      onAbort = () => reject(makeAbortError(signal.reason))
      signal.addEventListener('abort', onAbort, { once: true })
    })
    try {
      return await Promise.race([pending, abortPromise])
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
  }
}

function defaultSpawnRunner(spawnImpl = spawnProcess) {
  return function runHelper(program, args, { cwd, env, signal, timeoutMs, watchStdin = false }) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(makeAbortError(signal.reason))
        return
      }
      const child = spawnImpl(program, args, {
        cwd,
        env,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      if (!watchStdin) {
        try { child.stdin.end() } catch {}
      }

      const chunks = []
      let totalBytes = 0
      let overflow = false
      let settled = false
      let timedOut = false
      let termTimer
      let killTimer

      const requestGracefulStop = () => {
        try { child.stdin.end() } catch {}
        if (!termTimer) {
          termTimer = setTimeout(() => {
            try { child.kill('SIGTERM') } catch {}
            killTimer = setTimeout(() => {
              try { child.kill('SIGKILL') } catch {}
            }, 1_000)
            killTimer.unref?.()
          }, watchStdin ? 3_200 : 250)
          termTimer.unref?.()
        }
      }

      const onAbort = () => requestGracefulStop()
      signal?.addEventListener('abort', onAbort, { once: true })

      const deadlineTimer = setTimeout(() => {
        timedOut = true
        requestGracefulStop()
      }, timeoutMs)
      deadlineTimer.unref?.()

      const cleanupTimers = () => {
        clearTimeout(deadlineTimer)
        clearTimeout(termTimer)
        clearTimeout(killTimer)
        signal?.removeEventListener('abort', onAbort)
      }

      child.stdout?.on('data', chunk => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        totalBytes += buf.length
        if (totalBytes > MAX_STDOUT_BYTES) {
          overflow = true
          try { child.kill('SIGKILL') } catch {}
          return
        }
        chunks.push(buf)
      })
      child.stdout?.on('error', () => {})
      child.stdin?.on('error', () => {})
      child.stderr?.on('error', () => {})
      child.stderr?.resume()

      child.on('error', () => {
        if (settled) return
        settled = true
        cleanupTimers()
        if (signal?.aborted) reject(makeAbortError(signal.reason))
        else resolve({ code: 1, stdout: '', timedOut, aborted: false })
      })

      child.on('close', (code, exitSignal) => {
        if (settled) return
        settled = true
        cleanupTimers()
        const stdout = overflow ? '' : Buffer.concat(chunks).toString('utf8')
        resolve({
          code: typeof code === 'number' ? code : (exitSignal ? 2 : 1),
          stdout,
          timedOut,
          aborted: Boolean(signal?.aborted),
        })
      })
    })
  }
}

export function createSkydiveCli({
  run,
  spawn,
  resolveHelper,
  sourcePath = DEFAULT_HELPER_SOURCE,
  cacheRoot,
  home = homedir(),
  compile,
  platform = process.platform,
} = {}) {
  const ensureHelper = resolveHelper ?? createSkydiveHelperBuilder({
    sourcePath,
    cacheRoot,
    home,
    compile,
    platform,
  })
  const execute = run ?? defaultSpawnRunner(spawn)

  async function invoke(args, signal, { scratchDir, watchStdin = false, timeoutMs = 10_000 } = {}) {
    signal?.throwIfAborted?.()
    const { binaryPath, cacheDir } = await ensureHelper(signal)
    signal?.throwIfAborted?.()
    const env = {
      HOME: home,
      PATH: CLEAN_PATH,
      SKYDIVE_HELPER_LOCK: join(cacheDir, 'dispatch.lock'),
      ...(scratchDir ? { SKYDIVE_HELPER_SCRATCH: scratchDir } : {}),
      ...(watchStdin ? { SKYDIVE_WATCH_STDIN: '1' } : {}),
    }
    const outcome = await execute(binaryPath, args, {
      cwd: home,
      env,
      signal,
      timeoutMs,
      watchStdin,
    })
    let reply
    try {
      reply = JSON.parse(outcome.stdout)
    } catch {}
    return {
      code: outcome.code ?? 0,
      reply,
      timedOut: Boolean(outcome.timedOut),
      aborted: Boolean(outcome.aborted || signal?.aborted),
    }
  }

  async function status(signal) {
    const { code, reply, aborted } = await invoke(['status'], signal, { timeoutMs: 10_000 })
    if (aborted) throw makeAbortError(signal?.reason)
    if (
      code !== 0
      || !['idle', 'active', 'working', 'unknown'].includes(reply?.state)
      || typeof reply.composer !== 'boolean'
      || typeof reply.screen_access !== 'boolean'
    ) {
      throw new Error('Cannot read Skydive status. Open one official Skydive instance in ChatGPT for Mac and check Accessibility and Screen Recording permissions on the host Mac.')
    }
    return { state: reply.state, composer: reply.composer, screen_access: reply.screen_access }
  }

  async function stop(signal) {
    const { code, reply, aborted } = await invoke(['stop'], signal, { timeoutMs: 8_000 })
    if (aborted) throw makeAbortError(signal?.reason)
    if ((code === 0 || code === 2) && typeof reply?.stopped === 'boolean' && typeof reply?.state === 'string') {
      return { stopped: reply.stopped, state: reply.state }
    }
    throw new Error('Could not confirm that Skydive stopped. Check Skydive on the Mac desktop.')
  }

  async function bestEffortStop() {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 4_000)
      timer.unref?.()
      try {
        await invoke(['stop'], controller.signal, { timeoutMs: 4_000 })
      } finally {
        clearTimeout(timer)
      }
    } catch {}
  }

  async function submit({ action, task, target }, attachments, signal) {
    signal?.throwIfAborted?.()
    const { cacheDir } = await ensureHelper(signal)
    signal?.throwIfAborted?.()

    const rawScratch = await mkdtemp(join(cacheDir, 'task-'))
    await chmod(rawScratch, 0o700).catch(() => {})
    const scratchDir = await realpath(rawScratch)
    try {
      const framePath = action === 'frame' ? join(scratchDir, 'window.png') : undefined
      const args = action === 'frame' ? ['frame', target, framePath, task] : ['run', task]
      const { code, reply, aborted, timedOut } = await invoke(args, signal, {
        scratchDir,
        watchStdin: true,
        timeoutMs: 105_000,
      })

      if (aborted || signal?.aborted) {
        if (reply?.stopped !== true) await bestEffortStop()
        throw makeAbortError(signal?.reason)
      }
      if (timedOut && !reply) {
        await bestEffortStop()
        throw new Error(STOPPED_UNCERTAIN)
      }
      if (typeof reply?.id !== 'string' || !/^ZK[0-9]{6}$/u.test(reply.id)) {
        throw new Error(UNKNOWN_OUTCOME)
      }
      const { id, state } = reply
      if (code === 2 && ['unconfirmed', 'timeout', 'window_unavailable', 'capture_failed'].includes(state)) {
        const stoppedNote = reply.stopped === true ? STOPPED_UNCERTAIN : UNKNOWN_OUTCOME
        return {
          id,
          state,
          ...(typeof reply.stopped === 'boolean' ? { stopped: reply.stopped } : {}),
          warning: state === 'timeout' && reply.stopped === true ? stoppedNote : UNKNOWN_OUTCOME,
        }
      }
      if (
        code === 0
        && action === 'run'
        && state === 'result'
        && reply.source === 'overlay_ocr'
        && typeof reply.text === 'string'
        && reply.text.trim()
      ) {
        return { id, state, source: 'overlay_ocr', text: reply.text }
      }
      if (
        code === 0
        && action === 'frame'
        && state === 'frame_ready'
        && reply.source === 'macos_snapshot'
        && reply.target === target
      ) {
        try {
          const image = await importEphemeralFrame(reply, scratchDir, framePath, attachments, signal)
          return { id, state, target, image }
        } catch (error) {
          if (signal?.aborted || error?.name === 'AbortError') throw makeAbortError(signal?.reason)
          throw new Error(`Could not attach the Skydive window image. ${UNKNOWN_OUTCOME}`)
        }
      }
      throw new Error(UNKNOWN_OUTCOME)
    } finally {
      await rm(scratchDir, { recursive: true, force: true }).catch(() => {})
    }
  }

  return { status, stop, submit }
}

export async function importEphemeralFrame(reply, scratchDir, expectedPath, attachments, signal) {
  if (reply.path !== expectedPath || (await realpath(scratchDir)) !== scratchDir) {
    throw new Error('Invalid Skydive image path')
  }
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
  const handle = await open(expectedPath, flags)
  try {
    const info = await handle.stat()
    const limits = attachments.imageLimits
    const limit = Math.min(limits.maxImageBytes, limits.maxMessageImageBytes, 20 * 1024 * 1024)
    if (!info.isFile() || info.nlink !== 1 || !(info.size > 8 && info.size <= limit)) {
      throw new Error('Invalid Skydive image size')
    }
    const data = Buffer.alloc(info.size)
    const { bytesRead } = await handle.read(data, 0, info.size, 0)
    if (bytesRead !== info.size || !data.subarray(0, 8).equals(PNG_SIGNATURE)) {
      throw new Error('Invalid Skydive PNG')
    }
    signal?.throwIfAborted?.()
    return await attachments.saveImage({ data, mediaType: 'image/png', name: 'skydive-window.png' })
  } finally {
    await handle.close()
  }
}
