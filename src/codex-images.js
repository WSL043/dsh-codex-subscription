import { requestApiImage } from './openai-api-images.js'
import { readSubscriptionCredentials, subscriptionCredentialReady } from './subscription-credentials.js'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ORIGINAL_IMAGE_SCHEMA_VERSION } from './image-original-contract.js'
import { USER_AGENT } from './version.js'
import { IMAGE_MODELS, resolveImageModel } from './image-models.js'
import { assertImageOperation, readImageDefaults } from './image-features.js'
import { authFailureMessage, ACCESS_DENIED } from './http-failure.js'
import {
  RESPONSE_ENVELOPE_BYTES,
  decodeAnimatedGif,
  decodeCodexPng,
  encodedLimit,
  limitMessage,
  nonEmpty,
  normalizeImageOptions,
  readJsonWithin,
  readTextWithin,
  record,
  refusalMessage,
  requestFailureReason,
  responseMetadata,
  supportId,
} from './codex-image-decode.js'
import {
  editImages,
  imageContent,
  imageOutputSchema,
  imageReference,
  readSessionImage,
} from './codex-image-references.js'

export const CODEX_IMAGE_TOOL_NAME = 'codex_image_generate'
export const CODEX_IMAGE_GENERATION_URL = 'https://chatgpt.com/backend-api/codex/images/generations'
export const CODEX_IMAGE_EDIT_URL = 'https://chatgpt.com/backend-api/codex/images/edits'

export {
  decodeCodexPng,
  normalizeImageOptions,
  readSessionImage,
  requestFailureReason,
}

