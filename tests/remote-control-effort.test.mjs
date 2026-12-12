import assert from 'node:assert/strict'
import test from 'node:test'
import { createDshRemoteControl } from '../src/remote-control-dsh.js'
import { createRemoteControlHost, formatPublicDomainError } from '../src/remote-control-host.js'

function createHarness({ catalog, initialSelection, selectModelImpl } = {}) {
  const selections = []
  let catalogCalls = 0
  const events = []
  let seq = 0
  const session = {
    id: 'thread-1',
    get seq() { return seq },
    meta: { id: 'thread-1', title: 'Test', cwd: 'D:/work', createdAt: 1000, updatedAt: 1000 },
    snapshotEvents: (start, end) => events.slice(start, end),
    subscribe: () => () => {},
  }
  const agent = {
    session,
    options: { ...initialSelection },
    status: 'idle',
    send: async () => ({ id: 'msg-1' }),
    subscribe: () => () => {},
    on: () => () => {},
  }
  const dshService = {
    modelCatalog: async () => {
      catalogCalls++
      return catalog
    },
    selectModel: async payload => {
      selections.push(payload)
      if (selectModelImpl) await selectModelImpl(payload)
      agent.options = {
        provider: payload.provider,
        model: payload.model,
        ...(payload.reasoningEffort !== undefined ? { reasoningEffort: payload.reasoningEffort } : {}),
      }
      events.push({ type: 'model/selection', data: { ...agent.options } })
      seq = events.length
    },
    listSessions: async () => [session.meta],
    resolveAgent: async () => ({ agent }),
    getSession: async () => agent,
    loadSession: async () => agent,
    projects: async () => [],
  }
  const bridge = createDshRemoteControl({
    controller: () => dshService,
    agents: () => ({ get: () => agent, load: async () => agent, list: () => [session.meta] }),
    llm: () => ({ resolveModelInfo: () => ({ inputModalities: ['text'] }) }),
  })
  return { bridge, selections, agent, getCatalogCalls: () => catalogCalls }
}

test('phone selection with effort="medium" succeeds on a provider model without reasoning efforts (#285)', async () => {
  const { bridge, selections } = createHarness({
    catalog: {
      default: { provider: 'tokenharbor', model: 'deepseek-v4.1-flash-1017' },
      groups: [{
        id: 'tokenharbor',
        name: 'TokenHarbor',
        models: [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash' }],
      }],
    },
    initialSelection: { provider: 'tokenharbor', model: 'deepseek-v4.1-flash-1017' },
    selectModelImpl(payload) {
      if (payload.reasoningEffort !== undefined) {
        throw Object.assign(
          new Error(`provider "${payload.provider}" model "${payload.model}" does not support reasoning effort "${payload.reasoningEffort}"`),
          { code: 'session/model-unavailable' },
        )
      }
    },
  })

  await bridge.methods['thread/settings/update']({
    threadId: 'thread-1',
    model: 'tokenharbor/deepseek-v4.1-flash-1017',
    effort: 'medium',
  })
  assert.equal(selections.length, 0)
})

test('switching from a reasoning model to a non-reasoning model drops stale reasoningEffort (#285)', async () => {
  const { bridge, selections } = createHarness({
    catalog: {
      default: { provider: 'openai-codex', model: 'gpt-6' },
      groups: [
        {
          id: 'openai-codex',
          name: 'Codex',
          models: [{ id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }], defaultEffort: 'medium' } }],
        },
        {
          id: 'tokenharbor',
          name: 'TokenHarbor',
          models: [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash' }],
        },
      ],
    },
    initialSelection: { provider: 'openai-codex', model: 'gpt-6', reasoningEffort: 'high' },
    selectModelImpl(payload) {
      if (payload.provider === 'tokenharbor' && payload.reasoningEffort !== undefined) {
        throw Object.assign(new Error('does not support reasoning effort'), { code: 'session/model-unavailable' })
      }
    },
  })

  await bridge.methods['thread/settings/update']({
    threadId: 'thread-1',
    model: 'tokenharbor/deepseek-v4.1-flash-1017',
    effort: 'medium',
  })
  assert.deepEqual(selections, [{
    sessionId: 'thread-1',
    provider: 'tokenharbor',
    model: 'deepseek-v4.1-flash-1017',
  }])
})

test('unsupported requested effort is clamped to the nearest supported effort for the target model (#285)', async () => {
  const { bridge, selections } = createHarness({
    catalog: {
      groups: [{
        id: 'openai-codex',
        name: 'Codex',
        models: [{ id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }], defaultEffort: 'medium' } }],
      }],
    },
    initialSelection: { provider: 'openai-codex', model: 'gpt-6', reasoningEffort: 'low' },
  })

  await bridge.methods['thread/settings/update']({
    threadId: 'thread-1',
    model: 'openai-codex/gpt-6',
    effort: 'xhigh',
  })
  assert.deepEqual(selections, [{
    sessionId: 'thread-1',
    provider: 'openai-codex',
    model: 'gpt-6',
    reasoningEffort: 'high',
  }])
})

