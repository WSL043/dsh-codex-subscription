const IMAGE_API = 'https://api.openai.com/v1/images/'
const formats = new Map([['image/png', 'png'], ['image/webp', 'webp'], ['image/jpeg', 'jpg']])

/** Standard Images API, never the Codex proxy. Reject redirects; let the caller decode bounded b64_json, never fetch response URLs. */
export async function requestApiImage({ key, prompt, model, imageOptions, references, signal, fetchImage = fetch }) {
  const headers = { authorization: `Bearer ${key}`, accept: 'application/json' }
  const fields = { prompt, model, quality: imageOptions.quality, background: imageOptions.background, size: imageOptions.size, output_format: 'png', ...imageOptions.animation }
  let body
  if (references) {
    body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.set(name, value)
    for (const [index, { data, ref }] of references.entries()) {
      const format = formats.get(ref.mediaType)
      if (!format) throw new Error('OpenAI Images API edits require PNG, JPEG or WebP references')
      body.append('image[]', new Blob([data], { type: ref.mediaType }), `reference-${index + 1}.${format}`)
    }
  } else {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(fields)
  }
  let response
  try {
    response = await fetchImage(IMAGE_API + (references ? 'edits' : 'generations'), { method: 'POST', headers, body, redirect: 'error', signal })
  } catch {
    signal.throwIfAborted()
    throw new Error('OpenAI Images API request failed; no other image provider was called')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    // Provider error bodies may echo prompts, key fragments, URLs or reference data.
    throw new Error(`OpenAI Images API ${references ? 'edit' : 'generation'} failed (HTTP ${response.status}); no fallback was attempted`)
  }
  return response
}
