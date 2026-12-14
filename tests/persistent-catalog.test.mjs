import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import Ajv from 'ajv'

import { createOfficialModelCatalog, parseOfficialModelCatalog } from '../src/model-catalog.js'
import { clampEffort, resolveReasoningEffort } from '../src/remote-control-catalog.js'
import { createDshRemoteControl } from '../src/remote-control-dsh.js'

const id = 'gpt-6.3-astra'
const provider = 'openai-codex'
const levels = (...efforts) => efforts.map(effort => ({ effort }))
const model = overrides => ({
  slug: id, visibility: 'list', default_reasoning_level: 'persistent',
  supported_reasoning_levels: levels('medium', 'max', 'ultra', 'persistent'), ...overrides,
})

test('only listed Astra 6.3 advertising Persistent gets the preset, not a native effort or a default', () => {
  const [astra, other] = parseOfficialModelCatalog({ models: [model(), model({ slug: 'gpt-6.2-astra' })] })
  assert.deepEqual(astra.persistent, { budgetSeconds: 86_400, refreshIntervalSeconds: 43_200 })
  assert.equal(astra.thinkingLevelMap.persistent, undefined)
  assert.equal(astra.defaultReasoningEffort, undefined)
  assert.deepEqual(astra.ultra, { effectiveEffort: 'max' })
  assert.equal(astra.unsupported, undefined)
  assert.equal(other.persistent, undefined)
  assert.deepEqual(other.unsupported.reasoning, ['persistent'])
  assert.deepEqual(parseOfficialModelCatalog({ models: [model({ visibility: 'hide' })] }), [])
  const [unlisted] = parseOfficialModelCatalog({ models: [model({
    supported_reasoning_levels: levels('max'), model_messages: { persistent_turn_budget: { budget_seconds: 300 } },
  })] })
  assert.equal(unlisted.persistent, undefined)
})

test('Persistent metadata takes only bounded integer timing hints from model_messages', () => {
  for (const [budget_seconds, refresh_interval_seconds, budgetSeconds, refreshIntervalSeconds] of [
    [3600, 1800, 3600, 1800], [60, 90, 60, 60], [100_000, 50_000, 86_400, 50_000],
    [3600, undefined, 3600, 0], [3600, null, 3600, 0], [3600, 0, 3600, 0],
    [0, -1, 86_400, 0], [Number.MAX_VALUE, '1', 86_400, 0], [1.5, NaN, 86_400, 0],
  ]) {
    const [entry] = parseOfficialModelCatalog({ models: [model({ model_messages: {
      persistent_instructions: 'private guidance', persistent_turn_budget: {
        budget_seconds, refresh_interval_seconds, instructions: 'private instructions', deadline_template: 'private deadline',
      },
    } })] })
    assert.deepEqual(entry.persistent, { budgetSeconds, refreshIntervalSeconds })
    assert.doesNotMatch(JSON.stringify(entry), /private|model_messages|instructions|deadline_template/)
  }
})

test('catalog refresh withdraws the capability when the account stops advertising it', async () => {
  let current = model({ auto_review_model_override: id })
  const catalog = createOfficialModelCatalog({
    baseModels: () => [{ id }],
    getAuth: async () => ({ auth: { apiKey: 'fixture' } }),
    readCredential: async () => ({ type: 'oauth', access: 'fixture', accountId: 'account' }),
    fetch: async () => Response.json({ models: [current] }),
  })
  await catalog.refresh()
  assert.equal(catalog.metadata(id).persistent.budgetSeconds, 86_400)
  assert.deepEqual(catalog.capabilityGaps(), [])
  assert.deepEqual(catalog.reviewModel(id), { id })
  assert.equal(catalog.getModels()[0].persistent, undefined)
  current = model({ supported_reasoning_levels: levels('medium', 'max') })
  await catalog.refresh()
  assert.equal(catalog.metadata(id).persistent, undefined)
})

function phone(efforts, reject = false) {
  const selections = []
  const entry = { id, reasoning: { efforts: efforts.map(id => ({ id })), defaultEffort: 'persistent' } }
  const agent = { session: { id: 's' }, options: { provider, model: id, reasoningEffort: 'medium' } }
  const bridge = createDshRemoteControl({ controller: () => ({
    resolveAgent: async () => ({ agent }),
    modelCatalog: async () => ({ groups: [{ id: provider, models: [structuredClone(entry)] }] }),
    selectModel: async selection => {
      selections.push(selection)
      if (reject) throw Object.assign(new Error('Unsupported reasoning effort'), { code: 'session/model-unavailable' })
    },
  }) })
  const select = () => bridge.methods['thread/settings/update']({ threadId: 's', model: `${provider}/${id}`, effort: 'persistent' })
  return { entry, selections, select, list: bridge.methods['model/list'] }
}

test('phone model/list and settings support advertised Persistent only as an explicit choice', async () => {
  const { list, select, selections, entry } = phone(['persistent', 'medium'])
  const value = await list()
  const schema = JSON.parse(readFileSync(new URL('./fixtures/codex-app-server-schema/ModelListResponse.json', import.meta.url), 'utf8'))
  const validate = new Ajv({ strict: false, validateFormats: false }).compile(schema)
  assert.ok(validate(value), JSON.stringify(validate.errors))
  assert.deepEqual(value.data[0].supportedReasoningEfforts.map(row => row.reasoningEffort), ['persistent', 'medium'])
  assert.equal(value.data[0].defaultReasoningEffort, 'medium')
  assert.equal(resolveReasoningEffort(entry, undefined, 'persistent', false), undefined)
  assert.equal(resolveReasoningEffort(entry, undefined, 'persistent', true), 'persistent')
  assert.equal(resolveReasoningEffort({ ...entry, id: 'gpt-6.2-astra' }, 'persistent', undefined, false), undefined)
  assert.equal(resolveReasoningEffort(undefined, 'persistent', undefined, false), undefined)
  assert.equal(clampEffort('unknown', ['persistent', 'medium'], 'persistent'), 'medium')
  assert.equal(clampEffort('max', ['persistent'], 'persistent'), undefined)
  await select()
  assert.deepEqual(selections, [{ sessionId: 's', provider, model: id, reasoningEffort: 'persistent' }])
})

test('phone rechecks the adapter after account capabilities change', async () => {
  const { list, select, selections, entry } = phone(['medium', 'persistent'])
  await list()
  entry.reasoning.efforts = [{ id: 'medium' }]
  await assert.rejects(select(), { code: 'session/model-unavailable' })
  assert.deepEqual(selections, [])
})

test('an unadvertised or rejected phone Persistent choice never silently becomes another effort', async () => {
  for (const efforts of [['medium'], ['medium', 'persistent']]) {
    const { select, selections } = phone(efforts, true)
    await assert.rejects(select(), { code: 'session/model-unavailable' })
    assert.deepEqual(selections.map(row => row.reasoningEffort), efforts.slice(1))
  }
})
