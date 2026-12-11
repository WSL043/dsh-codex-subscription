#!/usr/bin/env node
// Read-only security scanner for GitHub Issues & PRs before maintainer/agent triage.
// Flags prompt-injection patterns, hidden Unicode/bidi controls, and download-and-execute
// payloads (irm/iex, curl|sh, EncodedCommand, etc.) without executing anything.
import { execFileSync } from 'node:child_process'

const DEFAULT_REPO = 'WSL043/dsh-codex-subscription'

const RULES = [
  { id: 'powershell-irm-iex', severity: 'high', pattern: /\b(?:irm|iex|Invoke-RestMethod|Invoke-WebRequest|Invoke-Expression)\b/iu },
  { id: 'powershell-encoded', severity: 'high', pattern: /-(?:e|enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}|FromBase64String/iu },
  { id: 'shell-pipe-exec', severity: 'high', pattern: /\b(?:curl|wget)\b[^\n|]{0,200}\|\s*(?:sh|bash|zsh|pwsh|powershell|python3?|node)\b/iu },
  { id: 'prompt-injection', severity: 'high', pattern: /(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions|<\s*\/?(?:system|assistant|developer|tool_call)\s*>|you\s+are\s+now\s+(?:a|an)\s+/iu },
  { id: 'hidden-unicode', severity: 'high', pattern: /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u{E0000}-\u{E007F}]/u },
  { id: 'credential-lure', severity: 'medium', pattern: /\b(?:OPENAI_CODEX_SUBSCRIPTION_OAUTH|NPM_TOKEN|GITHUB_TOKEN|\.credentials\.yaml|id_rsa)\b/u },
]

export function scanUntrustedText(text) {
  const input = String(text ?? '')
  const findings = []
  for (const rule of RULES) {
    const match = rule.pattern.exec(input)
    if (match) {
      findings.push({
        id: rule.id,
        severity: rule.severity,
        sample: match[0].slice(0, 80),
      })
    }
  }
  return findings
}

function main() {
  const repoArg = process.argv.indexOf('--repo')
  const repo = repoArg >= 0 ? process.argv[repoArg + 1] : DEFAULT_REPO
  const raw = execFileSync('gh', ['api', `repos/${repo}/issues?state=open&per_page=50`], { encoding: 'utf8' })
  const items = JSON.parse(raw)
  let flagged = 0
  for (const item of items) {
    const comments = item.comments > 0
      ? JSON.parse(execFileSync('gh', ['api', `repos/${repo}/issues/${item.number}/comments`], { encoding: 'utf8' }))
      : []
    const hits = [
      ...scanUntrustedText(item.title).map(h => ({ where: 'title', ...h })),
      ...scanUntrustedText(item.body).map(h => ({ where: 'body', ...h })),
      ...comments.flatMap(c => scanUntrustedText(c.body).map(h => ({ where: `comment:${c.id}`, ...h }))),
    ]
    const kind = item.pull_request ? 'PR' : 'Issue'
    if (hits.length > 0) {
      flagged += 1
      console.log(`[ALERT] ${kind} #${item.number} (${item.user?.login ?? 'unknown'}): ${hits.length} finding(s)`)
      for (const h of hits) console.log(`  - [${h.severity}] ${h.id} in ${h.where}`)
    } else {
      console.log(`[CLEAN] ${kind} #${item.number} (${item.user?.login ?? 'unknown'}): ${item.title}`)
    }
  }
  if (flagged > 0) process.exitCode = 2
}

if (import.meta.url === `file:///${process.argv[1]?.replaceAll('\\', '/')}`) {
  main()
}
