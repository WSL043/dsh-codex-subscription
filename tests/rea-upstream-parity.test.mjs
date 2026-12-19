import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { DshOAuthAccountVault, fedrampHeaders, isFedrampAccessToken } from '../src/account-vault.js'
import { detectAudioMediaType, isSupportedAudioFilename, MAX_AUDIO_ATTACHMENT_BYTES } from '../src/codex-audio.js'
import { decodeAnimatedGif, limitMessage } from '../src/codex-image-decode.js'
import { createCodexImageTool } from '../src/codex-images.js'
import { OriginalImageStore } from '../src/image-original-store.js'
import { createCodexSearchProvider } from '../src/codex-search.js'
import { createComposerPredictions, predictionText } from '../src/composer-predictions.js'
import { createConnectorsClient, parseTools } from '../src/connectors.js'
import { creditExpiry } from '../src/credit-expiry.js'
import { normalizeCodexAuthorizeUrl } from '../src/login-coordinator.js'
import { CODEX_MODELS_URL, createOfficialModelCatalog } from '../src/model-catalog.js'
import { openaiCodexProvider, openaiCodexSubscriptionProvider } from '../src/pi-ai-runtime.js'
import { phoneRateLimits } from '../src/remote-control-capabilities.js'
import { projectOf, REALTIME_VOICES } from '../src/remote-control-config.js'
import { createDshRemoteControl } from '../src/remote-control-dsh.js'
import { createVoiceCall } from '../src/remote-control-realtime.js'
import { createRemoteControlRelay } from '../src/remote-control-relay.js'
import { inputText } from '../src/remote-control-tools.js'
import { createRemoteControl } from '../src/remote-control.js'
import { VOICE_VOICES } from '../src/settings-contract.js'
import { CHILD_DISABLED_FEATURES } from '../src/subagent-backend.js'
import { heatmapCells } from '../src/usage-heatmap.js'
import { parseCodexUsage } from '../src/usage.js'
import { CODEX_CLIENT_VERSION } from '../src/version.js'
import { createVoicePreview } from '../src/voice-preview.js'

const jwt = claims => `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`

test('model catalog uses official Codex protocol client_version and dynamic subagent CLI version', async () => {
  assert.equal(CODEX_MODELS_URL, `https://chatgpt.com/backend-api/codex/models?client_version=${CODEX_CLIENT_VERSION}`)
  assert.match(CODEX_CLIENT_VERSION, /^0\.\d+\.\d+$/u)

  const seen = []
  let cliVersion = '0.178.0-alpha.2'
  const fedrampJwt = jwt({ 'https://api.openai.com/auth': { chatgpt_account_is_fedramp: true } })
  const catalog = createOfficialModelCatalog({
    subagent: true,
    nativeVersion: () => cliVersion,
    baseModels: () => openaiCodexProvider().getModels(),
    getAuth: async () => ({ auth: { apiKey: fedrampJwt } }),
    readCredential: async () => ({ type: 'oauth', access: fedrampJwt, accountId: 'acct-fed' }),
    fetch: async (url, init) => {
      seen.push({ url: String(url), headers: init.headers })
      return Response.json({
        models: [{
          slug: 'gpt-6.3-astra',
          display_name: 'GPT-6.3-Astra',
          visibility: 'list',
          supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }],
          supports_reasoning_summary_parameter: false,
        }],
      })
    },
  })
  await catalog.refresh()
  assert.equal(seen[0].url, 'https://chatgpt.com/backend-api/codex/models?client_version=0.178.0')
  assert.equal(seen[0].headers.originator, 'codex_cli_rs')
  assert.equal(seen[0].headers['x-openai-fedramp'], 'true')
  assert.equal(catalog.metadata('gpt-6.3-astra').supportsReasoningSummaryParameter, false)

  cliVersion = undefined
  await catalog.refresh()
  assert.equal(seen[1].url, CODEX_MODELS_URL)
  assert.equal(seen[1].headers.originator, 'pi')
})

