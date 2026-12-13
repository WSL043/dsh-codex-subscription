import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import test from 'node:test'
import { dictionaries } from '../src/client-languages.js'

// Compile the real component in memory; this is not a browser acceptance test.
const require = createRequire(import.meta.resolve('tsdown'))
const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')).href)
const source = await readFile(new URL('../src/client-account.jsx', import.meta.url), 'utf8')
const bundle = await rolldown({ input: 'component', transform: { jsx: { runtime: 'automatic' } }, plugins: [{
  name: 'fixture', resolveId(id, importer) { return importer ? { id, external: true } : '\0component' }, load() { return { code: source, moduleType: 'jsx' } },
}] })
const code = (await bundle.generate({ format: 'cjs' })).output[0].code
await bundle.close()
const flush = () => new Promise(resolve => setImmediate(resolve))
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate))
  if (!tree || typeof tree !== 'object') return []
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)]
}
function fixture(rpc, card = false) {
  const cells = [], effects = []; let cursor = 0, tree, editing = true
  const hooks = { useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], value => { cells[i] = typeof value === 'function' ? value(cells[i]) : value }] }, useRef(value) { const i = cursor++; return cells[i] ??= { current: value } }, useEffect(fn) { const i = cursor++; if (!(i in cells)) { cells[i] = true; effects.push(fn) } } }
  const dependencies = { react: hooks, './client-account-quota.jsx': { useAccountQuotas: () => ({ entries: {} }) }, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }, './client-recovery.js': { recoveryCall: (rpc, endpoint, payload) => rpc(endpoint, payload) } }
  const module = { exports: {} }
  new vm.Script(code).runInNewContext({ module, exports: module.exports, require: id => dependencies[id] ?? new Proxy({}, { get: (_, name) => String(name) }) })
  function render() {
    cursor = 0
    const api = module.exports.useApiAccount(rpc)
    const t = key => key
    tree = card ? module.exports.AccountCard({ rpc, api, t, account: { authenticated: card !== 'api-only', accounts: [] }, setAccount() {}, onSignedOut() {} })
      : module.exports.ApiKeyAccount({ api, t, editing, setEditing: value => { editing = value } })
    while (effects.length) effects.shift()()
    return tree
  }
  const find = label => nodes(tree, n => n.props?.children === label)[0]
  render()
  return { render, find, get tree() { return tree }, get editing() { return editing } }
}

test('API key entry uses password input, clears secrets, saves and confirms deletion', async () => {
  const calls = []
  const host = fixture(async (endpoint, payload) => { calls.push([endpoint, payload]); return { configured: endpoint !== 'api-key/delete' } })
  await flush(); host.render()
  const input = nodes(host.tree, n => n.props?.type === 'password')[0]
  assert.equal(input.props.autoComplete, 'off')
  input.props.onChange({ currentTarget: { value: ' secret ' } }); host.render()
  nodes(host.tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); host.render()
  assert.equal(nodes(host.tree, n => n.props?.type === 'password')[0].props.value, '')
  await flush(); host.render()
  assert.equal(calls[1][0], 'api-key/save'); assert.equal(calls[1][1].apiKey, 'secret'); assert.equal(host.editing, false)
  host.find('removeAccount').props.onClick(); host.render()
  assert.equal(calls.length, 2)
  host.find('removeConfirm').props.onClick(); await flush(); host.render()
  assert.equal(calls[2][0], 'api-key/delete')
  assert.equal(host.tree, null, 'no standalone API area after removal')
})

test('adding API key hides OAuth choices and successful save closes the chooser', () => {
  const host = fixture(async () => ({}), true)
  host.find('addAccount').props.onClick(); host.render()
  assert.ok(host.find('browserLogin')); assert.ok(host.find('deviceLogin'))
  host.find('apiKeyLogin').props.onClick(); host.render()
  assert.equal(host.find('browserLogin'), undefined)
  const keyComponent = nodes(host.tree, n => typeof n.props?.onSaved === 'function')[0]
  assert.equal(keyComponent.props.editing, true)
  keyComponent.props.setEditing(false); keyComponent.props.onSaved(); host.render()
  assert.equal(host.find('apiKeyLogin'), undefined)
})

test('API-only sign-in shows a registered account and no subscription logout or disconnected banner', async () => {
  const host = fixture(async () => ({ configured: true, authenticated: true, models: [] }), 'api-only')
  await flush(); host.render()
  assert.ok(host.find('savedAccounts'))
  assert.ok(host.find('addAccount'))
  assert.equal(host.find('disconnected'), undefined)
  assert.equal(host.find('logout'), undefined)
  assert.equal(host.find('apiLogoutSubscription'), undefined)
})

test('status and write failures use fixed localized errors, never server text', async () => {
  let failure = true
  const host = fixture(async endpoint => { if (failure) throw new Error('SECRET'); return { configured: false } })
  await flush(); host.render()
  assert.ok(host.find('apiKeyStatusFailed'))
  failure = false; host.find('accountRetry').props.onClick(); await flush(); host.render()
  assert.ok(host.find('apiKeyNotConfigured'))
  failure = true
  nodes(host.tree, n => n.props?.type === 'password')[0].props.onChange({ currentTarget: { value: 'SECRET' } }); host.render()
  nodes(host.tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await flush(); host.render()
  assert.ok(host.find('apiKeySaveFailed')); assert.ok(!JSON.stringify(host.tree).includes('SECRET'))
  for (const [locale, dictionary] of Object.entries(dictionaries)) {
    for (const key of ['apiKeyLogin', 'apiKeyLabel', 'apiKeySave', 'apiKeyDelete', 'apiKeyDeleteConfirm', 'apiKeyLoading', 'apiKeyConfigured', 'apiKeyNotConfigured', 'apiKeyStatusFailed', 'apiKeySaveFailed', 'apiKeyDeleteFailed', 'apiKeyHint']) {
      assert.ok(dictionary[key], `${locale} missing ${key}`)
    }
  }
})
