// Property-based tests turning major historical bugs fixed in this repository
// into deterministic, seeded randomized checks.
import assert from 'node:assert/strict'
import test from 'node:test'
import { WebError } from '@deepseek-ai/dsh-web'
import { forAll } from './helpers/property.mjs'
import { createFetchChainProvider } from '../src/fetch-chain.js'
import { clampEffort, resolveReasoningEffort } from '../src/remote-control-catalog.js'
import { isSlotConflictError, registerOptionalKeyedSlot } from '../src/client-optional-slot.js'
import { createClientIncidentDiagnostics } from '../src/client-incident-diagnostics.js'
import { bypassesProxy, proxyFromEnvironment } from '../src/oauth-proxy.js'
import { sanitizeLogText } from '../src/diagnostic-log-format.js'
import { createDiagnosticLog } from '../src/diagnostic-log.js'
import { createPhoneConfig } from '../src/remote-control-config.js'
import { fuzzyScore } from '../src/remote-control-files.js'
import { hoistLeadingSystem, understandsSystemMessages } from '../src/pi-ai-compat.js'
import { isSupportedPiAiVersion, PI_AI_RUNTIME_VERSIONS } from '../src/pi-ai-runtime.js'

const ALPHANUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

test('P1 (#286): fetch chain always falls back past WEB_PROVIDER_UNAVAILABLE and stops immediately on AbortError', async () => {
  await forAll('fetch-chain-fallback', { seed: 0x2860_0001, runs: 150 }, rng => {
    const count = rng.int(2, 6)
    const ids = Array.from({ length: count }, (_, i) => `prov-${i}`)
    const healthyIdx = rng.int(0, count - 1)
    const mode = rng.oneOf(['fallback', 'abort-before-healthy'])
    const abortIdx = mode === 'abort-before-healthy' && healthyIdx > 0 ? rng.int(0, healthyIdx - 1) : -1
    return { ids, healthyIdx, abortIdx }
  }, async ({ ids, healthyIdx, abortIdx }) => {
    const called = []
    const orderCopy = ids.slice()
    const chain = createFetchChainProvider({
      order: () => ids,
      resolveProvider: id => ({
        id,
        available: () => true,
        ready: async () => true,
        async fetch(req) {
          called.push(id)
          const idx = ids.indexOf(id)
          if (idx === abortIdx) {
            const err = new Error('aborted')
            err.name = 'AbortError'
            throw err
          }
          if (idx === healthyIdx) {
            return { url: req.url, statusCode: 200, body: { kind: 'text', content: `ok:${id}` }, truncated: false }
          }
          throw new WebError('transient provider failure', 'WEB_FETCH_TIMEOUT')
        },
      }),
      authorize(id) {
        const idx = ids.indexOf(id)
        if (idx < healthyIdx && idx !== abortIdx && idx % 2 === 0) {
          const err = new Error('disabled for model')
          err.code = 'WEB_PROVIDER_UNAVAILABLE'
          throw err
        }
      },
    })
    if (abortIdx >= 0) {
      await assert.rejects(chain.fetch({ url: 'https://example.com', llmProvider: 'deepseek' }), err => err.name === 'AbortError')
      assert.equal(called.includes(ids[healthyIdx]), false, 'AbortError must prevent later providers from running')
    } else {
      const res = await chain.fetch({ url: 'https://example.com', llmProvider: 'deepseek' })
      assert.ok(res.body.content.includes(`ok:${ids[healthyIdx]}`))
    }
    assert.deepEqual(ids, orderCopy, 'caller order array must never be mutated')
  })
})

test('P2 (#285): resolveReasoningEffort & clampEffort never emit an effort unsupported by target model', async () => {
  const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'custom-fast', 'bogus']
  await forAll('reasoning-effort-capability', { seed: 0x2850_0002, runs: 300 }, rng => {
    const supported = rng.subset(EFFORTS.slice(0, 7))
    const defaultEffort = rng.bool(0.7) && supported.length ? rng.oneOf(supported) : rng.oneOf(EFFORTS)
    const requested = rng.bool(0.75) ? rng.oneOf(EFFORTS) : undefined
    const current = rng.bool(0.75) ? rng.oneOf(EFFORTS) : undefined
    const sameModel = rng.bool()
    return { supported, defaultEffort, requested, current, sameModel }
  }, ({ supported, defaultEffort, requested, current, sameModel }) => {
    const entry = { id: 'model-x', reasoning: { efforts: supported.map(id => ({ id })), defaultEffort } }
    const resolved = resolveReasoningEffort(entry, requested, current, sameModel)
    if (supported.length === 0) {
      assert.equal(resolved, undefined, 'model without declared efforts must resolve to undefined')
    } else if (resolved !== undefined) {
      assert.ok(supported.includes(resolved), `resolved effort ${resolved} must be in supported set ${supported}`)
    }
    if (supported.length > 0 && requested && supported.includes(requested)) {
      assert.equal(clampEffort(requested, supported, defaultEffort), requested, 'clampEffort must be idempotent on supported efforts')
    }
  })
})

