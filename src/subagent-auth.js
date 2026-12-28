import { PassThrough } from 'node:stream'

const AUTH_ERROR = 'Codex subscription authorization failed; check the selected account'
const STDERR_TAIL = 4000
const REFRESH_TIMEOUT_MS = 30_000

/** The last "Error:" line Codex printed while starting, so a failed start says why. */
export function startFailureReason(stderr) {
  const lines = String(stderr).split(/\r?\n/u).map(line => line.trim()).filter(Boolean)
  const line = [...lines].reverse().find(entry => /^error\b/iu.test(entry)) ?? lines.at(-1)
  return line === undefined ? undefined : line.replace(/^error:\s*/iu, '').slice(0, 300)
}

/** Keep refresh rotation in the plugin's existing serialized credential store. */
export async function createSubagentTokens({ resolveAuth, store, refresh, signal, vault, withAccount = (_id, fn) => fn() }) {
  signal.throwIfAborted()
  await resolveAuth({ signal })
  const initial = await store.read('openai-codex', { signal })
  if (initial?.type !== 'oauth' || !initial.accountId || !initial.access) throw new Error(AUTH_ERROR)
  const accountId = initial.accountId
  const vaultAccountId = vault ? await vault.accountForAccessToken(initial.access) : undefined
  if (vault && !vaultAccountId) throw new Error(AUTH_ERROR)
  let access = initial.access
  const getTokens = async (previousAccountId, forceRefresh = false) => {
    signal.throwIfAborted()
    if (previousAccountId !== undefined && previousAccountId !== accountId) throw new Error(AUTH_ERROR)
    let credential
    if (previousAccountId !== undefined || forceRefresh) {
      const rejectedAccess = access
      const refreshSignal = AbortSignal.any([signal, AbortSignal.timeout(REFRESH_TIMEOUT_MS)])
      const update = async current => {
        if (current?.accountId !== accountId) throw new Error(AUTH_ERROR)
        if (current.access !== rejectedAccess) return vaultAccountId ? undefined : current
        const next = await refresh(current, refreshSignal)
        if (next?.accountId !== accountId) throw new Error(AUTH_ERROR)
        return next
      }
      const waitWithSignal = (promise, abortSignal) => {
        if (!abortSignal) return promise
        if (abortSignal.aborted) return Promise.reject(abortSignal.reason)
        return new Promise((resolve, reject) => {
          const onAbort = () => reject(abortSignal.reason)
          abortSignal.addEventListener('abort', onAbort, { once: true })
          promise.then(
            value => { abortSignal.removeEventListener('abort', onAbort); resolve(value) },
            error => { abortSignal.removeEventListener('abort', onAbort); reject(error) },
          )
        })
      }
      credential = vaultAccountId
        ? await waitWithSignal(vault.modifyAccount(vaultAccountId, current => withAccount(vaultAccountId, () => update(current)), { signal: refreshSignal }), refreshSignal)
        : await waitWithSignal(store.modify('openai-codex', update, { signal: refreshSignal }), refreshSignal)
    } else {
      credential = vaultAccountId
        ? await vault.readAccount(vaultAccountId)
        : await store.read('openai-codex', { signal })
    }
    signal.throwIfAborted()
    if (credential?.accountId !== accountId || !credential.access) throw new Error(AUTH_ERROR)
    access = credential.access
    return { accessToken: access, chatgptAccountId: accountId }
  }
  getTokens.vaultAccountId = vaultAccountId
  return getTokens
}

/**
 * Authenticate the official DSH provider's private app-server connection.
 * DSH still owns framing, process containment, turns, tool approvals and disposal.
 * Only the documented external-auth handshake and thread policy are adapted.
 * No token is passed in argv, environment, logs or a second auth.json.
 */
export function authenticatedSubagentChild(child, { Transport, getTokens, thread, signal, watch }) {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const host = new Transport(stdin, stdout)
  const server = new Transport(child.stdout, child.stdin)
  let initialized = false
  let authenticated
  let stderr = ''
  child.stderr?.on?.('data', chunk => { stderr = (stderr + chunk).slice(-STDERR_TAIL) })
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    host.close()
    server.close()
    stdin.destroy()
    stdout.end()
  }
  const authorize = async (previousAccountId, refresh = false) => {
    try { return await getTokens(previousAccountId, refresh) } catch { throw new Error(AUTH_ERROR) }
  }
  const login = () => authenticated ??= (async () => {
    const tokens = await authorize()
    signal.throwIfAborted()
    try {
      return await server.request('account/login/start', { type: 'chatgptAuthTokens', ...tokens },
        AbortSignal.any([signal, AbortSignal.timeout(10_000)]))
    } catch { throw new Error(AUTH_ERROR) }
  })()
  host.onRequest(async (method, params) => {
    if (method === 'initialize') {
      let result
      try {
        result = await server.request(method, {
          ...params, capabilities: { ...params.capabilities, experimentalApi: true },
        }, signal)
      } catch (error) {
        if (signal.aborted) throw error
        await new Promise(resolve => setTimeout(resolve, 50))
        const reason = startFailureReason(stderr)
        throw reason === undefined ? error : new Error(`Codex subtask could not start: ${reason}`, { cause: error })
      }
      initialized = true
      return result
    }
    if (method === 'thread/start') {
      if (!initialized) throw new Error('Codex initialization incomplete')
      watch?.phase('nativeAuth')
      await login()
      watch?.phase('nativeStart')
      const result = await server.request(method, { ...params, ...thread }, signal)
      if (result.model !== thread.model) throw new Error('Codex did not apply the selected subtask model')
      const effort = thread.config?.model_reasoning_effort
      if (effort !== undefined && result.reasoningEffort !== effort) throw new Error('Codex did not apply the selected subtask reasoning effort')
      watch?.phase('task_waiting', { model: result.model, effort: result.reasoningEffort, verified: true })
      return result
    }
    return server.request(method, params, signal)
  })
  host.onNotification((method, params) => server.notify(method, params))
  server.onRequest((method, params) => method === 'account/chatgptAuthTokens/refresh'
    ? authorize(params.previousAccountId ?? undefined, true)
    : host.request(method, params, signal))
  server.onNotification((method, params) => {
    try { watch?.notify(method, params) } catch { /* Never interrupt protocol forwarding. */ }
    return host.notify(method, params)
  })
  host.start()
  server.start()
  child.done.then(close, close)
  return new Proxy(child, {
    get(target, key) {
      if (key === 'stdin') return stdin
      if (key === 'stdout') return stdout
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}
