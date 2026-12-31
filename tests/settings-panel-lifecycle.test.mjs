import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import test from 'node:test'
import { SlotCore } from './helpers/slot-core-compat.mjs'
import * as settingsContract from '../src/settings-contract.js'
import { accountNames } from '../src/account-names.js'
import { en, zh } from '../src/client-locales.js'
import { registerModelPickerExtensions } from '../src/client-model-picker-slot.js'
import { createPreferenceController } from '../src/preference-controller.js'
import { createSubscriptionRpcHandler } from '../src/subscription-rpc.js'
import { PROJECT_URL, accountStatusErrorText, isApproximateWindow, maskEmail, unwrap, usageFailureText, validDate, windowLabel } from '../src/client-shared.js'
import { quotaReadingIsStale } from '../src/quota-forecast-view.js'
import { formatDateTime } from '../src/date-time.js'
import { quotaCountdown } from '../src/client-date-time.js'
import { selectModelQuotaWindows } from '../src/sidebar-quota.js'
import ru from '../src/locales/ru.js'
import { SIGN_IN_RENEW } from '../src/http-failure.js'

// Compile the actual components in memory. The hook/clock host below exercises
// their effects and retained state, without pretending to be browser acceptance.
const require = createRequire(import.meta.resolve('tsdown'))
const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')).href)
const compiled = new Map()
async function codeFor(file) {
  if (!compiled.has(file)) compiled.set(file, (async () => {
    const source = await readFile(new URL(`../src/${file}`, import.meta.url), 'utf8')
    const bundle = await rolldown({
      input: 'component', transform: { jsx: { runtime: 'automatic' } },
      plugins: [{ name: 'component-fixture',
        resolveId(id, importer) { return importer ? { id, external: true } : '\0component' },
        load() { return { code: source, moduleType: 'jsx' } },
      }],
    })
    try { return (await bundle.generate({ format: 'cjs' })).output[0].code }
    finally { await bundle.close() }
  })())
  return compiled.get(file)
}
const flush = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let resolve; const promise = new Promise(value => { resolve = value }); return { promise, resolve } }
const element = (type, props, key) => ({ type, props: props ?? {}, key })
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate))
  if (!tree || typeof tree !== 'object') return []
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)]
}
const named = name => Object.assign(() => null, { displayName: name })
function expandComponents(tree, predicate) {
  if (Array.isArray(tree)) return tree.map(child => expandComponents(child, predicate))
  if (!tree || typeof tree !== 'object') return tree
  if (typeof tree.type === 'function' && predicate(tree)) {
    return expandComponents(tree.type(tree.props), predicate)
  }
  if (!tree.props || tree.props.children === undefined) return tree
  return { ...tree, props: { ...tree.props, children: expandComponents(tree.props.children, predicate) } }
}
let fixtureCounter = 0
async function component(file, name, props, additions = {}, invoke = (fn, value) => fn(value), globals = {}) {
  const fixtureId = `settings-fixture-${++fixtureCounter}`
  const cells = [], pending = [], window = new EventTarget(), document = new EventTarget()
  window.setInterval = (...args) => setInterval(...args)
  window.clearInterval = id => clearInterval(id)
  document.visibilityState = 'visible'
  document.getElementById = () => ({ focus() {} })
  let cursor = 0, dirty = false, currentProps = props, tree
  const state = initial => {
    const index = cursor++
    if (!cells[index]) cells[index] = { value: typeof initial === 'function' ? initial() : initial }
    return [cells[index].value, value => {
      const next = typeof value === 'function' ? value(cells[index].value) : value
      if (!Object.is(next, cells[index].value)) { cells[index].value = next; dirty = true }
    }]
  }
  const effect = (run, deps) => {
    const index = cursor++, previous = cells[index]
    if (previous && deps && previous.deps?.length === deps.length && deps.every((value, n) => Object.is(value, previous.deps[n]))) return
    cells[index] = { deps, cleanup: previous?.cleanup }
    pending.push(() => { cells[index].cleanup?.(); cells[index].cleanup = run() })
  }
  const hooks = { useState: state, createContext: value => ({ value }), useRef(initial) { const index = cursor++; return cells[index] ??= { current: initial } },
    useMemo: factory => factory(), useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useEffect: effect, useLayoutEffect: effect, useId: () => fixtureId, forwardRef: fn => fn }
  const shared = { useAccountStatusSnapshot: () => ({ status: 'ready', account: { authenticated: true } }),
    usePreferenceSnapshot: () => ({}), uiLocale: () => 'en-US', fill: value => value, percent: String, windowLabel: String, validDate }
  const dependencies = { react: hooks, 'react/jsx-runtime': { jsx: element, jsxs: element },
    './account-names.js': { accountNames },
    './client-date-time.js': { useDateTime: () => ({ format: (value, style) => formatDateTime(value, 'auto', style, 'en-US'), showQuotaCountdown: true, active: true }), useMinuteClock: Date.now, quotaCountdown },
    './client-shared.js': shared, './rpc-contract.js': { CHANNEL: 'fixture' },
    './client-recovery.js': { recoveryCall: (rpc, endpoint, payload) => rpc.call('fixture', endpoint, payload) },
    ...additions }
  const runCompiled = (targetFile, compiledCode) => {
    const mod = { exports: {} }
    new vm.Script(compiledCode, { filename: targetFile }).runInNewContext({
      module: mod, exports: mod.exports, console, window, document, Date, queueMicrotask,
      setTimeout: (...args) => setTimeout(...args), clearTimeout: id => clearTimeout(id),
      setInterval: (...args) => setInterval(...args), clearInterval: id => clearInterval(id),
      require: id => dependencies[id] ?? new Proxy({}, { get: (_target, key) => named(String(key)) }),
      ...globals,
    })
    return mod.exports
  }
  if (!Object.hasOwn(dependencies, './client-preferences-shared.jsx') && (file === 'client-preferences.jsx' || file === 'client-pages.jsx')) {
    dependencies['./client-preferences-shared.jsx'] = runCompiled('client-preferences-shared.jsx', await codeFor('client-preferences-shared.jsx'))
  }
  if (!Object.hasOwn(dependencies, './client-quota-period.jsx') && ['client-account-quota.jsx', 'client-composer-quota.jsx', 'client-quota-probe.jsx', 'client-usage.jsx'].includes(file)) {
    dependencies['./client-quota-period.jsx'] = runCompiled('client-quota-period.jsx', await codeFor('client-quota-period.jsx'))
  }
  const module = { exports: runCompiled(file, await codeFor(file)) }
  const render = (patch = {}) => {
    currentProps = { ...currentProps, ...patch }
    let passes = 0
    do {
      assert.ok(passes++ < 20, 'component settled')
      cursor = 0; dirty = false; tree = invoke(module.exports[name], currentProps)
      while (pending.length) pending.shift()()
    } while (dirty)
    return tree
  }
  render()
  return { render, get tree() { return tree }, get props() { return currentProps }, window, document,
    dispose() { for (const cell of cells) cell?.cleanup?.() } }
}

test('detached model choices dismiss outside without an anchor and clean up their listener', async () => {
  const listeners = new Map(), windowListeners = new Map()
  const doc = { addEventListener(type, fn, capture) { assert.equal(capture, true); listeners.set(type, fn) },
    removeEventListener(type, fn, capture) { assert.equal(capture, true); assert.equal(listeners.get(type), fn); listeners.delete(type) },
    defaultView: { addEventListener(type, fn) { windowListeners.set(type, fn) }, removeEventListener(type, fn) { assert.equal(windowListeners.get(type), fn); windowListeners.delete(type) } } }
  const inside = {}, outside = {}
  let dismissed = 0
  const props = { anchor: { current: null }, panel: { current: { ownerDocument: doc, contains: node => node === inside } },
    open: true, dismiss: () => dismissed++ }
  const host = await component('client-primitives.jsx', 'useDismissOnOutsidePointer', props, {},
    (fn, p) => fn(p.anchor, p.open, p.dismiss, p.panel))
  assert.equal(listeners.size, 2)
  for (const fn of listeners.values()) fn({ target: inside })
  assert.equal(dismissed, 0)
  for (const fn of listeners.values()) fn({ target: outside })
  assert.equal(dismissed, 2)
  for (const fn of windowListeners.values()) fn()
  assert.equal(dismissed, 4)
  host.render({ open: false })
  assert.equal(listeners.size, 0)
  assert.equal(windowListeners.size, 0)
  host.dispose()
})

test('project action belongs only to this bundle and the native button opens its declared homepage', async () => {
  const t = key => key
  for (const subject of [undefined, { kind: 'item', id: 'other' }, { kind: 'row', pkg: { name: 'dsh-codex-subscription' } }, { kind: 'bundle', pkg: { name: 'other' } }]) {
    const host = await component('client-section.jsx', 'ProjectAction', { subject, t })
    assert.equal(host.tree, null)
    host.dispose()
  }
  const action = await component('client-section.jsx', 'ProjectAction', { subject: { kind: 'bundle', pkg: { name: 'dsh-codex-subscription' } }, t })
  assert.ok(action.tree)
  action.dispose()
  const host = await component('client-section.jsx', 'ProjectLink', { t }, { './client-shared.js': { PROJECT_URL } })
  try {
    const calls = []
    host.window.open = (...args) => calls.push(args)
    host.tree.props.onClick()
    assert.deepEqual(calls, [[PROJECT_URL, '_blank', 'noopener,noreferrer']])
  } finally { host.dispose() }
})

