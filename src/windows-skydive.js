import { execFile, spawn } from 'node:child_process'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { importEphemeralFrame } from './skydive-cli.js'

const source = fileURLToPath(new URL('../native/windows-skydive-helper.cs', import.meta.url))
const warning = 'Result not confirmed. Check Skydive and use Stop if necessary. Never resubmit automatically.'
const execute = promisify(execFile)

// Compile from this package only, in a fresh private temporary directory. No
// downloaded binaries, persisted executable cache or task text on argv.
export async function withWindowsHelper(work) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'dsh-skydive-')))
  try {
    const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows'
    const framework = join(systemRoot, 'Microsoft.NET', process.arch === 'ia32' ? 'Framework' : 'Framework64', 'v4.0.30319')
    const binary = join(dir, 'bridge.exe')
    const references = ['UIAutomationClient', 'UIAutomationTypes', 'WindowsBase'].map(name => '/r:' + join(framework, 'WPF', name + '.dll'))
    await execute(join(framework,'csc.exe'), ['/nologo', '/codepage:65001', '/r:System.Web.Extensions.dll',
      ...references, '/out:' + binary, source], {cwd:dir, windowsHide:true, timeout:30000}).catch(() => {
      throw new Error('Windows Skydive requires the .NET Framework compiler and Windows UI Automation.')
    })
    return await work(binary, dir)
  } finally { await rm(dir, {recursive:true, force:true, maxRetries:3}).catch(()=>{}) }
}

export function runWindowsHelper(binary, args, task, signal) {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide:true, shell:false, stdio:['pipe','pipe','ignore'] })
    let output = '', kill
    const cancel = () => {
      if (kill) return
      child.stdin.end()
      kill = setTimeout(() => child.kill(), 4500)
    }
    const timer = setTimeout(cancel, task ? 98000 : args[0] === 'await-focus' ? 16000 : 8000)
    const clean = () => {
      clearTimeout(timer)
      clearTimeout(kill)
      signal?.removeEventListener('abort',cancel)
    }
    child.stdin.on('error', () => {})
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      if (output.length + chunk.length > 65536) { output = ''; cancel(); return }
      output += chunk
    })
    child.once('error', () => { clean(); reject(new Error('Windows Skydive helper unavailable')) })
    child.once('close', code => {
      clean()
      try { if (code === 0) { resolve(JSON.parse(output)); return } } catch {}
      resolve({state:'unconfirmed'})
    })
    signal?.addEventListener('abort', cancel, {once:true})
    if (signal?.aborted) cancel()
    else if (task) child.stdin.write(task + '\n')
    else child.stdin.end()
  })
}

// The settings page can only ask for readiness. Never wait for focus, activate
// a window, return window contents or forward RPC arguments to the helper.
export function createSkydiveProbe(settings, cli = createWindowsSkydive()) {
  let checking = false
  return async signal => {
    if (checking || settings.get().skydive !== 'on') return 'unknown'
    checking = true
    try {
      const result = await cli.status(signal)
      if (settings.get().skydive !== 'on') return 'unknown'
      return ['not_running','multiple_instances','working','ready','composer_unavailable','focus_required'].includes(result?.reason)
        ? result.reason : 'unknown'
    } finally { checking = false }
  }
}

export function createWindowsSkydive({ helper = withWindowsHelper, run = runWindowsHelper } = {}) {
  let active
  return {
    async status(signal, awaitFocus = false) {
      signal?.throwIfAborted()
      const result = await helper(binary => run(binary, [awaitFocus ? 'await-focus' : 'status'], undefined, signal))
      signal?.throwIfAborted()
      const idle = result.state === 'idle' && result.composer === true
      return {state: idle ? 'idle' : ['working','unavailable'].includes(result.state) ? result.state : 'unknown',
        ...(['not_running','multiple_instances','working','ready','composer_unavailable','focus_required'].includes(result.reason) ? {reason:result.reason} : {}),
        composer: result.composer === true, screen_access:'unverified', platform:'win32'}
    },
    async stop(signal) {
      signal?.throwIfAborted()
      if (!active) return {state:'no_owned_task',stopped:false}
      active.controller.abort()
      const outcome = await active.result.catch(() => null)
      return outcome?.stopped === true ? {state:'idle',stopped:true} : {state:'unconfirmed',stopped:false,warning}
    },
    async submit({action,task,target}, attachments, signal) {
      if (active) throw new Error('Windows Skydive is busy')
      const controller = new AbortController()
      const current = {controller}
      const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
      active = current
      try {
        current.result = helper(async (binary, dir) => {
          combined.throwIfAborted()
          const file = join(dir,'window.png')
          const receipt = await run(binary, action === 'frame' ? [action,target,file] : [action], task, combined)
          if (combined.aborted) return {state:'cancelled',stopped:receipt.stopped === true}
          if (/^DSH[a-f0-9]{12}$/u.test(receipt.id)) {
            if (action === 'run' && receipt.state === 'result' && receipt.source === 'windows_uia' && typeof receipt.text === 'string' && receipt.text.trim() && receipt.text.length <= 1600)
              return {id:receipt.id,state:'result',source:'windows_uia',text:receipt.text}
            if (action === 'frame' && receipt.state === 'frame_ready') {
              const image = await importEphemeralFrame({path:file},dir,file,attachments,combined)
              return {id:receipt.id,state:'frame_ready',target,image}
            }
          }
          return {state:['window_unavailable','busy','capture_failed','unavailable'].includes(receipt.state) ? receipt.state : 'unconfirmed', stopped:receipt.stopped === true, warning}
        })
        const result = await current.result
        combined.throwIfAborted()
        return result
      } finally { if (active === current) active = undefined }
    },
  }
}
