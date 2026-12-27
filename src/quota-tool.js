import { defineTool } from '@deepseek-ai/dsh-tools'

// Only expose ordinary Codex windows. The RPC also carries account identifiers,
// plan details, credits and unrelated limits that do not belong in model context.
function summary({ fetchedAt, rateLimits }) {
  const windows = rateLimits.find(limit => limit.id === 'codex')?.windows ?? []
  return {
    fetchedAt: new Date(fetchedAt).toISOString(),
    windows: windows.map(({ windowSeconds, remainingPercent, resetsAt }) => {
      if (!Number.isSafeInteger(windowSeconds) || windowSeconds <= 0
        || !Number.isFinite(remainingPercent) || remainingPercent < 0 || remainingPercent > 100) {
        throw new Error('Invalid Codex quota window')
      }
      return {
        windowSeconds, remainingPercent,
        ...(resetsAt === undefined ? {} : { resetsAt: new Date(resetsAt * 1000).toISOString() }),
      }
    }),
  }
}

function matchesTarget({ mode, accountId }, target) {
  if (mode === 'global') return target === ''
  return mode === 'pinned' && typeof target === 'string' && target.length > 0 && target === accountId
}

export function createCodexQuotaTool({ rpc, liveSession, quotaTarget, epoch = () => 0, allowed }) {
  return defineTool({
    name: 'codex_quota',
    description: 'Read remaining Codex quota for this conversation’s inference account. Returns window lengths in seconds, remaining percentages, optional reset times and the reading time (UTC). Empty windows mean no quota data was reported.',
    parameters: {},
    isConcurrencySafe: () => true,
    async execute(args, { agent, signal }) {
      signal.throwIfAborted()
      if (Object.keys(args).length) throw new Error('codex_quota takes no arguments')
      const session = agent?.session
      const sessionId = session?.id
      const current = () => sessionId && liveSession(sessionId) === session && allowed(session)
      if (!current()) throw new Error('Codex quota is unavailable for this session')
      try {
        const revision = epoch()
        const result = await rpc('usage/session', { sessionId }, signal)
        signal.throwIfAborted()
        if (!result.ok) throw new Error('Quota unavailable')
        // Recheck the local routing preference in case the user changed the pin
        // while the shared usage reader was waiting for a response.
        const target = await quotaTarget(sessionId, signal)
        signal.throwIfAborted()
        if (!current() || (result.value.mode === 'global' && revision !== epoch()) || !matchesTarget(result.value, target)) throw new Error('Session changed')
        return summary(result.value.usage)
      } catch {
        signal.throwIfAborted()
        throw new Error('Could not read Codex quota for this session')
      }
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result) }],
    },
  })
}