test('auto preserves third-party pickers and restores the speed menu when they unload', async () => {
  const modelSlot = 'conversation.input.model', labelSlot = 'conversation.input.model.label'
  const core = new SlotCore()
  core.register({ name: 'root', children: { [modelSlot]: { kind: 'single', scope: 'session' } } }, named('composer'))
  const native = named('native'), legacy = named('legacy'), external = named('external'), badge = named('badge')
  core.register({ name: modelSlot, children: { [labelSlot]: { kind: 'single', scope: 'session', inline: true } } }, native)
  core.register({ name: labelSlot }, badge)
  let settings = {}
  const handler = createSubscriptionRpcHandler({ preferences: {
    status: () => ({ ...settings, writable: true }),
    update: async patch => { settings = { ...settings, ...patch } },
  } })
  const rpc = { call: (_channel, endpoint, payload) => handler(endpoint, payload, new AbortController().signal) }
  const preference = createPreferenceController(rpc)
  const winner = () => core.entriesOfSlot(modelSlot)[0].component
  const dispose = registerModelPickerExtensions({
    inject: (_key, install) => install(),
    entries: key => core.entries(key),
    subscribe: (key, callback) => core.subscribe(key, callback),
    register: (options, component) => core.register(options, component),
  }, preference, () => ({}), named('options'), named('bolt'))
  try {
    assert.equal(winner(), native, 'older hosts without model.options keep the native picker untouched')
    await preference.load()
    assert.equal(preference.getSnapshot().composerModelPicker, 'auto')
    assert.equal(winner(), native)
    assert.equal(preference.getSnapshot().composerModelPickerActive, false)
    assert.equal(core.entriesOfSlot(labelSlot)[0].component, badge)
    await preference.set({ composerModelPicker: 'legacy' })
    assert.equal(settings.composerModelPicker, 'legacy', 'saved legacy preference stays schema-valid')
    assert.equal(winner(), native)
    assert.equal(preference.getSnapshot().composerModelPickerActive, false)
    await preference.set({ composerModelPicker: 'dsh' })
    assert.equal(winner(), native)
    assert.equal(core.entriesOfSlot(labelSlot)[0].component, badge)
  } finally { dispose(); preference.dispose() }
})

test('the subscription extends the rc.2 model menu without shadowing Team or a third-party picker', () => {
  const menu = 'conversation.input.model', options = menu + '.options'
  const core = new SlotCore()
  const native = named('native'), extra = named('extra'), team = named('team'), external = named('external')
  core.register({ name: 'root', children: { [menu]: { kind: 'single', scope: 'session' } } }, named('composer'))
  core.register({ name: menu, children: {
    [menu + '.label']: { kind: 'single', scope: 'session', inline: true },
    [options]: { kind: 'list', scope: 'session' },
  } }, native)
  core.register({ name: options, id: 'agent-team' }, team)
  let state = { status: 'ready', composerModelPicker: 'auto' }, active, sync
  const preference = { getSnapshot: () => state, subscribe: fn => { sync = fn; return () => {} }, setComposerModelPickerActive: value => { active = value } }
  const dispose = registerModelPickerExtensions({
    inject: (_key, install) => install(),
    entries: key => core.entries(key),
    subscribe: (key, callback) => core.subscribe(key, callback),
    register: (config, component) => core.register(config, component),
  }, preference, () => ({}), extra)
  try {
    assert.equal(core.entriesOfSlot(menu)[0].component, native)
    assert.deepEqual(core.entriesOfSlot(options).map(entry => entry.component), [extra, team])
    assert.equal(active, true)
    const unregister = core.register({ name: menu, priority: -10 }, external)
    sync()
    assert.equal(core.entriesOfSlot(menu)[0].component, external)
    assert.deepEqual(core.entriesOfSlot(options).map(entry => entry.component), [team])
    assert.equal(active, false)
    unregister()
    state = { ...state, composerModelPicker: 'dsh' }
    sync()
    assert.equal(active, false)
    assert.deepEqual(core.entriesOfSlot(options).map(entry => entry.component), [team])
    state = { ...state, composerModelPicker: 'legacy' }
    sync()
    assert.equal(core.entriesOfSlot(menu)[0].component, native)
    assert.deepEqual(core.entriesOfSlot(options).map(entry => entry.component), [extra, team])
    assert.equal(active, true, 'saved legacy preference activates native picker extensions')
  } finally { dispose() }
})

test('native model choices write their session and reject a stale detached submenu', async () => {
  const model = 'gpt-6.1-sol'
  const profile = { fastModels: [model], verbosityModels: [model], speedMode: 'ultrafast', outputVerbosity: 'high' }
  const snapshots = new Map([['a', { status: 'ready', writable: true, speedMode: 'fast', outputVerbosity: 'low' }],
    ['b', { status: 'ready', writable: true, speedMode: 'standard', outputVerbosity: 'medium' }]])
  const changes = []
  const sessionPreferences = {
    getSnapshot: id => snapshots.get(id) ?? {},
    async set(id, patch, expected) {
      assert.equal(snapshots.get(id), expected)
      changes.push([id, { ...patch }])
      snapshots.set(id, { ...expected, ...patch })
      return true
    },
  }
  const props = { available: true, sessionId: 'a', sessionPreferences,
    directory: { subscribe: () => () => {}, getSnapshot: () => ({ current: { provider: 'openai-codex', model } }) },
    preference: { set: () => assert.fail('menu must not write profile defaults') }, t: key => key, dismiss() {}, reportFailure: assert.fail,
    optionsMenu: { set(value) { this.request = value } },
  }
  const h = await component('client-model-select.jsx', 'CodexNativeModelOptions', props, { './settings-contract.js': settingsContract, './client-shared.js': {
    usePreferenceSnapshot: () => profile, useSessionPreferenceSnapshot: (store, id) => store.getSnapshot(id),
  } })
  // Reuse the same provider, model and anchor so only the session identity can
  // tell the old detached choices from the current selection.
  const trigger = { isConnected: true, getAttribute: () => 'menu-id' }
  const menu = { id: 'menu-id', getBoundingClientRect: () => ({ width: 100, right: 100, bottom: 100 }),
    ownerDocument: { querySelectorAll: () => [trigger], defaultView: { innerWidth: 900, innerHeight: 700 } } }
  const open = field => {
    const row = nodes(h.tree, node => node.props['data-codex-model-option'] === field)[0]
    row.props.onClick({ currentTarget: { closest: () => menu } })
    return props.optionsMenu.request
  }
  try {
    const old = open('speedMode')
    assert.equal(old.value, 'fast')
    snapshots.delete('a')
    h.render({ sessionId: 'b' })
    assert.equal(old.isCurrent(), false)
    await old.select('standard')
    assert.deepEqual(changes, [])
    const verbosity = open('outputVerbosity')
    assert.equal(verbosity.sessionId, 'b')
    assert.equal(verbosity.value, 'medium')
    await verbosity.select('low')
    h.render()
    const next = open('speedMode')
    assert.equal(next.value, 'standard')
    await next.select('fast')
    assert.deepEqual(changes, [['b', { outputVerbosity: 'low' }], ['b', { speedMode: 'fast' }]])
  } finally { h.dispose() }
})

test('speed shortcut reads and toggles its own session rather than the global default', async () => {
  const model = 'gpt-6.1-sol'
  const profile = { status: 'ready', speedShortcut: 'label', speedMode: 'ultrafast', fastModels: [model], composerModelPickerActive: true }
  const a = { status: 'ready', writable: true, speedMode: 'fast' }
  const b = { status: 'ready', writable: true, speedMode: 'standard' }
  const snapshots = new Map([['a', a], ['b', b]])
  const changes = []
  const props = { available: true, sessionId: 'a',
    sessionPreferences: { set(id, patch, expected) { assert.equal(snapshots.get(id), expected); changes.push([id, { ...patch }]) } },
    directory: { subscribe: () => () => {}, getSnapshot: () => ({ current: { provider: 'openai-codex', model } }) },
    preference: { set: () => assert.fail('shortcut must not write profile defaults') }, t: key => key,
  }
  const document = { createElement: () => ({ remove() {} }), head: { append() {} } }
  let observedSession
  const h = await component('client-speed-shortcut.jsx', 'CodexSpeedShortcut', props, { './settings-contract.js': settingsContract, './client-shared.js': {
    usePreferenceSnapshot: () => profile, useSessionPreferenceSnapshot: (_store, id) => { observedSession = id; return snapshots.get(id) ?? {} },
  } }, undefined, { document })
  try {
    assert.equal(h.tree.props['data-speed'], 'fast')
    h.tree.props.children.props.onClick()
    h.render({ sessionId: 'b' })
    assert.equal(h.tree.props['data-speed'], 'standard')
    h.tree.props.children.props.onClick()
    assert.deepEqual(changes, [['a', { speedMode: 'standard' }], ['b', { speedMode: 'fast' }]])
    profile.speedShortcut = 'off'
    assert.equal(h.render(), null)
    assert.equal(observedSession, 'b', 'the detached model submenu retains access after its native parent dismisses')
    profile.composerModelPickerActive = false
    h.render()
    assert.equal(observedSession, undefined, 'no session preference subscription is needed with both surfaces off')
  } finally { h.dispose() }
})

