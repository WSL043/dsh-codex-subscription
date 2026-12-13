import { createHash } from 'node:crypto'

const fingerprint = key => key && createHash('sha256').update(key).digest('hex')

// /models returns IDs, not capabilities. Only infer Responses support for recognizable
// chat families; a broad `gpt-` prefix also admits image, speech, search and realtime APIs.
const chatRelease = /^gpt-([5-9]|[1-9]\d)(?:\.\d{1,3})?(?:-(astra|sol|terra|luna|mini|nano|pro|codex))?$/u
const snapshotDate = /-\d{4}-\d{2}-\d{2}$/u
const displayName = id => id.replace(/^gpt-/u, 'GPT-').replace(/-(astra|sol|terra|luna|healthcare|codex)\b/gu,
  (_, part) => ` ${part[0].toUpperCase()}${part.slice(1)}`)

/** Use local capabilities, never a local model ID or an inferred price, for an online-only release. */
function onlineRelease(id, sdk) {
  const base = id.replace(snapshotDate, '')
  const familyId = base.replace(/-healthcare$/u, '')
  const release = chatRelease.exec(familyId)
  let template = sdk.get(base)
  if (!template && release) {
    const [, major, family] = release
    const suffix = family ? `-${family}` : ''
    template = sdk.get(familyId) ?? sdk.get(`gpt-${major}${suffix}`)
      ?? sdk.get(`gpt-6${suffix}`) ?? sdk.get(`gpt-5.6${suffix}`)
      ?? sdk.get(`gpt-5${suffix}`) ?? sdk.get('gpt-5.4') ?? sdk.get('gpt-5')
  }
  if (!template) return undefined
  const name = displayName(id)
  // pi-ai requires numeric rates. Use DSH's unknown-price convention rather than charging the template's rates.
  return { ...template, id, name, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }
}

/** Project membership is authoritative. Exact SDK entries win; rebuild on every refresh so withdrawn IDs disappear. */
function projectModels(data, candidates) {
  const sdk = new Map(candidates.filter(model => !model.id.includes('realtime')).map(model => [model.id, model]))
  const ids = new Set(data.map(item => item.id))
  const models = []
  for (const id of [...ids].sort()) {
    const model = sdk.get(id) ?? onlineRelease(id, sdk)
    if (model) models.push(model)
  }
  return models
}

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
    return { models: projectModels(data, candidates) }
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