test('P3 (#282): registerOptionalKeyedSlot isolates only slot conflicts and always rethrows real errors', async () => {
  const savedWarn = console.warn
  console.warn = () => {}
  try {
    await forAll('optional-slot-isolation', { seed: 0x2820_0003, runs: 150 }, rng => ({
      slot: rng.oneOf(['tool.call.toolview', 'conversation.chat.node']),
      key: rng.oneOf(['web_search', 'codex_sketch', 'codex_image']),
      priority: rng.int(-20, 20),
      outcome: rng.oneOf(['ok', 'conflict', 'other-error']),
      registrant: rng.oneOf(['other-plugin', '@scope/rival-plugin', 'bad registrant with spaces!']),
    }), ({ slot, key, priority, outcome, registrant }) => {
      const incidents = createClientIncidentDiagnostics()
      let disposed = 0
      const slots = {
        inject(_slotName, fn) { return fn() },
        entries() { return [] },
        register() {
          if (outcome === 'conflict') {
            throw new Error(`Slot "${slot}" already has an entry for key "${key}" (registered by ${registrant})`)
          }
          if (outcome === 'other-error') {
            throw new TypeError('unexpected host bug')
          }
          return () => { disposed++ }
        },
        subscribe() { return () => {} },
      }
      if (outcome === 'other-error') {
        assert.throws(() => registerOptionalKeyedSlot(slots, { name: slot, key, priority }, () => null, incidents), TypeError)
        assert.equal(incidents.snapshot().slotConflicts, undefined)
      } else {
        const dispose = registerOptionalKeyedSlot(slots, { name: slot, key, priority }, () => null, incidents)
        assert.equal(typeof dispose, 'function')
        if (outcome === 'conflict') {
          const conflicts = incidents.snapshot().slotConflicts
          assert.equal(conflicts?.length, 1)
          assert.equal(conflicts[0].slot, slot)
          assert.equal(conflicts[0].key, key)
          assert.match(conflicts[0].registrant, /^(?:unknown|(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]{0,99})$/u)
          dispose()
          assert.equal(incidents.snapshot().slotConflicts, undefined, 'dispose must clear recorded conflict')
        } else {
          assert.equal(incidents.snapshot().slotConflicts, undefined)
          dispose()
          assert.equal(disposed, 1)
        }
      }
      assert.equal(isSlotConflictError(new Error('already has an entry for key "x"')), true)
      assert.equal(isSlotConflictError(new TypeError('boom')), false)
    })
  } finally {
    console.warn = savedWarn
  }
})

test('P4 (#287): NO_PROXY matching prevents suffix collisions, handles IPv6 loopback, and respects HTTP/HTTPS default ports', async () => {
  await forAll('oauth-proxy-no-proxy', { seed: 0x2870_0004, runs: 200 }, rng => {
    const label = rng.string('abcdefghijklmnopqrstuvwxyz', 3, 8)
    const domain = `${label}.example.com`
    const evilDomain = `evil-${domain}`
    const subDomain = `api.${domain}`
    const port = rng.oneOf(['80', '443', '8080', '8443'])
    return { domain, evilDomain, subDomain, port }
  }, ({ domain, evilDomain, subDomain, port }) => {
    assert.equal(bypassesProxy(domain, port, domain), true)
    assert.equal(bypassesProxy(subDomain, port, domain), true)
    assert.equal(bypassesProxy(subDomain, port, `.${domain}`), true)
    assert.equal(bypassesProxy(evilDomain, port, domain), false, 'lookalike suffix must never bypass proxy')
    assert.equal(bypassesProxy(evilDomain, port, `.${domain}`), false, 'dot-prefixed suffix must never match lookalike domain')
    assert.equal(bypassesProxy('[::1]', port, '::1'), true, 'bare IPv6 ::1 must match bracketed URL hostname')
    assert.equal(bypassesProxy('[::1]', '8080', '[::1]:8080'), true)
    assert.equal(bypassesProxy('[::1]', '8443', '[::1]:8080'), false)
    // Default HTTP port 80 vs HTTPS port 443
    assert.equal(proxyFromEnvironment({ HTTPS_PROXY: 'http://127.0.0.1:7890', NO_PROXY: `${domain}:80` }, new URL(`http://${domain}/test`)), undefined)
    assert.equal(proxyFromEnvironment({ HTTPS_PROXY: 'http://127.0.0.1:7890', NO_PROXY: `${domain}:80` }, new URL(`https://${domain}/test`)), 'http://127.0.0.1:7890/')
  })
})