test('a third-party owner can expose standard options; labels yield without replacing its menu', async () => {
  const menu = 'conversation.input.model', options = menu + '.options', label = menu + '.label'
  const core = new SlotCore(), legacy = named('legacy'), extra = named('extra'), bolt = named('bolt'), otherLabel = named('other-label')
  core.register({ name: 'root', children: { [menu]: { kind: 'single', scope: 'session' } } }, named('composer'))
  const owner = named('third-party')
  core.register({ name: menu, priority: -20, children: { [options]: { kind: 'list', scope: 'session' }, [label]: { kind: 'single', scope: 'session', inline: true } } }, owner)
  const team = named('team')
  core.register({ name: options, id: 'team' }, team)
  let state = { status: 'ready', composerModelPicker: 'auto', speedMode: 'fast' }, sync
  const preference = { getSnapshot: () => state, subscribe: fn => { sync = fn; return () => {} }, setComposerModelPickerActive() {} }
  const dispose = registerModelPickerExtensions({
    inject: (_key, fn) => fn(), entries: key => core.entries(key), subscribe: (key, fn) => core.subscribe(key, fn),
    register: (opts, component) => core.register(opts, component),
  }, preference, () => ({}), extra, bolt)
  try {
    assert.deepEqual(core.entries(menu).map(e => e.component), [owner])
    assert.deepEqual(core.entries(options).map(e => e.component), [extra, team])
    assert.equal(core.entries(label)[0].component, bolt)
    const removeOther = core.register({ name: label }, otherLabel)
    await flush()
    assert.deepEqual(core.entries(label).map(e => e.component), [otherLabel])
    removeOther(); await flush()
    assert.equal(core.entries(label)[0].component, bolt)
    state = { ...state, speedMode: 'standard' }; sync()
    assert.deepEqual(core.entries(label).map(e => e.component), [bolt], 'global Standard cannot suppress a session-local speed badge')
    state = { ...state, composerModelPicker: 'dsh' }; sync()
    assert.deepEqual(core.entries(options).map(e => e.component), [team])
  } finally { dispose() }
  assert.deepEqual(core.entries(menu).map(e => e.component), [owner])
  assert.deepEqual(core.entries(options).map(e => e.component), [team])
})

test('inline speed indication preserves model badges and never marks another provider or unselected model', async () => {
  const snapshot = { speedMode: 'fast' }
  const profile = { speedMode: 'ultrafast', fastModels: ['gpt-6.1-sol'], ultrafastModels: ['gpt-6.1-sol'] }
  const props = { available: true, sessionId: 'a', provider: { id: 'openai-codex' }, model: { id: 'gpt-6.1-sol', name: 'GPT-6.1-Sol', badge: { text: 'Original badge', tone: 'info' } }, placement: 'trigger', selected: true, resolveText: text => text, t: key => key }
  const h = await component('client-model-select.jsx', 'CodexModelLabel', props, { './settings-contract.js': settingsContract, './client-shared.js': {
    usePreferenceSnapshot: () => profile, useSessionPreferenceSnapshot: (_controller, id) => id === 'a' ? snapshot : {},
  } })
  const bolts = () => nodes(h.tree, n => n.props.className === 'codexModelSelectBolt')
  try {
    assert.equal(bolts()[0].props['aria-label'], 'speedFast')
    assert.equal(h.tree.props.children.filter(Boolean)[0].props.className, 'codexModelSelectBolt', 'bolt precedes the model name')
    assert.equal(nodes(h.tree, n => n.props.className === 'codexModelCatalogBadge')[0].props.children, 'Original badge')
    snapshot.speedMode = 'ultrafast'; h.render()
    assert.equal(bolts()[0].props['aria-label'], 'speedUltrafast')
    h.render({ ...props, placement: 'menu' }); assert.equal(bolts().length, 0)
    h.render({ ...props, placement: 'option' }); assert.equal(bolts().length, 0)
    h.render({ ...props, selected: false }); assert.equal(bolts().length, 0)
    h.render({ ...props, provider: { id: 'another-provider' } }); assert.equal(bolts().length, 0)
    snapshot.speedMode = 'standard'; h.render(props); assert.equal(bolts().length, 0)
  } finally { h.dispose() }
})

test('yielding the model menu keeps speed available in settings and maps saved legacy choice to auto', async () => {
  const snapshot = { status: 'ready', writable: true, composerModelPicker: 'legacy', composerModelPickerActive: true, speedMode: 'fast', ultrafastModels: [] }
  const preference = { set: async patch => { Object.assign(snapshot, patch) } }
  const h = await component('client-pages.jsx', 'ModelsPage', { preference, t: key => key }, {
    './client-shared.js': { usePreferenceSnapshot: () => snapshot },
    './settings-contract.js': settingsContract,
  })
  const control = () => nodes(h.tree, node => node.props.field === 'composerModelPicker')[0]
  const speed = () => {
    const group = nodes(h.tree, node => node.props.role === 'group' && node.props['aria-label'] === 'legacyModelPicker')[0]
    const row = nodes(group, node => node.props.snapshot === snapshot && node.props.field === undefined)[0]
    return row && nodes(row.type(row.props), node => node.props.field === 'speedMode')[0]
  }
  try {
    assert.equal(speed().props.snapshot.speedMode, 'fast')
    assert.deepEqual([...control().props.values], ['auto', 'dsh'])
    assert.equal(control().props.snapshot.composerModelPicker, 'auto')
    snapshot.composerModelPickerActive = false
    h.render()
    assert.equal(speed().props.snapshot.speedMode, 'fast')
    assert.equal(snapshot.speedMode, 'fast')
    snapshot.composerModelPicker = 'dsh'
    h.render()
    assert.equal(control().props.snapshot.composerModelPicker, 'dsh')
    snapshot.composerModelPickerActive = true
    h.render()
    assert.equal(speed().props.snapshot.speedMode, 'fast')
  } finally { h.dispose() }
})

test('account selection shows full emails, allows hiding and requires separate logout confirmation', async () => {
  const calls = []
  const account = id => ({ authenticated: true, accounts: [{ id, active: true, email: `${id}@example.test` }] })
  const h = await component('client-account.jsx', 'AccountCard', {
    account: account('first'), t: key => key, setAccount() {}, onSignedOut() {},
    rpc: { async call(_channel, endpoint) { calls.push(endpoint); return { authenticated: false } } },
  }, {
    './client-shared.js': { maskEmail, notifyQuickQuota() {} },
    './client-account-quota.jsx': { useAccountQuotas: () => ({ entries: {} }) },
  })
  const email = () => {
    const item = nodes(h.tree, node => node.props.candidate?.email)[0]
    return item.type(item.props)
  }
  const click = label => { nodes(h.tree, node => node.props.children === label)[0].props.onClick(); h.render() }
  try {
    assert.equal(email().props.children, 'first@example.test')
    email().props.onClick(); h.render()
    assert.notEqual(email().props.children, 'first@example.test')
    h.render({ account: account('second') })
    assert.equal(email().props.children, 'second@example.test')
    click('logout'); assert.deepEqual(calls, [])
    click('removeCancel'); assert.deepEqual(calls, [])
    click('logout'); click('signOutConfirm')
    await flush(); h.render()
    assert.deepEqual(calls, ['logout'])
  } finally { h.dispose() }
})

test('quota reset cancellation sends no consume request and acceptance requires acknowledgement', async () => {
  const calls = []; let consumed = 0
  const h = await component('client-usage.jsx', 'ResetCreditControl', {
    credit: { ref: 'credit-ref' }, hasExhaustedQuota: true, onConsumed() { consumed++ }, t: key => key,
    rpc: { async call(_channel, endpoint) { calls.push(endpoint); return { ok: true, value: endpoint === 'reset-credit/prepare' ? { challengeId: 'challenge', readyAt: 0 } : { code: 'reset' } } } },
  }, { './client-shared.js': { unwrap, fill: value => value } })
  const button = label => nodes(h.tree, node => node.props.children === label)[0]
  try {
    button('resetUse').props.onClick(); await flush(); h.render()
    assert.equal(button('resetFinal').props.disabled, true)
    button('cancel').props.onClick(); h.render()
    assert.deepEqual(calls, ['reset-credit/prepare'])
    button('resetUse').props.onClick(); await flush(); h.render()
    nodes(h.tree, node => node.type === 'input' && node.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } }); h.render()
    assert.equal(button('resetFinal').props.disabled, false)
    button('resetFinal').props.onClick(); await flush(); h.render()
    assert.deepEqual(calls, ['reset-credit/prepare','reset-credit/prepare','reset-credit/consume'])
    assert.equal(consumed, 1)
  } finally { h.dispose() }
})

test('refreshing the reset cards leaves the current card mounted until its replacement arrives', async () => {
  const next = deferred()
  const credit = { ref: 'stable-card', name: 'Full reset' }
  let inspections = 0
  const h = await component('client-usage.jsx', 'ResetCreditList', {
    count: 1, refreshKey: 'first', t: key => key,
    rpc: { async call() {
      inspections++
      return inspections === 1 ? { ok: true, value: { credits: [credit] } } : next.promise
    } },
  }, { './client-shared.js': { unwrap } })
  const visibleRefs = () => nodes(h.tree, node => node.props.credit).map(node => node.key)
  try {
    await flush(); h.render()
    assert.deepEqual(visibleRefs(), [credit.ref])
    h.render({ refreshKey: 'next' })
    assert.deepEqual(visibleRefs(), [credit.ref])
    next.resolve({ ok: true, value: { credits: [credit] } })
    await flush(); h.render()
    assert.deepEqual(visibleRefs(), [credit.ref])
  } finally { h.dispose() }
})

test('zero-quota polling does not reload reset cards, but an explicit refresh still does', async () => {
  let quota = { usage: { fetchedAt: Date.now(), rateLimits: [{ id: 'codex', windows: [{ usedPercent: 100, remainingPercent: 0, windowSeconds: 18000 }] }], resetCredits: { availableCount: 1 } } }
  const refreshes = []
  const h = await component('client-usage.jsx', 'UsageCard', {
    rpc: {}, t: key => key, signedIn: true, resetKey: 0, preference: {},
  }, { './client-quota.jsx': { useQuotaUsage: () => ({ ...quota, refresh: async force => refreshes.push(force) }) } })
  const cards = () => nodes(h.tree, node => node.props.hasExhaustedQuota === true && node.props.count === 1)[0]
  try {
    const initial = cards().props.refreshKey
    for (let n = 0; n < 3; n++) {
      quota = { usage: { ...quota.usage, fetchedAt: quota.usage.fetchedAt + 5000 } }
      h.render()
      assert.equal(cards().props.refreshKey, initial)
    }
    nodes(h.tree, node => node.props.className === 'codexSubscriptionRefresh')[0].props.onClick()
    h.render()
    assert.notEqual(cards().props.refreshKey, initial)
    assert.deepEqual(refreshes, [true])
  } finally { h.dispose() }
})

