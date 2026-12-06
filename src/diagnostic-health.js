// Pure self-check summary derived from a compacted support-2 diagnostics report.
// Uses only redacted structured fields so users can spot version mismatch, slot conflicts,
// or transport issues at a glance without reading raw JSON.

/**
 * @param {Record<string, any> | undefined} report
 * @returns {Array<{ id: string, status: 'ok' | 'warn' | 'info', code: string, count?: number }>}
 */
export function summarizeDiagnosticsHealth(report) {
  if (!report || typeof report !== 'object') return []
  const items = []

  if (report.serverDiagnostics === 'unavailable') {
    items.push({ id: 'server', status: 'warn', code: 'unavailable' })
  } else {
    items.push({ id: 'server', status: 'ok', code: 'ok' })
  }

  const versionMismatch = Boolean(report.pluginClient && report.plugin && report.pluginClient !== report.plugin)
  items.push({ id: 'version', status: versionMismatch ? 'warn' : 'ok', code: versionMismatch ? 'mismatch' : 'ok' })

  if (report.account === 'signed-in') {
    items.push({ id: 'account', status: 'ok', code: 'signed-in' })
  } else if (report.account === 'signed-out') {
    items.push({ id: 'account', status: 'info', code: 'signed-out' })
  } else {
    items.push({ id: 'account', status: 'warn', code: 'unknown' })
  }

  const slotConflicts = Array.isArray(report.clientIncidents?.slotConflicts) ? report.clientIncidents.slotConflicts.length : 0
  items.push({
    id: 'slots',
    status: slotConflicts > 0 ? 'warn' : 'ok',
    code: slotConflicts > 0 ? 'conflict' : 'ok',
    ...(slotConflicts > 0 ? { count: slotConflicts } : {}),
  })

  const networkFailures = Array.isArray(report.network)
    ? report.network.filter(event => event?.status === 'failed').length
    : 0
  const sseFallbacks = Number.isSafeInteger(report.websocket?.sseFallbacks) ? report.websocket.sseFallbacks : 0
  if (report.lastModelStreamFailure || networkFailures > 0) {
    items.push({
      id: 'transport',
      status: 'warn',
      code: 'failed',
      ...(networkFailures > 0 ? { count: networkFailures } : {}),
    })
  } else if (sseFallbacks > 0) {
    items.push({ id: 'transport', status: 'info', code: 'sse-fallback', count: sseFallbacks })
  } else {
    items.push({ id: 'transport', status: 'ok', code: 'ok' })
  }

  if (report.catalog?.source === 'online') {
    items.push({ id: 'catalog', status: 'ok', code: 'online' })
  } else if (report.catalog?.source === 'cached') {
    items.push({ id: 'catalog', status: 'info', code: 'cached' })
  } else {
    items.push({ id: 'catalog', status: 'info', code: 'unavailable' })
  }

  return items
}
