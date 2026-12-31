import { Hint, SettingsLabel } from './client-hint.jsx'
import { useEffect, useRef, useState } from 'react'
import { create as createQr } from 'qrcode/lib/core/qrcode.js'
import { Button, Switch } from './client-primitives.jsx'
import { CHANNEL } from './rpc-contract.js'
import { useDateTime } from './client-date-time.js'

const PAIR_URL = 'https://chatgpt.com/codex/pair?pairing_code='
const STATUS_KEYS = { connected: 'remoteConnected', connecting: 'remoteConnecting', waiting: 'remoteWaiting', error: 'remoteError', stopped: 'remoteStopped' }
const MARGIN = 2

// Only the encoder is imported: the package's own renderers pull in Node's fs.
function Qr({ value, label }) {
  let modules
  try { modules = createQr(value, { errorCorrectionLevel: 'M' }).modules } catch { return null }
  const size = modules.size
  let path = ''
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) if (modules.get(row, column)) path += `M${column + MARGIN} ${row + MARGIN}h1v1h-1z`
  const span = size + MARGIN * 2
  return <div className="codexSubscriptionRemoteQr" role="img" aria-label={label}>
    <svg viewBox={`0 0 ${span} ${span}`} shapeRendering="crispEdges" aria-hidden="true"><rect width={span} height={span} fill="#fff" /><path d={path} fill="#000" /></svg>
  </div>
}