test('quota marks an old reading outside forecast mode and distinguishes refresh failures from sign-in expiry', async () => {
  const now = Date.now()
  const reading = { fetchedAt: now - 1000, rateLimits: [{ id: 'codex', windows: [{ remainingPercent: 77, windowSeconds: 604800, resetsAt: now / 1000 + 60 }] }] }
  let snapshot = { now, usage: reading }
  const h = await component('client-usage.jsx', 'UsageCard', {
    rpc: {}, t: key => key, signedIn: true, resetKey: 0, preference: {},
  }, {
    './client-quota.jsx': { useQuotaUsage: () => snapshot },
    './quota-forecast-view.js': { quotaReadingIsStale },
    './client-shared.js': { usePreferenceSnapshot: () => ({ quickQuotaMode: 'off' }), uiLocale: () => 'en-US', validDate, fill: value => value, percent: String, windowLabel: String, usageFailureText },
  })
  const label = () => nodes(h.tree, node => node.type === 'time' && node.props.className === 'codexSubscriptionFreshness')[0]?.props.children
  const alert = () => nodes(h.tree, node => node.props.role === 'alert')[0]?.props.children
  try {
    assert.equal(label(), 'usageUpdated')
    snapshot = { now: now + 61_000, usage: reading }; h.render()
    assert.equal(label(), 'usageLastKnown')
    assert.equal(alert(), undefined)
    snapshot = { now, usage: reading, error: 'Could not read ChatGPT usage' }; h.render()
    assert.equal(label(), 'usageLastKnown')
    assert.equal(alert(), 'usageRefreshFailed')
    snapshot = { now, usage: reading, error: SIGN_IN_RENEW }; h.render()
    assert.equal(label(), 'usageLastKnown')
    assert.equal(alert(), 'resetRenewLogin')
    snapshot = { now, error: 'Request timed out' }; h.render()
    assert.equal(label(), undefined)
    assert.equal(alert(), 'usageRefreshFailed')
    snapshot = { now, usage: reading }; h.render()
    assert.equal(label(), 'usageUpdated')
    assert.equal(alert(), undefined)
  } finally { h.dispose() }
})

const renderLocal = (fn, props) => expandComponents(fn(props), node => !node.type.displayName)
const quotaText = tree => Array.isArray(tree) ? tree.map(quotaText).join('')
  : typeof tree === 'string' ? tree : tree?.props ? quotaText(tree.props.children) : ''

function quotaFixture() {
  const now = Date.UTC(2026, 11, 31, 23, 59, 30)
  const prefs = { active: true, showQuotaCountdown: true, dateTimeFormat: 'iso', locale: 'en-US' }
  const clocks = []
  const dependencies = {
    './client-shared.js': { validDate, windowLabel, isApproximateWindow, percent: String, notifyQuickQuota() {} },
    './client-date-time.js': { quotaCountdown, useMinuteClock: (active, reset) => { if (active) clocks.push(reset); return now },
      useDateTime: () => ({ ...prefs, format: (value, style) => formatDateTime(value, prefs.dateTimeFormat, style, prefs.locale, 'UTC') }) },
  }
  return { now, resetsAt: now / 1000 + 90, t: key => en[key] ?? key, prefs, clocks, dependencies }
}

test('open composer details follow language, date format and countdown without losing Runway', async () => {
  const { now, resetsAt, t, prefs, dependencies } = quotaFixture()
  const windows = [{ windowSeconds: 604800, remainingPercent: 33, resetsAt: resetsAt + 86400 },
    { windowSeconds: 18000, remainingPercent: 61, resetsAt, forecast: { status: 'calibrating' } }]
  const current = { provider: 'openai-codex', model: 'gpt-5.5' }
  const quotas = selectModelQuotaWindows({ rateLimits: [{ id: 'codex', windows }] }, current.model).map(q => ({ ...q, now, fetchedAt: now }))
  const h = await component('client-composer-quota.jsx', 'CodexComposerQuota', {
    t, directory: { getSnapshot: () => ({ current }) }, activity: { current() {} }, openSettings() {},
  }, {
    ...dependencies, './settings-contract.js': settingsContract,
    './client-shared.js': { ...await import('../src/client-shared.js'), usePreferenceSnapshot: () => ({ status: 'ready', quickQuotaMode: 'forecast', quotaAlerts: 'off' }) },
    './client-quota.jsx': { useQuickQuota: () => ({ quotas }) }, './capability-settings.js': { quotaWarning: () => false },
  }, renderLocal)
  const details = () => quotaText(nodes(h.tree, node => node.props.role === 'dialog')[0])
  try {
    nodes(h.tree, node => node.props['aria-haspopup'] === 'dialog')[0].props.onMouseEnter(); h.render()
    assert.match(details(), /61% remaining.*2027-01-01 00:01.*in 2m.*33% remaining/u)
    assert.ok(details().includes(en.quotaForecastCalibrating))
    Object.assign(prefs, { locale: 'ru', dateTimeFormat: 'shortMonth', showQuotaCountdown: false })
    h.render({ t: key => ru[key] })
    assert.match(details(), /61% осталось.*1 янв 00:01/u)
    assert.ok(!details().includes('через') && details().includes(ru.quotaForecastCalibrating))
    assert.ok(details().includes(ru.sessionActivity) && details().includes(ru.openSubscriptionSettings))
  } finally { h.dispose() }
})

test('saved account quotas sort only Codex periods and distinguish zero from missing data', async () => {
  const { resetsAt, t, prefs, clocks, dependencies } = quotaFixture()
  const windows = Object.freeze([{ windowSeconds: 604800, remainingPercent: null, resetsAt: Number.MAX_SAFE_INTEGER }, { windowSeconds: 18000, remainingPercent: 0, resetsAt }])
  const entry = { usage: { rateLimits: [{ id: 'other', windows: [{ remainingPercent: 33 }] }, { id: 'codex', windows }] } }
  const h = await component('client-account-quota.jsx', 'AccountQuota', { entry, t, showQuota: true }, dependencies, renderLocal)
  try {
    const text = quotaText(h.tree)
    assert.ok(text.includes(`${en.windowFiveHours}0% ${en.quotaRemainingLabel}`) && text.includes(`${en.windowWeekly}${en.unavailable}`))
    assert.ok(text.indexOf(en.windowFiveHours) < text.indexOf(en.windowWeekly))
    assert.ok(text.includes(en.quotaResetMissing) && text.includes('2027-01-01 00:01') && text.includes('in 2m'))
    assert.doesNotMatch(text, /33%|NaN|Invalid Date/u)
    prefs.showQuotaCountdown = false; prefs.dateTimeFormat = 'eu'
    const changed = quotaText(h.render())
    assert.ok(changed.includes('01.01, 00:01') && !changed.includes('in 2m'))
    assert.equal(nodes(h.render({ showQuota: false }), node => node.type === 'time').length, 0)
    assert.deepEqual(clocks, [resetsAt])
  } finally { h.dispose() }
})

test('quota probe matches periods across gaps and never counts down a previous reading', async () => {
  const { resetsAt, t, clocks, dependencies } = quotaFixture()
  const before = Object.freeze([{ windowSeconds: 604800, remainingPercent: 70, resetsAt }, { windowSeconds: 18000, remainingPercent: 0 }])
  const after = Object.freeze([{ windowSeconds: 604800, remainingPercent: 60, resetsAt }, { windowSeconds: 86400, remainingPercent: 80 }])
  const result = { id: 'a', status: 'completed', windows: after }
  const h = await component('client-quota-probe.jsx', 'QuotaProbe', {
    accounts: [{ id: 'a' }], names: ['A'], t, refresh() {}, entries: { a: { usage: { rateLimits: [{ id: 'codex', windows: before }] } } },
    rpc: { async call() { return { results: [result] } } },
  }, dependencies, renderLocal, { AbortController })
  const probe = async () => {
    nodes(h.tree, node => node.props.label === 'A')[0].props.onChange(true); h.render()
    nodes(h.tree, node => node.props.variant === 'primary')[0].props.onClick(); await flush(); h.render()
    return nodes(h.tree, node => node.type === 'section').map(quotaText)
  }
  try {
    nodes(h.tree, node => node.props['aria-expanded'] === false)[0].props.onClick(); h.render()
    const [old, fresh] = await probe()
    for (const column of [old, fresh]) {
      assert.ok(column.includes(en.windowFiveHours) && column.indexOf(en.windowFiveHours) < column.indexOf(en.windowDaily))
      assert.ok(column.indexOf(en.windowDaily) < column.indexOf(en.windowWeekly))
    }
    assert.ok(old.includes(`${en.windowDaily}${en.unavailable}`) && old.includes('70%') && !old.includes('in 2m'))
    assert.ok(fresh.includes(`${en.windowFiveHours}${en.unavailable}`) && fresh.includes('60%') && fresh.includes('in 2m'))
    assert.deepEqual(clocks, [resetsAt])
    delete result.windows
    const [prior, missing] = await probe()
    assert.ok(prior?.includes('70%') && !prior.includes('in 2m'))
    assert.ok(missing.includes(en.unavailable) && !missing.includes('0%'))
  } finally { h.dispose() }
})

