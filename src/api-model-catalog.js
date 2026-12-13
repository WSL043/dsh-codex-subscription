import { createHash } from 'node:crypto'

const fingerprint = key => key && createHash('sha256').update(key).digest('hex')

/** Verify the project without generating tokens. Never forward redirects, response bodies or arbitrary model metadata. */
export async function discoverApiModels(key, candidates, signal) {
  const timeout = AbortSignal.timeout(12_000)
  try {
    const response = await fetch('https://api.openai.com/v1/models', {
      method: 'GET', headers: { Authorization: `Bearer ${key}` }, redirect: 'error', cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      return { error: ({ 401: 'invalid', 403: 'forbidden', 429: 'limited' })[response.status] ?? 'network' }
    }
    const { data } = await response.json()
    if (!Array.isArray(data) || !data.every(item => typeof item?.id === 'string')) return { error: 'network' }
    const ids = new Set(data.map(item => item.id))
    return { models: candidates.filter(model => ids.has(model.id) && !model.id.includes('realtime')) }
  } catch { return { error: 'network' } }
}

/** Volatile, single-project snapshot. Keep compatible descriptors only, never a second copy of the secret. */
export function createApiCatalog(provider, changed) {
  let owner, error, authenticated = false, models = []
  const status = () => ({
    provider, configured: Boolean(owner), authenticated, models: models.map(({ id, name }) => ({ id, name })),
    ...(error && { error }),
  })
  return {
    getModels: () => models,
    matches: key => owner === fingerprint(key),
    status,
    publish(key, result = {}) {
      const next = fingerprint(key)
      // A transient outage may retain the same project's verified catalog, never another project's or a rejected key's.
      const keep = next === owner && ['network', 'limited'].includes(result.error)
      const notify = owner !== next || authenticated !== Boolean(result.models) && !keep || result.models !== undefined
      if (!keep) {
        models = result.models ?? []
        authenticated = result.models !== undefined
      }
      owner = next
      error = result.error
      if (notify) changed?.()
      return status()
    },
  }
}
