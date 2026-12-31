import { SkydivePrompt } from './client-skydive-direct.jsx'
import { TaskActivity } from './client-task-activity.jsx'
import { SleepCounter } from './client-sleep.jsx'
import { SoundOutput } from './client-sound.jsx'
import { soundConversationNode } from './sound-output.js'
import { usePreferenceSnapshot } from './client-shared.js'
import { DateTimeContext } from './client-date-time.js'
import { createNativeActivity, createNativeBadgeStore, nativeBadgeView } from './client-native-activity.js'
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { createSketchSessionRegistry, createSketchWorkspaceRegistry } from './sketch-session-state.js'
import { withComposerSession, openComposerSession, createSessionOpeners } from './client-session-compat.js'
import { ComposerImagePreviews, MessageImagePreviews, IMAGE_PREVIEWS_CSS } from './client-image-previews.jsx'
import { draftModelDirectory, nativeComposerAttachments, needsSubscriptionImageEnhancement } from './composer-attachment-native.js'
import { imageConversationNode } from './image-conversation-node.js'
import { CodexImageToolRow, CodexImageOutput } from './client-images.jsx'
import { ImageWorkspace } from './image-workspace.jsx'
import { SketchWorkspaceHost } from './sketch-workspace.jsx'
import { attachImageFiles, appendImagePrompt } from './image-composer.js'
import { createSketchTrigger, createImageTrigger } from './sketch-trigger.js'
import { dictionaries } from './client-languages.js'
import { STYLE } from './client-styles.js'
import { createAnnotatedImageReference } from './image-edit-reference.js'
import { DeferredImageViewer } from './client-deferred-image-viewer.jsx'
import { SubscriptionImageViewerService } from './subscription-image-viewer.js'
import { createPreferenceController } from './preference-controller.js'
import { createSessionPreferenceController } from './client-session-preferences.js'
import { createDefaultModelController } from './default-model-controller.js'
import { createAccountStatusController } from './account-status-controller.js'
import { NS, CHANNEL, unwrap, QUICK_QUOTA_REFRESH_EVENT, QUOTA_PREFERENCE_EVENT } from './client-shared.js'
import { createSubscriptionRpcClient } from './rpc-contract.js'
import { CodexComposerQuota } from './client-composer-quota.jsx'
import { CodexSpeedShortcut } from './client-speed-shortcut.jsx'
import { CodexModelOptionsOverlay, CodexNativeModelOptions, CodexModelLabel, createModelOptionsMenu } from './client-model-select.jsx'
import { registerModelPickerExtensions } from './client-model-picker-slot.js'
import { quotaUsageController } from './client-quota.jsx'
import { VoiceCallButton } from './client-voice-call.jsx'
import { CodexSection, ProjectAction } from './client-section.jsx'
import { CONNECTOR_CSS, registerConnectorMenu } from './client-connector-routing.jsx'
import { registerSubscriptionSettings, subscriptionSettingsOpener } from './subscription-settings-entry.js'
import { registerOptionalKeyedSlot, registerOptionalSingleSlot } from './client-optional-slot.js'
import { createClientIncidentDiagnostics } from './client-incident-diagnostics.js'
import { createHostDiagnostics } from './diagnostic-host.js'
import { restoreVoiceConversation } from './voice-browser.js'
import { ComposerPrediction, PREDICTION_CSS } from './client-predictions.jsx'

export const inject = [
  'slots', 'locale', 'connection', 'remote', 'modelDirectories', 'conversation', 'uiConversation', 'sessions',
]

// Keep DSH's model picker and its child label slot together. Subscription-only actions use the additive right slot.
function ComposerRight(props) {
  const { sessionId, optionsMenu } = props
  const activity = useRef(null)
  const prefs = usePreferenceSnapshot(props.preference)
  const nativeEnabled = prefs.subagentBackend === 'codex'
  useLayoutEffect(() => () => optionsMenu.clearSession(sessionId), [optionsMenu, sessionId])
  return <DateTimeContext.Provider value={prefs}>
    {sessionId && props.available && prefs.skydiveWindows && prefs.skydive === 'on' && prefs.skydiveWindowsMode === 'direct'
      && <SkydivePrompt key={'sky:' + sessionId} {...props} />}
    <TaskActivity nativeEnabled={nativeEnabled} activity={activity} key={sessionId} {...props} />
    <SleepCounter {...props} />
    <CodexComposerQuota {...props} activity={activity} />
    <VoiceCallButton {...props} />
    <CodexSpeedShortcut {...props} />
  </DateTimeContext.Provider>
}

