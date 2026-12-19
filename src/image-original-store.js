import { createHash, randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, opendir, open, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'

import { decodeOriginalImageRef, originalImageRefsEqual, ORIGINAL_IMAGE_CHUNK_BYTES, ORIGINAL_IMAGE_ID_PATTERN } from './image-original-contract.js'

export const ORIGINAL_IMAGE_DIRECTORY = 'dsh-codex-subscription/images/v1'
const METADATA_VERSION = 1

const digest = data => createHash('sha256').update(data).digest('hex')
const validSessionId = value => typeof value === 'string' && value.length > 0 && value.length <= 512

export function pngDimensions(data) {
  if (!(data instanceof Uint8Array) || data.byteLength < 24
    || Buffer.from(data.subarray(0, 8)).toString('hex') !== '89504e470d0a1a0a'
    || Buffer.from(data.subarray(12, 16)).toString('ascii') !== 'IHDR') throw new TypeError('invalid PNG dimensions')
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const width = view.getUint32(16, false)
  const height = view.getUint32(20, false)
  if (width === 0 || height === 0) throw new TypeError('invalid PNG dimensions')
  return { width, height }
}

export function gifDimensions(data) {
  if (!(data instanceof Uint8Array) || data.byteLength < 13
    || !/^GIF8[79]a$/u.test(Buffer.from(data.subarray(0, 6)).toString('ascii'))) throw new TypeError('invalid GIF dimensions')
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const width = view.getUint16(6, true)
  const height = view.getUint16(8, true)
  if (width === 0 || height === 0) throw new TypeError('invalid GIF dimensions')
  return { width, height }
}

const imageDimensions = (data, mediaType) => mediaType === 'image/gif' ? gifDimensions(data) : pngDimensions(data)

async function writeExclusive(filename, data) {
  await mkdir(dirname(filename), { recursive: true, mode: 0o700 })
  const handle = await open(filename, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600)
  try {
    await handle.writeFile(data)
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function assertPrivateFile(filename) {
  const stat = await lstat(filename)
  if (!stat.isFile()) throw new Error('not a regular file')
  if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0) throw new Error('file is not owner-only')
}

function parseMetadata(text) {
  let value
  try { value = JSON.parse(text) } catch { return undefined }
  if (value?.version !== METADATA_VERSION || !validSessionId(value.sessionId)) return undefined
  const image = decodeOriginalImageRef(value.image)
  return image === undefined ? undefined : { sessionId: value.sessionId, image }
}

export class OriginalImageStore {
  constructor(dshHome) {
    this.root = resolve(join(resolveDshHome(dshHome), ORIGINAL_IMAGE_DIRECTORY))
  }

  directory(assetId) {
    if (!ORIGINAL_IMAGE_ID_PATTERN.test(assetId)) throw new TypeError('invalid original image asset id')
    return join(this.root, assetId.slice(4, 6), assetId)
  }

  originalPath(assetId) {
    return join(this.directory(assetId), 'original')
  }

  // Explicit, bounded local inventory. No filenames, session IDs or content
  // leave the store. Missing metadata is not proof an image is unreferenced.
  async inventory(signal) {
    const summary = {count:0, bytes:0, incomplete:0, partial:false}
    let visited = 0
    const available = () => {
      signal?.throwIfAborted()
      if (++visited > 2500) summary.partial = true
      return !summary.partial
    }
    let root
    try { root = await lstat(this.root) }
    catch (error) { if (error.code === 'ENOENT') return summary; throw error }
    if (!root.isDirectory()) return {...summary,partial:true}
    for await (const shard of await opendir(this.root)) {
      if (!available()) break
      if (!shard.isDirectory() || !/^[a-f0-9]{2}$/.test(shard.name)) continue
      const assets = await opendir(join(this.root, shard.name))
      for await (const entry of assets) {
        if (!available()) break
        if (!entry.isDirectory() || !ORIGINAL_IMAGE_ID_PATTERN.test(entry.name) || entry.name.slice(4,6) !== shard.name) continue
        const id = entry.name
        try {
          const image = await lstat(this.originalPath(id))
          if (!image.isFile()) { summary.incomplete++; continue }
          summary.count++
          summary.bytes += image.size
          const path = join(this.directory(id),'metadata.json')
          const metadata = await lstat(path)
          if (!metadata.isFile() || metadata.size > 16384) { summary.incomplete++; continue }
          const ref = parseMetadata(await readFile(path,'utf8'))?.image
          if (ref?.assetId !== id || ref.bytes !== image.size) summary.incomplete++
        } catch { summary.incomplete++ }
      }
    }
    return summary
  }

  async save(sessionId, data, name = 'codex-generated-original.png', mediaType = 'image/png') {
    if (!validSessionId(sessionId) || !(data instanceof Uint8Array) || data.byteLength === 0 || data.byteLength > 48 * 1024 * 1024) {
      throw new TypeError('invalid original image input')
    }
    const { width, height } = imageDimensions(data, mediaType)
    const assetId = `img_${randomBytes(16).toString('hex')}`
    const directory = this.directory(assetId)
    const ref = { assetId, mediaType, bytes: data.byteLength, width, height, name, sha256: digest(data) }
    try {
      await mkdir(dirname(directory), { recursive: true, mode: 0o700 })
      await mkdir(directory, { recursive: false, mode: 0o700 })
      await writeExclusive(join(directory, 'original'), data)
      const temporary = join(directory, `metadata.${randomBytes(8).toString('hex')}.tmp`)
      await writeExclusive(temporary, Buffer.from(`${JSON.stringify({ version: METADATA_VERSION, sessionId, image: ref }, null, 2)}\n`))
      await rename(temporary, join(directory, 'metadata.json'))
      return ref
    } catch (error) {
      await rm(directory, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }
  }

  async remove(ref) {
    if (ref !== undefined && ORIGINAL_IMAGE_ID_PATTERN.test(ref.assetId)) {
      await rm(this.directory(ref.assetId), { recursive: true, force: true }).catch(() => undefined)
    }
  }

  async read(sessionId, assetId, inherited) {
    if (!validSessionId(sessionId) || !ORIGINAL_IMAGE_ID_PATTERN.test(assetId)) return undefined
    try {
      const directory = this.directory(assetId)
      const metadataFile = join(directory, 'metadata.json')
      const originalFile = join(directory, 'original')
      await Promise.all([assertPrivateFile(metadataFile), assertPrivateFile(originalFile)])
      const metadata = parseMetadata(await readFile(metadataFile, 'utf8'))
      if (metadata === undefined || metadata.image.assetId !== assetId
        || (metadata.sessionId !== sessionId && !originalImageRefsEqual(metadata.image, inherited))) return undefined
      const buffer = await readFile(originalFile)
      const data = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      const dimensions = imageDimensions(data, metadata.image.mediaType)
      if (data.byteLength !== metadata.image.bytes || digest(data) !== metadata.image.sha256
        || dimensions.width !== metadata.image.width || dimensions.height !== metadata.image.height) return undefined
      return { ref: metadata.image, data }
    } catch {
      return undefined
    }
  }

  async chunk(sessionId, assetId, offset, inherited) {
    if (!validSessionId(sessionId) || !ORIGINAL_IMAGE_ID_PATTERN.test(assetId)
      || !Number.isSafeInteger(offset) || offset < 0 || offset % ORIGINAL_IMAGE_CHUNK_BYTES !== 0) return undefined
    let handle
    try {
      const metadataFile = join(this.directory(assetId), 'metadata.json')
      const originalFile = this.originalPath(assetId)
      await Promise.all([assertPrivateFile(metadataFile), assertPrivateFile(originalFile)])
      const metadata = parseMetadata(await readFile(metadataFile, 'utf8'))
      if (!metadata || metadata.image.assetId !== assetId
        || (metadata.sessionId !== sessionId && !originalImageRefsEqual(metadata.image, inherited))) return undefined
      // Reauthorize every chunk; never cache an account/session authorization.
      // The client checks the complete SHA-256 before download or editing.
      handle = await open(originalFile, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      const stat = await handle.stat()
      if (!stat.isFile() || stat.size !== metadata.image.bytes || offset >= stat.size
        || process.platform !== 'win32' && (stat.mode & 0o077) !== 0) return undefined
      const header = Buffer.alloc(metadata.image.mediaType === 'image/gif' ? 13 : 24)
      if ((await handle.read(header, 0, header.length, 0)).bytesRead !== header.length) return undefined
      const dimensions = imageDimensions(header, metadata.image.mediaType)
      if (dimensions.width !== metadata.image.width || dimensions.height !== metadata.image.height) return undefined
      const length = Math.min(ORIGINAL_IMAGE_CHUNK_BYTES, stat.size - offset)
      const chunk = Buffer.alloc(length)
      let read = 0
      while (read < length) {
        const result = await handle.read(chunk, read, length - read, offset + read)
        if (!result.bytesRead) return undefined
        read += result.bytesRead
      }
      return { ref: metadata.image, offset, encoded: chunk.toString('base64'), done: offset + length === stat.size }
    } catch { return undefined } finally { await handle?.close() }
  }
}
