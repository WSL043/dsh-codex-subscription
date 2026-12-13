import test from 'node:test'
import assert from 'node:assert/strict'
import { apiKeyProvider, API_KEY_PROVIDER, createApiKeyAccess } from '../src/openai-api-key.js'

test('API key RPC stores, rotates and removes only its own credential record, without echoing it', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [] }))
  const records = new Map([['codex-subscription/accounts', { kind: 'grant', payload: { untouched: true } }]])
  let changes = 0
  const access = createApiKeyAccess({
    readRecord: id => records.get(id), modifyRecord: async (id, f) => records.set(id, await f(records.get(id))), deleteRecord: id => records.delete(id),
  }, () => { changes++ })
  const status = configured => ({ ok: true, value: { provider: API_KEY_PROVIDER, configured, authenticated: configured, models: [] } })
  assert.deepEqual(await access.rpc('api-key/status'), status(false))
  await assert.rejects(access.resolve(), { code: 'MISSING_CREDENTIAL' })
  for (const apiKey of ['', null, 'two\nlines', 'x'.repeat(4097)]) assert.equal((await access.rpc('api-key/save', { apiKey })).error.code, 'invalid-input')
  for (const apiKey of ['first-test-value', 'rotated-test-value']) {
    assert.deepEqual(await access.rpc('api-key/save', { apiKey }), status(true))
    assert.deepEqual(await access.rpc('api-key/status'), status(true))
    assert.equal(await access.resolve(), apiKey)
  }
  assert.deepEqual(await access.rpc('api-key/delete'), status(false))
  await assert.rejects(access.resolve(), { code: 'MISSING_CREDENTIAL' })
  assert.deepEqual([...records.keys()], ['codex-subscription/accounts'])
  assert.equal(changes, 3)
  const broken = createApiKeyAccess({ readRecord() { throw Error('private failure detail') } })
  assert.doesNotMatch(JSON.stringify(await broken.rpc('api-key/status')), /private failure detail/)
})

test('cold credentials, rejected replacements, transient errors and revocation never mix project directories', async t => {
  let status = 200, record = { kind: 'api-key', key: 'original' }, resets = 0
  const access = createApiKeyAccess({ readRecord: () => record, modifyRecord: async (_, f) => { record = await f() } }, undefined, () => resets++)
  t.mock.method(globalThis, 'fetch', async () => Response.json(status === 200 ? { data: [{ id: 'gpt-5' }] } : { error: 'private failure detail' }, { status }))
  await access.initialize()
  assert.deepEqual(access.getModels().map(m => m.id), ['gpt-5'])
  status = 401
  const denied = await access.rpc('api-key/save', { apiKey: 'replacement' })
  assert.equal(denied.error.code, 'invalid')
  assert.doesNotMatch(JSON.stringify(denied), /private failure detail|replacement/)
  assert.equal(record.key, 'original'); assert.equal(resets, 0)
  const refresh = async () => (await access.rpc('api-key/refresh')).value
  for (status of [429, 500]) {
    const retry = await refresh()
    assert.equal(retry.authenticated, true); assert.equal(retry.models[0].id, 'gpt-5')
    assert.equal(retry.error, status === 429 ? 'limited' : 'network')
  }
  status = 403
  const revoked = await refresh()
  assert.equal(revoked.error, 'forbidden'); assert.equal(revoked.authenticated, false)
  assert.deepEqual(access.getModels(), [])
  status = 200; await refresh()
  record.key = 'different-project'; status = 500
  assert.equal((await access.initialize()).authenticated, false)
  assert.deepEqual(access.getModels(), [])
})

test('online releases reuse SDK capabilities but never inherit a template ID, price or remote metadata', async t => {
  const sdk = apiKeyProvider().getModels().filter(m => ['gpt-5', 'gpt-6-astra', 'gpt-5.6-sol', 'gpt-4.1'].includes(m.id))
  const access = createApiKeyAccess({ readRecord: () => ({ kind: 'api-key', key: 'fixture' }) }, undefined, undefined, () => sdk)
  const ids = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-6.3-astra-healthcare',
    'gpt-4.1-2025-04-14', 'gpt-7.1-mini', 'gpt-5']
  let list = [...ids, ids[0], 'gpt-6.3-astra\n', 'gpt-image-2.6-flare', 'gpt-6.3-audio', 'gpt-5-search-api',
    'gpt-live-1', 'gpt-realtime-2.1', 'gpt-4o-mini-tts', 'text-embedding-3-small', 'gpt-6.3-astra/invalid', 'unknown']
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: list.map(id => ({ id, name: 'untrusted', baseUrl: 'https://example.invalid' })) }))
  await access.initialize()
  const models = access.getModels()
  assert.deepEqual(models.map(m => m.id), ids.slice().sort())
  assert.equal(models.find(m => m.id === 'gpt-5'), sdk.find(m => m.id === 'gpt-5'))
  const astra = models.find(m => m.id === ids[0])
  assert.equal(astra.name, 'GPT-6.3 Astra')
  assert.equal(astra.provider, API_KEY_PROVIDER)
  assert.equal(astra.api, 'openai-responses')
  assert.equal(astra.baseUrl, 'https://api.openai.com/v1')
  assert.deepEqual(astra.cost, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
  assert.ok(astra.contextWindow > 0 && astra.maxTokens > 0)
  assert.ok(!sdk.some(m => m.id === ids[0]))
  list = ['gpt-5']
  assert.deepEqual((await access.rpc('api-key/refresh')).value.models.map(m => m.id), list)
})

test('native Responses catalog and HTTP dispatch use only the platform URL, key and compatible preferences', async () => {
  const route = apiKeyProvider(() => ({ customInstructions: 'Answer briefly', outputVerbosity: 'high', reasoningSummary: 'concise', speedMode: 'ultrafast' }), () => ({ outputVerbosity: 'low' }))
  const models = route.getModels()
  assert.ok(models.length > 0)
  assert.ok(models.every(model => model.provider === API_KEY_PROVIDER && model.api === 'openai-responses'))
  assert.deepEqual(route.getAllModels(), models)
  assert.equal(route.auth.oauth, undefined)
  const model = models.find(model => model.id === 'gpt-5')
  let captured
  const stream = route.streamSimple(model, { messages: [{ role: 'user', content: 'Hello', timestamp: 1 }] }, {
    apiKey: 'fixture', reasoning: 'low', fetch: async (url, init) => {
      captured = { url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) }
      return new Response(JSON.stringify({ error: { message: 'test denial' } }), { status: 403, headers: { 'content-type': 'application/json' } })
    },
  })
  const failure = await stream.result()
  assert.equal(failure.stopReason, 'error')
  assert.match(failure.errorMessage, /403/)
  assert.doesNotMatch(failure.errorMessage, /test denial/)
  assert.equal(captured.url, 'https://api.openai.com/v1/responses')
  assert.equal(captured.headers.get('authorization'), 'Bearer fixture')
  assert.equal(captured.headers.has('chatgpt-account-id'), false)
  assert.match(captured.body.instructions, /Answer briefly/)
  assert.equal(captured.body.text.verbosity, 'low')
  assert.equal(captured.body.reasoning.summary, 'concise')
  assert.equal(captured.body.service_tier, 'default')
})