test('P5 (Privacy): sanitizeLogText never leaks secrets, proxy credentials, account IDs, emails, or home paths and is idempotent', async () => {
  await forAll('sanitize-log-privacy', { seed: 0x5EC0_0005, runs: 250 }, rng => {
    const user = rng.string('abcdefghijklmnopqrstuvwxyz', 5, 10)
    const pass = rng.string(ALPHANUM, 8, 14)
    const jwtPayload = rng.string(ALPHANUM, 12, 20)
    const skKey = `sk-${rng.string(ALPHANUM, 18, 28)}`
    const acctId = `acct_${rng.string(ALPHANUM, 10, 18)}`
    const qTok = rng.string(ALPHANUM, 12, 20)
    const email = `${user}@${rng.string('abcdefghijklmnopqrstuvwxyz', 4, 8)}.org`
    const kind = rng.oneOf(['bearer', 'jwt', 'sk', 'acct', 'proxy', 'query', 'email', 'winpath', 'posixpath', 'clean'])
    return { user, pass, jwtPayload, skKey, acctId, qTok, email, kind }
  }, ({ user, pass, jwtPayload, skKey, acctId, qTok, email, kind }) => {
    let input, secret
    switch (kind) {
      case 'bearer': input = `Auth failed: Bearer ${pass}${qTok}`; secret = pass; break
      case 'jwt': input = `Token eyJhbGciOiJIUzI1.${jwtPayload}.sig123456`; secret = jwtPayload; break
      case 'sk': input = `x-api-key: ${skKey}`; secret = skKey; break
      case 'acct': input = `chatgpt_account_id=${acctId} failed`; secret = acctId; break
      case 'proxy': input = `connect http://${user}:${pass}@127.0.0.1:7890/api failed`; secret = user; break
      case 'query': input = `GET https://127.0.0.1:5000/?token=${qTok} failed`; secret = qTok; break
      case 'email': input = `account ${email} denied`; secret = email; break
      case 'winpath': input = `ENOENT C:\\Users\\${user}\\AppData\\Local\\dsh\\a.json`; secret = user; break
      case 'posixpath': input = `ENOENT /home/${user}/.dsh/auth.json`; secret = user; break
      default: input = `normal log message ${user.slice(0, 3)} ok`; secret = null; break
    }
    const once = sanitizeLogText(input)
    const twice = sanitizeLogText(once)
    assert.equal(once, twice, 'sanitizeLogText must be strictly idempotent')
    assert.ok(once.length <= 301, 'sanitized output must stay bounded')
    if (secret !== null) {
      assert.equal(once.includes(secret), false, `secret "${secret}" leaked in "${once}"`)
      if (kind === 'proxy') assert.equal(once.includes(pass), false, `proxy password leaked in "${once}"`)
    }
  })
})

test('P6 (Diagnostic Log): amortized O(1) retention preserves exact limit, dropped count, and monotonic sequences', async () => {
  await forAll('diagnostic-log-retention', { seed: 0xD1A6_0006, runs: 80 }, rng => ({
    limit: rng.int(5, 60),
    total: rng.int(1, 200),
    repeatProb: rng.oneOf([0, 0.25, 0.5]),
  }), ({ limit, total, repeatProb }) => {
    const rng = createRngLocal(limit * 1000 + total)
    const log = createDiagnosticLog({ limit, now: () => 1_700_000_000_000 })
    let unique = 0
    let lastMsg = ''
    for (let i = 0; i < total; i++) {
      const msg = i > 0 && rng() < repeatProb ? lastMsg : `event-${i}`
      if (msg !== lastMsg) { unique++; lastMsg = msg }
      log.info('test', msg)
    }
    const snap = log.snapshot(limit * 2)
    assert.ok(snap.entries.length <= limit)
    assert.equal(snap.dropped + snap.entries.length, unique, 'dropped + retained must equal exact unique line count')
    for (let i = 1; i < snap.entries.length; i++) {
      assert.ok(snap.entries[i].sequence > snap.entries[i - 1].sequence, 'sequences must be strictly increasing')
    }
  })
})