test('quota summary labels Codex periods and keeps the lowest marker across rate limits separate from extra credits', async () => {
  const { now, resetsAt, t, dependencies } = quotaFixture()
  const windows = Object.freeze([{ windowSeconds: 604800, remainingPercent: 60, resetsAt }, { windowSeconds: 18000, remainingPercent: 90 }])
  const extra = { windowSeconds: 86400, remainingPercent: 20 }
  const usage = { fetchedAt: now, rateLimits: [{ id: 'codex', name: 'Codex', windows }, { id: 'extra', name: 'Extra', windows: [extra] }],
    chatPass: { windows: [{ windowSeconds: 604800, remainingPercent: 5, resetsAt }] }, individualLimit: { used: '99', limit: '100', remainingPercent: 1, resetsAt } }
  const h = await component('client-usage.jsx', 'UsageCard', { signedIn: true, t }, {
    ...dependencies, './quota-forecast-view.js': { quotaReadingIsStale }, './client-quota.jsx': { useQuotaUsage: () => ({ now, usage }) },
    './client-shared.js': { ...await import('../src/client-shared.js'), usePreferenceSnapshot: () => ({}) },
  }, renderLocal)
  try {
    const text = quotaText(h.tree)
    assert.ok(text.includes(`Codex: ${en.quotaPeriodFiveHours}90%`) && text.includes(`Codex: ${en.quotaPeriodWeekly}60%`))
    assert.ok(text.includes(`Extra20%${en.windowDaily}${en.lowestQuota}`))
    assert.ok(text.includes(en.chatPass) && text.includes(en.monthlyCreditLimit) && text.includes(en.resetUnknown))
    assert.equal(nodes(h.tree, node => node.type === 'time' && node.props.title === '2027-01-01 00:01:00').length, 3)
    assert.equal(nodes(h.tree, node => node.type === 'progress').length, 5)
    extra.remainingPercent = 0
    const exhausted = quotaText(h.render())
    assert.ok(exhausted.includes(en.quotaBlocked) && !exhausted.includes(en.lowestQuota))
    usage.fetchedAt -= 600_000
    assert.ok(!quotaText(h.render()).includes(en.quotaBlocked))
  } finally { h.dispose() }
})

test('catalog timeouts explain the failure while retaining an available directory', async () => {
  for (const source of ['unavailable', 'cached', 'online']) {
    const h = await component('client-preferences.jsx', 'ModelCatalogStatus', { t: key => key, preference: {} }, {
      './client-shared.js': { usePreferenceSnapshot: () => ({ modelError: 'timeout', catalogStatus: { source, refresh: 'failed' } }) },
    })
    try { assert.ok(nodes(h.tree, node => node.props.children === (source === 'unavailable' ? 'catalogTimeout' : 'catalogCachedTimeout')).length) }
    finally { h.dispose() }
  }
})

test('both settings entries keep independent HTML radio groups and the same selected preference', async () => {
  const additions = {
    './settings-contract.js': settingsContract,
    './client-shared.js': { usePreferenceSnapshot: () => ({ status: 'ready', writable: true, quickQuotaMode: settingsContract.QUICK_QUOTA_MODE_FORECAST }) },
  }
  const props = { preference: {}, t: key => key }
  const expandRadios = (fn, value) => expandComponents(fn(value), node => node.type?.name === 'Radios')
  const first = await component('client-preferences.jsx', 'QuickQuotaPreference', props, additions, expandRadios)
  const second = await component('client-preferences.jsx', 'QuickQuotaPreference', props, additions, expandRadios)
  const radios = host => nodes(host.tree, node => node.type === 'input' && node.props.type === 'radio')
  try {
    const firstName = radios(first)[0].props.name
    const secondName = radios(second)[0].props.name
    assert.notEqual(firstName, secondName)
    for (const host of [first, second]) {
      assert.equal(new Set(radios(host).map(node => node.props.name)).size, 1)
      assert.equal(radios(host).filter(node => node.props.checked).length, 1)
    }
    first.render(); second.render()
    assert.equal(radios(first)[0].props.name, firstName)
    assert.equal(radios(second)[0].props.name, secondName)
  } finally { first.dispose(); second.dispose() }
})

const connectorAccountKey = settingsContract.CONNECTOR_ACCOUNT_FIELD
const connectorAccounts = [
  { id: 'local-vault-A', label: 'App workspace', email: 'reader@example.com', active: false },
  { id: 'local-vault-B', label: 'Model workspace', email: 'writer@example.com', active: true },
]
const accountRoster = accounts => ({ status: 'ready', account: { authenticated: true, accounts } })

async function connectorPreferenceView(preference, locale = en, retryAccount) {
  const menuType = named('Menu'), buttonType = named('Button')
  const t = key => locale[key]
  const host = await component('client-preferences.jsx', 'ConnectorsPreference', {
    preference, t, accountSnapshot: accountRoster(connectorAccounts), retryAccount,
  }, {
    './settings-contract.js': settingsContract,
    './client-shared.js': { usePreferenceSnapshot: current => current.getSnapshot(), accountStatusErrorText, maskEmail },
    './client-primitives.jsx': { Menu: menuType, Button: buttonType, IconChevronDownOutline14: named('Chevron') },
  }, (render, props) => {
    const modeTree = expandComponents(render(props), node => node.type?.name === 'Radios')
    const selector = nodes(modeTree, node => typeof node.type === 'function' && node.props.accountSnapshot !== undefined)[0]
    return selector ? [modeTree, selector.type(selector.props)] : modeTree
  })
  const byId = id => nodes(host.tree, node => node.props.id === id)[0]
  return { host, t, byId,
    menu: () => nodes(host.tree, node => node.type === menuType)[0]?.props,
    button: text => nodes(host.tree, node => node.type === buttonType && node.props.children === text)[0]?.props,
    mode: value => nodes(host.tree, node => node.type === 'label' && node.props.children[1].props.children === t(`connectors_${value}`))[0]?.props.children[0].props,
    status: (role = 'status') => nodes(host.tree, node => node.props.role === role).map(node => node.props.children),
    modeNote: () => byId(nodes(host.tree, node => node.props.role === 'radiogroup')[0].props['aria-describedby']).props,
  }
}

async function connectorPreferenceFixture(connectorMode, locale = en, saved = '') {
  const snapshot = { status: 'ready', writable: true, connectors: connectorMode, [connectorAccountKey]: saved }
  const patches = [], retries = []
  const preference = { getSnapshot: () => snapshot, set: patch => { patches.push({ ...patch }); Object.assign(snapshot, patch) }, retry: () => retries.push('preferences') }
  return { ...await connectorPreferenceView(preference, locale, () => retries.push('account')), snapshot, patches, retries }
}

test('connector settings distinguish the selected connector account from the current inference account', async () => {
  const { host, t, patches, menu, byId } = await connectorPreferenceFixture('ask')
  try {
    const trigger = menu().anchor.props
    assert.ok(trigger['aria-label'].startsWith(t('connectorAccountTitle')))
    assert.ok(trigger['aria-label'].includes(t('connectorAccountFollow')))
    const [current, disclosure] = trigger['aria-describedby'].split(' ').map(id => byId(id).props.children)
    assert.match(current, /Model workspace · writer@example.com/u)
    assert.match(disclosure, /model used in this chat.*DSH conversation history/u)
    trigger.onClick(); host.render()
    assert.equal(menu().open, true)
    assert.equal(menu().selectedId, '')
    assert.equal(menu().items[1].id, 'local-vault-A')
    assert.match(menu().items[1].label, /App workspace · reader@example.com/u)
    menu().onSelect(menu().items[1].id); host.render()
    assert.equal(menu().open, false)
    assert.match(menu().anchor.props['aria-label'], /App workspace/u)
    const currentLabel = () => byId(menu().anchor.props['aria-describedby'].split(' ')[0]).props.children
    assert.match(currentLabel(), /Model workspace/u)
    host.render({ accountSnapshot: accountRoster(connectorAccounts.map(account => ({ ...account, active: !account.active }))) })
    assert.equal(menu().selectedId, 'local-vault-A')
    assert.match(currentLabel(), /App workspace/u)
    menu().anchor.props.onClick(); host.render()
    assert.equal(menu().open, true)
    host.render({ active: false })
    assert.equal(menu().open, false)
    host.render({ active: true })
    assert.equal(menu().open, false)
    assert.deepEqual(patches, [{ [connectorAccountKey]: 'local-vault-A' }])
  } finally { host.dispose() }
})

test('a pinned connector can select ask or direct write and persists the mode separately from the account', async () => {
  let saved = { writable: true }
  const patches = []
  const rpc = { async call(_channel, endpoint, patch) {
    if (endpoint === 'preferences/update') {
      patches.push({ ...patch })
      saved = { ...saved, ...patch }
    } else assert.equal(endpoint, 'preferences/status')
    return { ok: true, value: saved }
  } }
  const preference = createPreferenceController(rpc)
  const reloaded = createPreferenceController(rpc)
  await preference.load()
  const { host, t, menu, mode, modeNote } = await connectorPreferenceView(preference)
  const assertSelectedMode = selected => {
    for (const choice of settingsContract.CONNECTOR_MODES) {
      assert.equal(mode(choice).checked, choice === selected)
      assert.equal(mode(choice).disabled, false)
    }
  }
  const selectAccount = async next => {
    menu().anchor.props.onClick(); host.render()
    assert.ok(menu().open)
    menu().onSelect(next)
    await flush()
    host.render()
    assert.equal(menu().selectedId, next)
  }
  try {
    assert.equal(menu().selectedId, '')
    assertSelectedMode('off')
    await selectAccount('local-vault-A')
    assertSelectedMode('off')
    for (const next of ['ask', 'write', 'read', 'write']) {
      mode(next).onChange()
      await flush()
      host.render()
      assertSelectedMode(next)
      assert.equal(menu().selectedId, 'local-vault-A')
      const expectedNote = [t(`connectorsMode_${next}`), next !== 'read' && t('connectorAccountWriteDestination')].filter(Boolean).join(' ')
      assert.equal(modeNote().children, expectedNote)
      assert.equal(modeNote()['data-danger'], next === 'write' ? true : undefined)
    }
    await selectAccount('local-vault-B')
    assertSelectedMode('write')
    await reloaded.load()
    host.render({ preference: reloaded })
    assert.equal(menu().selectedId, 'local-vault-B')
    assertSelectedMode('write')
    await selectAccount('')
    assertSelectedMode('write')
    assert.equal(modeNote().children, t('connectorsMode_write'))
    assert.deepEqual(patches, [
      { [connectorAccountKey]: 'local-vault-A' },
      { connectors: 'ask' }, { connectors: 'write' }, { connectors: 'read' }, { connectors: 'write' },
      { [connectorAccountKey]: 'local-vault-B' }, { [connectorAccountKey]: '' },
    ])
  } finally { host.dispose(); preference.dispose(); reloaded.dispose() }
})

