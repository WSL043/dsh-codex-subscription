import assert from 'node:assert/strict'
import test from 'node:test'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import { registerOptionalKeyedSlot, registerOptionalSingleSlot, isSlotConflictError } from '../src/client-optional-slot.js'
import { registerSubscriptionSettings } from '../src/subscription-settings-entry.js'
import { registerLegacyModelPicker } from '../src/client-model-picker-slot.js'
import { createClientIncidentDiagnostics } from '../src/client-incident-diagnostics.js'
import { createHostDiagnostics } from '../src/diagnostic-host.js'
import { compactDiagnostic } from '../src/diagnostic-compact.js'

function createSlotService() {
  const core = new SlotCore()
  core.register({
    name: 'root',
    children: {
      'settings.section': { kind: 'list', scope: 'root' },
      'settings.section.icon': { kind: 'list', scope: 'root' },
      'plugins.bundle.config': { kind: 'keyed', scope: 'root' },
      'plugins.detail.actions': { kind: 'list', scope: 'root' },
      'conversation.chat.node': { kind: 'keyed', scope: 'root' },
      'tool.call.toolview': { kind: 'keyed', scope: 'root' },
      'conversation.input.attachments': { kind: 'single', scope: 'root' },
      'conversation.input.model': { kind: 'single', scope: 'root' },
    },
  }, () => null)
  return {
    core,
    inject(name, callback) {
      return callback()
    },
    register(options, component) {
      return core.register(options, component)
    },
    entries(name) {
      return core.entriesOfSlot(name)
    },
    subscribe(name, listener) {
      return core.subscribe(name, listener)
    },
    snapshot(name) {
      const entries = core.entriesOfSlot(name)
      return [{
        type: 'slot',
        name,
        occupants: entries.map(entry => ({ registrant: entry.registrant ?? 'unknown', active: true })),
      }]
    },
  }
}

const flushMicrotasks = () => new Promise(resolve => queueMicrotask(resolve))

test('keyed tool.call.toolview conflict preserves settings.section, records diagnostics, and recovers when cleared (#282)', async () => {
  const slots = createSlotService()
  const incidents = createClientIncidentDiagnostics(() => 100)
  const host = createHostDiagnostics(incidents)
  const disposeHost = host.register(slots)

  const ThirdPartyRow = () => 'third-party'
  const CodexImageToolRow = () => 'codex-image-row'
  const CodexSection = () => 'settings'
  const ProjectAction = () => 'action'

  // Simulate dsh-coding-subscription-oauth registering the same toolview key first.
  const disposeThirdParty = slots.register({
    name: 'tool.call.toolview',
    key: 'codex_image_generate',
    registrant: 'dsh-grok-build-client',
  }, ThirdPartyRow)

  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => warnings.push(args.join(' '))
  let disposeSlot
  try {
    registerSubscriptionSettings({ slots, get: () => undefined }, { t: key => key }, CodexSection, ProjectAction)
    disposeSlot = registerOptionalKeyedSlot(slots, {
      name: 'tool.call.toolview',
      key: 'codex_image_generate',
      registrant: 'dsh-codex-subscription',
    }, CodexImageToolRow, incidents)

    assert.equal(slots.entries('settings.section').length, 1)
    assert.equal(slots.entries('settings.section')[0].component, CodexSection)
    assert.deepEqual(slots.entries('tool.call.toolview').map(e => e.component), [ThirdPartyRow])
    assert.equal(warnings.length, 1)

    const reportWhileConflicting = compactDiagnostic({ client: await host.collect() })
    assert.deepEqual(reportWhileConflicting.clientIncidents.slotConflicts, [{
      slot: 'tool.call.toolview',
      key: 'codex_image_generate',
      priority: 0,
      registrant: 'dsh-grok-build-client',
      at: 100,
    }])
    const toolviewTopology = reportWhileConflicting.uiSlots[0].slots.find(s => s.name === 'tool.call.toolview')
    assert.ok(toolviewTopology)
    assert.equal(toolviewTopology.occupants[0].registrant, 'dsh-grok-build-client')

    // Once the conflicting plugin unloads, our optional slot mounts and clears the incident.
    disposeThirdParty()
    await flushMicrotasks()
    assert.deepEqual(slots.entries('tool.call.toolview').map(e => e.component), [CodexImageToolRow])
    const reportAfterRecovery = compactDiagnostic({ client: await host.collect() })
    assert.equal(reportAfterRecovery.clientIncidents, undefined)
  } finally {
    console.warn = originalWarn
    disposeSlot?.()
    disposeHost()
  }
})

