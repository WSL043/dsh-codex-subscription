import { countActivity, recordActivity } from './activity-summary.js'
import { defineTool } from '@deepseek-ai/dsh-tools'

const name = 'codex_sleep'
const inactive = 'codex_sleep requires a live Persistent root agent'

/** Keep the definition stable across step capture, policy checks and dispatch. */
export function installPersistentSleep(ctx, isActive, monitor) {
  const tools = typeof ctx.get === 'function' ? ctx.get('tools') : ctx.tools
  const dynamic = typeof tools?.include === 'function'
  const conditional = typeof tools?.register === 'function' && typeof tools.resolve === 'function'
  if (typeof tools?.guard !== 'function' || typeof ctx.on !== 'function' || (!dynamic && !conditional)) return () => {}

  let disposed = false
  const pending = new Set()
  const active = (agent, executing = true) => !disposed && !!agent?.inbox && isActive(agent, executing)
  const tool = defineTool({
    name,
    description: 'Wait in the current turn. Returns input immediately for pending or new input, otherwise elapsed. When called through run_code, stay below its timeout including overhead.',
    parameters: { seconds: { type: 'integer', required: true, description: 'Seconds to wait (1–86400).' } },
    host: 'independent',
    isConcurrencySafe: () => false,
    async execute({ seconds }, { agent, signal }) {
      signal.throwIfAborted()
      if (!active(agent)) throw new Error(inactive)
      if (seconds < 1 || seconds > 86400) throw new RangeError('seconds must be between 1 and 86400')
      if (agent.inbox.nextStep.length || agent.inbox.nextTurn.length) return 'input'

      const { promise, resolve, reject } = Promise.withResolvers()
      const wait = { agent, resolve, reject }
      const start = Date.now()
      let manual = false
      const finish = monitor?.begin(agent, seconds, () => { manual = true; resolve('input') })
      const abort = () => reject(signal.reason)
      const timer = setTimeout(resolve, seconds * 1000, 'elapsed')
      countActivity('persistent')
      pending.add(wait)
      signal.addEventListener('abort', abort, { once: true })
      try {
        const reason = await promise
        signal.throwIfAborted()
        if (!active(agent)) throw new Error(inactive)
        recordActivity(reason === 'elapsed' ? 'persistentTimer' : manual ? 'persistentWake' : 'persistentInput', Date.now()-start)
        return reason
      } catch (error) {
        recordActivity(signal.aborted ? 'persistentCancel' : 'persistentExit', Date.now()-start)
        throw error
      } finally {
        finish?.()
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        pending.delete(wait)
      }
    },
    output: {
      schema: { type: 'string', enum: ['input', 'elapsed'] },
      render: (_args, text) => [{ type: 'text', text }],
    },
  })

  // DSH 0.3 reads included registries per scope; the unscoped catalog lists all
  // definitions for policy validation. DSH 0.2 resolves conditions per step.
  const visible = scope => scope === undefined || active(scope, false)
  const remove = dynamic ? tools.include({
    get: (key, scope) => key === name && visible(scope) ? tool : undefined,
    getAll: scope => visible(scope) ? [tool] : [],
  }) : tools.register(tool, { when: ({ agent }) => active(agent, false) })
  const unguard = tools.guard(exec => exec.name === name && !active(exec.agent) ? inactive : undefined)
  const unlisten = ctx.on('agent/inbox/inserted', ({ agent }) => {
    for (const wait of pending) if (wait.agent === agent) wait.resolve('input')
  })
  return () => {
    if (disposed) return
    disposed = true
    for (const wait of pending) wait.reject(new Error(inactive))
    unlisten(); unguard(); remove()
  }
}
