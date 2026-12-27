import { createHash } from 'node:crypto'
import { dirname, isAbsolute, resolve } from 'node:path'
import { SOUND_CHUNK, SOUND_KIND, soundReceipt } from './sound-output.js'
import { validWave } from './codex-sound.js'

function legacyCall(session, result) {
  const { turn, step, message } = result.data
  const id = message.toolCallId ?? message.source?.callId
  if (!id) return false
  return session.snapshotEvents(Math.max(0, result.seq - 512), result.seq).some(e =>
    e.type === 'assistant/message' && e.data.turn === turn && e.data.step === step &&
    e.data.message?.content?.some(part => part.type === 'tool-call' && part.id === id && part.name === 'codex_sound'))
}

// Never accept a path from the client. Resolve a durable tool result and only
// serve its original WAV. Keep at most one verified clip between chunk reads.
export function createSoundPlayback({ liveSession, get }) {
  let cache, timer
  const clear = () => { clearTimeout(timer); cache = undefined }
  return {
    clear,
    async read({ sessionId, seq, offset }, signal) {
      if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 512 ||
        !Number.isSafeInteger(seq) || seq < 0 || !Number.isSafeInteger(offset) || offset < 0 || offset % SOUND_CHUNK) return
      const session = liveSession(sessionId)
      const event = session?.snapshotEvents?.(seq, seq + 1)?.[0]
      const clip = soundReceipt(event)
      if (!clip || clip.seq !== seq || offset >= clip.bytes || !isAbsolute(clip.path)) return
      const meta = event.data.meta
      const signed = meta?.kind === SOUND_KIND && /^[a-f0-9]{64}$/.test(meta.sha256)
      if (!signed && (meta != null || !legacyCall(session, event) || !session.header?.cwd
        || resolve(session.header.cwd) !== dirname(clip.path))) return
      signal?.throwIfAborted()
      let bytes = offset && cache?.session === session && cache.seq === seq && cache.path === clip.path ? cache.bytes : undefined
      if (!bytes) {
        const fs = get('fs')
        const target = await fs.resolve(clip.path, { signal })
        if (resolve(target.displayPath) !== resolve(clip.path)) return
        if (fs.processPath && resolve(fs.processPath(target)) !== resolve(clip.path)) return
        bytes = Buffer.from(await fs.readBytes(target, signal, clip.bytes))
        if (bytes.length !== clip.bytes || !validWave(bytes) ||
          (signed && createHash('sha256').update(bytes).digest('hex') !== meta.sha256)) return
      }
      signal?.throwIfAborted()
      if (liveSession(sessionId) !== session) return
      const chunk = bytes.subarray(offset, offset + SOUND_CHUNK)
      clear()
      if (offset + chunk.length < bytes.length) {
        cache = { session, seq, path: clip.path, bytes }
        timer = setTimeout(clear, 30_000)
        timer.unref?.()
      }
      return { offset, total: bytes.length, encoded: chunk.toString('base64') }
    },
  }
}
