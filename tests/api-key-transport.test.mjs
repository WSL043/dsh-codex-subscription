import assert from 'node:assert/strict'
import test from 'node:test'
import { apiKeyProvider } from '../src/openai-api-key.js'
import { discoverApiModels } from '../src/api-model-catalog.js'

test('an online-only Astra release reaches Responses under its own ID, not the compatibility template', async t => {
  const provider = apiKeyProvider(() => ({}), () => undefined)
  const id = 'gpt-6.3-astra'
  const templates = provider.getModels().filter(m => m.id !== id)
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [{ id }] }))
  const { models } = await discoverApiModels('fixture', templates)
  let sent
  const result = await provider.streamSimple(models[0], {
    messages: [{ role: 'user', content: 'Hello', timestamp: 1 }],
  }, { apiKey: 'fixture', maxRetries: 0, fetch: async (input, init) => {
    sent = await new Request(input, init).json()
    const event = { type: 'response.completed', response: { id: 'resp_fixture', status: 'completed', model: id } }
    return new Response(`data: ${JSON.stringify(event)}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })
  } }).result()
  assert.equal(sent.model, id)
  assert.equal(result.stopReason, 'stop')
})

test('API tiers reach the wire only for compatible releases and never inherit subscription speed', async () => {
  for (const [id, apiSpeedMode, expected] of [
    ['gpt-6.3-astra', 'fast', 'priority'], ['gpt-6.3-astra', 'ultrafast', 'default'],
    ['gpt-6.2-astra', 'ultrafast', 'ultrafast'], ['gpt-6.2-astra', 'standard', 'default'],
    ['gpt-6.2-astra', 'default', 'priority'], ['gpt-6.2-astra', undefined, 'default'],
    ['gpt-unknown', 'fast', 'default'],
  ]) {
    const prefs = { speedMode: 'fast', apiSpeedMode: apiSpeedMode === 'default' ? 'fast' : 'standard' }
    const provider = apiKeyProvider(() => prefs, () => ({ apiSpeedMode, speedMode: 'ultrafast' }))
    const model = { ...provider.getModels().find(m => m.id === 'gpt-5'), id }
    let body
    const response = await provider.streamSimple(model, { messages: [{ role: 'user', content: 'Hi', timestamp: 1 }] }, {
      apiKey: 'fixture', maxRetries: 0, fetch: async (input, init) => {
        body = await new Request(input, init).json()
        const event = { type: 'response.completed', response: { id: 'resp_fixture', status: 'completed', model: id } }
        return new Response(`data: ${JSON.stringify(event)}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })
      },
    }).result()
    assert.equal(response.stopReason, 'stop', response.errorMessage)
    assert.equal(body.service_tier, expected, `${id}: ${apiSpeedMode}`)
  }
})

// Exercise the installed pi-ai implementation down to its HTTP boundary, not a
// fake provider. The injected fetch never touches a socket or a real project.
test('API provider sends native Responses tool schemas and parses a streamed tool call', async () => {
  const provider = apiKeyProvider(() => ({}), () => undefined)
  const model = provider.getModels().find(candidate => candidate.id === 'gpt-5')
  assert.ok(model)
  const item = { type: 'function_call', id: 'fc_fixture', call_id: 'call_fixture', name: 'current_time', arguments: '' }
  const events = [
    { type: 'response.output_item.added', output_index: 0, item },
    { type: 'response.function_call_arguments.delta', output_index: 0, delta: '{}' },
    { type: 'response.output_item.done', output_index: 0, item: { ...item, arguments: '{}' } },
    { type: 'response.completed', response: { id: 'resp_fixture', status: 'completed' } },
  ]
  let requests = 0
  const fetch = async (input, init) => {
    const request = new Request(input, init)
    requests++
    assert.equal(request.url, 'https://api.openai.com/v1/responses')
    assert.equal(request.headers.get('Authorization'), 'Bearer fixture')
    assert.equal(request.headers.has('ChatGPT-Account-Id'), false)
    const body = await request.json()
    assert.equal(body.stream, true)
    assert.equal(body.model, model.id)
    assert.equal(body.tools[0].name, 'current_time')
    return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } })
  }
  const message = await provider.streamSimple(model, {
    messages: [{ role: 'user', content: 'What time is it?', timestamp: 1 }],
    tools: [{ name: 'current_time', description: 'Read the time', parameters: { type: 'object', properties: {} } }],
  }, { apiKey: 'fixture', fetch, maxRetries: 0 }).result()
  assert.equal(requests, 1)
  assert.equal(message.stopReason, 'toolUse', message.errorMessage)
  assert.equal(message.content[0].type, 'toolCall')
  assert.equal(message.content[0].name, 'current_time')
  assert.deepEqual(message.content[0].arguments, {})
})
