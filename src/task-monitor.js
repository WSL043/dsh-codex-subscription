import { WEBSOCKET_FAILURE_CODES } from './transport-failure.js'

// Per-plugin, ephemeral. Session and native run IDs are internal lookup keys only.
// Never store messages, attachment handles, arguments, account ids or errors.
const speed = value => ['standard','fast','ultrafast'].includes(value) ? value : undefined
const safeCount = n => Number.isSafeInteger(n) && n >= 0 ? n : 0
export function createTaskMonitor({ now = Date.now, limit = 128 } = {}) {
  const sessions = new Map()
  let sequence = 0
  function entry(id) {
    if (typeof id !== 'string' || !id) return
    if (!sessions.has(id)) {
      if (sessions.size >= limit) sessions.delete(sessions.keys().next().value)
      sessions.set(id, { children: new Map(), history: [], started: 0 })
    }
    return sessions.get(id)
  }
  function log(s, event) {
    s.history.push({ ...event, time: now() })
    if (s.history.length > 12) s.history.shift()
  }
  return {
    stream(id, reason) {
      const s = entry(id)
      if (!s) return
      const live = { phase: 'connecting', start: now(), reason: ['configured-sse','forced-sse','no-session','capacity','websocket-preferred','probe-busy','ws-cooldown','ws-probe'].includes(reason) ? reason : undefined }
      s.live = live
      return {
        headers() { if (!live.last) live.phase = 'waiting' },
        event() { live.phase = 'streaming'; live.last = now() },
        finish(status, output, transport) {
          if (s.live !== live) return
          delete s.live
          log(s, { event: status === 'failed' ? output ? 'partial' : 'failed' : status === 'cancelled' ? 'cancelled' : 'done',
            ...(WEBSOCKET_FAILURE_CODES.has(transport?.websocketFailure) ? {
            failure: transport.websocketFailure, after: transport.websocketFailurePhase === 'after-first-event'
          } : {}),
          ms: now() - live.start, reason: live.reason, last: live.last })
        },
      }
    },
    child({ parentSessionId, runId, stopReason } = {}, started) {
      if (!runId) return
      const s = started ? entry(parentSessionId) : sessions.get(parentSessionId)
      if (!s) return
      if (started) {
        if (s.children.has(runId)) return
        while (s.children.size >= 32) s.children.delete(s.children.keys().next().value)
        s.children.set(runId, { number: ++s.started, time: now(), status: 'running' })
      } else {
        const task = s.children.get(runId)
        if (task?.status !== 'running') return
        task.status = /cancel|abort|interrupt/i.test(stopReason) ? 'cancelled' : /fail|error/i.test(stopReason) ? 'failed' :
          /completed|success|stop|end.turn|done/i.test(stopReason) ? 'done' : 'ended'
        task.ms = now() - task.time
      }
    },
    delegation(id, policy) {
      const s = policy ? entry(id) : sessions.get(id)
      if (s) s.ultra = ['none','minimal','low','medium','high','xhigh','max'].includes(policy?.effectiveEffort)
        ? { effort: policy.effectiveEffort, count: safeCount(policy.tools?.length) } : undefined
    },
    speeds(id, base, parent, child) {
      const s = entry(id)
      if (s) s.speeds = [base,parent,child].map(speed)
    },
    retry(id, changed, cause) {
      const s = entry(id)
      if (s) log(s,{event:changed ? 'accountSwitch' : 'sameRetry', cause:cause === 'quota' ? 'quotaExhausted' : 'serviceBusy'})
    },
    budget(id, { window, reserved, threshold, original, kept, reused }) {
      const s = entry(id)
      if (s) s.budget = { window:safeCount(window), reserved:safeCount(reserved), threshold:safeCount(threshold),
        original:safeCount(original), kept:safeCount(kept), reused:!!reused, saved:false }
      const current = s?.budget
      return () => { if (current) current.saved = true }
    },
    audio(id, stats) {
      const s = entry(id)
      if (s) s.audio = [stats.current, stats.history].map(row=>row.slice(0,4).map(safeCount))
    },
    image(id, references) {
      const s = entry(id)
      if (!s) return
      const image = { phase:'prepare', references:safeCount(references), time:now() }
      s.image = image
      return {update(phase) {
        if (['request','decode','saving','done','failed','cancelled'].includes(phase)) image.phase = phase
      }}
    },
    wait(id, ms) {
      const s = entry(id)
      if (!s) return
      s.wait?.controller.abort()
      const wait = { controller:new AbortController(), until:now()+ms, token:++sequence }
      s.wait = wait
      log(s, {event:'quotaWait', until:wait.until})
      return { signal:wait.controller.signal, close(reason) {
        if (s.wait !== wait) return
        delete s.wait
        log(s, {event:reason === 'account' ? 'accountWake' : reason === 'reset' ? 'quotaResume' : 'quotaCancel'})
      } }
    },
    cancel(id, token) {
      const wait = sessions.get(id)?.wait
      if (!wait || wait.token !== token || wait.controller.signal.aborted) return false
      wait.controller.abort()
      return true
    },
    read(id) {
      const s = sessions.get(id)
      if (!s) return null
      const { live, wait, children, started, history, speeds, budget } = s
      return structuredClone({ live, history, speeds, budget, ultra:s.ultra, audio:s.audio, image:s.image, started, children: [...children.values()],
        wait: wait && { token:wait.token, until:wait.until } })
    },
    remove(id) { sessions.get(id)?.wait?.controller.abort(); sessions.delete(id) },
    clear() { sessions.clear() },
  }
}
