import { defineTool } from '@deepseek-ai/dsh-tools'
import { PREFERENCE_FIELDS } from './preference-fields.js'
import { OUTPUT_VERBOSITY_FIELD, REASONING_SUMMARY_FIELD } from './settings-contract.js'

const fields = [OUTPUT_VERBOSITY_FIELD, REASONING_SUMMARY_FIELD]
const name = 'codex_subscription_preferences'

export function createSubscriptionPreferencesTool(defaultOperation, getApproval, scopes) {
  return defineTool({
    name,
    description: 'Read the Codex subscription response preferences. Only update settings if asked. Use turn for remaining requests this turn, session for this session, defaults only when asked to change saved defaults. DSH asks for approval before saving.',
    parameters: {
      scope: { type: 'string', enum: ['turn','session','defaults'], description: 'Omit for saved defaults. Local scopes never change other sessions.' },
      action: { type: 'string', enum: ['read', 'update'], required: true, description: 'Read current settings or save new defaults.' },
      [OUTPUT_VERBOSITY_FIELD]: { type: 'string', enum: PREFERENCE_FIELDS[OUTPUT_VERBOSITY_FIELD].choices, description: 'Default answer detail on supported Codex models.' },
      [REASONING_SUMMARY_FIELD]: { type: 'string', enum: PREFERENCE_FIELDS[REASONING_SUMMARY_FIELD].choices, description: 'Default reasoning summary on supported Codex models.' },
    },
    isConcurrencySafe: args => args.action === 'read',
    async execute(args, { agent, callId, signal }) {
      signal.throwIfAborted()
      const { action, scope = 'defaults', ...patch } = args
      if (!['turn','session','defaults'].includes(scope) || (scope !== 'defaults' && !scopes)) throw Error('Invalid Codex preference scope')
      const runPreferenceOperation = scope === 'defaults' ? defaultOperation : scopes.bind(agent,scope)
      const updates = Object.entries(patch)
      if (action === 'read' ? updates.length !== 0 : action !== 'update' || updates.length === 0 ||
        updates.some(([key, value]) => !fields.includes(key) || !PREFERENCE_FIELDS[key].choices.includes(value))) {
        throw new Error('Invalid Codex subscription preference request')
      }
      if (action === 'update') {
        const approval = getApproval()
        if (typeof approval?.request !== 'function') throw new Error('DSH approval is unavailable')
        const before = await runPreferenceOperation('preferences/status', {}, signal)
        signal.throwIfAborted()
        if (!before.ok || !before.value?.writable) throw new Error('Cannot read writable Codex subscription defaults')
        const changes = updates.map(([key, value]) => key + ' · ' + before.value[key] + ' → ' + value).join('\n')
        const decision = await approval.request({ agent, callId, signal, toolName: name, reason: `${scope === 'turn' ? 'Apply only to remaining requests this turn?' : scope === 'session' ? 'Save only for this session?' :
          'Save Codex defaults? Detail applies to new sessions. Reasoning summary applies to sessions without an override.'}\n${changes}` })
        signal.throwIfAborted()
        if (decision !== 'allowed-once') throw new Error('DSH did not approve the preference change')
      }
      const result = await runPreferenceOperation(action === 'read' ? 'preferences/status' : 'preferences/update', patch, signal)
      if (!result.ok) throw new Error(result.error.message)
      return {
        ...(scope === 'defaults' ? {} : {scope}),
        outputVerbosity: result.value[OUTPUT_VERBOSITY_FIELD],
        reasoningSummary: result.value[REASONING_SUMMARY_FIELD],
        writable: result.value.writable,
        ...(result.value.liveSynced === false ? { liveSynced: false } : {}),
      }
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result) }],
    },
  })
}