test('pi-ai runtime strips reasoning.summary when model forbids it and clears disabled effort on override review', async () => {
  const wires = []
  const native = openaiCodexProvider()
  const catalog = {
    getModels: () => [{ ...native.getModels()[0], id: 'gpt-6.3-astra' }],
    metadata: () => ({ supportsReasoningSummaryParameter: false }),
    reviewModel: () => ({ id: 'custom-reviewer' }),
  }
  const provider = openaiCodexSubscriptionProvider({
    catalog,
    resolveReasoningSummary: () => 'detailed',
    resolveReviewModel: () => 'official',
    providerFactory: () => ({
      ...native,
      streamSimple(model, _context, options) {
        return {
          async *[Symbol.asyncIterator]() {
            wires.push(await options.onPayload({
              model: model.id,
              input: [],
              reasoning: { effort: 'disabled', summary: 'auto' },
            }, model))
            yield { type: 'done' }
          },
          result: async () => ({ stopReason: 'stop' }),
        }
      },
    }),
  })
  const model = { ...native.getModels()[0], id: 'gpt-6.3-astra' }
  for await (const _ of provider.streamSimple(model, { messages: [] }, {})) {}
  assert.deepEqual(wires[0].reasoning, { effort: 'disabled' })

  for await (const _ of provider.streamSimple(model, {
    systemPrompt: 'REVIEW_POLICY\nYou are the final authorization reviewer for this session.',
    messages: [],
  }, {})) {}
  assert.equal(wires[1].model, 'custom-reviewer')
  assert.equal(wires[1].reasoning, undefined)
})

test('OAuth authorize URL adds connector scopes and select_account prompt, and vault supports user_id + FedRAMP', async () => {
  const base = 'https://auth.openai.com/oauth/authorize?client_id=app_test&scope=openid+profile+email+offline_access&state=xyz'
  const normal = new URL(normalizeCodexAuthorizeUrl(base, { selectAccount: false }))
  assert.equal(normal.searchParams.get('scope'), 'openid profile email offline_access api.connectors.read api.connectors.invoke')
  assert.equal(normal.searchParams.get('prompt'), null)

  const added = new URL(normalizeCodexAuthorizeUrl(base, { selectAccount: true }))
  assert.equal(added.searchParams.get('prompt'), 'select_account')

  const fedJwt = jwt({ 'https://api.openai.com/auth': { user_id: 'usr-1', chatgpt_account_is_fedramp: true } })
  const plainJwt = jwt({ 'https://api.openai.com/auth': { user_id: 'usr-1' } })
  assert.equal(isFedrampAccessToken(fedJwt), true)
  assert.deepEqual(fedrampHeaders(fedJwt), { 'x-openai-fedramp': 'true' })
  assert.deepEqual(fedrampHeaders(plainJwt), {})

  const records = new Map()
  const initialCred = JSON.stringify({ type: 'oauth', accountId: 'ws-1', access: plainJwt, refresh: 'r1', expires: 1000 })
  const vault = new DshOAuthAccountVault({
    readRecord: async key => records.get(key),
    modifyRecord: async (key, fn) => { const next = await fn(records.get(key)); if (next) records.set(key, next); return records.get(key) },
    resolve: async ref => ref === 'CODEX_OAUTH' ? { value: initialCred, source: 'file' } : undefined,
    set: async () => {},
    unset: async () => {},
  }, { key: 'vault', legacyRef: 'CODEX_OAUTH' })
  const [firstAccount] = await vault.list()
  await vault.renew(firstAccount.id, { type: 'oauth', accountId: 'ws-1', access: fedJwt, refresh: 'r2', expires: 2000 })
  assert.equal((await vault.readAccount(firstAccount.id)).refresh, 'r2')
})

test('subagent containment disables newly default-enabled ambient features including hooks and goals', () => {
  for (const feature of ['hooks', 'goals', 'in_app_local_automation', 'image_generation', 'skill_mcp_dependency_install', 'external_agent_memory_import', 'daemon_auto_start', 'mcp_connection_sharing', 'memories', 'chronicle']) {
    assert.equal(CHILD_DISABLED_FEATURES.includes(feature), true, feature)
  }
})

