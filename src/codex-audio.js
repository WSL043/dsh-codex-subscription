export const MAX_AUDIO_ATTACHMENT_BYTES = 50 * 1024 * 1024
export const MAX_REQUEST_AUDIO_BYTES = 50 * 1024 * 1024
export const MAX_REQUEST_AUDIO_COUNT = 8

const SUPPORTED_AUDIO_FILENAME = /\.(?:wav|mp3|m4a|ogg|opus|webm)$/iu

export function isSupportedAudioFilename(name) {
  return typeof name === 'string' && SUPPORTED_AUDIO_FILENAME.test(name.trim())
}

const M4A_BRANDS = new Set(['M4A ', 'M4B '])

/**
 * Inspect raw bytes and return the Codex-supported audio MIME type, or undefined
 * if the bytes do not match a valid WAV, MP3, M4A, Ogg/Opus, or WebM audio header.
 */
export function detectAudioMediaType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 4) return undefined
  if (
    bytes.byteLength >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45
  ) {
    return 'audio/wav'
  }
  if (
    bytes.byteLength >= 12
    && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11])
    if (M4A_BRANDS.has(brand)) return 'audio/mp4'
    return undefined
  }
  if (
    bytes.byteLength >= 4
    && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53
  ) {
    return 'audio/ogg'
  }
  if (
    bytes.byteLength >= 16
    && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3
  ) {
    const headerAscii = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 64))).toString('latin1').toLowerCase()
    if (headerAscii.includes('webm')) return 'audio/webm'
    return undefined
  }
  if (
    bytes.byteLength >= 10
    && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33
    && bytes[3] !== 0xff && bytes[4] !== 0xff
    && bytes[6] < 0x80 && bytes[7] < 0x80 && bytes[8] < 0x80 && bytes[9] < 0x80
  ) {
    return 'audio/mpeg'
  }
  if (
    bytes[0] === 0xff
    && (bytes[1] & 0xe0) === 0xe0
    && ((bytes[1] >> 3) & 0x03) !== 1
    && ((bytes[1] >> 1) & 0x03) === 1
    && ((bytes[2] >> 4) & 0x0f) !== 0x0f
    && ((bytes[2] >> 2) & 0x03) !== 0x03
  ) {
    return 'audio/mpeg'
  }
  return undefined
}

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
  let usedBytes = 0
  let usedCount = 0

  for (let index = matches.length - 1; index >= 0; index -= 1) {
    if (usedCount >= maxRequestCount) break
    const match = matches[index]
    const { ref } = match.candidate
    if (ref.bytes > maxAttachmentBytes || usedBytes + ref.bytes > maxRequestBytes) continue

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
    if (decoded === null) continue
    if (usedBytes + decoded.byteLength > maxRequestBytes) continue

    usedBytes += decoded.byteLength
    usedCount += 1
    const list = injections.get(match.itemIndex) ?? []
    list.push({ partIndex: match.partIndex, block: decoded.block })
    injections.set(match.itemIndex, list)
  }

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
