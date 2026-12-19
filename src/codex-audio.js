import { countActivity } from './activity-summary.js'
import { isSupportedAudioFilename, detectAudioMediaType, MAX_AUDIO_ATTACHMENT_BYTES, MAX_REQUEST_AUDIO_BYTES, MAX_REQUEST_AUDIO_COUNT } from './audio-header.js'
export * from './audio-header.js'

function handlePrefix(ref) {
  const id = String(ref.attachmentId)
  const digest = id.startsWith('sha256:') ? id.slice(7, 15) : id.slice(0, 8)
  return `[File ${JSON.stringify(ref.name)} (${ref.bytes} bytes, sha256:${digest})`
}

function matchesHandle(text, candidate) {
  if (typeof text !== 'string' || text.length === 0) return false
  if (candidate.exactText !== undefined && text === candidate.exactText) return true
  if (!text.endsWith(']')) return false
  return text.startsWith(`${candidate.prefix}: verbatim read-only copy saved at `)
    || text.startsWith(`${candidate.prefix} was uploaded, but the current execution environment cannot access a readable path.`)
}

function collectAudioCandidates(sessionMessages, resolveFileText, maxAttachmentBytes) {
  const candidates = []
  const seen = new Set()
  for (const message of sessionMessages) {
    if (message?.role !== 'user' || !Array.isArray(message.content)) continue
    for (const block of message.content) {
      if (block?.type !== 'file') continue
      const ref = block.attachment
      if (!ref || typeof ref !== 'object') continue
      if (typeof ref.attachmentId !== 'string' || ref.attachmentId.length === 0) continue
      if (!isSupportedAudioFilename(ref.name)) continue
      if (!Number.isSafeInteger(ref.bytes) || ref.bytes <= 0 || ref.bytes > maxAttachmentBytes) continue
      const prefix = handlePrefix(ref)
      if (seen.has(prefix)) continue
      seen.add(prefix)
      let exactText
      if (typeof resolveFileText === 'function') {
        try {
          const text = resolveFileText(ref)
          if (typeof text === 'string' && text.length > 0) exactText = text
        } catch {}
      }
      candidates.push({ ref, prefix, exactText })
    }
  }
  return candidates
}

async function readBoundedAttachment(attachments, ref, maxBytes, signal) {
  signal?.throwIfAborted()
  let stream
  try {
    stream = attachments.readFileStream(ref, signal)
  } catch (error) {
    if (signal?.aborted) throw error
    return undefined
  }
  if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') return undefined
  const chunks = []
  let total = 0
  try {
    for await (const chunk of stream) {
      signal?.throwIfAborted()
      const view = chunk instanceof Uint8Array
        ? chunk
        : ArrayBuffer.isView(chunk)
          ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
          : undefined
      if (view === undefined || view.byteLength === 0) continue
      total += view.byteLength
      if (total > maxBytes) return undefined
      chunks.push(view)
    }
  } catch (error) {
    if (signal?.aborted) throw error
    return undefined
  }
  return total === 0 ? undefined : Buffer.concat(chunks, total)
}

/**
 * Attach native Codex `input_audio` blocks for durable WAV/MP3 DSH file
 * attachments when the active model advertises audio input support.
 *
 * Only durable user-message file references from the live session are read,
 * never arbitrary paths from prompt text. Budget is allocated newest-first so
 * the latest turn's audio takes priority over older history turns.
 */
