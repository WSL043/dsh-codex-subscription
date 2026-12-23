// Exhaustive bounded-model-checking and algebraic invariant proofs
// over the plugin's core ordering, math, clamping, redaction, and UI contracts.
import assert from 'node:assert/strict'
import test from 'node:test'
import { compareVersions, declaresDshCompatibility, dshReleaseRange, parseVersion } from '../src/dsh-compatibility.js'
import { normalCdf, normalInv } from '../src/quota-exhaustion.js'
import { clampModelContext, MIN_CUSTOM_CONTEXT_WINDOW } from '../src/settings-contract.js'
import { summarizeDiagnosticsHealth } from '../src/diagnostic-health.js'
import { dictionaries } from '../src/client-languages.js'
import { changeFetchOrder, FETCH_STOP, validateFetchOrder } from '../src/fetch-order.js'

test('F1 (Total Order Proof): compareVersions satisfies reflexivity, antisymmetry, transitivity, and SemVer 2.0 ASCII prerelease order', () => {
  const domain = [
    '0.1.7-alpha.1', '0.1.7-rc.2', '0.1.7',
    '0.2.0-0', '0.2.0-alpha.1', '0.2.0-alpha.2', '0.2.0-alpha.10', '0.2.0-alpha.beta',
    '0.2.0-beta.1', '0.2.0-rc.1', '0.2.0-rc.2', '0.2.0-rc.10', '0.2.0',
    '0.2.2-rc.1', '0.2.2-rc.5', '0.2.2',
    '0.2.3-0', '0.2.3-alpha.1', '0.2.3-alpha.2', '0.2.3-alpha.3', '0.2.3-alpha.10', '0.2.3-rc.1', '0.2.3',
    '0.2.4-0', '1.0.0-alpha.1', '1.0.0',
  ]
  // Exhaustive check over all N^3 = 17,576 triples
  for (let i = 0; i < domain.length; i++) {
    const a = domain[i]
    assert.equal(compareVersions(a, a), 0, `reflexivity failed for ${a}`)
    // Verify domain is strictly ascending
    if (i > 0) assert.ok(compareVersions(domain[i - 1], a) < 0, `expected ${domain[i - 1]} < ${a}`)
    for (let j = 0; j < domain.length; j++) {
      const b = domain[j]
      const ab = Math.sign(compareVersions(a, b))
      const ba = Math.sign(compareVersions(b, a))
      assert.equal(ab + ba, 0, `antisymmetry failed for (${a}, ${b})`)
      for (let k = 0; k < domain.length; k++) {
        const c = domain[k]
        if (ab < 0 && compareVersions(b, c) < 0) {
          assert.ok(compareVersions(a, c) < 0, `transitivity failed for ${a} < ${b} < ${c}`)
        }
      }
    }
  }
  // Range soundness: dshReleaseRange(v) admits v and later prereleases/final of same core, rejects earlier & next patch
  const manifest = { engines: { dsh: dshReleaseRange('0.2.3-alpha.2') } }
  for (const v of domain) {
    const { core } = parseVersion(v)
    const expected = core[0] === 0 && core[1] === 2 && core[2] === 3 && compareVersions(v, '0.2.3-alpha.2') >= 0
    assert.equal(declaresDshCompatibility(manifest, v), expected, `dshReleaseRange mismatch at ${v}`)
  }
  // Open lower-bound soundness: >=floor admits floor and every higher version without an upper lock
  const openManifest = { engines: { dsh: '>=0.1.7-rc.2' } }
  for (const v of domain) {
    assert.equal(declaresDshCompatibility(openManifest, v), compareVersions(v, '0.1.7-rc.2') >= 0, `open lower bound mismatch at ${v}`)
  }
})

test('F2 (Normal Distribution Math Proof): normalCdf & normalInv satisfy monotonicity, symmetry, inversion, and NaN-safety', () => {
  let prev = -1
  for (let i = -1000; i <= 1000; i++) {
    const x = i / 100
    const y = normalCdf(x)
    assert.ok(Number.isFinite(y) && y >= 0 && y <= 1, `out of range at x=${x}: ${y}`)
    assert.ok(y >= prev - 1e-12, `non-monotone at x=${x}: ${y} < ${prev}`)
    assert.ok(Math.abs(y + normalCdf(-x) - 1) < 1e-6, `symmetry violated at x=${x}`)
    prev = y
  }
  for (let i = 1; i <= 999; i++) {
    const p = i / 1000
    const z = normalInv(p)
    assert.ok(Number.isFinite(z), `normalInv(${p}) must be finite`)
    assert.ok(Math.abs(normalCdf(z) - p) < 1e-5, `round-trip failed at p=${p}`)
  }
  assert.equal(normalInv(0), -Infinity)
  assert.equal(normalInv(1), Infinity)
  assert.equal(normalInv(Number.NaN), 0, 'NaN must never propagate from normalInv')
})

