import { SOUND_KIND } from './sound-output.js'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { defineTool } from '@deepseek-ai/dsh-tools'

const GENERATE = 'sound.generate_audio'
const RESULT = 'sound.get_audio_result'
const unknown = 'Sound result unconfirmed. Check Sound history before trying again. Do not resubmit automatically.'
const failed = 'Sound could not save the WAV. Recover the original from Sound history. Do not generate a replacement.'
const shard = host => /^sdmnt[a-z0-9]+\.oaiusercontent\.com$/u.test(host)

// Keep receipt IDs, signed URLs, continuation state and upstream messages out of the conversation.
async function render(client, args, signal, check, wait) {
  const tools = await client.listTools({ signal })
  if (!tools.some(t => t.name === GENERATE)) throw new Error('Sound is not available for this inference account. Check Sound access in Codex.')
  await check()
  let name = GENERATE, input = { caption: { description: args.description }, seconds: args.seconds }
  let checkedUnknown = false
  for (;;) {
    signal.throwIfAborted()
    let result
    try { result = await client.callTool(name, input, signal, false) }
    catch (error) {
      signal.throwIfAborted()
      if (/HTTP 429/u.test(error.message)) throw new Error('Sound usage limit reached. Try later.')
      throw new Error(unknown)
    }
    const parts = Array.isArray(result?.content) ? result.content : []
    const text = parts.filter(p => p?.type === 'text').map(p => p.text).join('\n')
    const data = result?.structuredContent
    const state = data?.status ?? text.match(/\bstatus:\s*(\w+)/i)?.[1]?.toLowerCase()
    if (result?.isError || ['failed', 'blocked', 'rejected', 'cancelled'].includes(state)) {
      if (/quota|usage.limit|rate.limit|insufficient.credits/i.test(text + ' ' + data?.code)) throw new Error('Sound usage limit reached. Try later.')
      throw new Error('Sound declined or failed this request. Check account access. Do not retry automatically.')
    }
    const wav = parts.find(p => p?.type === 'resource_link' && p.mimeType === 'audio/wav')
    if (wav) return wav
    const task = data?.task_id ?? text.match(/Task ID:\s*([\w.-]+)/i)?.[1] ?? input.task_id
    if (!['pending', 'unknown'].includes(state) || !tools.some(t => t.name === RESULT)
      || typeof task !== 'string' || !/^[\w.-]{1,256}$/u.test(task) || (input.task_id && input.task_id !== task)
      || (state === 'unknown' && checkedUnknown)) throw new Error(unknown)
    if (state === 'unknown') checkedUnknown = true
    const seconds = Number(data?.retry_after_seconds ?? text.match(/(?:wait|after)\s+(\d+)\s*s/i)?.[1] ?? 10)
    if (!Number.isFinite(seconds) || seconds > 960) throw new Error(unknown)
    await wait(Math.max(5, seconds) * 1000, undefined, { signal })
    await check()
    name = RESULT
    input = { task_id: task }
  }
}

// Validate chunk boundaries before publishing a response as a playable WAV.
export function validWave(bytes) {
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WAVE'
    || bytes.readUInt32LE(4) !== bytes.length - 8) return false
  let frameSize, frames = 0, pos = 12
  while (pos + 8 <= bytes.length) {
    const kind = bytes.toString('latin1', pos, pos + 4)
    const length = bytes.readUInt32LE(pos + 4)
    pos += 8
    if (pos + length > bytes.length) return false
    if (kind === 'fmt ') {
      if (length < 16 || !bytes.readUInt16LE(pos + 2) || !bytes.readUInt32LE(pos + 4)) return false
      frameSize = bytes.readUInt16LE(pos + 12)
    }
    if (kind === 'data') {
      if (!frameSize || length % frameSize) return false
      frames += length / frameSize
    }
    pos += length + (length % 2)
  }
  return pos === bytes.length && frames > 0
}

async function download(link, fetch, signal) {
  const url = new URL(link._meta['openai/downloadUrl'])
  const size = link.size
  if (!link.uri?.startsWith('sediment://') || !Number.isSafeInteger(size) || size < 44 || size > 116_000_000 ||
    url.protocol !== 'https:' || url.username || url.password || url.port || !shard(url.hostname)) throw new Error(failed)
  const response = await fetch(url.href, { redirect: 'error', credentials: 'omit', signal }, shard)
  const reader = response.body.getReader()
  try {
    if (response.status !== 200) throw new Error(failed)
    const bytes = Buffer.alloc(size)
    let offset = 0
    for (;;) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.byteLength > size) throw new Error(failed)
      bytes.set(value, offset)
      offset += value.byteLength
    }
    if (offset !== size || !validWave(bytes)) throw new Error(failed)
    return bytes
  } finally { await reader.cancel().catch(() => {}) }
}