export function apply(ctx) {
  if (new URL(window.location.href).searchParams.has('codexVoiceSession')) ctx.inject(['uiWorkspace', 'sessions'], scope => scope.effect(() => {
    const sessions = scope.get('sessions'), controller = new AbortController()
    let attempted = false
    const restore = () => {
      if (attempted || (typeof sessions.list?.getSnapshot === 'function' && sessions.list.getSnapshot().phase !== 'ready')) return
      attempted = true
      void restoreVoiceConversation({ href: window.location.href, workspace: scope.get('uiWorkspace'), history: window.history, sessions, signal: controller.signal }).catch(() => { /* retain an unavailable target for a deliberate retry */ })
    }
    const unsubscribe = sessions.list?.subscribe?.(restore) ?? (() => {})
    restore()
    return () => { controller.abort(); unsubscribe() }
  }, 'codex-subscription: browser voice conversation'))
  const incidents = createClientIncidentDiagnostics()
  const diagnostics = createHostDiagnostics(incidents)
  ctx.effect(() => diagnostics.register(ctx.slots), 'codex-subscription: host inspection')
  const imageViewer = new SubscriptionImageViewerService()
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'codex-subscription: copy')
  ctx.effect(() => {
    const tag = document.createElement('style')
    tag.dataset.plugin = 'dsh-codex-subscription'
    tag.textContent = STYLE + IMAGE_PREVIEWS_CSS + PREDICTION_CSS + CONNECTOR_CSS
    document.head.append(tag)
    return () => tag.remove()
  }, 'codex-subscription: style')
  const rpc = createSubscriptionRpcClient(ctx.get('connection').rpc, incidents)
  const nativeActivity = createNativeActivity(rpc)
  const preference = createPreferenceController(rpc)
  const sessionPreferences = createSessionPreferenceController(rpc)
  const optionsMenu = createModelOptionsMenu()
  const quotaUsage = quotaUsageController(rpc)
  ctx.effect(() => {
    let mode = preference.getSnapshot().quickQuotaMode
    return preference.subscribe(() => {
      const next = preference.getSnapshot().quickQuotaMode
      if (next !== mode) {
        mode = next
        quotaUsage.invalidate({ preserveUsage: true })
        window.dispatchEvent(new Event(QUOTA_PREFERENCE_EVENT))
      }
    })
  }, 'codex-subscription: quota preference snapshot')
  const defaultModel = createDefaultModelController(rpc)
  ctx.effect(() => {
    let previous = JSON.stringify(preference.getSnapshot(), (key,value) => key.startsWith('image') || key === '' ? value : undefined)
    return preference.subscribe(() => {
      const next = JSON.stringify(preference.getSnapshot(), (key,value) => key.startsWith('image') || key === '' ? value : undefined)
      if (next !== previous) imageViewer.close()
      previous = next
    })
  }, 'codex-subscription: image controls')
  const accountStatus = createAccountStatusController(rpc)
  ctx.effect(() => {
    void preference.load()
    void accountStatus.load()
    const disposeReset = ctx.on('connection/reset', () => {
      optionsMenu.set(undefined)
      sessionPreferences.reload()
      window.dispatchEvent(new Event(QUICK_QUOTA_REFRESH_EVENT))
      void preference.load()
      void preference.refreshModels()
      void accountStatus.reload()
    })
    return () => {
      disposeReset?.()
      optionsMenu.set(undefined)
      sessionPreferences.dispose()
      preference.dispose()
      defaultModel.dispose()
      accountStatus.dispose()
    }
  }, 'codex-subscription: preferences and account status')
  const t = ctx.locale.bind(NS)
  installNativeBadges(ctx, rpc, t)
  registerSubscriptionSettings(ctx, { preference, rpc, accountStatus, t, diagnostics, defaultModel, webSettingsContext: ctx }, CodexSection, ProjectAction)
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'codex-subscription-model-options', inject: () => ({ optionsMenu }),
  }, CodexModelOptionsOverlay))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'codex-subscription-image-viewer', order: 20,
    inject: () => ({ service: imageViewer, t }),
  }, DeferredImageViewer))
  const sessions = ctx.get('sessions')
  // The quota readout and the voice button sit in the composer's right slot. They register on the root context, like the
  // composer's other entries, so DSH's composer always finds them (a session scope can be a different slot registry).
  const rootDirectories = ctx.get('modelDirectories')
  // The host's directory service reads remote.session from the context that asked for it; the root context does not inject it,
  // so once the session-scoped install below has run, its instance is the one to use.
  let scopedDirectories
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'codex-subscription-quota', order: 15,
    locale: NS,
    inject: sessionId => ({
      sessionId,
      sessionPreferences,
      optionsMenu,
      available: sessions.subagentAddress(sessionId) === undefined,
      preference,
      rpc: rpc,
      nativeActivity,
      t,
      openSettings: subscriptionSettingsOpener(ctx),
      directory: (scopedDirectories ?? rootDirectories).directoryFor(sessionId).store,
    }),
  }, ComposerRight))
  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay', id: 'codex-subscription-prediction', order: 20,
    inject: sessionId => ({ sessionId, preference, rpc, t, accountStatus,
      directory: (scopedDirectories ?? rootDirectories).directoryFor(sessionId).store,
    }),
  }, ComposerPrediction))
  const installDirectorySlots = scope => {
    scope.effect(() => diagnostics.register(scope.slots), 'codex-subscription: scoped host inspection')
    const modelDirectories = scope.get('modelDirectories')
    scopedDirectories = modelDirectories
    scope.effect(() => () => { if (scopedDirectories === modelDirectories) scopedDirectories = undefined }, 'codex-subscription: scoped model directories')
    registerConnectorMenu(scope.slots, sessionId => ({
      rpc, sessionId, t, preference, available: sessions.subagentAddress(sessionId) === undefined,
      directory: modelDirectories.directoryFor(sessionId).store,
    }))
    registerModelPickerExtensions(scope.slots, preference, sessionId => {
      const directory = modelDirectories.directoryFor(sessionId)
      const available = sessions.subagentAddress(sessionId) === undefined
      return {
        rpc, sessionId, sessionPreferences, available, directory: directory.store, preference, t, optionsMenu, resolveText: text => ctx.locale.resolveText(text),
      }
    }, CodexNativeModelOptions, CodexModelLabel)
  }
  if (ctx.get('remote.session') === undefined) installDirectorySlots(ctx)
  else ctx.inject(['remote.session'], installDirectorySlots)
  const conversation = ctx.get('conversation')
  const uiConversation = ctx.get('uiConversation')
  const sketchOpeners = createSessionOpeners()
  const sketchSessions = createSketchSessionRegistry()
  const sketchWorkspaces = createSketchWorkspaceRegistry()
  const lifetime = new AbortController()
  ctx.effect(() => () => { lifetime.abort(); imageViewer.close(); sketchOpeners.clear(); sketchSessions.dispose() }, 'codex-subscription: sketch sessions')
  ctx.inject(['inputTriggers'], triggerContext => triggerContext.effect(() => triggerContext.get('inputTriggers').registerSource(createSketchTrigger({
    name: () => t('triggerSketchName'), description: () => t('triggerSketchHint'),
    enabled: () => { const value = preference.getSnapshot(); return value.imageSketchAgent && value.imageSketch && value.imageEditing },
    consume: (sessionId, span) => {
      const actx = sessions.scope(sessionId)
      return sketchWorkspaces.visible(sessionId) && actx?.bail(actx, 'slash/input-insert-text', { text: '@sketch ', span }) === true
    },
  })), 'codex-subscription: Sketch trigger'))
  ctx.inject(['inputTriggers'], triggerContext => triggerContext.effect(() => triggerContext.get('inputTriggers').registerSource(createImageTrigger({
    name: () => t('triggerImageName'), description: () => t('triggerImageHint'),
    enabled: () => { const value = preference.getSnapshot(); return value.imageShortcut && (value.imageGeneration || value.imageEditing) },
    open: () => {},
    consume: (sessionId, span) => {
      const actx = sessions.scope(sessionId)
      return sketchWorkspaces.visible(sessionId) && actx?.bail(actx, 'slash/input-insert-text', { text: t('imageInlinePrompt'), span }) === true
    },
  })), 'codex-subscription: Image trigger'))
  const sessionInput = sessionId => {
    const actx = sessions.scope(sessionId)
    if (!actx || !conversation.input?.for) throw new Error('Image composer is unavailable')
    return conversation.input.for(actx)
  }
  const openSketchImage = sessionId => async (src, name) => {
    const settings = preference.getSnapshot(), open = sketchOpeners.get(sessionId)
    if (!settings.imageSketch || !settings.imageEditing || !open || !sketchWorkspaces.visible(sessionId)) throw Error('Sketch unavailable')
    const response = await fetch(src, { signal: lifetime.signal })
    if (!response.ok) throw Error('Image unavailable')
    const blob = await response.blob()
    if (blob.size > 20 * 1024 * 1024) throw Error('Image too large')
    lifetime.signal.throwIfAborted()
    const liveOpen = sketchOpeners.get(sessionId)
    if (!liveOpen || !sketchWorkspaces.visible(sessionId) || !preference.getSnapshot().imageSketch || !preference.getSnapshot().imageEditing) throw Error('Sketch unavailable')
    imageViewer.close()
    liveOpen('sketch', document.activeElement, new File([blob], name || 'image.png', {type:blob.type || 'image/png'}))
  }
  const attachForEdit = sessionId => async (src, filename, draft, annotations = [], referenceName, sourceInDraft = false, extraFiles, operation = {}) => {
    // Official image tools pass their own files (possibly none) and always carry an instruction.
    const tool = Array.isArray(extraFiles)
    if (!preference.getSnapshot().imageEditing) throw new Error('Image editing is disabled')
    return withComposerSession(sessions, sessionId, async actx => {
      const signal = operation.signal ? AbortSignal.any([lifetime.signal, operation.signal]) : lifetime.signal
      signal.throwIfAborted()
      const blob = typeof src === 'function' ? await src({ signal }) : await fetch(src, { signal }).then(response => {
        if (!response.ok) throw new Error('Could not read generated image')
        return response.blob()
      })
      signal.throwIfAborted()
      const files = sourceInDraft ? [] : [new File([blob], filename, { type: blob.type || 'image/png' })]
      if (annotations.length > 0) {
        const reference = await createAnnotatedImageReference(blob, annotations)
        files.push(new File([reference], referenceName, { type: 'image/png' }))
      }
      if (tool) files.push(...extraFiles)
      signal.throwIfAborted()
      const input = conversation.input.for(actx)
      if (!preference.getSnapshot().imageEditing) throw new Error('Image editing is disabled')
      const ids = input.state.getSnapshot().attachmentIds
      if (operation.ordered) {
        const current = input.state.getSnapshot()
        if (!Array.isArray(ids) || ids.length || current.phase !== 'plain' || current.occurrences?.length)
          throw Object.assign(Error('Composer has attachments'),{code:'DRAFT_OCCUPIED'})
      }
      if (operation.sourceId && Array.isArray(ids) && !ids.includes(operation.sourceId)) throw new Error('The source attachment was removed')
      if (files.length) attachImageFiles(conversation, input, files, sessionId, { uploadImages: sessions.subagentAddress(sessionId) === undefined })
      openComposerSession(sessions, ctx.get('uiWorkspace'), sessionId)
      // Preserve text typed while the asynchronous image preparation ran.
      if (sourceInDraft && !annotations.length && !tool) return
      if (!input.state.getSnapshot().draft.trim()) input.setDraft(draft)
      else if (annotations.length || tool) {
        if (!input.state.getSnapshot().occurrences?.length) appendImagePrompt(input, draft)
        else input.notify('info', draft)
      }
    })
  }
  const nativeAttachments = () => nativeComposerAttachments(ctx.slots.entries('conversation.input.attachments'), ComposerImagePreviews)
  const watchNativeAttachments = callback => ctx.slots.subscribe('conversation.input.attachments',callback)
  const nativeTranslate = ctx.locale.bind('conversation')
  // Use the host's attachment presentation slots; restore its own renderer when
  // enhancement is off. Intake, validation and draft ownership stay with DSH.
  for (const [name, component] of [
    ['conversation.input.attachments', ComposerImagePreviews],
    ['conversation.chat.message.images', MessageImagePreviews],
    ['conversation.chat.user.images', MessageImagePreviews],
    ['tool.call.images', MessageImagePreviews],
    ['conversation.trajectory.images', MessageImagePreviews],
  ]) registerOptionalSingleSlot(ctx.slots, {
    name, priority: -10,
    inject: sessionId => ({ preference, t, sessionId,
        directory: component === ComposerImagePreviews ? draftModelDirectory(sessionId, scopedDirectories ?? rootDirectories) : undefined,
        nativeAttachments, watchNativeAttachments, nativeTranslate, service: imageViewer, openSketchImage: openSketchImage(sessionId), attachForEdit: attachForEdit(sessionId) }),
  }, component, () => needsSubscriptionImageEnhancement(preference.getSnapshot()) && (component !== ComposerImagePreviews || nativeAttachments()), sync => preference.subscribe(sync), incidents)
  const attachSketch = (sessionId, blob) => {
    const current = preference.getSnapshot()
    if (!current.imageSketch || !current.imageEditing) throw new Error('Sketch editing is disabled')
    attachImageFiles(conversation, sessionInput(sessionId), [new File([blob], 'sketch-reference.png', { type: 'image/png' })], sessionId, { uploadImages: sessions.subagentAddress(sessionId) === undefined })
  }
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'codex-sketch-workspaces', order: 21,
    inject: () => ({ preference, rpc, t, workspaces: sketchWorkspaces, sketchSessions, openers: sketchOpeners, attachSketch }),
  }, SketchWorkspaceHost))
  const openSketch = (id, source) => sketchOpeners.get(id)?.('sketch', source)
  ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
    name: 'conversation.input.left', id: 'codex-image-workspace', order: 30,
    inject: sessionId => ({ preference, t, sessionId, workspaces: sketchWorkspaces, openSketch }),
  }, ImageWorkspace))
  ctx.effect(() => uiConversation.events.register(soundConversationNode), 'codex-subscription: Sound player')
  registerOptionalKeyedSlot(ctx.slots, {
    name: 'conversation.chat.node', key: soundConversationNode.kind,
    inject: sessionId => ({ sessionId, rpc, t }),
  }, SoundOutput, incidents)
  const imageProps = sessionId => ({
      sessionId,
      rpc: rpc,
      t,
      preference,
      loadImage: attachment => uiConversation.imageUrl(sessionId, attachment),
      getImageViewer: () => {
        try {
          return ctx.get('nativeImageViewer')
        } catch {
          return undefined
        }
      },
      getInternalImageViewer: () => imageViewer,
      openSketchImage: openSketchImage(sessionId),
      attachForEdit: attachForEdit(sessionId),
  })
  ctx.effect(() => uiConversation.events.register(imageConversationNode), 'codex-subscription: image results in chat')
  registerOptionalKeyedSlot(ctx.slots, {
    name: 'conversation.chat.node', key: 'codex-image-output', inject: imageProps,
  }, CodexImageOutput, incidents)
  registerOptionalKeyedSlot(ctx.slots, {
    name: 'tool.call.toolview', key: 'codex_image_generate', locale: NS,
    inject: imageProps,
  }, CodexImageToolRow, incidents)
}

function installNativeBadges(ctx, rpc, t) {
  ctx.inject(['betterSidebar'], scope => scope.effect(() => {
    const sidebar = scope.get('betterSidebar')
    if (typeof sidebar?.registerAgentCardBadge !== 'function') return () => {}
    const store = createNativeBadgeStore(rpc)
    function CodexBadge({ sessionId }) {
      const subscribe = useCallback(fn => store.subscribe(sessionId, fn), [sessionId])
      const view = nativeBadgeView(useSyncExternalStore(subscribe, () => store.read(sessionId)), t)
      if (!view) return null
      return <span title={view.title} aria-label={view.title} style={{
        display: 'inline-block', fontSize: 10, lineHeight: 1, fontVariantNumeric: 'tabular-nums',
        fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: view.color,
      }}>{view.text}</span>
    }
    try {
      const unregister = sidebar.registerAgentCardBadge({ id: 'codex-subscription-status', Component: CodexBadge })
      return () => { store.dispose(); unregister() }
    } catch {
      store.dispose()
      console.warn('Codex task badges unavailable; use the composer button')
      return () => {}
    }
  }, 'Codex subscription: task card status'))
}