test('conversation.chat.node conflict is isolated and catches direct register conflict throws safely', () => {
  const incidents = createClientIncidentDiagnostics(() => 200)
  const warnings = []
  const originalWarn = console.warn
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    const throwingSlots = {
      inject: (_name, cb) => cb(),
      entries: () => [],
      subscribe: () => () => {},
      register() {
        throw new Error('keyed slot "conversation.chat.node" already has an entry for key "codex-image-output" at priority 0 (registered by /private/path/secret.js) — register at a different priority')
      },
    }
    const dispose = registerOptionalKeyedSlot(throwingSlots, {
      name: 'conversation.chat.node',
      key: 'codex-image-output',
    }, () => null, incidents)
    assert.equal(typeof dispose, 'function')
    assert.deepEqual(incidents.snapshot().slotConflicts, [{
      slot: 'conversation.chat.node',
      key: 'codex-image-output',
      priority: 0,
      registrant: 'unknown',
      at: 200,
    }])
    assert.equal(warnings.length, 1)
    assert.doesNotMatch(warnings[0], /private\/path/)
    dispose()
    assert.deepEqual(incidents.snapshot(), {})
  } finally {
    console.warn = originalWarn
  }
})

test('registerOptionalSingleSlot yields on equal-priority conflict, tolerates INACTIVE_EFFECT, and recovers', async () => {
  const slots = createSlotService()
  const incidents = createClientIncidentDiagnostics(() => 300)
  const OtherPreview = () => 'other'
  const CodexPreview = () => 'codex'
  const disposeOther = slots.register({
    name: 'conversation.input.attachments',
    priority: -10,
    registrant: 'third-party-previews',
  }, OtherPreview)

  let enabled = true
  const listeners = new Set()
  const originalWarn = console.warn
  console.warn = () => {}
  let dispose
  try {
    dispose = registerOptionalSingleSlot(
      slots,
      { name: 'conversation.input.attachments', priority: -10 },
      CodexPreview,
      () => enabled,
      cb => { listeners.add(cb); return () => listeners.delete(cb) },
      incidents,
    )
    assert.deepEqual(slots.entries('conversation.input.attachments').map(e => e.component), [OtherPreview])
    assert.equal(incidents.snapshot().slotConflicts[0].registrant, 'third-party-previews')

    disposeOther()
    await flushMicrotasks()
    assert.deepEqual(slots.entries('conversation.input.attachments').map(e => e.component), [CodexPreview])
    assert.equal(incidents.snapshot().slotConflicts, undefined)

    enabled = false
    for (const cb of listeners) cb()
    assert.equal(slots.entries('conversation.input.attachments').length, 0)
  } finally {
    console.warn = originalWarn
    dispose?.()
  }

  // Verify INACTIVE_EFFECT during teardown does not throw.
  const inactiveDispose = registerOptionalSingleSlot({
    inject: (_name, cb) => cb(),
    entries: () => [],
    subscribe: () => () => {},
    register() {
      throw Object.assign(new Error('inactive'), { code: 'INACTIVE_EFFECT' })
    },
  }, { name: 'conversation.input.attachments', priority: -10 }, CodexPreview, () => true, undefined, incidents)
  inactiveDispose()
})

test('registerLegacyModelPicker does not throw when native options id is already occupied', () => {
  const slots = createSlotService()
  slots.register({
    name: 'conversation.input.model',
    priority: 0,
    children: {
      'conversation.input.model.options': { kind: 'list', scope: 'root' },
      'conversation.input.model.label': { kind: 'single', scope: 'root' },
    },
  }, () => 'native-picker')
  const ExistingOptions = () => 'existing'
  slots.register({
    name: 'conversation.input.model.options',
    id: 'codex-subscription',
    priority: -1,
    registrant: 'other-plugin',
  }, ExistingOptions)

  let active = null
  const preference = {
    getSnapshot: () => ({ status: 'ready', composerModelPicker: 'auto', composerModelPickerConflict: false }),
    subscribe: () => () => {},
    setComposerModelPickerActive: value => { active = value },
  }
  const dispose = registerLegacyModelPicker(slots, preference, () => ({}), () => 'legacy', () => 'options', () => 'label')
  assert.equal(active, false)
  assert.deepEqual(slots.entries('conversation.input.model.options').map(e => e.component), [ExistingOptions])
  dispose()
})

test('isSlotConflictError matches single, keyed, and list slot errors only', () => {
  assert.equal(isSlotConflictError(new Error('keyed slot "tool.call.toolview" already has an entry for key "codex_image_generate" at priority 0')), true)
  assert.equal(isSlotConflictError(new Error('single slot "conversation.input.attachments" already has a registration at priority -10')), true)
  assert.equal(isSlotConflictError(new Error('list slot "conversation.input.model.options" already has an entry with id "codex-subscription" at priority -1')), true)
  assert.equal(isSlotConflictError(new Error('slot "foo" is not declared')), false)
  assert.equal(isSlotConflictError(null), false)
})
