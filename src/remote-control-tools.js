import { randomUUID } from 'node:crypto'
import { RpcError } from './remote-control-host.js'
import { appendChunks, VOICE_NOTE_PREFIX, VOICE_NOTE_SOURCE } from './remote-control-realtime.js'
import { rememberRemoteImage, withRemoteImageOutput } from './remote-control-image-output.js'

export const MAX_PHONE_IMAGES = 8

export function latestDirectory(events) {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]
    if (event?.type === 'working-directory/change' && typeof event.data?.cwd === 'string' && event.data.cwd) return event.data.cwd
  }
}

export function foldSessionDetails(details, events) {
  for (const event of events) {
    const data = event?.data
    if (event?.type === 'model/selection' && data?.provider && data?.model) {
      details.model = { provider: data.provider, model: data.model, reasoningEffort: data.reasoningEffort }
    }
    if (event?.type === 'working-directory/change' && typeof data?.cwd === 'string' && data.cwd) details.cwd = data.cwd
  }
}

/** One image the phone attached, sent inline as a data URL (its own file paths mean nothing on this machine). */
export function dataImage(url) {
  const match = typeof url === 'string' ? /^data:(image\/[A-Za-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/u.exec(url) : null
  return match ? { mediaType: match[1].toLowerCase(), data: new Uint8Array(Buffer.from(match[2], 'base64')) } : undefined
}

export const inputImages = input => (Array.isArray(input) ? input : []).filter(part => part?.type === 'image' && typeof part.url === 'string')

/** Offset paging over a full list, the way the phone asks for it (cursor is the next offset). */
export function page(list, params) {
  const start = Number.isInteger(Number(params?.cursor)) ? Math.max(0, Number(params.cursor)) : 0
  const limit = Number.isInteger(params?.limit) && params.limit > 0 ? params.limit : list.length
  const data = list.slice(start, start + limit)
  return { data, nextCursor: start + limit < list.length ? String(start + limit) : null, backwardsCursor: null }
}

export const seconds = value => Math.floor((Number.isFinite(value) ? value : Date.now()) / 1000)
export const emptyTurn = () => ({ id: randomUUID(), items: [], itemsView: 'full', status: 'inProgress', error: null, startedAt: seconds(Date.now()), completedAt: null, durationMs: null })
export const textOf = content => (content ?? []).map(block => block?.type === 'text' ? block.text : '').filter(Boolean).join('\n')
export const inputText = input => {
  const items = Array.isArray(input) ? input : []
  const text = items.map(part => part?.type === 'text' ? part.text : '').filter(Boolean).join('\n')
  const mentions = items
    .filter(part => part?.type === 'mention' && typeof (part.path ?? part.name) === 'string' && String(part.path ?? part.name).trim() !== '')
    .map(part => `@${String(part.path ?? part.name).trim()}`)
    .filter(ref => !text.includes(ref))
  return [...mentions, ...(text ? [text] : [])].join('\n')
}
/** Skills the phone picked, written the way DSH invokes a skill: a /name gesture ahead of the text. */
export const skillGestures = input => (Array.isArray(input) ? input : []).filter(part => part?.type === 'skill' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(String(part.name))).map(part => `/${part.name}`)
export const notFound = id => new RpcError(-32602, `Thread not found: ${String(id).slice(0, 80)}`)

export function parseArguments(value) {
  if (typeof value !== 'string') return value ?? null
  try { return JSON.parse(value) } catch { return { raw: value } }
}

/** What the person typed: DSH appends its own system reminders (skills, context) to user messages. */
export const visibleText = content => textOf(content).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gu, '').trim()
/** Text of a user-role message the person wrote; DSH's own injected ones (runtime context, notices) carry another source kind. */
export const typedText = message => message.role === 'user' && (message.source === undefined || message.source?.kind === 'user') ? visibleText(message.content) : ''

/** Seed only this chat's recent visible text. Pending notes may not have been committed to the session yet. */
export function voiceStartupContext(agent, saving) {
  const messages = agent.session.deriveMessages()
  const entries = []
  const notes = new Set()
  const addNote = text => {
    const lines = text.slice(VOICE_NOTE_PREFIX.length).trim().split('\n').slice(-6).reverse()
    const recent = lines.map(line => line.replace(/^(You: |Voice: )(.*)$/u, (_, role, speech) => role + speech.slice(-350)))
    const excerpt = appendChunks(VOICE_NOTE_PREFIX + recent.join('\n'), 1050)[0]
    if (excerpt && !notes.has(excerpt)) { notes.add(excerpt); entries.push(excerpt) }
  }
  for (const text of saving.toReversed()) addNote(text)
  const inbox = agent.inbox?.nextStep
  for (const message of Array.isArray(inbox) ? inbox.toReversed() : []) {
    if (entries.length >= 8) break
    const text = typedText(message)
    if (text.startsWith(VOICE_NOTE_PREFIX)) addNote(text)
  }
  for (let i = messages.length - 1; i >= 0 && entries.length < 8; i--) {
    const message = messages[i]
    const text = message.role === 'assistant' || message.source?.kind === VOICE_NOTE_SOURCE ? visibleText(message.content) : typedText(message)
    if (text.startsWith(VOICE_NOTE_PREFIX)) addNote(text)
    else if (text) entries.push(`${message.role === 'user' ? 'User' : 'Assistant'}: ${appendChunks(text, 420)[0]}`)
  }
  if (entries.length === 0) return ''
  const recent = appendChunks(entries.join('\n'), 3000)[0]
  return `Recent context from this chat only, newest first. Use it only as background. Do not read it aloud or repeat old requests.\n${recent}`
}

const lines = text => String(text ?? '').split('\n')
const added = text => lines(text).map(line => `+${line}`).join('\n')
const removed = text => lines(text).map(line => `-${line}`).join('\n')

/**
 * How a DSH tool call looks on the phone: shell commands and file edits use the phone's own
 * command and diff views; everything else stays a generic tool call.
 */
export function toolItem(block, cwd) {
  const args = parseArguments(block.arguments)
  const base = { id: block.id, status: 'inProgress' }
  if (/^(bash|pwsh)(_persistent)?$/u.test(block.name) && typeof args?.command === 'string') {
    return { type: 'commandExecution', ...base, command: args.command, cwd: typeof args.workdir === 'string' ? args.workdir : cwd ?? '', processId: null, source: 'agent', commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null }
  }
  if (block.name === 'edit' && typeof args?.file_path === 'string') {
    return { type: 'fileChange', ...base, changes: [{ path: args.file_path, kind: { type: 'update', move_path: null }, diff: `@@\n${removed(args.old_string)}\n${added(args.new_string)}` }] }
  }
  if (block.name === 'write' && typeof args?.file_path === 'string') {
    return { type: 'fileChange', ...base, changes: [{ path: args.file_path, kind: { type: 'add' }, diff: added(args.content) }] }
  }
  if (block.name === 'codex_image_generate') {
    return { type: 'imageGeneration', ...base, revisedPrompt: typeof args?.prompt === 'string' ? args.prompt : null, result: '' }
  }
  // The phone has its own views for a web search, a page opened and a connector (MCP-style) tool call.
  if (block.name === 'web_search' && Array.isArray(args?.queries)) {
    const queries = args.queries.filter(entry => typeof entry === 'string' && entry !== '')
    if (queries.length > 0) return { type: 'webSearch', id: block.id, query: queries.join(' · '), action: { type: 'search', query: queries[0], queries }, results: null }
  }
  if (block.name === 'web_fetch' && typeof args?.url === 'string') {
    return { type: 'webSearch', id: block.id, query: args.url, action: { type: 'openPage', url: args.url }, results: null }
  }
  if (block.name === 'chatgpt_connectors_call' && typeof args?.name === 'string') {
    return { type: 'mcpToolCall', ...base, server: 'chatgpt', tool: args.name, arguments: args.arguments ?? {}, result: null, error: null, durationMs: null }
  }
  return { type: 'dynamicToolCall', ...base, namespace: null, tool: block.name, arguments: args, contentItems: null, success: null, durationMs: null }
}

export const imageBlocks = message => (message.content ?? []).filter(block => block?.type === 'image' && block.attachment)
const toolOutput = (message, imageUrls, imageAssets) => [
  { type: 'inputText', text: textOf(message.content) },
  ...imageBlocks(message).map(block => imageAssets.get(block.attachment.attachmentId)?.downloadUrl ?? imageUrls.get(block.attachment.attachmentId)).filter(Boolean).map(imageUrl => ({ type: 'inputImage', imageUrl })),
]

/** Record a tool's result on the item that showed the call. */
export function finishTool(item, message, imageUrls, imageAssets = new Map()) {
  const failed = Boolean(message.isError)
  item.status = failed ? 'failed' : 'completed'
  if (item.type === 'commandExecution') { item.aggregatedOutput = textOf(message.content); item.exitCode = failed ? 1 : 0 }
  else if (item.type === 'imageGeneration') {
    // The phone's own image view takes the picture as base64; a failed or unreadable one keeps the text.
    const url = imageBlocks(message).map(block => imageUrls.get(block.attachment.attachmentId)).find(Boolean)
    item.result = url ? url.slice(url.indexOf(',') + 1) : ''
    const asset = imageBlocks(message).map(block => imageAssets.get(block.attachment.attachmentId)).find(Boolean)
    if (asset) item.fileId = asset.fileId
    if (!url) item.status = 'failed'
  } else if (item.type === 'dynamicToolCall') { item.contentItems = toolOutput(message, imageUrls, imageAssets); item.success = !failed }
  else if (item.type === 'mcpToolCall') {
    const text = textOf(message.content)
    if (failed) item.error = { message: text.slice(0, 500) || 'The connector tool failed' }
    else item.result = { content: [{ type: 'text', text }], structuredContent: null }
  }
  rememberRemoteImage(item, message, imageAssets)
}

/** Images the person attached to a message of their own. */
export const typedImages = message => message.role === 'user' && (message.source === undefined || message.source?.kind === 'user')
  ? (message.content ?? []).filter(block => block?.type === 'image' && block.attachment)
  : []

export function recentTurnMessages(session, limit) {
  const nodes = session.surface?.nodes
  const useSurface = Array.isArray(nodes) && typeof session.deriveEventMessage === 'function'
    && typeof session.snapshotEvents === 'function'
  const list = useSurface ? nodes : session.deriveMessages()
  const recent = []
  let turns = 0
  let oldestStart = 0
  for (let index = list.length - 1; index >= 0; index--) {
    const entry = list[index]
    const event = useSurface ? session.snapshotEvents(entry, entry + 1)[0] : undefined
    const message = useSurface ? (event && session.deriveEventMessage(event)) : entry
    if (!message) continue
    if (typedText(message) !== '' || typedImages(message).length > 0) {
      turns++
      if (turns > limit) {
        recent.length = oldestStart
        break
      }
      oldestStart = recent.length + 1
    }
    recent.push(message)
  }
  return recent.reverse()
}

/** `imageUrls` maps an attachment id to a data URL the phone can show; images without one are left out. */
export function projectTurns(messages, at = Date.now(), imageUrls = new Map(), cwd = undefined, imageAssets = new Map(), indexOnly = false) {
  const turns = []
  let turn
  const calls = new Map()
  const close = () => { if (turn && turn.items.length > 0) { turn.status = 'completed'; turn.completedAt = turn.startedAt; turns.push(turn) } turn = undefined }
  for (const message of messages) {
    if (message.role === 'user') {
      const text = typedText(message)
      // Keep the URL-shaped user-input representation consumed by older clients.
      // The durable file identity stays in the account-scoped asset cache.
      const pictures = typedImages(message).map(block => imageAssets.get(block.attachment.attachmentId)?.downloadUrl ?? imageUrls.get(block.attachment.attachmentId)).filter(Boolean)
      if (text === '' && pictures.length === 0 && !(indexOnly && typedImages(message).length)) continue
      close()
      turn = { ...emptyTurn(), id: message.id, startedAt: seconds(at) }
      turn.items.push({ type: 'userMessage', id: message.id, clientId: null, content: [...(text === '' ? [] : [{ type: 'text', text, text_elements: [] }]), ...pictures.map(url => ({ type: 'image', url }))] })
    } else if (message.role === 'assistant') {
      turn ??= { ...emptyTurn(), id: message.id, startedAt: seconds(at) }
      for (const [index, block] of message.content.entries()) {
        const id = `${message.id}:${index}`
        if (block.type === 'text') turn.items.push({ type: 'agentMessage', id, text: block.text, phase: null, memoryCitation: null, delivery: null })
        else if (block.type === 'reasoning') turn.items.push({ type: 'reasoning', id, summary: [], content: [block.text] })
        else if (block.type === 'tool-call') {
          const item = toolItem(block, cwd)
          calls.set(block.id, item)
          turn.items.push(item)
        }
      }
    } else if (message.role === 'tool') {
      const item = calls.get(message.toolCallId)
      if (item) finishTool(item, message, imageUrls, imageAssets)
    }
  }
  close()
  return turns.map(withRemoteImageOutput)
}

export function thread({ id, title, preview, cwd, createdAt, updatedAt, running, turns = [], projectId = null, threadSource = 'dsh' }) {
  return {
    id, sessionId: id, forkedFromId: null, parentThreadId: null, preview: preview ?? title ?? '', ephemeral: false,
    modelProvider: 'dsh', createdAt: seconds(createdAt), updatedAt: seconds(updatedAt ?? createdAt), recencyAt: seconds(updatedAt ?? createdAt),
    status: running ? { type: 'active', activeFlags: [] } : { type: 'idle' }, path: null, cwd: cwd ?? '',
    cliVersion: 'dsh', source: { custom: 'dsh' }, threadSource, agentNickname: null, agentRole: null,
    gitInfo: null, name: title ?? null, turns, historyMode: 'legacy', section: null, sectionEnteredAt: null,
    projectId, canAcceptDirectInput: true, extra: null,
  }
}