/** Create the DSH-native image-generation tool using the explicitly selected subscription or API route. */
export function createCodexImageTool(options) {
  const fetchImage = options.fetch ?? fetch
  const attachments = options.attachments
  return defineTool({
    name: CODEX_IMAGE_TOOL_NAME,
    description: 'Generate or edit images when the user asks for image output. Select relevant references from the requested project files, session attachments or earlier tool results. Inspect local candidates with read_image and pass only the chosen images in referenceImages. Use existing attachmentIds directly. Omit references for independent text-to-image generation. For numbered annotations include the clean source and location guide, describe the changes and coordinates, and remove markers from the output. If a required reference is unavailable, ask instead of substituting an unrelated image or a text-only generation.',
    parameters: {
      model: {
        type: 'string',
        enum: Object.keys(IMAGE_MODELS),
        description: 'Optional image engine, independent of the conversation model. Defaults to the user image setting. Flare and Sunburst are experimental request options; override only when explicitly requested. Never silently retry with another model.',
      },
      prompt: {
        type: 'string',
        required: true,
        description: 'Write a self-contained prompt with the intended use, subject, and relevant composition or style. Preserve exact requested text. Label each selected image by position and role (e.g. subject from image 1, palette from image 2). For edits state the change and what must stay, also on follow-ups. Add only details that support the request.',
      },
      size: {
        type: 'string',
        description: 'Omit for automatic sizing. For an explicit aspect ratio, use valid pixel dimensions, e.g. 1536x1024 for landscape or 1024x1536 for portrait. Put framing instructions in the prompt.',
      },
      quality: {
        type: 'string',
        enum: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
        description: 'Omit to use the configured image quality. Set only when the user requests a different quality for this image.',
      },
      background: {
        type: 'string',
        enum: ['auto', 'transparent', 'opaque'],
        description: 'Optional background mode. Request transparent only when the user needs transparency.',
      },
      gif: {
        type: 'object',
        additionalProperties: false,
        description: 'Only for an explicit request for a new animated GIF. Availability depends on the subscription service. Never replace an unavailable GIF with a static image.',
        properties: {
          frameCount: { type: 'integer', description: '2–16 frames, defaults to 6.' },
          frameDurationMs: { type: 'integer', description: '20–655350 milliseconds, defaults to 150.' },
        },
      },
      referenceImages: {
        type: 'array',
        description: 'Select 1-5 images for reference-guided creation or edits. Use attachmentId for a session image. For a local reference, inspect the chosen file with read_image first and use its attachmentId or the exact path from that call. Mix sources in prompt order; never drop an invalid reference.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            attachmentId: {
              type: 'string',
              ...(typeof options.getSessionMessages !== 'function' ? { required: true } : {}),
              description: 'Copy the complete attachmentId from the image block or read_image result: sha256:<64 lowercase hex>. Never pass a workspace path, absolute path, or filename. A bare 64-character hex digest is accepted and normalized to sha256:<64 lowercase hex>.',
            },
            ...(typeof options.getSessionMessages === 'function' ? { filePath: {
              type: 'string', description: 'Alternative to attachmentId for a local file. Use file_path from your completed read_image call or the path shown in its image result.',
            } } : {}),
            mediaType: { type: 'string', ...(typeof options.getSessionMessages !== 'function' ? {required:true} : {}) },
            bytes: { type: 'integer', ...(typeof options.getSessionMessages !== 'function' ? {required:true} : {}) },
            width: { type: 'integer', ...(typeof options.getSessionMessages !== 'function' ? {required:true} : {}) },
            height: { type: 'integer', ...(typeof options.getSessionMessages !== 'function' ? {required:true} : {}) },
            name: { type: 'string' },
            originalDimensions: {
              type: 'object',
              additionalProperties: false,
              properties: {
                width: { type: 'integer', ...(typeof options.getSessionMessages !== 'function' ? {required:true} : {}) },
                height: { type: 'integer', ...(typeof options.getSessionMessages !== 'function' ? {required:true} : {}) },
              },
            },
          },
        },
      },
    },
    output: {
      schema: imageOutputSchema(),
      render: (_args, value) => imageContent(value),
      presentationMeta: (_args, value) => ({
        kind: 'codex-subscription-image',
        schemaVersion: ORIGINAL_IMAGE_SCHEMA_VERSION,
        original: value.original,
        ...(value.requestedModel === undefined ? {} : { requestedModel: value.requestedModel }),
        ...(value.reportedModel === undefined ? {} : { reportedModel: value.reportedModel }),
        ...(value.requestedSize === undefined ? {} : { requestedSize: value.requestedSize }),
      }),
    },
    timeoutMs: 5 * 60 * 1000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const sessionId = exec.agent?.id
      const provider = options.getImageProvider?.(sessionId)
      const apiSession = provider === 'openai-api-key'
      const assertContext = async () => {
        exec.signal.throwIfAborted()
        if (typeof sessionId !== 'string' || sessionId.trim() === '' || sessionId.length > 512
          || (await options.resolveSession?.(sessionId))?.id !== sessionId) {
          throw new Error('Codex image generation requires a session-owned tool call')
        }
        if (options.getImageProvider && (!provider || options.getImageProvider(sessionId) !== provider)) throw new Error('Session image provider missing or changed; start a new request')
        if (options.allowed?.(sessionId, apiSession) === false) throw new Error('Codex image generation is turned off for conversations on other models (Settings → Codex subscription → Web & tools → "DeepSeek and other models can use subscription features")')
      }
      // Reject orphaned/direct calls before credentials, reference reads or paid work.
      await assertContext()
      if (Array.isArray(args.referenceImages) && args.referenceImages.length === 0) {
        const { referenceImages: _empty, ...rest } = args
        args = rest
      }
      const features = options.getFeatures?.()
      assertImageOperation(features, args.referenceImages !== undefined)
      const defaults = readImageDefaults(features)
      args = { ...args, model: args.model ?? defaults.imageModel, quality: args.quality ?? defaults.imageQuality }
      // Permission follows the session; the explicit billing override applies only to these two models.
      const useOverride = value => provider === 'openai-codex' && value?.image26ViaApi === true
        && (args.model === 'gpt-image-2.6-flare' || args.model === 'gpt-image-2.6-sunburst')
      const override = useOverride(features)
      const api = apiSession || override
      const prompt = nonEmpty(args.prompt)
      if (prompt === undefined) throw new Error('prompt must be a non-empty string')
      const imageOptions = normalizeImageOptions(args)
      const editing = args.referenceImages !== undefined
      const animated = args.gif !== undefined
      const mediaType = animated ? 'image/gif' : 'image/png'
      if (animated) {
        if (editing) throw new Error('Animated GIF editing is not supported on this image route')
        if (!record(args.gif)) throw new Error('Invalid animated GIF options')
        const { frameCount, frameDurationMs } = args.gif
        if ((frameCount !== undefined && (!Number.isInteger(frameCount) || frameCount < 2 || frameCount > 16))
          || (frameDurationMs !== undefined && (!Number.isInteger(frameDurationMs) || frameDurationMs < 20 || frameDurationMs > 655350))) {
          throw new Error('Invalid animated GIF options')
        }
        imageOptions.animation = {
          output_format: 'gif',
          ...(frameCount === undefined ? {} : { frame_count: frameCount }),
          ...(frameDurationMs === undefined ? {} : { frame_duration_ms: frameDurationMs }),
        }
      }
      const { access, accountId } = api ? { access: await options.getApiKey?.() }
        : await readSubscriptionCredentials(options.getAuth, options.readCredential, exec.signal)
      if (typeof access !== 'string' || access.length === 0
        || (!api && (typeof accountId !== 'string' || accountId.length === 0))) {
        if (api) throw new Error('No OpenAI API key configured')
        throw new Error('ChatGPT subscription is not signed in')
      }
      if (!attachments.imageLimits.mediaTypes.includes(mediaType)) {
        throw new Error(`This DSH installation does not accept ${animated ? 'GIF' : 'PNG'} image attachments`)
      }
      const maximumBytes = Math.min(
        attachments.imageLimits.maxImageBytes,
        attachments.imageLimits.maxMessageImageBytes,
      )
      const sessionMessages = editing && typeof options.getSessionMessages === 'function'
        ? await options.getSessionMessages(sessionId)
        : undefined
      const images = editing
        ? await editImages(args.referenceImages, attachments, exec.signal, sessionMessages ?? (options.getSessionMessages ? [] : undefined), api)
        : undefined
      let response
      // Do not bill a stale key or change routes if account/settings changed while reading references.
      if (override) {
        if (!await subscriptionCredentialReady(options.readCredential)) throw new Error('ChatGPT subscription is not signed in')
        if (await options.getApiKey?.() !== access) throw new Error('Image API key changed; start a new request')
      }
      await assertContext()
      const current = options.getFeatures?.()
      assertImageOperation(current, editing)
      if (override !== useOverride(current)) throw new Error('Image billing preference changed; start a new request')
      if (api) {
        response = await requestApiImage({ key: access, prompt, model: resolveImageModel(args.model), imageOptions,
          references: images, signal: exec.signal, fetchImage: options.apiFetch })
      } else try {
        response = await fetchImage(editing ? CODEX_IMAGE_EDIT_URL : CODEX_IMAGE_GENERATION_URL, {
          method: 'POST',
          redirect: 'error',
          headers: {
            authorization: `Bearer ${access}`,
            'chatgpt-account-id': accountId,
            accept: 'application/json',
            'content-type': 'application/json',
            originator: 'pi',
            'x-codex-image-turn-id': String(exec.callId),
            'user-agent': USER_AGENT,
          },
          body: JSON.stringify({
            ...(images === undefined ? {} : { images }),
            prompt,
            background: imageOptions.background,
            model: resolveImageModel(args.model),
            quality: imageOptions.quality,
            size: imageOptions.size,
            ...imageOptions.animation,
          }),
          signal: exec.signal,
        })
      } catch (error) {
        if (exec.signal.aborted) throw exec.signal.reason
        throw new Error(`Codex image ${editing ? 'edit' : 'generation'} request failed${requestFailureReason(error)}`, { cause: error })
      }
      if (!response.ok) {
        const authFailure = await authFailureMessage(response)
        const requestId = supportId(response)
        // A 403 the ChatGPT backend itself sends is a refusal for this account (plan, workspace or region), not an
        // expired sign-in: signing in again changes nothing, so say so instead of asking for it (#173).
        if (response.status === 403 && authFailure === ACCESS_DENIED) throw new Error(`${await refusalMessage(response, editing)}${requestId}`)
        if (authFailure !== undefined) throw new Error(authFailure)
        if (response.status === 429) throw new Error(`${await limitMessage(response)}${requestId}`)
        if (animated && response.status === 400) {
          const body = await readTextWithin(response, 16 * 1024)
          if (/GIF output is not enabled for this request/iu.test(body)) {
            throw new Error(`GIF generation is not yet available through this Codex subscription connection. Try ChatGPT Images in the browser.${requestId}`)
          }
        }
        throw new Error(`Codex image ${editing ? 'edit' : 'generation'} failed (HTTP ${response.status})${requestId}`)
      }
      const value = await readJsonWithin(
        response,
        encodedLimit(maximumBytes) + RESPONSE_ENVELOPE_BYTES,
      )
      if (api && typeof value?.data?.[0]?.b64_json !== 'string') throw new Error('OpenAI Images API returned no inline image; response URLs are not downloaded')
      const metadata = responseMetadata(value)
      if (api && metadata.reportedModel !== undefined && metadata.reportedModel !== args.model) {
        const suffix = metadata.reportedModel.slice(args.model.length)
        if (!metadata.reportedModel.startsWith(args.model) || !/^-\d{4}-\d{2}-\d{2}$/u.test(suffix)) {
          throw new Error('OpenAI Images API reported a different image model; result was not saved')
        }
      }
      const data = animated ? decodeAnimatedGif(metadata.encoded, maximumBytes) : decodeCodexPng(metadata.encoded, maximumBytes)
      const extension = animated ? 'gif' : 'png'
      const original = await options.originalImages.save(sessionId, data, `codex-generated-original.${extension}`, mediaType)
      let ref
      try {
        ref = await attachments.saveImage({
          data,
          mediaType,
          name: `codex-generated.${extension}`,
        })
      } catch (error) {
        await options.originalImages.remove(original)
        throw error
      }
      const result = {
        requestedModel: resolveImageModel(args.model),
        requestedSize: imageOptions.size,
        ...(metadata.reportedModel === undefined ? {} : { reportedModel: metadata.reportedModel }),
        image: imageReference(ref),
        original,
        localPath: options.originalImages.originalPath(original.assetId),
        ...(metadata.background === undefined ? {} : { background: metadata.background }),
        ...(metadata.quality === undefined ? {} : { quality: metadata.quality }),
        // The service can return different dimensions from the requested size
        // or its response metadata. Report the persisted original's dimensions.
        size: `${original.width}x${original.height}`,
      }
      if (exec.parent !== undefined) {
        exec.deferContext(createUserMessage({
          content: imageContent(result),
          // The host has no shared catch-all kind: a producer declares its own.
          source: { kind: 'codex-subscription-image' },
        }))
      }
      return result
    },
  })
}
