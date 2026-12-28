import { useEffect, useId, useRef, useState } from 'react'
import { Button } from './client-primitives.jsx'
import { Radios, SwitchRow } from './client-preferences-shared.jsx'
import { SettingsLabel } from './client-hint.jsx'
import { CHANNEL, unwrap } from './rpc-contract.js'

export function WindowsSkydiveGuide({ snapshot, preference, rpc, t, active }) {
  const [result, setResult] = useState()
  const request = useRef()
  const id = useId()
  const mode = snapshot.skydiveWindowsMode ?? 'status'
  useEffect(() => {
    setResult(undefined)
    return () => { request.current?.abort(); request.current = undefined }
  }, [active, rpc, mode])
  async function check() {
    if (!active || request.current) return
    const controller = request.current = new AbortController()
    setResult('checking')
    try {
      const reason = unwrap(await rpc.call(CHANNEL, 'skydive/check', {}, controller.signal))
      if (!controller.signal.aborted) setResult(reason)
    } catch {
      if (!controller.signal.aborted) setResult('unknown')
    } finally {
      if (request.current === controller) request.current = undefined
    }
  }
  return <div className="codexSkydiveGuide">
    <SwitchRow loaded t={t} title={t('skydiveMode_direct')} checked={mode === 'direct'} disabled={snapshot.saving || !snapshot.writable}
      onChange={enabled => void preference.set({skydiveWindowsMode:enabled ? 'direct' : 'status'})} />
    {mode === 'direct' ? <div className="codexSkydiveSteps">{t('skydiveHow_direct')}</div> : <>
    <div className="codexSubscriptionPreference">
      <SettingsLabel>{t('skydivePermission')}</SettingsLabel>
      <Radios snapshot={snapshot} preference={preference} field="skydiveWindowsMode" values={['status','text','frame']}
        disabled={snapshot.saving} ariaDescribedBy={id} name="codex-skydive-mode" label={t('skydivePermission')}
        text={value => t('skydiveMode_' + value)} />
    </div>
    <div id={id} className="codexSkydiveSteps">
      <div>{t('nativeBridge')}</div>
      <div>{t('skydiveOpen')}</div>
      <div>{t('skydiveHow_' + mode)}</div>
      {mode !== 'status' && <div>{t('skydiveApprove')}</div>}
    </div>
    <div className="codexSkydiveCheck">
      <Button size="sm" variant="outline" disabled={!active || result === 'checking'} onClick={check}>
        {t('skydiveCheck')}
      </Button>
      <span role="status">{t(!result ? 'skydiveLocal' : result === 'checking' ? 'runtimeLoading' : 'skydiveResult_' + result)}</span>
    </div>
    </>}
  </div>
}
