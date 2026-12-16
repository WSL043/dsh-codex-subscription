// Read-only git for the phone's changes view. The phone asks the host to run git commands in a
// conversation's folder; only a short list of read-only subcommands is run, with a fixed prefix
// that turns off every way git could run something from the repository's own configuration.

import { execFile } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, relative, sep } from 'node:path'
import { localFolder } from './remote-control-dsh.js'

const DEFAULT_TIMEOUT_MS = 15_000
const MAX_TIMEOUT_MS = 30_000
const DEFAULT_OUTPUT_BYTES = 1024 * 1024
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024

// Subcommands whose every form only reads. `branch`, `remote` and `symbolic-ref` can write, so they are matched exactly below.
const READ_ONLY = new Set(['status', 'diff', 'rev-parse', 'ls-files', 'show', 'log', 'rev-list', 'merge-base', 'diff-tree', 'ls-tree', 'cat-file', 'describe', 'shortlog', 'blame', 'diff-files', 'diff-index', 'for-each-ref', 'count-objects'])
const EXACT = [['branch', '--show-current'], ['remote'], ['remote', '-v'], ['symbolic-ref', 'HEAD'], ['symbolic-ref', '--short', 'HEAD'], ['symbolic-ref', '-q', 'HEAD']]
// Options that write a file, run a program or reach out, whatever the subcommand.
const FORBIDDEN = /^(?:-o$|--output(?:=|$)|--ext-diff|--textconv|--exec|--upload-pack|--receive-pack|--git-dir|--work-tree|--namespace|--super-prefix|--open-files-in-pager|-O|--paginate|-c$|-C$|--config)/u
const TEXTUAL = new Set(['diff', 'show', 'log', 'blame', 'diff-tree', 'diff-files', 'diff-index'])

const MOBILE_HOME_SCRIPT = '(Resolve-Path -LiteralPath $HOME).Path'
const DESKTOP_WINDOWS_HOME_SCRIPT = '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); @{ homeDirectory = $env:USERPROFILE; localAppData = $env:LOCALAPPDATA } | ConvertTo-Json -Compress'
const DESKTOP_UNIX_HOME_COMMAND = ['/bin/sh', '-c', 'printf "%s" "$HOME"']

/**
 * The mobile folder picker and Codex Desktop's remote workspace reader ask the host for its home folder
 * with fixed one-line probes. Nothing is spawned for them: when the request matches one of those exact
 * probes, the answer is built in memory from this machine's home directory.
 */
export function homeFolderAnswer(command, home = homedir(), localAppData = process.env.LOCALAPPDATA) {
  if (!Array.isArray(command) || command.some(part => typeof part !== 'string')) return undefined
  if (command.length === 3 && DESKTOP_UNIX_HOME_COMMAND.every((part, index) => command[index] === part)) {
    return { exitCode: 0, stdout: home, stderr: '' }
  }
  if (command.length !== 5) return undefined
  const [exe, ...flags] = command
  if (!/^(?:powershell|pwsh)(?:\.exe)?$/iu.test(basename(exe))) return undefined
  if (flags[0] !== '-NoProfile' || flags[1] !== '-NonInteractive' || flags[2] !== '-Command') return undefined
  if (flags[3] === MOBILE_HOME_SCRIPT) return { exitCode: 0, stdout: `${home}\r\n`, stderr: '' }
  if (flags[3] === DESKTOP_WINDOWS_HOME_SCRIPT) {
    return { exitCode: 0, stdout: `${JSON.stringify({ homeDirectory: home, localAppData: localAppData ?? null })}\r\n`, stderr: '' }
  }
  return undefined
}

/** The argv to run for a phone request, or a reason it is refused. */
export function gitArguments(command) {
  if (!Array.isArray(command) || command.length < 2 || command.some(part => typeof part !== 'string' || part.length > 4096 || part.includes('\0'))) return { error: 'not a git command' }
  if (!/^git(?:\.exe)?$/iu.test(basename(command[0]))) return { error: 'only git is available' }
  let rest = command.slice(1)
  if (rest[0] === '--no-pager') rest = rest.slice(1)
  const [subcommand, ...args] = rest
  if (subcommand === undefined) return { error: 'no git subcommand' }
  if (args.some(arg => FORBIDDEN.test(arg))) return { error: `option not allowed with git ${subcommand}` }
  const exact = EXACT.some(form => form.length === rest.length && form.every((part, index) => part === rest[index]))
    || (subcommand === 'symbolic-ref' && args.length === 2 && args[0] === '--short' && /^refs\/remotes\/[^\0\r\n]+\/HEAD$/u.test(args[1]))
  if (!READ_ONLY.has(subcommand) && !exact) return { error: `git ${subcommand} is not available` }
  const safe = TEXTUAL.has(subcommand) ? ['--no-ext-diff', '--no-textconv'] : []
  return { argv: ['-c', 'core.fsmonitor=false', '-c', 'core.pager=cat', '-c', 'diff.external=', '--no-pager', subcommand, ...safe, ...args] }
}

const inside = (folder, root) => {
  try {
    const path = relative(realpathSync.native(root), folder)
    return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
  } catch { return false }
}

/**
 * @param {{ command: string[], cwd?: string, timeoutMs?: number, outputBytesCap?: number, tty?: boolean, streamStdin?: boolean, streamStdoutStderr?: boolean }} params
 * @param {{ folders: string[], run?: typeof execFile }} options folders: the conversation folders git may run in
 */
export function runGit(params, { folders, run = execFile }) {
  const parsed = gitArguments(params?.command)
  if (parsed.error) return Promise.reject(Object.assign(new Error(parsed.error), { code: 'not-allowed' }))
  if (params.tty || params.streamStdin || params.streamStdoutStderr) return Promise.reject(Object.assign(new Error('streaming is not available'), { code: 'not-allowed' }))
  let cwd = localFolder(params.cwd)
  // Git reports physical paths. Resolve both sides, including Windows short names
  // and junctions, and execute at the validated physical directory.
  try { cwd = cwd && realpathSync.native(cwd) } catch { cwd = undefined }
  if (!cwd || !folders.some(root => inside(cwd, root))) return Promise.reject(Object.assign(new Error('git only runs in a DSH conversation folder'), { code: 'not-allowed' }))
  const timeout = Math.min(Number.isFinite(params.timeoutMs) && params.timeoutMs > 0 ? params.timeoutMs : DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS)
  const cap = Math.min(Number.isInteger(params.outputBytesCap) && params.outputBytesCap > 0 ? params.outputBytesCap : DEFAULT_OUTPUT_BYTES, MAX_OUTPUT_BYTES)
  const env = { ...process.env, GIT_LITERAL_PATHSPECS: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', GIT_EXTERNAL_DIFF: '', GIT_ASKPASS: '', GCM_INTERACTIVE: 'never' }
  return new Promise(resolvePromise => {
    run('git', parsed.argv, { cwd, env, timeout, maxBuffer: cap, windowsHide: true, encoding: 'utf8' }, (error, stdout, stderr) => {
      const exitCode = error ? (typeof error.code === 'number' ? error.code : 1) : 0
      resolvePromise({ exitCode, stdout: String(stdout ?? '').slice(0, cap), stderr: error && typeof error.code !== 'number' ? String(error.message).slice(0, 500) : String(stderr ?? '').slice(0, cap) })
    })
  })
}
