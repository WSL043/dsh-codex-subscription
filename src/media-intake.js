import { detectAudioMediaType, isSupportedAudioFilename, MAX_REQUEST_AUDIO_BYTES, MAX_REQUEST_AUDIO_COUNT } from './audio-header.js'

// Match the backend's newest-first admission. Never read full audio content
// into the browser to classify it.
const cache = new WeakMap()
export async function draftAudioStatus(items, supported, signal) {
  let count=0, bytes=0
  const result = new Map()
  for (const {file,id} of items.slice().reverse()) {
    signal?.throwIfAborted()
    if (!isSupportedAudioFilename(file?.name)) continue
    if (!supported) { result.set(id,'unsupportedMedia'); continue }
    if (count >= MAX_REQUEST_AUDIO_COUNT) { result.set(id,'audioTooMany'); continue }
    if (file.size + bytes > MAX_REQUEST_AUDIO_BYTES) { result.set(id,'audioTooLarge'); continue }
    if (!cache.has(file)) {
      try {
        const data = await file.slice(0,64).arrayBuffer()
        cache.set(file,!!detectAudioMediaType(new Uint8Array(data)))
      } catch { result.set(id,'badAudio'); continue }
    }
    if (!cache.get(file)) { result.set(id,'badAudio'); continue }
    result.set(id,'audioReady')
    count++; bytes+=file.size
  }
  return result
}
