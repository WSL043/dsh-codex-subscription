import test from 'node:test'
import assert from 'node:assert/strict'
import { createCodexImageTool } from '../src/codex-images.js'

const encoded = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const ref = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', width: 1, height: 1, bytes: 68, name: 'private-name.png' }
const gif = Buffer.from('47494638396101000100800000000000ffffff21f904000f0000002c000000000100010000020244010021f904000f0000002c00000000010001000002024c01003b', 'hex')
const model = 'gpt-image-2.6-flare'
const exec = { agent: { id: 'owner' }, signal: new AbortController().signal }
function fixture(apiFetch, overrides = {}) {
  let saves = 0, forbidden = 0
  const never = () => { forbidden++; throw Error('subscription access prohibited') }
  const tool = createCodexImageTool({ getImageProvider: () => 'openai-api-key', getFeatures: () => ({ imageModel: model }),
    getApiKey: () => 'fixture', apiFetch, fetch: never, getAuth: never, readCredential: never,
    resolveSession: id => ({ id }), allowed: (id, api) => id === 'owner' && api,
    originalImages: { save: () => ({ width: 1, height: 1 }), originalPath: () => 'local' },
    attachments: { imageLimits: { mediaTypes: ['image/png', 'image/gif'], maxImageBytes: 128, maxMessageImageBytes: 128 },
      readImage: async ref => ({ ref, data: Buffer.from(encoded, 'base64') }), saveImage: () => { saves++; return ref } }, ...overrides })
  return { execute: args => tool.execute({ prompt: 'draw', ...args }, exec), counts: () => [saves, forbidden] }
}
const subscription = {
  getImageProvider: () => 'openai-codex',
  allowed: (id, apiSession) => id === 'owner' && !apiSession,
  readCredential: () => ({ type: 'oauth', accountId: 'account', access: 'subscription' }),
  getFeatures: () => ({ imageModel: model, image26ViaApi: true }),
}

test('subscription opt-in bills only resolved 2.6 images, including edits and GIFs', async () => {
  const calls = []
  const f = fixture((url, init) => {
    assert.equal(init.headers.authorization, 'Bearer fixture')
    assert.equal(init.headers['chatgpt-account-id'], undefined)
    const body = init.body instanceof FormData ? Object.fromEntries(init.body) : JSON.parse(init.body)
    calls.push([new URL(url).pathname, body.model, body.output_format])
    return Response.json({ data: [{ b64_json: body.output_format === 'gif' ? gif.toString('base64') : encoded }] })
  }, subscription)
  await f.execute({})
  await f.execute({ model: 'gpt-image-2.6-sunburst', referenceImages: [ref] })
  await f.execute({ gif: { frameCount: 2 } })
  assert.deepEqual(calls, [['/v1/images/generations', model, 'png'], ['/v1/images/edits', 'gpt-image-2.6-sunburst', 'png'], ['/v1/images/generations', model, 'gif']])
  assert.deepEqual(f.counts(), [3, 0])
})

test('opt-out, other providers and explicit older models never read the project key', async () => {
  for (const [provider, enabled, requested] of [['openai-codex', false, model], ['openai-codex', true, 'gpt-image-2'], ['openai-codex', true, 'gpt-image-2.5-flare'], ['other', true, model]]) {
    const f = fixture(() => assert.fail('unexpected API call'), {
      ...subscription, getImageProvider: () => provider, getFeatures: () => ({ imageModel: model, image26ViaApi: enabled }),
      getApiKey: () => assert.fail('unexpected key read'), getAuth: () => ({ auth: { apiKey: 'subscription' } }),
      fetch: (url, init) => {
        assert.equal(new URL(url).hostname, 'chatgpt.com')
        assert.equal(init.headers.authorization, 'Bearer subscription')
        assert.equal(JSON.parse(init.body).model, requested)
        return Response.json({ data: [{ b64_json: encoded }] })
      },
    })
    await f.execute({ model: requested })
    assert.deepEqual(f.counts(), [1, 0])
  }
})