test('F3 (Context Clamping Lattice Proof): clampModelContext is bounded, monotone, and idempotent', () => {
  const maxima = [64_000, 128_000, 272_000, 400_000, 1_050_000]
  const values = [undefined, null, -100, 0, 10_000, 128_000, 200_000, 272_000, 500_000, 2_000_000, Number.NaN, Number.POSITIVE_INFINITY]
  for (const max of maxima) {
    const lower = Math.min(MIN_CUSTOM_CONTEXT_WINDOW, max)
    for (const v of values) {
      const c = clampModelContext(v, max)
      assert.ok(Number.isSafeInteger(c) && c >= lower && c <= max, `bounds violated for v=${v}, max=${max}: ${c}`)
      assert.equal(clampModelContext(c, max), c, `idempotence violated at v=${v}, max=${max}`)
    }
    const ints = [-10, 0, 50_000, 128_000, 256_000, 400_000, 1_050_000, 2_000_000]
    for (let i = 1; i < ints.length; i++) {
      assert.ok(clampModelContext(ints[i], max) >= clampModelContext(ints[i - 1], max), `monotonicity violated at max=${max}`)
    }
  }
})

test('F4 (Exhaustive UI State Proof): every reachable Diagnostics Health state has valid status and non-empty translations in all 8 languages', () => {
  const validStatuses = new Set(['ok', 'warn', 'info'])
  const languages = Object.keys(dictionaries)
  assert.equal(languages.length, 8)
  for (const serverDown of [false, true]) {
    for (const mismatch of [false, true]) {
      for (const account of ['signed-in', 'signed-out', 'unknown']) {
        for (const conflicts of [0, 2]) {
          for (const transport of ['clean', 'sse-fallback', 'failed']) {
            for (const catalog of ['online', 'cached', undefined]) {
              const report = {
                plugin: '3.3.0',
                ...(mismatch ? { pluginClient: '3.2.39' } : {}),
                ...(serverDown ? { serverDiagnostics: 'unavailable' } : {}),
                account,
                ...(conflicts ? { clientIncidents: { slotConflicts: Array.from({ length: conflicts }, () => ({ slot: 'x' })) } } : {}),
                ...(transport === 'failed' ? { network: [{ area: 'model', status: 'failed' }] } : {}),
                ...(transport === 'sse-fallback' ? { websocket: { sseFallbacks: 2 } } : {}),
                ...(catalog ? { catalog: { source: catalog } } : {}),
              }
              const items = summarizeDiagnosticsHealth(report)
              assert.equal(items.length, 6)
              for (const item of items) {
                assert.ok(validStatuses.has(item.status))
                const labelKey = `diagnosticsHealth_${item.id}`
                const stateKey = `diagnosticsHealth_${item.id}_${item.code}`
                for (const lang of languages) {
                  assert.ok(typeof dictionaries[lang][labelKey] === 'string' && dictionaries[lang][labelKey].trim(), `missing ${lang}.${labelKey}`)
                  assert.ok(typeof dictionaries[lang][stateKey] === 'string' && dictionaries[lang][stateKey].trim(), `missing ${lang}.${stateKey}`)
                }
              }
            }
          }
        }
      }
    }
  }
})

test('F5 (Fetch Order Algebra Proof): changeFetchOrder satisfies swap involution, stop truncation, uniqueness, and immutability', () => {
  const registered = ['http', 'codex-subscription-fetch', 'jina', 'firecrawl']
  const base = ['http', 'codex-subscription-fetch', 'jina']
  const snapshot = base.slice()
  // Swap involution for every pair (i, j)
  for (let i = 0; i < base.length; i++) {
    for (let j = 0; j < base.length; j++) {
      const swapped = changeFetchOrder(base, i, base[j], registered)
      assert.deepEqual(base, snapshot, 'changeFetchOrder must never mutate input')
      assert.equal(new Set(swapped).size, swapped.length, 'duplicates must never be introduced')
      const back = changeFetchOrder(swapped, i, swapped[j], registered)
      assert.deepEqual(back, base, `swap involution failed for (${i}, ${j})`)
      assert.deepEqual(validateFetchOrder(swapped), swapped)
    }
  }
  // Stop truncation for every row index >= 1
  for (let i = 1; i < base.length; i++) {
    assert.deepEqual(changeFetchOrder(base, i, FETCH_STOP, registered), base.slice(0, i))
  }
  assert.throws(() => changeFetchOrder(base, 0, FETCH_STOP, registered))
  // Append unused provider
  const appended = changeFetchOrder(base, base.length, 'firecrawl', registered)
  assert.deepEqual(appended, [...base, 'firecrawl'])
})
