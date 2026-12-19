// Reuse the host renderer, including its session-scoped business props. Entries
// requiring a store or child-slot renderer must be left to the host machinery.
export const needsSubscriptionImageEnhancement = settings => settings.imageViewer && (settings.imageEditing || settings.imageAnnotations)

export function nativeComposerAttachments(entries, ownComponent) {
  return entries.find(entry => entry.component !== ownComponent
    && entry.locale === 'conversation' && !entry.store && !entry.children
    && (entry.inject === undefined || typeof entry.inject === 'function'))
}

// DSH mounts the attachment slot before a session exists (session-maybe).
// Only the composer needs model capabilities. Other viewer slots must not
// resolve a model directory while displaying an existing attachment.
export function draftModelDirectory(sessionId, directories) {
  if (typeof sessionId !== 'string' || !sessionId) return undefined
  try { return directories?.directoryFor(sessionId)?.store } catch { return undefined }
}

export function nativeComposerProps(entry, props, translate) {
  return { ...props, ...entry.inject?.(props.sessionId), t: translate }
}
