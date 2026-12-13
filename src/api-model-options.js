// The Models endpoint returns membership, not processing tiers. Use the public API lists,
// not Codex subscription metadata. Unknown releases stay on Standard until documented.
// https://openai.com/api-fast-mode/ · https://developers.openai.com/api/docs/guides/ultrafast-mode
const ultrafast = new Set(['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-astra', 'gpt-6.1-sol'])
const fast = new Set([
  ...ultrafast, 'gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6-sol', 'gpt-6-luna',
  'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.5', 'gpt-5.4-mini', 'gpt-5.4',
  'gpt-5.2', 'gpt-5.1', 'gpt-5', 'gpt-5-mini', 'gpt-5.1-codex', 'gpt-5-codex',
  'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano', 'gpt-4o', 'gpt-4o-mini', 'o3', 'o4-mini',
])
const release = id => typeof id === 'string' ? id.replace(/-\d{4}-\d{2}-\d{2}$/u, '') : undefined
export const supportsApiFastMode = id => fast.has(release(id))
export const supportsApiUltrafastMode = id => ultrafast.has(release(id))
export const supportsApiVerbosity = id => /^gpt-[5-9](?:[.-]|$)/u.test(id)

/** Explicit Standard avoids inheriting a paid project default; never silently upgrade a tier. */
export function apiServiceTier(id, speed) {
  if (speed === 'ultrafast' && supportsApiUltrafastMode(id)) return 'ultrafast'
  if (speed === 'fast' && supportsApiFastMode(id)) return 'priority'
  return 'default'
}