export function createSoundTool({ open, get, fetch, wait = sleep }) {
  return defineTool({
    name: 'codex_sound',
    description: 'Generate original instrumental background music, ambience or sound effects with OpenAI Sound for the current inference account. Saves a new WAV in the current DSH workspace. DSH shows a player and download in chat. Refer to the player, do not make a file:// or Markdown audio link. Costs subscription usage. Only on explicit request. No speech, singing, artist imitation, covers or existing music. Do not automatically retry.',
    parameters: {
      description: { type: 'string', required: true, description: 'Describe the sound, mood, timing and ending.' },
      seconds: { type: 'number', required: true, description: 'Duration in seconds, 0.1 to 180 in tenths.' },
    },
    timeoutMs: 17 * 60_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const { agent, signal: cancelled } = exec
      const session = agent?.session
      if (!session?.id || exec.host) throw new Error('Sound needs a local DSH session workspace.')
      if (typeof args.description !== 'string' || !args.description.trim() || args.description.length > 4000 ||
        !Number.isInteger(args.seconds * 10) || typeof args.seconds !== 'number' || args.seconds < 0.1 || args.seconds > 180 ||
        Object.keys(args).some(key => !['description', 'seconds'].includes(key))) throw new Error('Specify a description and 0.1–180 seconds in tenths.')
      const signal = AbortSignal.any([cancelled, AbortSignal.timeout(16 * 60_000)])
      signal.throwIfAborted()
      const route = await open(signal, session)
      if (!['ask', 'write'].includes(route.mode)) throw new Error('Sound needs Ask or Write access in Web & tools → ChatGPT connectors.')
      const fs = get('fs'), directory = get('workingDirectory')
      const cwd = await directory?.ensure?.(agent, signal)
      if (directory?.host?.(session) || !cwd || !fs?.writeBytes || !fs.resolve) throw new Error('This DSH host cannot save WAV files in the session workspace.')
      const policy = () => {
        if (fs.sandboxMode === undefined) return
        const value = get('sandboxPolicy')?.resolve({ session })
        if (!value || value.mode === 'read-only') throw new Error('Sound needs a writable session workspace.')
        return value
      }
      policy()
      const target = await fs.resolve('sound-' + randomUUID() + '.wav', { cwd, signal })
      const check = async () => {
        signal.throwIfAborted()
        if (route !== await open(signal, session) || directory.host?.(session) || cwd !== await directory.ensure(agent, signal)) throw new Error('Sound account, permissions or workspace changed. Check Sound history.')
        policy()
      }
      if (route.mode === 'ask') {
        const account = await route.describeAccount(signal)
        const outcome = await get('approval')?.request?.({ agent, signal, toolName: 'codex_sound', callId: exec.callId,
          reason: 'OpenAI Sound · ' + account + ' · ' + args.seconds + 's · uses quota and saves ' + target.displayPath + '\n' + args.description })
        if (outcome !== 'allowed-once') throw new Error('Sound generation was not approved.')
      }
      await check()
      const link = await render(route.client, args, signal, check, wait).catch(error => {
        cancelled.throwIfAborted()
        if (signal.aborted) throw new Error(unknown)
        throw error
      })
      await check()
      try {
        const bytes = await download(link, (url, init, isAllowedHost) => fetch(route.id, url, init, isAllowedHost),
          AbortSignal.any([signal, AbortSignal.timeout(90_000)]))
        await check()
        await fs.writeBytes(target, bytes, { kind: 'createIfAbsent' }, signal, policy())
        return { path: target.displayPath, mimeType: 'audio/wav', bytes: bytes.length, requestedSeconds: args.seconds, sha256: createHash('sha256').update(bytes).digest('hex') }
      } catch {
        cancelled.throwIfAborted()
        throw new Error(failed)
      }
    },
    output: { schema: { type: 'object', additionalProperties: true }, presentationMeta: (_args, value) => ({ kind: SOUND_KIND, sha256: value.sha256 }),
      render: (_args, { sha256, ...value }) => [{ type: 'text', text: JSON.stringify(value) }] },
  })
}
