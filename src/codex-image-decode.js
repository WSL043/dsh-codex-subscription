import { resolveImageModel, validateImageQuality } from './image-models.js'
import { gifDimensions } from './image-original-store.js'

export const RESPONSE_ENVELOPE_BYTES = 1024 * 1024

const IMAGE_BACKGROUNDS = new Set(['auto', 'transparent', 'opaque'])
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const SUPPORT_ID = /^[A-Za-z0-9._-]{1,80}$/u
const REFUSAL_REASON = /^[\p{L}\p{N} .,:;'()_-]{1,160}$/u

export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export const nonEmpty = value => typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined

const NETWORK_REASONS = {
  UND_ERR_HEADERS_TIMEOUT: 'the image service sent no response within 5 minutes',
  UND_ERR_BODY_TIMEOUT: 'the image response stalled',
  UND_ERR_CONNECT_TIMEOUT: 'the connection to the image service timed out',
  UND_ERR_SOCKET: 'the connection closed unexpectedly',
  ECONNRESET: 'the connection was reset',
  ETIMEDOUT: 'the connection timed out',
  ENOTFOUND: 'DNS lookup failed',
  ECONNREFUSED: 'the connection was refused',
  EAI_AGAIN: 'DNS lookup failed',
}

// A network-level failure carries no HTTP status, so say what the transport reported.
// Only a bounded error code is shown; no URL, header, or body can leak through it.
export function requestFailureReason(error) {
  const source = error?.cause ?? error
  const code = [source?.code, error?.code].find(value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{2,39}$/u.test(value))
  if (code !== undefined) return `: ${NETWORK_REASONS[code] ?? 'network error'} (${code})`
  if (error?.name === 'TimeoutError') return ': the image request timed out'
  return ''
}

export function normalizeImageOptions(args) {
  const quality = nonEmpty(args?.quality) ?? 'auto'
  const background = nonEmpty(args?.background) ?? 'auto'
  const size = nonEmpty(args?.size) ?? 'auto'
  validateImageQuality(resolveImageModel(args?.model), quality)
  if (!IMAGE_BACKGROUNDS.has(background)) throw new Error('background must be auto, transparent, or opaque')
  if (size !== 'auto') {
    const match = /^(\d+)x(\d+)$/u.exec(size)
    const width = Number(match?.[1])
    const height = Number(match?.[2])
    const short = Math.min(width, height)
    const long = Math.max(width, height)
    const pixels = width * height
    if (match === null || width % 16 !== 0 || height % 16 !== 0 || long > 3840 || long > short * 3
      || pixels < 655_360 || pixels > 8_294_400) {
      throw new Error('size must be auto or a valid GPT Image 2 widthxheight resolution')
    }
  }
  return { quality, background, size }
}

export function encodedLimit(decodedBytes) {
  return Math.ceil(decodedBytes / 3) * 4
}

function validBase64Body(value, end) {
  for (let index = 0; index < end; index += 1) {
    const code = value.charCodeAt(index)
    if (!((code >= 65 && code <= 90)
      || (code >= 97 && code <= 122)
      || (code >= 48 && code <= 57)
      || code === 43
      || code === 47)) return false
  }
  return true
}

export async function readJsonWithin(response, maximumBytes) {
  const contentLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > maximumBytes) {
    throw new Error('Codex image response exceeds the image size limit')
  }
  if (response.body === null) throw new Error('Codex returned an unreadable image response')
  const reader = response.body.getReader()
  const chunks = []
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > maximumBytes) {
      await reader.cancel()
      throw new Error('Codex image response exceeds the image size limit')
    }
    chunks.push(value)
  }
  const body = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)), bytes).toString('utf8')
  try {
    return JSON.parse(body)
  } catch {
    throw new Error('Codex returned an unreadable image response')
  }
}

export async function readTextWithin(response, maximumBytes) {
  if (response.body === null || response.body === undefined) return ''
  const reader = response.body.getReader()
  const chunks = []
  let bytes = 0
  while (bytes < maximumBytes) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    chunks.push(value)
  }
  await reader.cancel().catch(() => {})
  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8').slice(0, maximumBytes)
}

/** Strictly decode one PNG returned by the subscription backend. */
function decodeImageBytes(value, maximumBytes, format) {
  const encoded = nonEmpty(value)
  const padding = encoded?.endsWith('==') ? 2 : encoded?.endsWith('=') ? 1 : 0
  if (encoded === undefined || encoded.length % 4 !== 0
    || !validBase64Body(encoded, encoded.length - padding)) {
    throw new Error(`Codex returned an invalid base64 ${format}`)
  }
  const decodedBytes = (encoded.length / 4) * 3 - padding
  if (decodedBytes > maximumBytes) throw new Error('Codex image exceeds the image size limit')
  const data = Buffer.from(encoded, 'base64')
  if (data.length !== decodedBytes) throw new Error(`Codex returned an invalid ${format}`)
  return data
}

