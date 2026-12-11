// Pure text helpers shared by the server log and the settings page (no Node built-ins here).
const MAX_MESSAGE = 300
// Fast-path guard: if none of these sensitive delimiters/tokens appear, skip all 12 redaction regexes.
const SENSITIVE_HINT = /bearer\s|eyJ|sk[_-]|acct_|https?:|socks5h?:|@|[:=]|[/\\]|[0-9a-f]{32}|[A-Za-z0-9_-]{40}/iu

export function sanitizeLogText(value) {
  let text = typeof value === 'string' ? value : String(value?.message ?? value ?? '')
  if (SENSITIVE_HINT.test(text)) {
    text = text
      .replace(/Bearer\s+[\w.~+/=-]+/giu, 'Bearer ***')
      .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?/gu, '***')
      .replace(/\b(?:sk|acct)_[A-Za-z0-9_-]{8,}\b|\bsk-[A-Za-z0-9_-]{16,}\b/gu, '***')
      .replace(/\b(token|access_token|refresh_token|id_token|code|key|secret|password|authorization|chatgpt_account_id|account_id|api_key|x-api-key)\s*([:=])\s*[^\s&"',;]+/giu, '$1$2***')
      .replace(/(["']?(?:access|refresh|id)_?token["']?\s*[:=]\s*)["'][^"']+["']/giu, '$1"***"')
      .replace(/((?:https?|socks5h?):\/\/)[^/\s"'<>@]+@/giu, '$1***@')
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu, '***@***')
      .replace(/https?:\/\/[^\s"'<>)]+/giu, url => url.split(/[?#]/u)[0])
      .replace(/[A-Za-z]:[\\/]Users[\\/][^\\/\s"']+/gu, '~')
      .replace(/\/(?:home|Users)\/[^/\s"']+/gu, '~')
      .replace(/\b[0-9a-f]{32,}\b/giu, '***')
      .replace(/\b[A-Za-z0-9_-]{40,}\b/gu, '***')
  }
  text = text.replace(/\s+/gu, ' ').trim()
  return text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE)}…` : text
}

export function formatLogLine(entry) {
  const stamp = new Date(entry.time).toISOString().replace('T', ' ').slice(0, 19)
  const repeat = entry.count > 1 ? ` (x${entry.count})` : ''
  return `${stamp} ${entry.level.toUpperCase().padEnd(5)} [${entry.area}] ${entry.message}${entry.detail ? ` — ${entry.detail}` : ''}${repeat}`
}
