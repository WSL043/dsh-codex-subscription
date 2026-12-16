import { GENERATED_IMAGE_MEDIA_TYPES } from './image-original-contract.js'
import { record } from './codex-image-decode.js'

const MAX_REFERENCE_IMAGES = 5
const FULL_ATTACHMENT_ID = /^sha256:[0-9a-f]{64}$/u
const BARE_ATTACHMENT_DIGEST = /^[0-9a-f]{64}$/iu
const PATH_LIKE_ATTACHMENT_ID = /[\\/]/u
const FILE_NAME_ATTACHMENT_ID = /\.[A-Za-z0-9]{1,16}$/u

export function imageReference(value) {
  const originalDimensions = record(value.originalDimensions)
    ? { width: value.originalDimensions.width, height: value.originalDimensions.height }
    : undefined
  return {
    attachmentId: value.attachmentId,
    mediaType: value.mediaType,
    bytes: value.bytes,
    width: value.width,
    height: value.height,
    ...(value.name === undefined ? {} : { name: value.name }),
    ...(originalDimensions === undefined ? {} : { originalDimensions }),
  }
}

function normalizeAttachmentId(value) {
  if (typeof value !== 'string') return undefined
  if (FULL_ATTACHMENT_ID.test(value)) return value
  const bare = BARE_ATTACHMENT_DIGEST.exec(value)
  return bare === null ? undefined : `sha256:${bare[0].toLowerCase()}`
}

function invalidAttachmentId(value) {
  const attachmentId = value?.attachmentId
  if (typeof attachmentId === 'string'
    && (PATH_LIKE_ATTACHMENT_ID.test(attachmentId) || FILE_NAME_ATTACHMENT_ID.test(attachmentId))) {
    throw new Error('referenceImages attachmentId is a file path or filename; call read_image on that file and retry with its complete sha256:<64 lowercase hex> attachment reference. Do not omit referenceImages or fall back to new image generation.')
  }
  throw new Error('referenceImages attachmentId must be sha256:<64 lowercase hex> copied from an image block or read_image result. Do not omit referenceImages or fall back to new image generation.')
}

function referenceOf(value, attachments) {
  const attachmentId = normalizeAttachmentId(value?.attachmentId)
  if (attachmentId === undefined) invalidAttachmentId(value)
  if (!record(value)
    || !attachments.imageLimits.mediaTypes.includes(value.mediaType)
    || !Number.isSafeInteger(value.bytes) || value.bytes <= 0
    || !Number.isSafeInteger(value.width) || value.width <= 0
    || !Number.isSafeInteger(value.height) || value.height <= 0
    || (value.name !== undefined && (typeof value.name !== 'string' || value.name.length > 256))
    || (value.originalDimensions !== undefined && (!record(value.originalDimensions)
      || !Number.isSafeInteger(value.originalDimensions.width) || value.originalDimensions.width <= 0
      || !Number.isSafeInteger(value.originalDimensions.height) || value.originalDimensions.height <= 0))) {
    throw new Error('referenceImages contains an invalid image reference')
  }
  return imageReference({ ...value, attachmentId })
}

export function sessionImageReferences(messages) {
  const references = new Map()
  const visit = content => {
    if (!Array.isArray(content)) return
    for (const block of content) {
      if (block?.type === 'image' && record(block.attachment)) {
        const id = normalizeAttachmentId(block.attachment.attachmentId)
        if (id !== undefined) references.set(id, block.attachment)
      } else if (block?.type === 'tool-result') visit(block.content)
    }
  }
  for (const message of messages ?? []) visit(message?.content)
  return references
}

// One image the user attached to this session, resolved from its attachmentId like an edit reference.
export async function readSessionImage(attachmentId, attachments, signal, messages) {
  const id = normalizeAttachmentId(attachmentId)
  if (id === undefined) invalidAttachmentId({ attachmentId })
  const selected = sessionImageReferences(messages).get(id)
  if (selected === undefined) throw new Error('The selected image attachment cannot be found in the current session. Copy attachmentId from an image block or image tool result in this session; never pass a path or filename.')
  const stored = await attachments.readImage(referenceOf(selected, attachments), signal)
  return { data: stored.data, mediaType: stored.ref.mediaType, name: stored.ref.name }
}

// Resolve paths only through completed DSH read_image calls in the active history.
// The host owns file access, decoding and the attachment returned by each read.
function readPathKey(path) {
  if (typeof path !== 'string') return undefined
  return /^[A-Za-z]:[\\/]/.test(path) ? path[0].toLowerCase() + path.slice(1).replaceAll('\\', '/') : path
}