/** Beta: show this DSH in the ChatGPT mobile app's Codex list (Remote Control). */
export function RemoteControlCard({ rpc, preference, snapshot, t, active = true }) {
  const { format } = useDateTime()
  const [state, setState] = useState()
  const [pairing, setPairing] = useState()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [clients, setClients] = useState()
  const [removing, setRemoving] = useState()
  const alive = useRef(false)
  const on = snapshot.remoteControl === 'on'
  const readClients = async () => {
    try {
      const result = await rpc.call(CHANNEL, 'remote/clients', {})
      if (alive.current && result.ok) setClients(result.value)
    } catch { /* the next refresh retries */ }
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!on) { setClients(undefined); return undefined }
    if (!active) return undefined
    let stopped = false, timer
    const poll = async () => { await readClients(); if (!stopped) timer = setTimeout(poll, 20000) }
    void poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [on, rpc, active])
  const remove = async client => {
    if (removing) return
    setRemoving(client.clientId); setFailed(false)
    try {
      const result = await rpc.call(CHANNEL, 'remote/revoke', { clientId: client.clientId })
      if (!alive.current) return
      if (result.ok) setClients(result.value); else setFailed(true)
    } catch { if (alive.current) setFailed(true) } finally { if (alive.current) setRemoving(undefined) }
  }
  useEffect(() => {
    if (!on) { setState(undefined); setPairing(undefined); return undefined }
    if (!active) return undefined
    let stopped = false, timer
    const poll = async () => {
      try {
        const result = await rpc.call(CHANNEL, 'remote/status', {})
        if (!stopped && result.ok) setState(result.value)
      } catch { /* the next poll retries */ }
      if (!stopped) timer = setTimeout(poll, 4000)
    }
    void poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [on, rpc, active])
  useEffect(() => {
    if (!pairing || !active) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [pairing, active])
  useEffect(() => {
    if (!on || !active || !pairing) return undefined
    let stopped = false, timer
    const poll = async () => {
      if (Date.now() >= pairing.expiresAt) return
      try {
        const result = await rpc.call(CHANNEL, 'remote/pair-status', { pairingCode: pairing.pairingCode })
        if (stopped) return
        if (result.ok && result.value.claimed === true) {
          setPairing(current => current === pairing ? undefined : current)
          void readClients()
          return
        }
      } catch { /* a transient failure is not evidence that the code was used */ }
      if (!stopped) timer = setTimeout(poll, 5000)
    }
    timer = setTimeout(poll, 5000)
    return () => { stopped = true; clearTimeout(timer) }
  }, [on, active, pairing, rpc])
  const pair = async () => {
    if (busy) return
    setBusy(true); setFailed(false)
    try {
      const result = await rpc.call(CHANNEL, 'remote/pair', {})
      if (!alive.current) return
      if (!result.ok) { setFailed(true); return }
      setPairing(result.value); setNow(Date.now())
    } catch { if (alive.current) setFailed(true) } finally { if (alive.current) setBusy(false) }
  }
  const expired = pairing && pairing.expiresAt <= now
  const minutes = pairing ? Math.max(0, Math.ceil((pairing.expiresAt - now) / 60000)) : 0
  const status = state?.status ?? 'connecting'
  const connectedPhones = status === 'connected' ? state?.phones ?? 0 : 0
  return <section className="codexSubscriptionCard codexSubscriptionPreferencesCard" aria-label={t('remoteTitle')}>
    <div className="codexSubscriptionPreference">
      <div className="codexSubscriptionPreferenceCopy"><SettingsLabel description={[t('remoteHint'), t('remoteLimits')].join(' ')}>{t('remoteTitle')} <small>Beta</small></SettingsLabel>{snapshot.status === 'ready' ? <Hint>{t(on ? 'state_remote_on' : 'state_remote_off')}</Hint> : null}</div>
      <Switch checked={on} label={t('remoteTitle')} disabled={!snapshot.writable} onChange={next => { void preference.set({ remoteControl: next ? 'on' : 'off' }) }} />
    </div>
    {on ? <>
      <div className="codexSubscriptionDivider" />
      <div className="codexSubscriptionPreference">
        <span role="status">
          {t(STATUS_KEYS[status] ?? 'remoteConnecting')}
          {connectedPhones > 0 ? ` · ${t('remotePhones').replace('{count}', String(connectedPhones))}` : null}
          {status === 'error' && state?.lastError ? ` · ${state.lastError}` : null}
        </span>
        <Button type="button" variant="outline" disabled={busy || status === 'stopped'} onClick={() => { void pair() }}>{t(pairing ? 'remotePairAgain' : 'remotePair')}</Button>
      </div>
      {status === 'connected' && connectedPhones === 0 && clients?.length > 0 ? <p className="codexSubscriptionHelp">{t('remoteOpenPairedHost')}</p> : null}
      {status === 'waiting' && state?.lastError === 'conflict' && state?.reconnects >= 6 ? <p role="status" className="codexSubscriptionHelp">{t('remoteConflictLong')}</p> : null}
      {status === 'error' && state?.lastError === 'unauthorized' ? <p role="status" className="codexSubscriptionHelp">{t('remoteUnauthorizedHelp')}</p> : null}
      {failed ? <p role="alert" className="codexSubscriptionHelp">{t('remotePairFailed')}</p> : null}
      {pairing && !expired ? <div className="codexSubscriptionRemotePair">
        <Qr value={`${PAIR_URL}${pairing.pairingCode}`} label={t('remoteQrLabel')} />
        <div>
          <p className="codexSubscriptionHelp">{t('remotePairSteps')}</p>
          {pairing.manualCode ? <p className="codexSubscriptionRemoteCode" aria-label={t('remoteManualCode')}>{pairing.manualCode}</p> : null}
          <p className="codexSubscriptionHelp">{t('remoteExpires').replace('{minutes}', String(minutes))}</p>
        </div>
      </div> : pairing ? <p className="codexSubscriptionHelp">{t('remoteExpired')}</p> : null}
      {clients && clients.length > 0 ? <div className="codexSubscriptionRemoteClients" role="list" aria-label={t('remotePaired')}>
        <span className="codexSubscriptionPreferenceLabel">{t('remotePaired')} · {clients.length}</span>
        {clients.map(client => <div key={client.clientId} role="listitem" className="codexSubscriptionPreference">
          <span>{[client.name ?? t('remotePhoneUnknown'), client.platform, client.lastSeenAt ? t('remoteLastSeen').replace('{date}', format(client.lastSeenAt, 'full')) : null].filter(Boolean).join(' · ')}</span>
          <Button type="button" variant="outline" disabled={Boolean(removing)} onClick={() => { void remove(client) }}>{t('remoteRevoke')}</Button>
        </div>)}
      </div> : null}
    </> : null}
  </section>
}
