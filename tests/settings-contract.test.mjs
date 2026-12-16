import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_STREAM_IDLE_TIMEOUT_MINUTES,
  STREAM_IDLE_TIMEOUT_MINUTES,
  effectiveInputImageDetail,
  modelContextMaximum,
  normalizeStreamIdleTimeoutMinutes,
  supportsCodexFastMode,
} from '../src/settings-contract.js'

test('stream idle timeout accepts only the configured integer-minute choices and defaults to 10', () => {
  assert.equal(DEFAULT_STREAM_IDLE_TIMEOUT_MINUTES, 10)
  assert.deepEqual(STREAM_IDLE_TIMEOUT_MINUTES, [2, 5, 10, 20, 30])
  for (const value of STREAM_IDLE_TIMEOUT_MINUTES) assert.equal(normalizeStreamIdleTimeoutMinutes(value), value)
  for (const value of [0, 7, 5.5, '5', null, undefined]) assert.equal(normalizeStreamIdleTimeoutMinutes(value), 10)
})

test('upstream GPT-6 family models recognize Fast mode, audited 872K context caps, and Responses-Lite image detail constraints', () => {
  for (const id of ['gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna', 'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.3-astra']) {
    assert.equal(supportsCodexFastMode(id), true, id)
    assert.equal(modelContextMaximum({ id, contextWindow: 500_000 }), 872_000, id)
  }
  assert.equal(effectiveInputImageDetail('low', { useResponsesLite: true }), 'auto')
  assert.equal(effectiveInputImageDetail('low', { useResponsesLite: false }), 'low')
  assert.equal(effectiveInputImageDetail('original', { supportsImageDetailOriginal: false }), 'high')
  assert.equal(effectiveInputImageDetail('original', { supportsImageDetailOriginal: true }), 'original')
})
