import { randomUUID } from 'node:crypto'
import { USER_AGENT } from './version.js'

const failed = () => new Error('Skydive did not confirm a read-only result. Check window permission, account access and compatibility. Do not retry automatically.')
const description = { type: 'skydive', frame_telemetry: true, computer: {
  platform: 'windows', reasoning_effort: 'medium', drawing: { supported: ['ink','annotations.clear'] },
  previews: ['label_text'], timing: { sleep_mode: 'relative', client_monotonic: true, client_action_freshness: true },
} }

// The browser owns the selected video track. Only the host can exchange one
// approved offer, on the original account, against this fixed endpoint.
export async function skydiveAnswer(sdp, credential, fetch, signal) {
  if (!credential?.access || !credential.accountId || typeof sdp !== 'string' || sdp.length > 65536 ||
    !sdp.startsWith('v=0') || !/^m=video /m.test(sdp) || !/^m=application /m.test(sdp)) throw failed()
  signal.throwIfAborted()
  const response = await fetch('https://chatgpt.com/realtime/sd', {
    method: 'POST', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + credential.access,
      'ChatGPT-Account-Id': credential.accountId, 'User-Agent': `${USER_AGENT} (Windows) SkydiveEvents/1` },
    body: JSON.stringify({ session: description, transport: { type: 'webrtc', dcid: 0, sdp } }),
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new Error([401,403].includes(response.status) ? 'Skydive account access denied' :
      response.status === 429 ? 'Skydive usage limit reached' : 'Incompatible Skydive service')
  }
  const { transport } = await response.json()
  if (!['webrtc','answer'].includes(transport?.type) || typeof transport.sdp !== 'string' || !transport.sdp.startsWith('v=0') ||
    transport.sdp.length > 65536) throw failed()
  return transport.sdp
}

export function createDirectSkydive({ identity, exchange, enabled }) {
  let pending
  function current(sessionId) {
    if (!pending || pending.session.id !== sessionId) return
    if (!enabled() || pending.account !== identity(pending.session)) {
      pending.finish()
      return
    }
    return pending
  }
  return {
    run(session, task, signal) {
      signal.throwIfAborted()
      const account = identity(session)
      if (pending || !enabled() || !session.id || !account) throw failed()
      return new Promise((resolve,reject) => {
        const controller = new AbortController()
        const stop = () => finish()
        const timer = setTimeout(stop, 110000)
        function finish(text, reason) {
          if (pending?.finish !== finish) return
          pending = undefined
          clearTimeout(timer)
          signal.removeEventListener('abort', stop)
          controller.abort()
          if (text) resolve({ state: 'completed', mode: 'window-read-only', text })
          else reject(reason ?? failed())
        }
        pending = { session, account, task, id: randomUUID(), controller, finish }
        signal.addEventListener('abort', stop, { once:true })
      })
    },
    status({sessionId}) {
      const p = current(sessionId)
      return p ? { id:p.id, task:p.task, claimed:!!p.claimed } : null
    },
    async offer({sessionId,id,sdp}, signal) {
      const p = current(sessionId)
      if (!p || p.id !== id || p.claimed) throw failed()
      p.claimed = true
      const lifetime = AbortSignal.any([signal, p.controller.signal, AbortSignal.timeout(20000)])
      try {
        const answer = await exchange(p.account,sdp,lifetime)
        lifetime.throwIfAborted()
        if (current(sessionId) !== p) throw failed()
        p.connected = true
        return answer
      } catch (error) {
        p.finish(undefined, /^Skydive (account access denied|usage limit reached)$/.test(error?.message) ? error : failed())
        throw failed()
      }
    },
    finish({sessionId,id,text}) {
      const p = current(sessionId)
      if (!p || p.id !== id) return false
      p.finish(p.connected && typeof text === 'string' && text.length <= 4096 ? text.trim() : '')
      return true
    },
  }
}
