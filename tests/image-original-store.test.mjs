import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { createToolResultMessage } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionStore, createTestSession, forkTestSession } from './helpers/dsh-session-compat.mjs'

import { decodeImagePresentation, decodeOriginalImageRef, inheritedOriginalImageRef, originalImageRefsEqual, ORIGINAL_IMAGE_CHUNK_BYTES } from '../src/image-original-contract.js'
import { OriginalImageStore, pngDimensions } from '../src/image-original-store.js'

const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))

async function withStore(run) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-codex-original-'))
  try { return await run(new OriginalImageStore(root)) } finally { await rm(root, { recursive: true, force: true }) }
}

test('read-only inventory counts unreadable metadata but never returns identifiers',async()=>withStore(async store=>{
  assert.equal((await store.inventory()).bytes,0)
  const ref=await store.save('private-session',PNG)
  assert.deepEqual(await store.inventory(),{count:1,bytes:PNG.length,incomplete:0,partial:false})
  await writeFile(join(store.directory(ref.assetId),'metadata.json'),'{}')
  assert.equal((await store.inventory()).incomplete,1)
  await assert.rejects(store.inventory(AbortSignal.abort()),{name:'AbortError'})
  assert.deepEqual([...await readFile(store.originalPath(ref.assetId))],[...PNG])
}))

test('original store preserves exact PNG bytes and isolates them by session', async () => withStore(async store => {
  const ref = await store.save('session-a', PNG)
  assert.deepEqual(pngDimensions(PNG), { width: 1, height: 1 })
  assert.equal(decodeOriginalImageRef(ref)?.assetId, ref.assetId)
  assert.equal(decodeImagePresentation({ kind: 'codex-subscription-image', schemaVersion: 1, original: ref })?.original.assetId, ref.assetId)
  const stored = await store.read('session-a', ref.assetId)
  assert.deepEqual(stored?.data, PNG)
  assert.equal(await store.read('session-b', ref.assetId), undefined)
  assert.equal(await store.read('session-a', '../original'), undefined)
  const document = await readFile(join(store.directory(ref.assetId), 'metadata.json'), 'utf8')
  assert.doesNotMatch(document, /oauth|account|prompt|token/iu)
}))

test('fork access requires an exact original reference in the inherited event prefix', async () => withStore(async store => {
  const ref = await store.save('session-parent', PNG)
  const presentation = { kind: 'codex-subscription-image', schemaVersion: 1, original: ref }
  const events = Array.from({ length: 600 }, (_, seq) => ({ seq, type: 'user/message' }))
  events[299] = { seq: 299, type: 'tool/result', data: { meta: presentation } }
  const child = {
    header: { parentSession: 'session-parent' }, inheritedEventCount: 300,
    snapshotEvents(from, to) {
      assert.ok(to > from && to - from <= 256 && to <= this.inheritedEventCount)
      return events.slice(from, to)
    },
  }
  const inherited = inheritedOriginalImageRef(child, ref.assetId)
  assert.equal(originalImageRefsEqual(inherited, ref), true)
  assert.deepEqual((await store.read('session-child', ref.assetId, inherited))?.data, PNG)
  assert.equal((await store.chunk('session-child', ref.assetId, 0, inherited))?.done, true)
  assert.equal(await store.chunk('session-child', ref.assetId, 0, { ...ref, sha256: '0'.repeat(64) }), undefined)
  assert.equal(await store.read('session-child', ref.assetId, { ...ref, sha256: '0'.repeat(64) }), undefined)
  assert.equal(inheritedOriginalImageRef({ ...child, inheritedEventCount: 299 }, ref.assetId), undefined)
  assert.equal(inheritedOriginalImageRef({ ...child, header: {} }, ref.assetId), undefined)
  const seeded = { ...child, header: { isSeeded: true } }
  assert.equal(originalImageRefsEqual(inheritedOriginalImageRef(seeded, ref.assetId), ref), true)
  assert.equal(inheritedOriginalImageRef({ ...seeded, inheritedEventCount: 299 }, ref.assetId), undefined)
  assert.equal(inheritedOriginalImageRef({ ...seeded, header: { isSeeded: false } }, ref.assetId), undefined)
}))

test('real DSH forks inherit only original references present before their fork boundary', async () => withStore(async store => {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  try {
    const parent = typeof ctx.sessions.create === 'function'
      ? ctx.sessions.create(SessionId('image-parent'))
      : createTestSession('image-parent')
    const early = typeof ctx.sessions.fork === 'function'
      ? ctx.sessions.fork(parent, undefined, SessionId('image-early'))
      : (() => {
        parent.append('turn/start', { turn: 0 })
        return forkTestSession(parent, 'image-early')
      })()
    const ref = await store.save(parent.id, PNG)
    parent.append('tool/result', {
      turn: 0,
      step: 0,
      message: createToolResultMessage({
        callId: 'image-call',
        isError: false,
        content: [{ type: 'text', text: 'Generated image' }],
      }),
      meta: { kind: 'codex-subscription-image', schemaVersion: 1, original: ref },
    }, { surfaceOp: 'append' })
    const child = forkTestSession(parent, 'image-child', { sessions: ctx.sessions })
    const grandchild = forkTestSession(child, 'image-grandchild', { sessions: ctx.sessions })

    assert.equal(inheritedOriginalImageRef(early, ref.assetId), undefined)
    for (const fork of [child, grandchild]) {
      const inherited = inheritedOriginalImageRef(fork, ref.assetId)
      assert.equal(originalImageRefsEqual(inherited, ref), true)
      assert.deepEqual((await store.read(fork.id, ref.assetId, inherited))?.data, PNG)
    }
  } finally {
    await ctx.fiber.dispose()
  }
}))

test('original chunks are ordered, bounded, and repeat the authoritative reference', async () => withStore(async store => {
  const data = new Uint8Array(ORIGINAL_IMAGE_CHUNK_BYTES + PNG.byteLength)
  data.set(PNG)
  // Keep one valid PNG while padding after IEND; exact bytes still round-trip.
  const ref = await store.save('session-chunks', data)
  store.read = () => { throw new Error('Chunk downloads must not reread the full image') }
  const first = await store.chunk('session-chunks', ref.assetId, 0)
  const second = await store.chunk('session-chunks', ref.assetId, ORIGINAL_IMAGE_CHUNK_BYTES)
  assert.equal(Buffer.from(first.encoded, 'base64').byteLength, ORIGINAL_IMAGE_CHUNK_BYTES)
  assert.equal(first.done, false)
  assert.equal(second.done, true)
  assert.deepEqual(second.ref, ref)
  assert.equal(await store.chunk('session-chunks', ref.assetId, 1), undefined)
  assert.equal(await store.chunk('other-session', ref.assetId, 0), undefined)
}))

test('corrupt or over-permissive original assets fail closed', async () => withStore(async store => {
  const ref = await store.save('session-corrupt', PNG)
  const original = join(store.directory(ref.assetId), 'original')
  await writeFile(original, Buffer.from('corrupt'))
  assert.equal(await store.read('session-corrupt', ref.assetId), undefined)

  if (process.platform !== 'win32') {
    const next = await store.save('session-mode', PNG)
    await chmod(join(store.directory(next.assetId), 'original'), 0o644)
    assert.equal(await store.read('session-mode', next.assetId), undefined)
  }
}))