export function localReadReferences(messages) {
  const calls = new Map()
  const paths = new Map()
  const aliases = new Map()
  for (const message of messages ?? []) {
    if (!Array.isArray(message.content)) continue
    if (message.role === 'assistant') {
      for (const block of message.content) {
        if (block.type !== 'tool-call' || block.name !== 'read_image' || typeof block.id !== 'string') continue
        let args = block.arguments
        if (typeof args === 'string') {
          try { args = JSON.parse(args) } catch { continue }
        }
        if (typeof args?.file_path !== 'string') continue
        const key = readPathKey(args.file_path)
        const read = { key: aliases.get(key) ?? key }
        paths.set(read.key, read)
        calls.set(block.id, read)
      }
    } else if (message.role === 'tool' && !message.isError) {
      const read = calls.get(message.toolCallId)
      const image = message.content.find(block => block.type === 'image' && block.attachment)
      if (read && image && paths.get(read.key) === read) {
        read.image = image.attachment
        const header = message.content.find(block => block.type === 'text' && block.text?.startsWith('<path>'))
        const displayPath = /^<path>([^\r\n]+)<\/path>\r?\n<type>image<\/type>/.exec(header?.text)?.[1]
        if (displayPath) aliases.set(readPathKey(displayPath), read.key)
      }
    }
  }
  for (const [alias, key] of aliases) paths.set(alias, paths.get(key))
  return paths
}

export async function editImages(values, attachments, signal, messages) {
  if (!Array.isArray(values) || values.length === 0 || values.length > MAX_REFERENCE_IMAGES) {
    throw new Error(`referenceImages must contain between 1 and ${MAX_REFERENCE_IMAGES} images; omit it to generate a new image`)
  }
  const available = messages === undefined ? undefined : sessionImageReferences(messages)
  const localReads = values.some(value => value?.filePath !== undefined) ? localReadReferences(messages) : undefined
  const references = values.map(value => {
    if (value?.filePath !== undefined) {
      if (value.attachmentId !== undefined) throw new Error('Choose either filePath or attachmentId for each reference image')
      const image = localReads.get(readPathKey(value.filePath))?.image
      if (!image) throw new Error('Call read_image on the selected local file first, then pass the exact file_path from that call as filePath')
      return referenceOf(image, attachments)
    }
    const id = normalizeAttachmentId(value?.attachmentId)
    if (id === undefined) invalidAttachmentId(value)
    if (available === undefined) return referenceOf(value, attachments)
    const selected = available.get(id)
    if (selected === undefined) {
      throw new Error('The selected image attachment cannot be found in the current session. Call read_image on the intended image and retry with its returned reference. Do not omit referenceImages or substitute another image.')
    }
    return referenceOf(selected, attachments)
  })
  if (new Set(references.map(value => value.attachmentId)).size !== references.length) {
    throw new Error('referenceImages must not contain duplicates')
  }
  const images = []
  let totalBytes = 0
  for (const reference of references) {
    if (reference.mediaType === 'image/gif') {
      throw new Error('Raw GIF files cannot be passed directly in referenceImages; use a PNG, JPEG, or WebP frame or spritesheet instead')
    }
    const stored = await attachments.readImage(reference, signal)
    totalBytes += stored.data.byteLength
    if (totalBytes > attachments.imageLimits.maxMessageImageBytes) {
      throw new Error('referenceImages exceed the DSH message image limit')
    }
    images.push({
      image_url: `data:${stored.ref.mediaType};base64,${Buffer.from(stored.data).toString('base64')}`,
    })
  }
  return images
}

export function imageContent(value) {
  const label = typeof value.size === 'string' && value.size.length > 0
    ? `Generated a ${value.size} image.`
    : 'Generated an image.'
  return [
    { type: 'text', text: value.localPath === undefined ? label : `${label}\nOriginal ${value.original?.mediaType === 'image/gif' ? 'GIF' : 'PNG'} saved on the DSH host at: ${JSON.stringify(value.localPath)}. Read this file or copy it to the workspace with the matching extension; this host path is not a browser URL. The image is already shown to the user, so do not embed it again; copy it rather than move it, and leave the original in place unless the user asks you to delete it.` },
    { type: 'image', attachment: imageReference(value.image) },
  ]
}

export function imageOutputSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      image: {
        type: 'object',
        required: true,
        additionalProperties: false,
        properties: {
          attachmentId: { type: 'string', required: true },
          mediaType: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], required: true },
          bytes: { type: 'integer', required: true },
          width: { type: 'integer', required: true },
          height: { type: 'integer', required: true },
          name: { type: 'string' },
          originalDimensions: {
            type: 'object',
            additionalProperties: false,
            properties: {
              width: { type: 'integer', required: true },
              height: { type: 'integer', required: true },
            },
          },
        },
      },
      original: {
        type: 'object',
        required: true,
        additionalProperties: false,
        properties: {
          assetId: { type: 'string', required: true },
          mediaType: { type: 'string', enum: GENERATED_IMAGE_MEDIA_TYPES, required: true },
          bytes: { type: 'integer', required: true },
          width: { type: 'integer', required: true },
          height: { type: 'integer', required: true },
          name: { type: 'string', required: true },
          sha256: { type: 'string', required: true },
        },
      },
      background: { type: 'string' },
      requestedModel: { type: 'string' },
      reportedModel: { type: 'string' },
      requestedSize: { type: 'string' },
      localPath: { type: 'string', required: true, description: 'Absolute path to the original image on the DSH host.' },
      quality: { type: 'string' },
      size: { type: 'string' },
    },
  }
}
