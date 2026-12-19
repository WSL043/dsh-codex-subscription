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
    const headerAscii = String.fromCharCode(...bytes.subarray(0,64)).toLowerCase()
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
