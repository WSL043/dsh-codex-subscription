import assert from 'node:assert/strict'
import test from 'node:test'

import { failureFromRequestFinish, hostUsesRequestFinish } from '../src/plugin-failover-wiring.js'

const failure = { code: 'RATE_LIMIT', message: 'rate limited' }
const base = { agent: { session: { id: 's' } }, turn: 2, step: 3, config: { provider: 'openai-codex' }, signal: new AbortController().signal }
const contextWithVersion = version => ({ get: name => name === 'profileContext' && version !== undefined ? { runtimeVersion: version } : undefined })

test('host recovery event selection follows the active host version, never both events', () => {
  assert.equal(hostUsesRequestFinish(contextWithVersion('0.4.0-alpha.1'), () => '0.3.0-rc.5'), true)
  assert.equal(hostUsesRequestFinish(contextWithVersion('0.4.0'), () => '0.3.0-rc.5'), true)
  assert.equal(hostUsesRequestFinish(contextWithVersion('0.4.0-rc.1'), () => '0.3.0-rc.5'), true)
  assert.equal(hostUsesRequestFinish(contextWithVersion('0.3.0-rc.5'), () => '0.4.0-alpha.1'), false)
  assert.equal(hostUsesRequestFinish(contextWithVersion('0.3.0-rc.3'), () => '0.4.0-alpha.1'), false)
  assert.equal(hostUsesRequestFinish(contextWithVersion(undefined), () => '0.4.0-alpha.1'), true)
  assert.equal(hostUsesRequestFinish(contextWithVersion(undefined), () => '0.3.0-rc.5'), false)
  assert.equal(hostUsesRequestFinish(contextWithVersion(undefined), () => undefined), false)
  assert.equal(hostUsesRequestFinish(contextWithVersion('not-a-version'), () => '0.3.0-rc.5'), false)
})

test('request-finish recovery payload mapping handles only failed attempts', () => {
  for (const reason of [{ kind: 'stop' }, { kind: 'tool-calls' }, { kind: 'max-tokens' }, { kind: 'aborted', failure }, { kind: 'aborted', failure: { code: 'ABORTED', message: 'cancelled' } }, { kind: 'pending' }, undefined]) {
    assert.equal(failureFromRequestFinish({ ...base, reason }), undefined, `reason ${JSON.stringify(reason)} must pass through`)
  }
})

test('request-finish recovery payload carries provider, failure, and the attempt identity', () => {
  const payload = failureFromRequestFinish({ ...base, reason: { kind: 'error', failure }, retryPolicy: undefined, attemptId: 'a-1' })
  assert.equal(payload.provider, 'openai-codex')
  assert.equal(payload.failure, failure)
  assert.equal(payload.agent, base.agent)
  assert.equal(payload.turn, 2)
  assert.equal(payload.step, 3)
  assert.equal(payload.signal, base.signal)
})

test('request-finish recovery payload rejects an unidentifiable provider or missing failure', () => {
  assert.equal(failureFromRequestFinish({ ...base, config: {}, reason: { kind: 'error', failure } }), undefined)
  assert.equal(failureFromRequestFinish({ ...base, config: undefined, reason: { kind: 'error', failure } }), undefined)
  assert.equal(failureFromRequestFinish({ ...base, reason: { kind: 'error' } }), undefined)
  assert.equal(failureFromRequestFinish({ ...base, reason: { kind: 'error', failure: 'rate limited' } }), undefined)
})
