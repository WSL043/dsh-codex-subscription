export const SOUND_CHUNK = 1024 * 1024
export const SOUND_LIMIT = 116_000_000
export const SOUND_KIND = 'codex-sound-output'

// v3.6.8 rendered the receipt as a single JSON text part. Never treat ordinary
// assistant text, markdown links, or user-supplied paths as audio results.
export function soundReceipt(event) {
  if (event?.type !== 'tool/result' || event.data?.message?.isError) return
  const content = event.data?.message?.content
  if (!Array.isArray(content) || content.length !== 1 || content[0]?.type !== 'text') return
  const text = content[0].text
  if (typeof text !== 'string' || text.length > 8192 || !text.includes('audio/wav')) return
  try {
    const value = JSON.parse(text)
    const name = value.path.split(/[\\/]/).pop()
    if (value.mimeType !== 'audio/wav' || !/^sound-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.wav$/u.test(name)
      || !Number.isSafeInteger(value.bytes) || value.bytes < 44 || value.bytes > SOUND_LIMIT
      || !Number.isFinite(value.requestedSeconds) || value.requestedSeconds <= 0 || value.requestedSeconds > 180) return
    return { name, path: value.path, bytes: value.bytes, seconds: value.requestedSeconds, seq: event.seq }
  } catch { return undefined }
}

export const soundConversationNode = {
  kind: SOUND_KIND, target: 'chat',
  match(event) {
    if (event.type !== 'turn/end' && !soundReceipt(event)) return null
    return { id: String(event.data.turn), role: 'update' }
  },
  start: () => undefined,
  update: context => context.state,
  buildViewNode(context) {
    const end = context.matches.find(m => m.event.type === 'turn/end')
    if (!end) return null
    const clips = context.matches.map(m => soundReceipt(m.event)).filter(Boolean)
    if (!clips.length) return null
    const answer = end.location.turn?.steps?.at(-1)?.data.get('assistant-step')?.finalNode?.seq
    const anchorSeq = answer > Math.max(...clips.map(c => c.seq)) ? answer + 0.035 : end.event.seq - 0.015
    return { key: context.key, id: context.id, kind: SOUND_KIND, target: 'chat',
      location: { kind: 'session' }, anchorSeq, visibility: 'visible', data: { clips } }
  },
}