test('a revoked or changed 2.6 billing choice fails closed; no fallback on API failure', async () => {
  let enabled = true, reads = 0
  for (const [changes, expected] of [
    [{ getApiKey: () => undefined }, /No OpenAI API key/],
    [{ readCredential: () => undefined }, /not signed in/],
    [{ getApiKey: () => String(++reads) }, /key changed/],
    [{ getFeatures: () => ({ imageModel: model, image26ViaApi: enabled }), readCredential: () => { enabled = false; return subscription.readCredential() } }, /preference changed/],
    [{}, /HTTP 429/],
  ]) {
    let requests = 0
    const f = fixture(() => { requests++; return new Response(null, { status: 429 }) }, { ...subscription, ...changes })
    await assert.rejects(f.execute({}), expected)
    assert.equal(requests, expected.test('HTTP 429') ? 1 : 0)
    assert.deepEqual(f.counts(), [0, 0])
  }
})

for (const editing of [false, true]) test(`standard API ${editing ? 'edit' : 'generation'} isolates headers and saves inline PNG`, async () => {
  const f = fixture(async (url, init) => {
    assert.equal(url, `https://api.openai.com/v1/images/${editing ? 'edits' : 'generations'}`)
    assert.equal(init.headers.authorization, 'Bearer fixture')
    assert.equal(init.redirect, 'error'); assert.equal(init.headers['chatgpt-account-id'], undefined)
    if (editing) {
      const image = init.body.get('image[]'); assert.equal(init.body.get('model'), model)
      assert.equal(image.name, 'reference-1.png'); assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(encoded, 'base64'))
    } else assert.equal(JSON.parse(init.body).model, model)
    return Response.json({ data: [{ b64_json: encoded }] })
  })
  assert.equal((await f.execute(editing ? { referenceImages: [ref] } : {})).requestedModel, model)
  assert.deepEqual(f.counts(), [1, 0])
})
test('an explicit 2.6 Sunburst request overrides the default without changing image preferences', async () => {
  const sunburst = 'gpt-image-2.6-sunburst'
  const f = fixture((url, init) => {
    assert.equal(JSON.parse(init.body).model, sunburst)
    return Response.json({ model: sunburst, data: [{ b64_json: encoded }] })
  })
  assert.equal((await f.execute({ model: sunburst })).reportedModel, sunburst)
  assert.deepEqual(f.counts(), [1, 0])
})

test('API errors, URLs, invalid or oversized inline data and non-animated GIF never fall back', async () => {
  for (const [response, message] of [[Response.json({ error: 'secret' }, { status: 403 }), /HTTP 403/], [Response.json({ data: [{ url: 'http://localhost/private' }] }), /not downloaded/], [Response.json({ data: [{ b64_json: '////' }] }), /invalid PNG/], [Response.json({ data: [{ b64_json: 'aaaa'.repeat(100) }] }), /size limit/]]) {
    let requests = 0
    const f = fixture(() => { requests++; return response })
    await assert.rejects(f.execute({}), message); assert.equal(requests, 1); assert.deepEqual(f.counts(), [0, 0])
  }
  const f = fixture(() => Response.json({ data: [{ b64_json: encoded }] }))
  await assert.rejects(f.execute({ gif: {} }), /GIF/)
})
test('API rejects mismatched reported models, allows dated snapshots, and does not invent a report', async () => {
  for (const reported of ['gpt-image-2.5-flare', model + '-unexpected', model + '-2026-11-01', undefined]) {
    const f = fixture(() => Response.json({ model: reported, data: [{ b64_json: encoded }] }))
    if (reported === undefined || reported.endsWith('-2026-11-01')) assert.equal((await f.execute({})).reportedModel, reported)
    else { await assert.rejects(f.execute({}), /different image model/); assert.deepEqual(f.counts(), [0, 0]) }
  }
})
test('API GIF generation sends native animation parameters and accepts a real two-frame GIF', async () => {
  const f = fixture((url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/images/generations')
    const body = JSON.parse(init.body)
    assert.deepEqual([body.model, body.output_format, body.frame_count, body.frame_duration_ms], [model, 'gif', 2, 150])
    return Response.json({ data: [{ b64_json: gif.toString('base64') }] })
  })
  await f.execute({ gif: { frameCount: 2, frameDurationMs: 150 } }); assert.deepEqual(f.counts(), [1, 0])
})
