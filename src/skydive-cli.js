import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { open, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

// Only Wangnov/skydive-cli's Homebrew keg. Do not search the workspace, PATH or
// npm bins: other programs use the same executable name.
export async function locateSkydiveCli(prefixes = ['/opt/homebrew', '/usr/local']) {
  for (const prefix of prefixes) {
    try {
      const file = await realpath(`${prefix}/opt/skydive-cli/bin/skydive`)
      const cellar = `${prefix}/Cellar/skydive-cli/`
      if (!file.startsWith(cellar) || !/^0[.]1[.]1(?:_[0-9]+)?\/bin\/skydive$/u.test(file.slice(cellar.length))) continue
      const info = await stat(file)
      if (info.isFile() && [0, process.getuid()].includes(info.uid) && !(info.mode & 0o022) && (info.mode & 0o111)) return file
    } catch { /* Missing or unreadable keg. */ }
  }
}

const run = promisify(execFile)
const unknown = 'Skydive may still be running. Check the desktop or use Stop in Skydive. Do not resubmit automatically.'

export function createSkydiveCli({ execute = run, locate = locateSkydiveCli, home = homedir() } = {}) {
  async function call(args, signal) {
    signal.throwIfAborted()
    const program = await locate()
    signal.throwIfAborted()
    if (!program) throw new Error('Expected a trusted Homebrew installation of wangnov/tap/skydive-cli 0.1.1 on the Mac running DSH.')
    let stdout, code = 0
    try {
      const result = await execute(program, args, {
        signal, shell: false, cwd: home, env: { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
        timeout: args[0] === 'status' ? 10_000 : 105_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024,
      })
      stdout = result.stdout
    } catch (error) {
      signal.throwIfAborted()
      // Never forward execFile errors: they include the task, command and stderr.
      code = error.code
      stdout = error.stdout
    }
    signal.throwIfAborted()
    let reply
    try { reply = JSON.parse(stdout) } catch {}
    return { code, reply }
  }

  async function status(signal) {
    const { code, reply } = await call(['status'], signal)
    if (code !== 0 || !['idle', 'active', 'working', 'unknown'].includes(reply?.state)
      || typeof reply.composer !== 'boolean' || typeof reply.screen_access !== 'boolean') {
      throw new Error('Cannot read Skydive status. Open one Skydive instance in ChatGPT for Mac and check Accessibility and Screen Recording permissions for the host and Skydive.')
    }
    return { state: reply.state, composer: reply.composer, screen_access: reply.screen_access }
  }

  async function submit({ action, task, target }, attachments, signal) {
    const args = action === 'frame' ? ['frame', target, task] : ['run', task]
    const { code, reply } = await call(args, signal)
    if (typeof reply?.id !== 'string' || !/^ZK[0-9]{6}$/u.test(reply.id)) throw new Error(unknown)
    const { id, state } = reply
    if (code === 2 && ['unconfirmed', 'timeout', 'window_unavailable', 'capture_failed'].includes(state)) {
      return { id, state, warning: unknown }
    }
    if (code === 0 && action === 'run' && state === 'result' && reply.source === 'overlay_ocr'
      && typeof reply.text === 'string' && reply.text.trim()) {
      return { id, state, source: 'overlay_ocr', text: reply.text }
    }
    if (code === 0 && action === 'frame' && state === 'frame_ready' && reply.source === 'macos_snapshot' && reply.target === target) {
      try {
        const image = await saveFrame(reply, home, attachments, signal)
        return { id, state, target, image }
      } catch {
        signal.throwIfAborted()
        throw new Error(`Could not attach the Skydive window image. ${unknown}`)
      }
    }
    throw new Error(unknown)
  }
  return { status, submit }
}

// A CLI response is not authorization to read an arbitrary file. Only consume
// the fresh task’s regular PNG inside the CLI cache, never a cached result ID.
async function saveFrame(reply, home, attachments, signal) {
  const dir = join(home, 'Library', 'Application Support', 'SkydiveAXCLI')
  const path = join(dir, `${reply.id}.png`)
  if (reply.path !== path || await realpath(dir) !== dir) throw new Error('Invalid Skydive image path')
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    const limits = attachments.imageLimits
    const limit = Math.min(limits.maxImageBytes, limits.maxMessageImageBytes, 20 * 1024 * 1024)
    if (!info.isFile() || info.nlink !== 1 || !(info.size > 8 && info.size <= limit)) throw new Error('Invalid Skydive image size')
    const data = Buffer.alloc(info.size)
    if ((await file.read(data)).bytesRead !== info.size || !data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
      throw new Error('Invalid Skydive PNG')
    }
    signal.throwIfAborted()
    return await attachments.saveImage({ data, mediaType: 'image/png', name: 'skydive-window.png' })
  } finally { await file.close() }
}
