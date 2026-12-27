import { fedrampHeaders } from './account-vault.js'
import { readSubscriptionCredentials } from './subscription-credentials.js'
import { USER_AGENT } from './version.js'

const LIMIT = 256 * 1024
const deadline = (parent, ms) => AbortSignal.any([parent, AbortSignal.timeout(ms)])

// Treat only a complete SSE event as proof. Never forward text, errors or credentials.
async function outcome(response, signal) {
  const reader = response.body?.getReader()
  const cancel = () => { void reader?.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    if (response.status === 429) return 'limited'
    if (response.status === 401) return 'renew'
    if (!response.ok || !reader) return 'unknown'
    const decoder = new TextDecoder()
    let buffer = '', bytes = 0
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done || (bytes += value.byteLength) > LIMIT) break
      buffer += decoder.decode(value, { stream: true })
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop()
      for (const event of events) {
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n')
        if (!data) continue
        const item = JSON.parse(data)
        if (item.type === 'response.completed') return 'completed'
        if (['response.failed', 'response.incomplete', 'error'].includes(item.type)) {
          const code = item.response?.error?.code ?? item.error?.code ?? item.code
          return ['usage_limit_reached', 'rate_limit_exceeded'].includes(code) ? 'limited' : 'unknown'
        }
      }
    }
    return 'unknown'
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}

export function createQuotaProbe({ vault, accountBinding, network, accountUsageReader }) {
  let running
  async function probe(id, parent) {
    const signal = deadline(parent, 45_000)
    let status = 'unknown', submitted = false
    try {
      const { catalog, resolveAuth, store } = accountBinding(id)
      if (!catalog.snapshotTime() || Date.now() - catalog.snapshotTime() > 300_000) await catalog.refresh({ signal })
      const models = catalog.getModels().filter(m => m.id !== 'gpt-reserve' && m.input?.includes('text'))
      const model = models.find(m => /mini|nano|luna/i.test(m.id)) ?? models[0]
      if (!model || !catalog.snapshotTime()) return { id, status }
      const { access, accountId } = await readSubscriptionCredentials(resolveAuth, opts => store.read('openai-codex', opts), signal)
      if (!access || !accountId) return { id, status: 'renew' }
      const effort = ['none', 'minimal', 'low'].find(level => Object.values(model.thinkingLevelMap ?? {}).includes(level))
      signal.throwIfAborted()
      submitted = true
      const response = await network.fetch('model', 'https://chatgpt.com/backend-api/codex/responses', {
        method: 'POST', redirect: 'error', signal,
        headers: { authorization: 'Bearer ' + access, 'chatgpt-account-id': accountId, ...fedrampHeaders(access),
          'user-agent': USER_AGENT, originator: 'pi', 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify({ model: model.id, store: false, stream: true, tools: [],
          ...(effort ? { reasoning: { effort } } : {}), instructions: 'Respond with OK only.',
          input: [{ role: 'user', content: [{ type: 'input_text', text: 'hihi' }] }] }),
      }, { accountId: id, requestFetch: true })
      status = await outcome(response, signal)
    } catch (error) {
      if (error?.code === 'ERR_PROXY_UNAVAILABLE') status = 'proxy'
    }
    parent.throwIfAborted()
    if (submitted) {
      try {
        const usage = await accountUsageReader.readAccount(id, { force: true, signal: deadline(parent, 20_000) })
        const windows = usage.rateLimits.find(row => row.id === 'codex')?.windows ?? []
        return { id, status, windows: windows.map(({ windowSeconds, remainingPercent, resetsAt }) => ({ windowSeconds, remainingPercent, ...(resetsAt === undefined ? {} : { resetsAt }) })) }
      } catch { parent.throwIfAborted() }
    }
    return { id, status }
  }

  return {
    cancel() { running?.abort() },
    async run(payload, signal) {
      const ids = payload?.ids
      if (running || payload?.confirmed !== true || Object.keys(payload).length !== 2 || !Array.isArray(ids)
        || !ids.length || ids.length > 4 || new Set(ids).size !== ids.length
        || ids.some(id => typeof id !== 'string' || !id)) throw new Error('Invalid or busy probe')
      running = new AbortController()
      const parent = AbortSignal.any([running.signal, signal, AbortSignal.timeout(70_000)].filter(Boolean))
      try {
        parent.throwIfAborted()
        const accounts = await vault.list()
        parent.throwIfAborted()
        if (!ids.every(id => accounts.some(row => row.id === id && !row.needsRenewal))) throw new Error('Unavailable account')
        const results = await Promise.all(ids.map(id => network.withAccount(id, () => probe(id, parent))))
        parent.throwIfAborted()
        return { results }
      } finally { running.abort(); running = undefined }
    },
  }
}
