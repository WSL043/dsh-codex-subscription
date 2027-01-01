import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { createSettingsAdapter } from '../src/settings-adapter.js'

// The lockfile has matching schema versions, which otherwise masks a retained
// profile-local peer after a host upgrade. Reject that route only for our entry;
// the host and all of its real dependencies remain untouched.
test('Config uses the settings host schema and later status reads see volatile writes', async () => {
  const entryURL = new URL('../src/index.js', import.meta.url).href
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@deepseek-ai/schemastery' && context.parentURL === entryURL) {
        throw new Error('Config must not resolve the profile-local Schemastery peer')
      }
      return nextResolve(specifier, context)
    },
  })
  let plugin
  try {
    plugin = await import(entryURL)
  } finally {
    hook.deregister()
  }

  const hostRequire = createRequire(import.meta.resolve('@deepseek-ai/dsh-settings'))
  const { resolveConfig } = await import(pathToFileURL(hostRequire.resolve('@deepseek-ai/cordis')).href)
  const { Entry } = await import(pathToFileURL(hostRequire.resolve('@deepseek-ai/cordis-plugin-loader')).href)
  const initial = { disabledModels: ['model-a'], speedMode: 'fast' }
  const config = resolveConfig({ Config: plugin.Config }, initial)
  const disabledReference = config.disabledModels
  assert.equal(typeof disabledReference.get, 'function', 'the host needs a real volatile reference, not just metadata')
  let notifications = 0
  const fiber = {
    config,
    get effectiveConfig() { return this.config },
    resolveConfig(raw) { return resolveConfig(this.runtime, raw) },
    runtime: { Config: plugin.Config },
    ctx: {
      waterfall: (_fiber, _event, raw) => raw,
      emit() { notifications++ },
    },
  }
  const entry = {
    fiber,
    options: { id: 'codex-subscription', config: initial },
    ctx: { logger: { warn(error) { throw error } } },
  }
  fiber.entry = entry
  fiber.ctx.fiber = fiber
  const adapter = createSettingsAdapter({
    fiber,
    effect(fn) { fn() },
    settings: {
      configure() { return () => {} },
      async update(id, patch) {
        assert.equal(id, entry.options.id)
        entry.options.config = { ...entry.options.config, ...patch }
        assert.equal(Entry.prototype._commitVolatile.call(entry), true)
      },
    },
  }, config)
  const handler = plugin.createSubscriptionRpcHandler({
    preferences: { status: () => adapter.get(), update: patch => adapter.update(patch) },
  })
  const signal = new AbortController().signal
  const desired = ['model-a', 'model-b']
  assert.equal((await handler('preferences/update', { disabledModels: desired }, signal)).ok, true)
  // Do not trust the update receipt: it overlays the patch and can hide stale reads.
  const later = await handler('preferences/status', {}, signal)
  assert.equal(later.ok, true)
  assert.deepEqual(later.value.disabledModels, desired)
  assert.equal(later.value.speedMode, 'fast')
  assert.equal(config.disabledModels, disabledReference, 'no fiber remount or reference replacement is needed')
  assert.equal(notifications, 1)
  const fresh = resolveConfig({ Config: plugin.Config }, {})
  assert.equal(fresh.showQuotaCountdown.get(), true)
  assert.equal(fresh.dateTimeFormat.get(), 'auto')
  assert.equal(fresh.accountFailoverThreshold.get(), 0)
  assert.equal(later.value.showQuotaCountdown, true)
  assert.equal(later.value.dateTimeFormat, 'auto')
  assert.equal(later.value.accountFailoverThreshold, 0)
  assert.equal((await handler('preferences/update', { showQuotaCountdown: false, dateTimeFormat: 'shortMonth', accountFailoverThreshold: 80 }, signal)).ok, true)
  const live = await handler('preferences/status', {}, signal)
  assert.equal(live.value.showQuotaCountdown, false)
  assert.equal(live.value.dateTimeFormat, 'shortMonth')
  assert.equal(live.value.accountFailoverThreshold, 80)
  const reloaded = resolveConfig({ Config: plugin.Config }, entry.options.config)
  assert.equal(reloaded.showQuotaCountdown.get(), false)
  assert.equal(reloaded.dateTimeFormat.get(), 'shortMonth')
  assert.equal(reloaded.accountFailoverThreshold.get(), 80)
  assert.equal((await handler('preferences/update', { accountFailoverThreshold: 100 }, signal)).ok, false)
  assert.equal((await handler('preferences/update', { accountFailoverThreshold: -1 }, signal)).ok, false)
  assert.equal(Object.hasOwn(entry.options.config, 'quickQuotaMode'), false)
  assert.throws(() => resolveConfig({ Config: plugin.Config }, { showQuotaCountdown: 'false' }))
  assert.throws(() => resolveConfig({ Config: plugin.Config }, { dateTimeFormat: 'unknown' }))
  assert.throws(() => resolveConfig({ Config: plugin.Config }, { accountFailoverThreshold: 100 }))
  assert.throws(() => resolveConfig({ Config: plugin.Config }, { accountFailoverThreshold: '80' }))
  assert.equal(later.value.connectorAccount, '', 'an existing profile follows the active account')
  assert.equal((await handler('preferences/update', { connectorAccount: 7 }, signal)).error.code, 'invalid-input')
  assert.equal((await handler('preferences/update', { connectorAccount: 'x'.repeat(129) }, signal)).error.code, 'invalid-input')
  assert.equal((await handler('preferences/update', { connectorAccount: 'stored-account' }, signal)).ok, true)
  assert.equal((await handler('preferences/status', {}, signal)).value.connectorAccount, 'stored-account')
  assert.equal(resolveConfig({ Config: plugin.Config }, entry.options.config).connectorAccount.get(), 'stored-account')
  assert.equal((await handler('preferences/update', { connectorAccount: '' }, signal)).value.connectorAccount, '')
  assert.throws(() => resolveConfig({ Config: plugin.Config }, { searchDomains: ['localhost'] }), /Invalid search domain/)
})