function createRngLocal(seed) {
  let s = seed >>> 0
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

test('P7 (Phone Config): prototype-pollution & Object.prototype inherited keys are always blocked, read() is immutable', async () => {
  const DANGEROUS = ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']
  const SAFE = ['model', 'effort', 'speed', 'nested', 'theme', 'sandbox']
  await forAll('phone-config-safety', { seed: 0xC0F6_0007, runs: 150 }, rng => {
    const edits = Array.from({ length: rng.int(1, 10) }, () => {
      const depth = rng.int(1, 4)
      const parts = Array.from({ length: depth }, () => rng.bool(0.35) ? rng.oneOf(DANGEROUS) : rng.oneOf(SAFE))
      return { keyPath: parts.join('.'), value: rng.bool(0.2) ? null : rng.oneOf(['high', 42, true]) }
    })
    return edits
  }, edits => {
    const cfg = createPhoneConfig()
    cfg.write(edits)
    assert.equal(({}).polluted, undefined)
    const snap = cfg.read()
    assert.equal(typeof snap.toString, 'function', 'Object.prototype.toString must remain intact')
    assert.equal(typeof snap.hasOwnProperty, 'function', 'Object.prototype.hasOwnProperty must remain intact')
    // Mutating snapshot must not affect subsequent read()
    const before = JSON.stringify(snap)
    snap.injectedByCaller = 'mutated'
    assert.equal(JSON.stringify(cfg.read()), before)
  })
})

test('P8 (Fuzzy Search): fuzzyScore matches iff query is a case-insensitive subsequence with strictly increasing indices', async () => {
  const CHARS = 'abcde012/-_.'
  await forAll('fuzzy-score-subsequence', { seed: 0xF022_0008, runs: 300 }, rng => ({
    query: rng.string(CHARS, 0, 5),
    text: rng.string(CHARS, 1, 25),
  }), ({ query, text }) => {
    const res = fuzzyScore(query, text)
    // Independent oracle for subsequence membership
    const q = query.toLowerCase(), h = text.toLowerCase()
    let pos = 0
    let isSubseq = true
    for (let i = 0; i < q.length; i++) {
      const found = h.indexOf(q[i], pos)
      if (found < 0) { isSubseq = false; break }
      pos = found + 1
    }
    assert.equal(res !== undefined, isSubseq)
    if (res !== undefined) {
      assert.equal(res.indices.length, q.length)
      for (let i = 0; i < res.indices.length; i++) {
        assert.equal(h[res.indices[i]], q[i])
        if (i > 0) assert.ok(res.indices[i] > res.indices[i - 1], 'indices must be strictly increasing')
      }
    }
  })
})

test('P9 (pi-ai compat): hoistLeadingSystem is idempotent, non-mutating, and preserves all non-leading messages', async () => {
  await forAll('hoist-leading-system', { seed: 0x91A1_0009, runs: 150 }, rng => {
    const leadingCount = rng.int(0, 4)
    const tailCount = rng.int(1, 5)
    const messages = [
      ...Array.from({ length: leadingCount }, (_, i) => ({
        role: 'system',
        content: rng.bool() ? `sys-${i}` : [{ type: 'text', text: `sys-block-${i}` }],
        ...(rng.bool() ? { toolsAdded: [{ name: `tool-${i}` }] } : {}),
      })),
      { role: 'user', content: 'first-user' },
      ...Array.from({ length: tailCount - 1 }, (_, i) => ({
        role: rng.oneOf(['assistant', 'user', 'system']),
        content: `tail-${i}`,
      })),
    ]
    return { systemPrompt: rng.bool() ? 'base-prompt' : undefined, messages }
  }, ctx => {
    const before = JSON.stringify(ctx)
    const once = hoistLeadingSystem(ctx)
    const twice = hoistLeadingSystem(once)
    assert.equal(JSON.stringify(ctx), before, 'input context must never be mutated')
    assert.equal(JSON.stringify(once), JSON.stringify(twice), 'hoistLeadingSystem must be idempotent')
    assert.equal(once.messages[0]?.role, 'user')
    const firstNonSystem = ctx.messages.findIndex(m => m.role !== 'system')
    assert.deepEqual(once.messages, ctx.messages.slice(firstNonSystem))
  })
})

test('P10 (pi-ai semver contract): isSupportedPiAiVersion & understandsSystemMessages hold across generated semvers', async () => {
  await forAll('pi-ai-version-support', { seed: 0x1800_0010, runs: 200 }, rng => ({
    major: rng.int(0, 3),
    minor: rng.int(0, 95),
    patch: rng.int(0, 20),
    pre: rng.bool(0.25) ? rng.oneOf(['-alpha.1', '-beta.0', '-rc.1']) : '',
  }), ({ major, minor, patch, pre }) => {
    const ver = `${major}.${minor}.${patch}${pre}`
    const supported = isSupportedPiAiVersion(ver)
    const expected = PI_AI_RUNTIME_VERSIONS.includes(ver) || (major === 1 && minor >= 1 && pre === '')
    assert.equal(supported, expected, `unexpected support decision for ${ver}`)
    assert.equal(understandsSystemMessages(ver), major > 0 || minor >= 87)
  })
})