test('a missing fixed account stays selected without fallback and can be manually recovered while globally off', async () => {
  const { host, t, snapshot, patches, menu, mode, status } = await connectorPreferenceFixture('off', zh, 'removed-vault-id')
  try {
    host.render({ accountSnapshot: { status: 'loading' } })
    assert.deepEqual(status(), [t('connectorsMode_off')], 'loading does not claim that a saved account is missing')
    host.render({ accountSnapshot: accountRoster([connectorAccounts[1]]) })
    assert.deepEqual(status(), [t('connectorsMode_off'), t('connectorAccountMissingHint')])
    assert.equal(menu().selectedId, 'removed-vault-id')
    assert.ok(menu().anchor.props['aria-label'].startsWith('使用账号'))
    assert.ok(!menu().anchor.props['aria-label'].includes('removed-vault-id'))
    assert.equal(menu().items.find(item => item.id === menu().selectedId).disabled, true)
    assert.ok(mode('off').checked)
    assert.deepEqual(patches, [])
    snapshot.saving = true; host.render()
    assert.equal(menu().anchor.props.disabled, false, 'retains keyboard focus while saving')
    assert.equal(menu().anchor.props['aria-disabled'], true)
    assert.equal(menu().anchor.props['aria-busy'], true)
    assert.ok(status().includes(t('connectorSettingsSaving')))
    let blocked = false
    menu().anchor.props.onClick({ preventDefault: () => { blocked = true } }); host.render()
    assert.ok(blocked)
    assert.equal(menu().open, false)
    menu().onSelect('local-vault-B')
    assert.deepEqual(patches, [])
    snapshot.saving = false; host.render()
    menu().onSelect('local-vault-B'); host.render()
    assert.equal(menu().selectedId, 'local-vault-B')
    assert.deepEqual(status(), [t('connectorsMode_off')])
    menu().onSelect(''); host.render()
    assert.ok(mode('off').checked)
    assert.deepEqual(patches, [{ [connectorAccountKey]: 'local-vault-B' }, { [connectorAccountKey]: '' }])
  } finally { host.dispose() }
})

test('connector settings hide provisional defaults and offer separate recovery for preference and account errors', async () => {
  const { host, t, snapshot, patches, retries, menu, mode, status, button } = await connectorPreferenceFixture('off')
  try {
    snapshot.status = 'loading'; host.render()
    assert.deepEqual(status(), [t('connectorSettingsLoading')])
    assert.equal(menu(), undefined)
    assert.equal(mode('off'), undefined)
    snapshot.status = 'unavailable'; host.render()
    assert.deepEqual(status('alert'), [t('connectorSettingsUnavailable')])
    assert.equal(menu(), undefined)
    button(t('preferenceRetry')).onClick()
    snapshot.status = 'ready'
    const accountError = { status: 'error', error: { code: 'timeout' } }
    host.render({ accountSnapshot: accountError })
    assert.equal(menu().selectedId, '')
    assert.deepEqual(status('alert'), [t('accountStatusTimeout')])
    button(t('accountRetry')).onClick()
    snapshot[connectorAccountKey] = 'local-vault-A'
    host.render({ accountSnapshot: { ...accountError, retrying: true } })
    assert.equal(menu().selectedId, 'local-vault-A')
    assert.ok(status().includes(t('accountRetrying')))
    assert.equal(button(t('accountRetry')).disabled, true)
    host.render({ accountSnapshot: accountError })
    assert.equal(menu().selectedId, 'local-vault-A')
    button(t('accountRetry')).onClick()
    assert.deepEqual(retries, ['preferences', 'account', 'account'])
    assert.deepEqual(patches, [])
  } finally { host.dispose() }
})

test('duplicate account labels get stable roster ordinals and only the current account is marked', async () => {
  const { host, t, menu } = await connectorPreferenceFixture('read', en, 'local-vault-A')
  const duplicate = connectorAccounts.map(candidate => ({ ...candidate, label: 'Team $&', email: 'private@example.com' }))
  try {
    host.render({ accountSnapshot: accountRoster(duplicate) })
    const names = menu().items.slice(1).map(item => item.label)
    assert.ok(names[0].includes('Team $& · private@example.com · #1'))
    assert.match(names[1], /#2.*current Codex account/u)
    assert.ok(names.every(name => !name.includes('local-vault') && name.includes('private@example.com')))
    host.render({ accountSnapshot: accountRoster(duplicate.map(candidate => ({ ...candidate, active: !candidate.active }))) })
    const switched = menu().items.slice(1).map(item => item.label)
    assert.equal(switched[0], t('connectorAccountActiveOption').replace('{label}', () => names[0]))
    assert.ok(switched[1].endsWith(' · #2'))
    assert.doesNotMatch(switched[1], /current Codex account/u)
    assert.equal(menu().selectedId, 'local-vault-A')
  } finally { host.dispose() }
})

test('legacy interop composition keeps connector controls usable without an account status provider', async () => {
  const snapshot = { status: 'ready', writable: true, connectors: 'read' }
  const host = await component('client-preferences.jsx', 'PreferencesCard', { preference: {}, section: 'interop', t: key => en[key] }, {
    './settings-contract.js': settingsContract,
    './client-shared.js': { usePreferenceSnapshot: () => snapshot },
  }, (render, props) => {
    const tree = render(props)
    const card = nodes(tree, node => node.type === 'section' && node.props['aria-label'] === en.connectors)[0]
    return expandComponents(card.props.children.type(card.props.children.props), node => node.type?.name === 'Radios')
  })
  try {
    const status = () => nodes(host.tree, node => node.props.role === 'status')[0].props.children
    const enabled = () => nodes(host.tree, node => node.type === 'input' && !node.props.disabled).length
    assert.equal(status(), en.connectorsMode_read)
    assert.equal(enabled(), 4)
    snapshot[connectorAccountKey] = 'local-vault-A'; host.render()
    assert.equal(status(), en.connectorsMode_read)
    assert.equal(enabled(), 4)
  } finally { host.dispose() }
})

test('reset hint follows the active Codex windows without enabling composer quota or requesting usage', async () => {
  const now = Math.floor(Date.now() / 1000) * 1000
  const window = (windowSeconds, minutes) => ({ windowSeconds, remainingPercent: 0, resetsAt: now / 1000 + minutes * 60 })
  const windows = [window(604800, 8834), window(18000, 162)]
  const reading = { usage: { fetchedAt: now, alertScope: 'A', rateLimits: [{ id: 'code_review', windows: [window(18000, 1)] }, { id: 'codex', windows }] } }
  const snapshot = { status: 'ready', writable: true, quickQuotaMode: 'off', showQuotaCountdown: true }
  const writes = []
  const h = await component('client-pages.jsx', 'QuotaSettingsCard', {
    t: key => ru[key], active: true, signedIn: true, preference: { set: patch => writes.push({ ...patch }) },
  }, {
    './settings-contract.js': settingsContract, './sidebar-quota.js': { selectModelQuotaWindows },
    './client-shared.js': { usePreferenceSnapshot: () => snapshot, isApproximateWindow, windowLabel },
    './client-quota.jsx': { useQuotaUsage: (_, retain) => { assert.equal(retain, false); return reading } },
    './quota-forecast-view.js': { quotaReadingIsStale },
    './client-date-time.js': { quotaCountdown, useMinuteClock: () => now },
  })
  const row = () => nodes(h.tree, node => node.props.label === ru.showQuotaCountdown)[0].props
  const hint = () => row().ariaDescribedBy && nodes(h.tree, node => node.props.id === row().ariaDescribedBy)[0].props.children
  try {
    assert.ok(!row().disabled)
    assert.ok(nodes(h.tree, node => node.props.htmlFor === row().id && node.props.children === ru.showQuotaCountdown).length)
    assert.equal(hint(), 'Пятичасовая: через 2ч 42мин\nНедельная: через 6д 3ч 14мин')
    windows[1].resetsAt = now / 1000; h.render()
    assert.equal(hint(), 'Недельная: через 6д 3ч 14мин')
    reading.usage = { fetchedAt: now, alertScope: 'B', rateLimits: [{ id: 'codex', windows: [window(18000, 45)] }] }
    h.render(); assert.equal(hint(), 'Пятичасовая: через 45мин')
    reading.error = 'offline'; h.render(); assert.ok(!hint())
    delete reading.error; reading.usage.fetchedAt -= 600_000; h.render(); assert.ok(!hint())
    reading.usage.fetchedAt = now; h.render({ signedIn: false }); assert.ok(!hint())
    reading.usage = undefined; h.render({ signedIn: true }); assert.ok(!hint())
    row().onChange(false); assert.deepEqual(writes, [{ showQuotaCountdown: false }])
    snapshot.showQuotaCountdown = false; h.render()
    assert.equal(hint(), ru.quotaCountdownOff)
  } finally { h.dispose() }
})

test('the format menu previews the current minute and writes only the selected format', async () => {
  const snapshot = { status: 'ready', writable: true, dateTimeFormat: 'eu' }, writes = []
  let now = new Date(2026, 11, 31, 23, 59, 59).getTime()
  const h = await component('client-pages.jsx', 'MorePage', { t: key => en[key], preference: { set: patch => writes.push({ ...patch }) } }, {
    './settings-contract.js': settingsContract, './client-shared.js': { usePreferenceSnapshot: () => snapshot },
    './client-date-time.js': { useMinuteClock: () => now, useDateTime: () => ({ format: value => formatDateTime(value, snapshot.dateTimeFormat) }) },
  }, renderLocal)
  const menu = () => nodes(h.tree, node => node.props.anchor?.props['aria-label'] === en.dateTimeFormat)[0].props
  try {
    assert.deepEqual(Array.from(menu().items, item => item.id), settingsContract.DATE_TIME_FORMATS)
    assert.ok(nodes(h.tree, node => node.props.children === '31.12, 23:59').length)
    menu().anchor.props.onClick(); h.render(); assert.equal(menu().open, true)
    menu().onSelect('iso'); assert.deepEqual(writes, [{ dateTimeFormat: 'iso' }])
    Object.assign(snapshot, writes[0]); h.render()
    assert.ok(nodes(h.tree, node => node.props.children === '2026-12-31 23:59').length)
    now += 1000; h.render()
    assert.ok(nodes(h.tree, node => node.props.children === '2027-01-01 00:00').length)
    h.render({ active: false }); assert.ok(menu().anchor.props.disabled)
  } finally { h.dispose() }
})

test('settings search opens the time controls by local terms and format names', async () => {
  for (const [language, term, page, key] of [[ru, 'отсчёт', 'start', 'showQuotaCountdown'], [en, 'countdown', 'start', 'showQuotaCountdown'], [ru, 'ISO', 'more', 'dateTimeFormat']]) {
    let selected, focused
    const h = await component('settings-search.jsx', 'SettingsSearch', { root: 'settings', t: name => language[name], go: next => { selected = next } },
      { './settings-contract.js': settingsContract }, undefined, { requestAnimationFrame: run => run() })
    try {
      const label = { tagName: 'SPAN', textContent: language[key] }
      const button = { tagName: 'BUTTON', tabIndex: 0, getAttribute: () => language[key], hasAttribute: () => false, focus() { focused = this }, scrollIntoView() {} }
      h.document.getElementById = id => id === `settings-${page}` && { querySelectorAll: () => [label, button] }
      const input = () => nodes(h.tree, node => node.type === 'input')[0].props
      input().onChange({ target: { value: term } }); h.render()
      input().onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() {} })
      assert.equal(selected, page); assert.equal(focused, button)
    } finally { h.dispose() }
  }
})

