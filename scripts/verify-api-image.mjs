#!/usr/bin/env node
// Optional paid acceptance probe. No credentials or network are touched without --live.
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

if (process.argv.slice(2).length !== 1 || process.argv[2] !== '--live') {
  console.log('No request made. Run with --live and OPENAI_API_KEY to perform one paid API GIF generation.')
  process.exit(0)
}
if (!process.env.OPENAI_API_KEY?.trim()) {
  console.error('OPENAI_API_KEY is required; no request was made.')
  process.exit(1)
}

// Walk GIF blocks rather than counting separator bytes inside compressed image data.
function countFrames(data) {
  if (data.length < 13 || !/^GIF8[79]a$/.test(data.subarray(0, 6).toString('ascii'))) throw new Error('Invalid GIF')
  let pos = 13, frames = 0
  if (data[10] & 0x80) pos += 3 * (2 ** ((data[10] & 7) + 1))
  const skipBlocks = () => {
    while (true) {
      if (pos >= data.length) throw new Error('Truncated GIF')
      const size = data[pos++]
      if (!size) return
      pos += size
      if (pos > data.length) throw new Error('Truncated GIF')
    }
  }
  while (pos < data.length) {
    const block = data[pos++]
    if (block === 0x3b) return frames
    if (block === 0x21) { if (pos >= data.length) throw new Error('Truncated GIF'); pos++; skipBlocks(); continue }
    if (block !== 0x2c || pos + 9 > data.length) throw new Error('Invalid GIF block')
    const packed = data[pos + 8]; pos += 9
    if (packed & 0x80) pos += 3 * (2 ** ((packed & 7) + 1))
    if (pos >= data.length) throw new Error('Truncated GIF')
    pos++ // LZW minimum code size
    skipBlocks(); frames++
  }
  throw new Error('Missing GIF trailer')
}

try {
  const [{ createCodexImageTool }, { OriginalImageStore, gifDimensions }] = await Promise.all([
    import('../src/codex-images.js'), import('../src/image-original-store.js'),
  ])
  const root = join(process.cwd(), '.artifacts', 'api-image-acceptance')
  await mkdir(root, { recursive: true })
  const directory = await mkdtemp(join(root, 'run-'))
  const originals = new OriginalImageStore(directory)
  let requests = 0
  const tool = createCodexImageTool({
    resolveSession: id => id === 'api-image-fixture' ? { id } : undefined,
    getImageProvider: () => 'openai-api-key',
    getApiKey: async () => process.env.OPENAI_API_KEY.trim(),
    originalImages: originals,
    attachments: {
      imageLimits: { maxImageBytes: 48 * 1024 * 1024, maxMessageImageBytes: 48 * 1024 * 1024, mediaTypes: ['image/gif'] },
      async saveImage({ data, mediaType, name }) {
        const dimensions = gifDimensions(data)
        return { attachmentId: `sha256:${createHash('sha256').update(data).digest('hex')}`, mediaType, bytes: data.length, ...dimensions, name }
      },
    },
    async apiFetch(url, init) {
      if (++requests !== 1 || url !== 'https://api.openai.com/v1/images/generations') throw new Error('Unexpected request')
      const response = await fetch(url, init)
      console.log(`Official Images API HTTP status: ${response.status}`)
      if (!response.ok) {
        const error = await response.clone().json().catch(() => ({}))
        // Emit only recognized machine codes, never an upstream error message.
        const known = new Set(['invalid_api_key', 'insufficient_quota', 'billing_hard_limit_reached', 'model_not_found', 'unsupported_parameter', 'unsupported_value', 'invalid_value', 'organization_verification_required', 'rate_limit_exceeded'])
        if (known.has(error?.error?.code)) console.error(`API code: ${error.error.code}`)
      }
      return response
    },
  })
  // Let the API fit the animation sheet: two 1024px square frames can require a 4096px edge, above its 3840px limit.
  const result = await tool.execute({ model: 'gpt-image-2.6-flare', prompt: 'A simple blue dot moving slightly on a plain white background.', quality: 'low', size: 'auto', gif: { frameCount: 2, frameDurationMs: 150 } }, {
    callId: 'api-image-acceptance', signal: AbortSignal.timeout(300000), agent: { id: 'api-image-fixture' },
  })
  const bytes = await readFile(result.localPath)
  const frames = countFrames(bytes)
  const output = join(directory, 'result.gif')
  await writeFile(output, bytes, { flag: 'wx' })
  console.log(`Requested model: ${result.requestedModel}`)
  console.log(`Upstream reported model: ${result.reportedModel ?? 'not reported'}`)
  console.log(`Actual GIF frames: ${frames}`)
  console.log(`GIF: ${output}`)
  if (requests !== 1 || frames !== 2) { console.error('Acceptance failed: expected one request and two GIF frames.'); process.exitCode = 1 }
} catch {
  // Neither upstream responses nor exceptions are printed: they can contain sensitive data.
  console.error('API GIF acceptance failed. No alternative provider was called; check the API configuration and service availability.')
  process.exitCode = 1
}