export async function withNativeAudioAttachments(payload, {
  metadata,
  sessionMessages,
  attachments,
  resolveFileText,
  signal,
  reportAudio,
  maxAttachmentBytes = MAX_AUDIO_ATTACHMENT_BYTES,
  maxRequestBytes = MAX_REQUEST_AUDIO_BYTES,
  maxRequestCount = MAX_REQUEST_AUDIO_COUNT,
} = {}) {
  if (metadata?.supportsAudio !== true) return payload
  if (!Array.isArray(payload?.input) || payload.input.length === 0) return payload
  if (typeof attachments?.readFileStream !== 'function') return payload
  if (!Array.isArray(sessionMessages) || sessionMessages.length === 0) return payload

  const candidates = collectAudioCandidates(sessionMessages, resolveFileText, maxAttachmentBytes)
  if (candidates.length === 0) return payload

  const matches = []
  for (let itemIndex = 0; itemIndex < payload.input.length; itemIndex += 1) {
    const item = payload.input[itemIndex]
    if (item?.role !== 'user') continue
    if (typeof item.content === 'string') {
      const candidate = candidates.find(entry => matchesHandle(item.content, entry))
      if (candidate !== undefined) matches.push({ itemIndex, partIndex: -1, candidate })
      continue
    }
    if (!Array.isArray(item.content)) continue
    for (let partIndex = 0; partIndex < item.content.length; partIndex += 1) {
      const part = item.content[partIndex]
      if (part?.type !== 'input_text' || typeof part.text !== 'string') continue
      if (item.content[partIndex + 1]?.type === 'input_audio') continue
      const candidate = candidates.find(entry => matchesHandle(part.text, entry))
      if (candidate !== undefined) matches.push({ itemIndex, partIndex, candidate })
    }
  }
  if (matches.length === 0) return payload

  const decodedCache = new Map()
  const injections = new Map()
  const current = payload.input.findLastIndex(item => item?.role === 'user')
  const stats = { current: [0,0,0,0], history: [0,0,0,0] }
  const tally = (match,i) => { stats[match.itemIndex === current ? 'current' : 'history'][i]++ }
  let usedBytes = 0
  let usedCount = 0

  for (let index = matches.length - 1; index >= 0; index -= 1) {
    if (usedCount >= maxRequestCount) { countActivity('audioCount',index+1); for (let i=0;i<=index;i++) tally(matches[i],1); break }
    const match = matches[index]
    const { ref } = match.candidate
    if (ref.bytes > maxAttachmentBytes || usedBytes + ref.bytes > maxRequestBytes) { tally(match,2); countActivity('audioSize'); continue }

    let decoded
    if (decodedCache.has(ref.attachmentId)) {
      decoded = decodedCache.get(ref.attachmentId)
    } else {
      const bytes = await readBoundedAttachment(attachments, ref, maxAttachmentBytes, signal)
      const mediaType = bytes === undefined ? undefined : detectAudioMediaType(bytes)
      decoded = mediaType === undefined
        ? null
        : { byteLength: bytes.byteLength, block: { type: 'input_audio', audio_url: `data:${mediaType};base64,${bytes.toString('base64')}` } }
      decodedCache.set(ref.attachmentId, decoded)
    }
    if (decoded === null) { tally(match,3); countActivity('audioFormat'); continue }
    if (usedBytes + decoded.byteLength > maxRequestBytes) { tally(match,2); countActivity('audioSize'); continue }

    usedBytes += decoded.byteLength
    usedCount += 1
    tally(match,0)
    countActivity('audioAttached')
    const list = injections.get(match.itemIndex) ?? []
    list.push({ partIndex: match.partIndex, block: decoded.block })
    injections.set(match.itemIndex, list)
  }

  reportAudio?.(stats)
  if (injections.size === 0) return payload

  const input = payload.input.map((item, itemIndex) => {
    const entries = injections.get(itemIndex)
    if (entries === undefined) return item
    if (typeof item.content === 'string') {
      return {
        ...item,
        content: [{ type: 'input_text', text: item.content }, entries[0].block],
      }
    }
    const byPart = new Map(entries.map(entry => [entry.partIndex, entry.block]))
    const content = []
    for (let partIndex = 0; partIndex < item.content.length; partIndex += 1) {
      content.push(item.content[partIndex])
      const injected = byPart.get(partIndex)
      if (injected !== undefined) content.push(injected)
    }
    return { ...item, content }
  })
  return { ...payload, input }
}