test('the minute clock sleeps when hidden and releases its timer on expiry or unmount', async () => {
  let now = 55_000, timer, delay
  const h = await component('client-date-time.js', 'useMinuteClock', { active: true }, {}, (fn, props) => fn(props.active, props.reset), {
    Date: { now: () => now }, setTimeout(fn, ms) { delay = ms; return timer = fn }, clearTimeout() { timer = undefined },
  })
  try {
    assert.equal(delay, 5000)
    h.document.hidden = true; h.document.dispatchEvent(new Event('visibilitychange')); assert.equal(timer, undefined)
    now = 121_000; h.document.hidden = false; h.document.dispatchEvent(new Event('visibilitychange')); h.render()
    assert.equal(h.tree, now); assert.equal(delay, 59_000)
    h.render({ active: false }); assert.equal(timer, undefined)
    h.render({ active: true, reset: 130 }); assert.equal(delay, 9000)
    now = 130_000; timer(); h.render(); assert.equal(timer, undefined)
    h.render({ reset: 140 }); assert.equal(delay, 10_000)
    now = 10_000; timer(); assert.equal(timer, undefined)
    h.render(); assert.equal(delay, 10_000)
  } finally { h.dispose() }
  assert.equal(timer, undefined)
})

test('unused settings panels do not mount; visited panels and accessible targets survive navigation', async () => {
  const pages = Object.fromEntries(['CreatePage','FeatureOverview','ModelsPage','MorePage','QuotaSettingsCard','ToolsPage'].map(name => [name, named(name)]))
  const roster = accountRoster(connectorAccounts), retry = () => {}
  const h = await component('client-section.jsx', 'CodexSection', {
    preference: { load() {}, refreshModels() {} }, accountStatus: { load() {}, retry }, t: key => key,
  }, { './client-pages.jsx': pages, './client-shared.js': { useAccountStatusSnapshot: () => roster } })
  try {
    const panel = name => nodes(h.tree, node => node.props.role === 'tabpanel' && node.props.id.endsWith(`-${name}`))[0]
    const tab = name => nodes(h.tree, node => node.props.role === 'tab' && node.props.id.endsWith(`-${name}-tab`))[0]
    assert.equal(nodes(h.tree, node => node.props.role === 'tabpanel').length, 5)
    assert.equal(panel('more').props.children, false)
    assert.equal(panel('tools').props.children, false)
    assert.equal(tab('more').props['aria-controls'], panel('more').props.id)
    nodes(h.tree, node => node.type === pages.FeatureOverview)[0].props.go('more'); h.render()
    assert.equal(panel('more').props.children.type, pages.MorePage)
    assert.equal(panel('more').props.children.props.active, true)
    tab('tools').props.onClick(); h.render()
    assert.equal(panel('more').props.children.type, pages.MorePage, 'same component stays mounted')
    assert.equal(panel('more').props.children.props.active, false)
    assert.equal(panel('tools').props.children.props.active, true)
    assert.equal(panel('tools').props.children.props.accountSnapshot, roster)
    assert.equal(panel('tools').props.children.props.retryAccount, retry)
    tab('more').props.onKeyDown({ key: 'Home', preventDefault() {} }); h.render()
    assert.equal(tab('start').props['aria-selected'], true)
    assert.equal(panel('tools').props.children.props.active, false)
  } finally { h.dispose() }
})

test('sticky settings backdrop uses browser-decoded colors, skips transparency and repaints on theme changes', async () => {
  // Pixel values are the browser boundary, not another CSS color parser.
  // Actual Chromium color decoding is covered by the recorded UI acceptance.
  const colors = new Map([
    ['transparent', [0, 0, 0, 0]],
    ['color(srgb 1 1 1 / 0.72)', [255, 255, 255, 184]],
    ['rgb(44, 44, 46)', [44, 44, 46, 255]],
  ])
  const outer = { background: 'rgb(44, 44, 46)', parentElement: null }
  const parent = { background: 'color(srgb 1 1 1 / 0.72)', parentElement: outer }
  const node = { style: {}, parentElement: parent }
  let paint, disconnected = false
  const context = { clearRect() {}, fillRect() {}, getImageData() { return { data: colors.get(this.fillStyle) } } }
  const h = await component('client-section.jsx', 'CodexSection', {
    preference: { load() {}, refreshModels() {} }, accountStatus: { load() {} }, t: key => key,
  }, {}, (fn, props) => {
    const tree = fn(props)
    nodes(tree, value => value.props.role === 'tablist')[0].props.ref.current = node
    return tree
  }, {
    document: { documentElement: {}, body: {}, createElement: () => ({ getContext: () => context }) },
    getComputedStyle: value => ({ backgroundColor: value.background }),
    MutationObserver: class {
      constructor(callback) { paint = callback }
      observe() {}
      disconnect() { disconnected = true }
    },
  })
  try {
    assert.equal(node.style.background, 'rgb(255, 255, 255)')
    parent.background = 'transparent'; paint()
    assert.equal(node.style.background, 'rgb(44, 44, 46)', 'transparent wrappers do not hide the host surface')
    outer.background = 'transparent'; paint()
    assert.equal(node.style.background, '', 'CSS theme fallback remains available without a painted ancestor')
  } finally { h.dispose() }
  assert.equal(disconnected, true)
})

test('remote display polling pauses while hidden and returns without regenerating pairing', async t => {
  t.mock.timers.enable({ apis: ['setTimeout','setInterval','Date'], now: 1000 })
  const calls = []
  const rpc = { async call(_channel, endpoint) {
    calls.push(endpoint)
    return { ok: true, value: endpoint === 'remote/pair' ? { pairingCode: 'synthetic', expiresAt: 61000 } : endpoint === 'remote/clients' ? [] : { status: 'connected' } }
  } }
  const h = await component('client-remote-control.jsx', 'RemoteControlCard', { rpc, snapshot: { remoteControl: 'on' }, t: key => key, active: true })
  try {
    await flush(); h.render()
    assert.deepEqual(calls, ['remote/clients','remote/status'])
    nodes(h.tree, node => node.props.children === 'remotePair')[0].props.onClick()
    await flush(); h.render()
    const code = nodes(h.tree, node => node.type?.name === 'Qr')[0].props.value
    h.render({ active: false }); const before = calls.length
    t.mock.timers.tick(70000); await flush(); h.render()
    assert.equal(calls.length, before)
    h.render({ active: true }); await flush(); h.render()
    assert.equal(calls.length, before + 2)
    assert.equal(calls.filter(value => value === 'remote/pair').length, 1)
    assert.ok(code.endsWith('synthetic'))
    assert.equal(nodes(h.tree, node => node.props.children === 'remoteExpired').length, 1, 're-entry refreshes the clock immediately')
  } finally { h.dispose() }
})