test('stale catalog fallback retries selectModel without reasoningEffort when DSH rejects it (#285)', async () => {
  const { bridge, selections } = createHarness({
    catalog: {
      groups: [{
        id: 'tokenharbor',
        name: 'TokenHarbor',
        models: [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash', reasoning: { efforts: [{ id: 'medium' }] } }],
      }],
    },
    initialSelection: { provider: 'openai-codex', model: 'gpt-6' },
    selectModelImpl(payload) {
      if (payload.reasoningEffort !== undefined) {
        throw Object.assign(
          new Error(`provider "${payload.provider}" model "${payload.model}" does not support reasoning effort "${payload.reasoningEffort}"`),
          { code: 'session/model-unavailable' },
        )
      }
    },
  })

  await bridge.methods['thread/settings/update']({
    threadId: 'thread-1',
    model: 'tokenharbor/deepseek-v4.1-flash-1017',
    effort: 'medium',
  })
  assert.deepEqual(selections, [
    { sessionId: 'thread-1', provider: 'tokenharbor', model: 'deepseek-v4.1-flash-1017', reasoningEffort: 'medium' },
    { sessionId: 'thread-1', provider: 'tokenharbor', model: 'deepseek-v4.1-flash-1017' },
  ])
})

test('phone model/list reads the dedicated model controller on DSH 0.3', async () => {
  const models = {
    async catalog() {
      return {
        default: { provider: 'a', model: 'm1' },
        groups: [{ id: 'a', models: [{ id: 'm1' }] }],
      }
    },
  }
  const bridge = createDshRemoteControl({ controller: () => ({}), modelController: () => models })
  const { data } = await bridge.methods['model/list']()
  assert.deepEqual(data.map(({ id, isDefault }) => [id, isDefault]), [['a/m1', true]])
})

test('phone model/list propagates a catalog failure without trying the legacy session method', async () => {
  const failure = new Error('catalog unavailable')
  const bridge = createDshRemoteControl({
    controller: () => ({ modelCatalog: async () => ({ groups: [] }) }),
    modelController: () => ({ catalog: async () => { throw failure } }),
  })
  await assert.rejects(bridge.methods['model/list'](), error => error === failure)
})

test('concurrent model/list calls coalesce into one modelCatalog fetch', async () => {
  const { bridge, getCatalogCalls } = createHarness({
    catalog: {
      groups: [
        { id: 'a', name: 'A', models: [{ id: 'm1', name: 'M1' }] },
        { id: 'b', name: 'B', models: [{ id: 'm2', name: 'M2' }] },
      ],
    },
    initialSelection: { provider: 'a', model: 'm1' },
  })
  const [r1, r2] = await Promise.all([
    bridge.methods['model/list'](),
    bridge.methods['model/list'](),
  ])
  assert.equal(getCatalogCalls(), 1)
  assert.equal(r1.data.length, 2)
  assert.equal(r2.data.length, 2)
})

test('remote-control host surfaces safe DSH domain errors while masking internal or path-leaking errors (#285)', async () => {
  assert.equal(
    formatPublicDomainError(Object.assign(new Error('provider "tokenharbor" model "m1" is disabled'), { code: 'session/model-unavailable' })),
    'session/model-unavailable: provider "tokenharbor" model "m1" is disabled',
  )
  assert.equal(
    formatPublicDomainError(Object.assign(new Error('failed reading C:\\Users\\secret\\key.json'), { code: 'session/model-unavailable' })),
    'session/model-unavailable',
  )
  assert.equal(
    formatPublicDomainError(Object.assign(new Error('ENOENT: /home/user/.env'), { code: 'ENOENT' })),
    undefined,
  )

  const sent = []
  const host = createRemoteControlHost({
    methods: {
      'test/domain': () => {
        throw Object.assign(new Error('provider "tokenharbor" model "m1" is unavailable'), { code: 'session/model-unavailable' })
      },
      'test/internal': () => {
        throw new Error('secret internal stack detail')
      },
    },
  })
  const handler = host.serve({
    id: 'c1',
    clientId: 'c1',
    send: async msg => { sent.push(msg) },
  })
  handler.receive({ id: 1, method: 'test/domain', params: {} })
  handler.receive({ id: 2, method: 'test/internal', params: {} })
  await new Promise(resolve => setTimeout(resolve, 20))
  const err1 = sent.find(m => m.id === 1)?.error
  const err2 = sent.find(m => m.id === 2)?.error
  assert.equal(err1.code, -32602)
  assert.match(err1.message, /session\/model-unavailable: provider "tokenharbor" model "m1" is unavailable/)
  assert.equal(err2.code, -32603)
  assert.equal(err2.message, 'Request failed')
})
