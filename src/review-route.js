// Summarize routing decisions only. No prompt, pending tool, session, or raw
// provider exception crosses the settings or diagnostics boundary.
export function safeReviewRoute(value) {
  if (!['official','session','fallback'].includes(value?.mode)) return undefined
  const label = id => typeof id === 'string' && /^(?:codex-auto-review|gpt-(?:[0-9](?:[.][0-9])?|reserve)(?:-(?:astra|sol|codex|spark|mini|nano|pro))*)$/u.test(id) ? id : '…'
  return { mode:value.mode, original:label(value.original), target:label(value.target) }
}