test('remote control maps os/arch to Rust values, guards CDN 404s, ignores backend_ probes, and resolves Windows paths & new RPCs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'rc-parity-'))
  try {
    let enrollBody
    const saved = []
    let dropWithRealNotFound = false
    class Upgrade404Socket extends EventEmitter {
      constructor() {
        super()
        this.readyState = 0
        queueMicrotask(() => {
          const res = new EventEmitter()
          res.statusCode = 404
          res.headers = {}
          this.emit('unexpected-response', { destroy() {} }, res)
          res.emit('data', dropWithRealNotFound ? JSON.stringify({ detail: 'Remote app server not found' }) : '<html>404 Gateway</html>')
          res.emit('end')
        })
      }
      close() {}
    }
    const relay = createRemoteControlRelay({
      resolveProxy: async () => undefined,
      credentials: async () => ({ access: 'tok', accountId: 'acct' }),
      installationId: '11111111-2222-4333-8444-555555555555',
      enrollment: {
        accountKey: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        serverId: 'srv-old',
        environmentId: 'env-old',
      },
      saveEnrollment: value => { saved.push(value) },
      hostName: 'WinHost',
      userAgent: 'dsh-codex-subscription/3.3.3',
      WebSocket: Upgrade404Socket,
      fetch: async (url, init) => {
        if (String(url).endsWith('/enroll')) enrollBody = JSON.parse(init.body)
        if (String(url).endsWith('/pair')) return Response.json({ pairing_code: 'p1', server_id: 'srv-1', environment_id: 'env-1', expires_at: new Date(Date.now() + 600_000).toISOString() })
        return Response.json({ environment_id: 'env-1', server_id: 'srv-1', remote_control_token: 'rct', expires_at: new Date(Date.now() + 3_600_000).toISOString() })
      },
      serve: () => ({ receive() {}, close() {} }),
      wait: async (_ms, signal) => { if (!dropWithRealNotFound) { dropWithRealNotFound = true } else { signal. dispatchEvent?.(new Event('abort')) } },
    })
    await relay.pair()
    const expectedOs = ({ win32: 'windows', darwin: 'macos' })[process.platform] ?? process.platform
    const expectedArch = ({ x64: 'x86_64', arm64: 'aarch64' })[process.arch] ?? process.arch
    assert.equal(enrollBody.os, expectedOs)
    assert.equal(enrollBody.arch, expectedArch)
    assert.equal(saved.length, 1)

    // Windows projectOf backslash splitting & mention preservation & 26 v3 voices
    assert.equal(projectOf({ id: '1', path: 'C:\\Users\\Omo\\Projects\\dsh-app', title: '' }, 0).name, 'dsh-app')
    assert.equal(inputText([{ type: 'mention', path: 'src/index.js' }, { type: 'text', text: 'check this' }]), '@src/index.js\ncheck this')
    assert.equal(REALTIME_VOICES.v3.includes('marin'), true)
    assert.equal(REALTIME_VOICES.v3.length, 26)
    assert.equal(VOICE_VOICES.includes('marin'), true)
    assert.equal(phoneRateLimits({ planType: 'finserv', rateLimits: [] }).rateLimits.planType, 'finserv')

    // backend_* exclusion from connectedPhones & new RPC methods
    const rc = createRemoteControl({
      stateFile: join(dir, 'rc.json'),
      credentials: async () => ({ access: 'a', accountId: 'b' }),
      WebSocket: Upgrade404Socket,
      hostName: 'h',
      userAgent: 'u/1',
      methods: { ping: () => ({}) },
    })
    const probeConn = rc.host.serve({ id: 'backend_probe/s1', clientId: 'backend_probe', send: async () => {}, close() {} })
    probeConn.receive({ method: 'initialized' })
    assert.equal(rc.status().phones, 0)
    const phoneConn = rc.host.serve({ id: 'ios_1/s2', clientId: 'ios_1', send: async () => {}, close() {} })
    phoneConn.receive({ method: 'initialized' })
    assert.equal(rc.status().phones, 1)

    const bridge = createDshRemoteControl({
      configFile: join(dir, 'phone-config.json'),
      controller: () => ({
        list: async () => ({ items: [{ sessionId: 's1', updatedAt: 1000, blank: false, cwd: dir, projections: { values: { title: 'Astra parity' } } }] }),
        resolveAgent: async () => ({ agent: { session: { id: 's1', meta: { createdAt: 1000, cwd: dir }, deriveMessages: () => [] }, options: {} } }),
      }),
    })
    const init = bridge.methods.initialize()
    assert.equal(init.codexHome, dir)
    const batch = bridge.methods['config/batchWrite']({ edits: [] })
    assert.equal(batch.filePath.includes('dshconfig'), false)
    const streamHits = await bridge.methods['thread/search/stream']({ searchTerm: 'Astra' }, { signal: new AbortController().signal })
    assert.equal(streamHits.data.length, 1)
    assert.deepEqual(bridge.methods['thread/search/stream/cancel']({ requestId: '1' }), {})
    assert.deepEqual(bridge.methods['fs/createUniqueDirectory']({ path: '/tmp/u1', subdirectories: ['a'] }), { path: '/tmp/u1', subdirectoriesCreated: false })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('usage chatPass uses real nowSeconds, heatmap sums duplicate dates, and creditExpiry covers prolite/promax', () => {
  const nowMs = 1_800_000_000_000
  const usage = parseCodexUsage({
    plan_type: 'promax',
    credits: { has_credits: true, unlimited: false, balance: '63000' },
    chatpass: {
      windows: [
        { used_percent: 25, limit_window_seconds: 604_800, reset_after_seconds: 3600 },
        { used_percent: 50, limit_window_seconds: 604_800, reset_after_seconds: 7200 },
      ],
    },
  }, nowMs)
  assert.equal(usage.chatPass.windows[0].resetsAt, 1_800_000_000 + 3600)
  assert.equal(usage.chatPass.windows[1].resetsAt, 1_800_000_000 + 7200)
  assert.equal(creditExpiry({ planType: 'prolite', balance: '63000' }, Date.UTC(2026, 11, 15))?.source, 'estimate')
  assert.equal(creditExpiry({ planType: 'promax', balance: '63000' }, Date.UTC(2026, 11, 15))?.source, 'estimate')

  const cells = heatmapCells([
    { date: '2026-12-15', tokens: 1200 },
    { date: '2026-12-15', tokens: 800 },
  ], { now: new Date('2026-12-16T00:00:00'), weeks: 2 })
  assert.equal(cells.find(cell => cell.date === '2026-12-15')?.tokens, 2000)
})

test('composer predictions inherit parent effort, omit conflicting strict schema on prompt_with_schema, and parse fenced extended JSON', async () => {
  const sse = `data: ${JSON.stringify({
    type: 'response.completed',
    response: {
      status: 'completed',
      output: [{
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: '```json\n{"suggestion":"Run tests now","confidence_score":0.91,"p_iqv3_low":0.04}\n```' }],
      }],
    },
  })}\n\n`
  assert.equal(predictionText(sse), 'Run tests now')

  const bodies = []
  const service = createComposerPredictions({
    userAgent: 'test',
    enabled: () => true,
    modelAvailable: () => true,
    credentials: async () => ({ access: 'tok', accountId: 'acct' }),
    fetch: async (url, init) => {
      if (String(url).endsWith('/config')) {
        return Response.json({
          is_enabled: true,
          prompt: 'legacy prompt',
          prompt_with_schema: 'Return JSON with suggestion and confidence_score.',
          prediction_reasoning_effort: '',
        })
      }
      bodies.push(JSON.parse(init.body))
      return new Response(sse, { status: 200 })
    },
  })
  const out = await service.generate({
    sessionId: 's1',
    turnId: 't1',
    model: 'gpt-6.3-astra',
    reasoningEffort: 'low',
    messages: [{ role: 'user', text: 'Fix bug' }, { role: 'assistant', text: 'Fixed.' }],
  })
  assert.equal(out.prediction, 'Run tests now')
  assert.equal(bodies[0].reasoning.effort, 'low')
  assert.equal(bodies[0].text, undefined)
})

test('search, connectors, images/GIF, audio containers, and wingman/realtime voice follow upstream protocols', async () => {
  // 1. Search: indexed mode, filters.allowed_domains, null results with output, gpt-6-luna default
  const searchBodies = []
  const search = createCodexSearchProvider({
    resolvePreferences: () => ({ searchMode: 'indexed', searchDomains: ['docs.rs'] }),
    getAuth: async () => ({ auth: { apiKey: 'tok' } }),
    readCredential: async () => ({ type: 'oauth', access: 'tok', accountId: 'acct' }),
    fetch: async (_url, init) => {
      searchBodies.push(JSON.parse(init.body))
      return Response.json({ output: 'Summary only', results: null })
    },
  })
  assert.deepEqual(await search.search({ query: 'tokio' }), { sources: [], truncated: false })
  assert.equal(searchBodies[0].model, 'gpt-6-luna')
  assert.equal(searchBodies[0].settings.external_web_access, 'indexed')
  assert.deepEqual(searchBodies[0].settings.filters, { allowed_domains: ['docs.rs'] })

  // 2. Connectors: openai/apps metadata, visibility filtering, blocked internal connector IDs, cycle guard, resource content
  const parsed = parseTools({
    _meta: { 'openai/apps': [{ connectorId: 'conn_linear', connectorName: 'Linear' }] },
    tools: [
      { name: 'list_issues', description: 'List issues', annotations: { readOnlyHint: true }, _meta: { connector_id: 'conn_linear' } },
      { name: 'widget_only', description: 'UI only', _meta: { connector_id: 'conn_linear', ui: { visibility: ['app'] } } },
      { name: 'synthetic', description: 'Link', _meta: { connector_id: 'conn_linear', _codex_apps: { synthetic_link: true } } },
      { name: 'web_run', description: 'Internal search', _meta: { connector_id: 'connector_openai_search_service' } },
    ],
  })
  assert.deepEqual(parsed.map(t => [t.name, t.connector]), [['list_issues', 'Linear']])

  let listCalls = 0
  const connClient = createConnectorsClient({
    getAuth: async () => ({ auth: { apiKey: 'tok' } }),
    readCredential: async () => ({ type: 'oauth', access: 'tok', accountId: 'acct' }),
    fetch: async () => {
      listCalls += 1
      return Response.json({ jsonrpc: '2.0', id: listCalls, result: { tools: [{ name: 'linear.list', description: 'List' }], nextCursor: 'same-cursor' } })
    },
  })
  const deduped = await connClient.listTools()
  assert.equal(deduped.length, 1)
  assert.equal(listCalls, 2)

  // 3. Images & GIF: reference-guided GIF animation on /images/edits, raw GIF reference rejection, >16 frames, 429 rate_limits
  const frames20 = Buffer.concat([
    Buffer.from('47494638396101000100800000000000ffffff', 'hex'),
    ...Array.from({ length: 20 }, () => Buffer.from('21f904000f0000002c0000000001000100000202440100', 'hex')),
    Buffer.from('3b', 'hex'),
  ])
  assert.equal(decodeAnimatedGif(frames20.toString('base64'), 16384).byteLength, frames20.byteLength)

  const msg429 = await limitMessage(Response.json({
    error: {
      code: 'usage_limit_reached',
      rate_limits: [{ limit_id: 'image_gen', primary: { used_percent: 100, resets_at: 1_800_001_800 } }],
    },
  }, { status: 429 }), 1_800_000_000_000)
  assert.match(msg429, /30 minutes/u)

  const pngBytes = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64'))
  const pngId = `sha256:${'a'.repeat(64)}`
  const gifId = `sha256:${'b'.repeat(64)}`
  const editRequests = []
  const imgDir = await mkdtemp(join(tmpdir(), 'gif-edit-'))
  try {
    const tool = createCodexImageTool({
      getAuth: async () => ({ auth: { apiKey: 'tok' } }),
      readCredential: async () => ({ type: 'oauth', access: 'tok', accountId: 'acct' }),
      resolveSession: async id => ({ id }),
      getFeatures: () => ({ imageGeneration: true, imageEditing: true }),
      originalImages: new OriginalImageStore(imgDir),
      attachments: {
        imageLimits: { mediaTypes: ['image/png', 'image/gif'], maxImageBytes: 65536, maxMessageImageBytes: 65536 },
        readImage: async ref => ({ ref, data: pngBytes }),
        saveImage: async ({ data, mediaType }) => ({ attachmentId: pngId, mediaType, bytes: data.byteLength, width: 1, height: 1 }),
      },
      fetch: async (url, init) => {
        editRequests.push({ url: String(url), body: JSON.parse(init.body) })
        return Response.json({ data: [{ b64_json: frames20.toString('base64') }] })
      },
    })
    const exec = { agent: { id: 's1' }, callId: 'c1', signal: new AbortController().signal }
    await tool.execute({
      prompt: 'Animate this sprite',
      gif: { frameCount: 9, frameDurationMs: 200 },
      referenceImages: [{ attachmentId: pngId, mediaType: 'image/png', bytes: pngBytes.byteLength, width: 1, height: 1 }],
    }, exec)
    assert.equal(editRequests[0].url, 'https://chatgpt.com/backend-api/codex/images/edits')
    assert.equal(editRequests[0].body.output_format, 'gif')
    assert.equal(editRequests[0].body.frame_duration_ms, 200)

    await assert.rejects(tool.execute({
      prompt: 'Too slow',
      gif: { frameDurationMs: 2500 },
    }, exec), /Invalid animated GIF options/u)

    await assert.rejects(tool.execute({
      prompt: 'Raw gif input',
      referenceImages: [{ attachmentId: gifId, mediaType: 'image/gif', bytes: 64, width: 1, height: 1 }],
    }, exec), /Raw GIF files cannot be passed/u)
  } finally {
    await rm(imgDir, { recursive: true, force: true })
  }

  // 4. Native audio formats (.m4a, .ogg, .opus, .webm) + 50 MiB limit while keeping video .mp4 rejected
  assert.equal(MAX_AUDIO_ATTACHMENT_BYTES, 50 * 1024 * 1024)
  assert.equal(isSupportedAudioFilename('memo.m4a'), true)
  assert.equal(isSupportedAudioFilename('voice.ogg'), true)
  assert.equal(isSupportedAudioFilename('clip.opus'), true)
  assert.equal(isSupportedAudioFilename('rec.webm'), true)
  assert.equal(isSupportedAudioFilename('video.mp4'), false)
  assert.equal(detectAudioMediaType(Buffer.from('\x00\x00\x00\x20ftypM4A \x00\x00\x00\x00', 'latin1')), 'audio/mp4')
  assert.equal(detectAudioMediaType(Buffer.from('OggS\x00\x02\x00\x00\x00\x00', 'latin1')), 'audio/ogg')
  assert.equal(detectAudioMediaType(Buffer.from('\x1a\x45\xdf\xa3\x93\x42\x82\x84webm\x42\x87\x81\x02', 'latin1')), 'audio/webm')

  // 5. Voice preview wingman mode + voice fallback & Realtime UUID call ID
  const voiceUrls = []
  const preview = createVoicePreview({
    credentials: async () => ({ access: 'tok', accountId: 'acct' }),
    userAgent: 'test',
    fetch: async url => {
      voiceUrls.push(String(url))
      if (String(url).includes('/settings/voices')) {
        return Response.json({ voices: [{ voice: 'marin', preview_url: 'https://persistent.oaistatic.com/marin.m4a' }] })
      }
      return new Response(new Uint8Array([1, 2, 3]))
    },
  })
  assert.deepEqual(await preview.available('en'), ['marin'])
  assert.match(voiceUrls[0], /voice_mode=wingman/u)

  const callUrls = []
  const uuidCallId = '123e4567-e89b-12d3-a456-426614174000'
  const call = await createVoiceCall({
    credentials: async () => ({ access: 'tok', accountId: 'acct' }),
    userAgent: 'test',
    sdp: 'v=0\r\n',
    session: { model: 'gpt-live-1.1-codex' },
    threadId: 'thread-1',
    fetch: async (url, init) => {
      callUrls.push({ url: String(url), headers: init.headers })
      return new Response('v=0\r\na=answer\r\n', { status: 201, headers: { location: `https://api.openai.com/v1/realtime/calls/${uuidCallId}` } })
    },
  })
  assert.equal(call.callId, uuidCallId)
  assert.match(callUrls[0].url, /\/codex\/realtime\/calls\?intent=quicksilver&architecture=avas$/u)
  assert.equal(callUrls[0].headers['x-session-id'], 'thread-1')
  assert.ok(callUrls[0].headers['voice-session-id'])
})