export function decodeCodexPng(value, maximumBytes) {
  const data = decodeImageBytes(value, maximumBytes, 'PNG')
  if (!data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) throw new Error('Codex returned an invalid PNG')
  return new Uint8Array(data)
}

export function decodeAnimatedGif(value, maximumBytes) {
  const data = decodeImageBytes(value, maximumBytes, 'GIF')
  const { width, height } = gifDimensions(data)
  if (width * height > 8_294_400) throw new Error('Codex GIF exceeds the image pixel limit')
  // Walk GIF blocks without decoding pixel data. DSH validates the image
  // during attachment creation, before any result is shown.
  let offset = 13 + (data[10] & 0x80 ? 3 * (2 << (data[10] & 7)) : 0)
  let frames = 0
  while (offset < data.length) {
    const kind = data[offset++]
    if (kind === 0x3b && offset === data.length && frames > 1) return data
    if (kind === 0x21) offset++
    else if (kind === 0x2c && offset + 9 < data.length) {
      const frameWidth = data.readUInt16LE(offset + 4)
      const frameHeight = data.readUInt16LE(offset + 6)
      if (frameWidth === 0 || frameHeight === 0 || frameWidth > width || frameHeight > height) break
      const flags = data[offset + 8]
      offset += 10 + (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0)
      if (offset >= data.length) break
      frames += 1
    } else break
    while (offset < data.length && data[offset] !== 0) offset += 1 + data[offset]
    offset++
  }
  throw new Error('Codex did not return a valid animated GIF')
}

/** The request id Codex returns for an image call, kept on failures so a report can be traced. */
export function supportId(response) {
  const id = response.headers?.get?.('x-codex-imagegen-request-id')
  return typeof id === 'string' && SUPPORT_ID.test(id) ? ` (request ${id})` : ''
}

function rateLimitResetMillis(rateLimits) {
  const entries = Array.isArray(rateLimits) ? rateLimits : record(rateLimits) ? [rateLimits] : []
  let maxSeconds = 0
  for (const entry of entries) {
    if (!record(entry)) continue
    for (const win of [entry.primary, entry.secondary, entry.rate_limit?.primary_window, entry.rate_limit?.secondary_window]) {
      if (!record(win)) continue
      const used = Number(win.used_percent)
      const reset = Number(win.resets_at ?? win.reset_at)
      if ((Number.isNaN(used) || used >= 100) && Number.isSafeInteger(reset) && reset > maxSeconds) maxSeconds = reset
    }
  }
  return maxSeconds > 0 ? maxSeconds * 1000 : undefined
}

/** What a 429 from the image endpoint says: when the limit resets, when the response tells us. */
export async function limitMessage(response, now = Date.now()) {
  const fallback = 'Codex image generation quota is unavailable'
  let error
  try { error = JSON.parse(await readTextWithin(response, 16 * 1024))?.error } catch { return fallback }
  if (!record(error)) return fallback
  const at = Number.isSafeInteger(error.resets_at) && error.resets_at > 0 ? error.resets_at * 1000
    : Number.isSafeInteger(error.resets_in_seconds) && error.resets_in_seconds > 0 ? now + error.resets_in_seconds * 1000
    : rateLimitResetMillis(error.rate_limits)
  if (at === undefined) return fallback
  const minutes = Math.max(1, Math.ceil((at - now) / 60_000))
  return `Codex image generation limit reached; it resets in about ${minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`}`
}

/** What a backend 403 from the image endpoint says, with the server's short reason when it is plain text. */
export async function refusalMessage(response, editing) {
  let reason
  try {
    const value = JSON.parse(await readTextWithin(response, 16 * 1024))
    const error = record(value?.error) ? value.error : undefined
    const text = [error?.message, value?.detail, error?.code].find(item => typeof item === 'string' && REFUSAL_REASON.test(item.trim()))
    reason = text?.trim()
  } catch { /* no readable reason */ }
  return `ChatGPT refused Codex image ${editing ? 'editing' : 'generation'} for this account (HTTP 403${reason === undefined ? '' : `: ${reason}`}). `
    + 'The sign-in itself is fine, so signing in again will not help: this account\'s plan or workspace may not include Codex image generation'
}

export function responseMetadata(value) {
  const data = Array.isArray(value?.data) ? value.data[0] : undefined
  const encoded = record(data) ? data.b64_json : undefined
  if (typeof encoded !== 'string') throw new Error('Codex returned no image data')
  return {
    encoded,
    background: nonEmpty(value.background),
    quality: nonEmpty(value.quality),
    size: nonEmpty(value.size),
    reportedModel: nonEmpty(value.model),
  }
}
