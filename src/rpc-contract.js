export const CHANNEL = '/codex-subscription'
export const QUICK_QUOTA_REFRESH_EVENT = 'dsh-codex-subscription:refresh-quick-quota'
export const QUOTA_PREFERENCE_EVENT = 'codex-subscription:quota-preference'
export const INFERENCE_ACCOUNT_CHANGED_EVENT = 'codex-subscription:inference-account'
export const USAGE_LOADED_EVENT = 'codex-subscription:usage-loaded'
export const RPC_ENDPOINTS = Object.freeze([
  'status', 'login/start', 'login/status', 'login/submit', 'login/cancel', 'logout',
  'account/select', 'account/remove', 'proxy/status', 'proxy/save', 'proxy/test', 'usage', 'usage/session', 'usage/accounts', 'usage/probe', 'usage/history', 'usage/profile', 'diagnostics',
  'preferences/status', 'preferences/models', 'preferences/update',
  'account/alias',
  'account/routing',
  'connectors/routing',
  'default-model/status', 'default-model/select', 'default-model/reset',
  'predictions/generate', 'predictions/models',
  'runtime/status', 'runtime/install', 'runtime/remove', 'runtime/cancel',
  'storage/originals', 'activity/web', 'subagent/check', 'activity/status', 'image/recover', 'activity/cancel-wait',
  'activity/native', 'activity/native-badges', 'activity/native-stop', 'activity/native-result',
  'persistent/status', 'persistent/wake', 'skydive/check', 'skydive/pending', 'skydive/offer', 'skydive/finish',
  'storage/status', 'storage/clear-forecast',
  'voice/start', 'voice/stop', 'voice/status', 'voice/playback', 'voice/preview', 'voice/catalog',
  'voice/native/probe', 'voice/native/start', 'voice/native/status', 'voice/native/control', 'voice/native/stop',
  'remote/status', 'remote/enable', 'remote/disable', 'remote/pair', 'remote/pair-status', 'remote/clients', 'remote/revoke',
  'reset-credit/inspect', 'reset-credit/prepare', 'reset-credit/consume',
  'image/original/chunk', 'sound/chunk',
  'sketch/connect', 'sketch/poll', 'sketch/claim', 'sketch/result', 'sketch/disconnect',
])

// Components use a plugin-scoped client; DSH owns transport and authentication.
export function createSubscriptionRpcClient(transport, incidents) {
  return Object.freeze({
    call(channel, endpoint, payload, signal) {
      if (channel !== CHANNEL || !RPC_ENDPOINTS.includes(endpoint)) throw new Error('Invalid subscription RPC target')
      const send = () => transport.call('/api', `codex-subscription/${endpoint}`, payload, signal)
      return incidents ? incidents.observeRpc(endpoint, send, signal) : send()
    },
  })
}

export function unwrap(response) {
  if (!response?.ok) {
    const error = new Error(response?.error?.message ?? 'Codex RPC failed')
    if (typeof response?.error?.code === 'string') error.code = response.error.code
    throw error
  }
  return response.value
}
