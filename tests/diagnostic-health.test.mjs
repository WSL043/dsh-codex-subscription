import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeDiagnosticsHealth } from '../src/diagnostic-health.js'
import { en, zh } from '../src/client-locales.js'

test('summarizeDiagnosticsHealth flags clean, slot-conflict, version-mismatch, and transport-failure states', () => {
  assert.deepEqual(summarizeDiagnosticsHealth(undefined), [])

  const healthy = summarizeDiagnosticsHealth({
    plugin: '3.3.0',
    account: 'signed-in',
    catalog: { source: 'online', refresh: 'ok' },
    network: [{ area: 'model', status: 'completed' }],
    websocket: { sseFallbacks: 0 },
  })
  assert.deepEqual(
    healthy.map(item => [item.id, item.status, item.code]),
    [
      ['server', 'ok', 'ok'],
      ['version', 'ok', 'ok'],
      ['account', 'ok', 'signed-in'],
      ['slots', 'ok', 'ok'],
      ['transport', 'ok', 'ok'],
      ['catalog', 'ok', 'online'],
    ],
  )

  const degraded = summarizeDiagnosticsHealth({
    plugin: '3.3.0',
    pluginClient: '3.2.39',
    serverDiagnostics: 'unavailable',
    account: 'signed-out',
    clientIncidents: { slotConflicts: [{ slot: 'tool.call.toolview', key: 'web_search', registrant: 'other' }] },
    network: [{ area: 'model', status: 'failed' }],
    catalog: { source: 'cached', refresh: 'failed' },
  })
  assert.deepEqual(
    degraded.map(item => [item.id, item.status, item.code, item.count]),
    [
      ['server', 'warn', 'unavailable', undefined],
      ['version', 'warn', 'mismatch', undefined],
      ['account', 'info', 'signed-out', undefined],
      ['slots', 'warn', 'conflict', 1],
      ['transport', 'warn', 'failed', 1],
      ['catalog', 'info', 'cached', undefined],
    ],
  )

  const sseFallback = summarizeDiagnosticsHealth({
    plugin: '3.3.0',
    account: 'signed-in',
    websocket: { sseFallbacks: 3 },
  })
  assert.deepEqual(
    sseFallback.find(item => item.id === 'transport'),
    { id: 'transport', status: 'info', code: 'sse-fallback', count: 3 },
  )

  for (const item of [...healthy, ...degraded, ...sseFallback]) {
    const labelKey = `diagnosticsHealth_${item.id}`
    const statusKey = `diagnosticsHealth_${item.id}_${item.code}`
    assert.ok(zh[labelKey], `missing zh.${labelKey}`)
    assert.ok(en[labelKey], `missing en.${labelKey}`)
    assert.ok(zh[statusKey], `missing zh.${statusKey}`)
    assert.ok(en[statusKey], `missing en.${statusKey}`)
  }
})
