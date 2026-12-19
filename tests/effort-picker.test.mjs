import test from 'node:test'
import assert from 'node:assert/strict'
import { createSubscriptionRpcHandler, settlesLive } from '../src/subscription-rpc.js'
import { createCatalogManager } from '../src/remote-control-catalog.js'
import { createSubagentDefaults } from '../src/subagent-defaults.js'
import { catalogEfforts, effortPreview, preferredEffort, visibleReasoning } from '../src/effort-visibility.js'
import { createPreferenceController } from '../src/preference-controller.js'

test('only advertised ordinary levels and available presets are offered, with no implicit preset fallback', () => {
  const meta = { thinkingLevelMap: { off: 'none', low: null, medium:'medium' } }
  assert.deepEqual(catalogEfforts(meta), ['off','medium'])
  assert.deepEqual(catalogEfforts(meta, true, true), ['off','medium','ultra','persistent'])
  assert.deepEqual(catalogEfforts(undefined, true, true), [])
  const model = { efforts: catalogEfforts(meta, true, true), recommended:'medium' }
  assert.equal(effortPreview(model, ['medium'], 'medium').defaultEffort, 'off')
  assert.equal(effortPreview(model, ['off','medium'], 'auto').defaultEffort, 'medium')
  assert.equal(effortPreview(model, ['ultra'], 'ultra').defaultEffort, 'medium')
  assert.equal(effortPreview(model, [], 'persistent').defaultEffort, 'medium')
  const plain = { efforts:[{id:'medium'}, {id:'future'}] }
  assert.equal(visibleReasoning(plain, ['low']), plain)
  assert.deepEqual(visibleReasoning(plain, ['medium']).efforts, [{id:'future'}])
})

test('per-model settings round-trip through RPC, reject invalid keys, and retain defaults while hidden', async () => {
  let saved = { defaultReasoningEffort:'high',subagentDefaultEffort:'high',writable:true }
  const preferences = { status: () => saved, update: async patch => { saved = {...saved,...patch} } }
  const handler = createSubscriptionRpcHandler({ preferences })
  const invoke = (method, patch) => handler(method, patch, new AbortController().signal)
  const controller = createPreferenceController({ call: (_,method,patch) => invoke(method, patch) })
  await controller.load()
  await controller.set({ modelReasoningEfforts: { small:'auto',large:'xhigh' } })
  await controller.set({ hiddenEfforts: ['high'] })
  await controller.load()
  const snapshot = controller.getSnapshot()
  assert.deepEqual(snapshot.hiddenEfforts,['high'])
  assert.equal(preferredEffort(snapshot,'small'),'auto')
  assert.equal(preferredEffort(snapshot,'large'),'xhigh')
  assert.equal(preferredEffort(snapshot,'other'),'high')
  assert.equal(snapshot.subagentDefaultEffort,'high')
  for (const value of [{ small:'persistent' }, { small:'bogus' }, { constructor:'low' }, [], null]) {
    assert.equal((await invoke('preferences/update',{ modelReasoningEfforts:value })).ok,false)
  }
  await controller.set({ modelReasoningEfforts:{} })
  assert.equal(preferredEffort(controller.getSnapshot(),'large'),'high')
  assert.equal(await settlesLive({status:()=>({})},{modelReasoningEfforts:{}},undefined,{attempts:1}),true)
  controller.dispose()
})

test('subagent recommendations protect the last ordinary effort while leaving manual tasks intact', () => {
  const manager = createSubagentDefaults({
    readSettings:()=>({hiddenEfforts:['low','high']}),
    modelSelection:()=>({enabled:false}),
    catalog:{getModels:()=>[{id:'a',name:'A'}],metadata:()=>({thinkingLevelMap:{low:'low',high:'high'},defaultReasoningEffort:'high'})},
  })
  assert.deepEqual(manager.list()[0].efforts,['high'])
  assert.deepEqual(manager.resolve({}, {reasoningEffort:'low'}),{reasoningEffort:'low'})
})

test('phone maps the Codex none level and retains an unchanged manual selection hidden from its menu', async () => {
  const provider='openai-codex', current={provider,model:'a',reasoningEffort:'high'}, calls=[]
  const manager = createCatalogManager({
    recorded:()=>current, pickedBy:new Map(), llm:()=>undefined, modelMetadata:()=>undefined,
    modelController:()=>({catalog:async()=>({ groups:[{id:provider,models:[{id:'a',
      reasoning:{efforts:[{id:'off'},{id:'medium'}],defaultEffort:'off'}}]}] })}),
    service:()=>({selectModel:async selection=>calls.push(selection)}),
  })
  const [model]=(await manager.listModels()).data
  assert.deepEqual(model.supportedReasoningEfforts.map(e=>e.reasoningEffort),['none','medium'])
  assert.equal(model.defaultReasoningEffort,'none')
  const agent={session:{id:'s'}}
  await manager.applySelection(agent,'s',{model:model.id})
  await manager.applySelection(agent,'s',{model:model.id,effort:'high'})
  assert.equal(calls.length,0)
  await manager.applySelection(agent,'s',{model:model.id,effort:'none'})
  assert.deepEqual(calls,[{sessionId:'s',provider,model:'a',reasoningEffort:'off'}])
})