test('the relay claiming a pairing code removes the QR and manual code and refreshes the phone list', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000 })
  let claimed = false, failStatus = false, listCalls = 0, statusCalls = 0
  const rpc = { async call(_channel, endpoint, payload) {
    if (endpoint === 'remote/pair') return { ok: true, value: { pairingCode: 'fixture-qr', manualCode: 'ABCD-EFGH', expiresAt: 61000 } }
    if (endpoint === 'remote/clients') { listCalls++; return { ok: true, value: [] } }
    if (endpoint === 'remote/pair-status') {
      statusCalls++
      assert.equal(payload.pairingCode, 'fixture-qr')
      return failStatus ? { ok: false } : { ok: true, value: { claimed } }
    }
    return { ok: true, value: { status: 'connected' } }
  } }
  const h = await component('client-remote-control.jsx', 'RemoteControlCard', { rpc, snapshot: { remoteControl: 'on' }, t: key => key })
  const button = key => nodes(h.tree, node => node.props.children === key)[0]
  const codes = () => nodes(h.tree, node => node.type?.name === 'Qr' || node.props['aria-label'] === 'remoteManualCode')
  const poll = async () => { t.mock.timers.tick(5000); await flush(); h.render() }
  try {
    await flush(); h.render()
    button('remotePair').props.onClick()
    await flush(); h.render()
    assert.equal(codes().length, 2)
    await poll()
    assert.equal(codes().length, 2)
    failStatus = true
    await poll()
    assert.equal(codes().length, 2)

    failStatus = false; claimed = true
    const before = listCalls
    await poll()
    assert.equal(codes().length, 0)
    assert.ok(button('remotePair'))
    assert.equal(listCalls, before + 1)
    assert.equal(statusCalls, 3)
    await poll()
    assert.equal(statusCalls, 3)
  } finally { h.dispose() }
})

test('a started runtime installation keeps its progress and finishes across hidden tabs', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let status = { phase: 'idle', available: true, adapterInstalled: true, installable: true, componentVersion: 'fixture' }, reads = 0, loads = 0
  const rpc = { async call(_channel, endpoint) {
    if (endpoint === 'runtime/install') status = { ...status, phase: 'installing' }
    else reads++
    return { ok: true, value: status }
  } }
  const h = await component('client-runtime-management.jsx', 'RuntimeManagement', { rpc, preference: { load() { loads++ } }, t: key => key, active: false })
  try {
    assert.equal(reads, 0)
    h.render({ active: true }); await flush(); h.render(); assert.equal(reads, 1)
    nodes(h.tree, node => node.props.children === 'runtimeInstall')[0].props.onClick()
    await flush(); h.render({ active: false })
    status = { ...status, phase: 'done', restartRequired: true }
    t.mock.timers.tick(1500); await flush(); h.render()
    assert.equal(reads, 2)
    assert.equal(loads, 1)
    assert.ok(nodes(h.tree, node => node.props.children === 'runtimeRestart').length)
  } finally { h.dispose() }
})

test('multi-account quota pauses outside its visible panel and merges refreshes without losing its snapshot', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  let calls = 0, gate
  const rpc = { async call() { calls++; return gate ? gate.promise : { accounts: [{ id: 'a', usage: { marker: calls } }] } } }
  const h = await component('client-account-quota.jsx', 'useAccountQuotas', { rpc, ids: ['a','b'], active: false },
    { './client-recovery.js': { recoveryCall: () => rpc.call() } }, (hook, value) => hook(value.rpc, value.ids, value.active))
  try {
    assert.equal(calls, 0)
    h.render({ active: true }); await flush(); h.render()
    assert.equal(calls, 1); assert.equal(h.tree.entries.a.usage.marker, 1)
    h.render({ active: false }); t.mock.timers.tick(180000); await flush(); h.render()
    assert.equal(calls, 1); assert.equal(h.tree.entries.a.usage.marker, 1)
    h.render({ active: true }); await flush(); h.render(); assert.equal(calls, 2)
    h.document.visibilityState = 'hidden'; h.document.dispatchEvent(new Event('visibilitychange'))
    t.mock.timers.tick(180000); h.window.dispatchEvent(new Event('codex-subscription:usage-loaded'))
    await flush(); h.render(); assert.equal(calls, 2); assert.equal(h.tree.entries.a.usage.marker, 2)
    gate = deferred()
    h.document.visibilityState = 'visible'; h.document.dispatchEvent(new Event('visibilitychange'))
    h.window.dispatchEvent(new Event('codex-subscription:usage-loaded'))
    await flush(); h.render(); assert.equal(calls, 3, 'visibility and quota events share the pending read')
    h.render({ active: false }); gate.resolve({ accounts: [{ id: 'a', usage: { marker: 3 } }] })
    await flush(); h.render(); assert.equal(h.tree.entries.a.usage.marker, 3)
  } finally { h.dispose() }
})

test('a late multi-account response cannot overwrite another account list', async () => {
  const first = deferred(); let calls = 0
  const rpc = { call() { return ++calls === 1 ? first.promise : Promise.resolve({ accounts: [{ id: 'c', usage: { marker: 2 } }] }) } }
  const h = await component('client-account-quota.jsx', 'useAccountQuotas', { rpc, ids: ['a','b'], active: true },
    { './client-recovery.js': { recoveryCall: () => rpc.call() } }, (hook, value) => hook(value.rpc, value.ids, value.active))
  try {
    h.render({ ids: ['c','d'] }); await flush(); h.render()
    assert.ok(h.tree.entries.c)
    first.resolve({ accounts: [{ id: 'a', usage: { marker: 1 } }] })
    await flush(); h.render()
    assert.ok(h.tree.entries.c); assert.equal(h.tree.entries.a, undefined)
  } finally { h.dispose() }
})

test('account rechecks retain the last result while pending but never report success after a failed check', async () => {
  let finish, fail = false
  const rpc = { call() { return new Promise(resolve => { finish = () => resolve({ accounts: [{ id: 'a', ...(fail ? { error: 'Could not read ChatGPT usage' } : { usage: { rateLimits: [] } }) }] }) }) } }
  const h = await component('client-account-quota.jsx', 'useAccountQuotas', { rpc, ids: ['a'], active: true },
    {}, (hook, value) => hook(value.rpc, value.ids, value.active))
  try {
    finish(); await flush(); h.render()
    assert.ok(h.tree.entries.a.usage)
    const refreshing = h.tree.refresh(); h.render()
    assert.ok(h.tree.entries.a.usage, 'refresh does not erase the previous reading')
    assert.equal(h.tree.busy, true)
    fail = true; finish(); await refreshing; h.render()
    assert.equal(h.tree.entries.a.usage, undefined)
    assert.equal(h.tree.entries.a.error, 'Could not read ChatGPT usage')
    assert.equal(h.tree.busy, false)
    const retry = h.tree.refresh(); h.render()
    assert.equal(h.tree.entries.a.error, 'Could not read ChatGPT usage', 'retry retains unknown instead of showing initial verification again')
    fail = false; finish(); await retry; h.render()
    assert.ok(h.tree.entries.a.usage)
    assert.equal(h.tree.entries.a.error, undefined)
  } finally { h.dispose() }
})

test('opening settings verifies a single saved account and displays the server result', async () => {
  const calls = []
  let entry = { id: 'a', error: SIGN_IN_RENEW }
  const rpc = { async call(_channel, endpoint, payload) {
    calls.push([endpoint, payload.force])
    return { accounts: [entry] }
  } }
  const h = await component('client-account-quota.jsx', 'useAccountQuotas', { rpc, ids: ['a'], active: false },
    {}, (hook, value) => hook(value.rpc, value.ids, value.active))
  const badge = await component('client-account-quota.jsx', 'AccountQuota', { showQuota: false, t: key => key },
    { './http-failure.js': { SIGN_IN_RENEW }, './client-shared.js': { accessFailureText: message => message } })
  const state = () => nodes(badge.tree, item => item.props['data-state'])[0].props['data-state']
  try {
    assert.deepEqual(calls, [])
    h.render({ active: true })
    badge.render({ entry: h.tree.entries.a, loading: h.tree.busy })
    assert.equal(state(), 'loading')
    await flush(); h.render()
    assert.deepEqual(calls, [['usage/accounts', true]])
    badge.render({ entry: h.tree.entries.a, loading: h.tree.busy })
    assert.equal(state(), 'disconnected')
    h.render({ active: false })
    entry = { id: 'a', usage: { rateLimits: [] } }
    h.render({ active: true }); await flush(); h.render()
    badge.render({ entry: h.tree.entries.a, loading: h.tree.busy })
    assert.equal(state(), 'connected')
    badge.render({ entry: { id: 'a', error: 'Could not read ChatGPT usage' } })
    assert.equal(state(), 'unknown')
  } finally { h.dispose(); badge.dispose() }
})

test('the expired account action starts browser renewal directly and keeps the device fallback on the same account', async () => {
  const calls = []
  const h = await component('client-account.jsx', 'AccountCard', {
    account: { authenticated: true, accounts: [{ id: 'expired', active: true }] },
    t: key => key, setAccount() {}, onSignedOut() {},
    rpc: { async call(_channel, endpoint, payload) {
      calls.push({ endpoint, ...payload })
      return { id: 'flow', phase: payload.method === 'browser' ? 'waiting_browser' : 'waiting_device' }
    } },
  }, {
    './http-failure.js': { SIGN_IN_RENEW },
    './client-account-quota.jsx': { useAccountQuotas: () => ({ entries: { expired: { error: SIGN_IN_RENEW } } }) },
  })
  const click = key => { nodes(h.tree, node => node.props.children === key)[0].props.onClick(); h.render() }
  try {
    click('renewAccount')
    await flush(); h.render()
    assert.deepEqual(calls, [{ endpoint: 'login/start', method: 'browser', openExternal: true, renewId: 'expired' }])
    click('deviceLogin')
    await flush(); h.render()
    assert.deepEqual(calls.at(-1), { endpoint: 'login/start', method: 'device_code', openExternal: true, renewId: 'expired' })
  } finally { h.dispose() }
})
