import { useEffect, useRef, useState } from 'react'
import { Button } from './client-primitives.jsx'
import { SettingsLabel } from './client-hint.jsx'
import { CHANNEL, unwrap } from './rpc-contract.js'
import { uiLocale } from './client-shared.js'

export function StorageCard({ rpc, t }) {
  const [usage, setUsage] = useState()
  const [images, setImages] = useState()
  const [scanning, scan] = useState(false)
  const inventory = async () => {
    if (scanning) return
    scan(true)
    try {
      const result = unwrap(await rpc.call(CHANNEL, 'storage/originals', {}))
      if (mounted.current) setImages(result)
    } catch { if (mounted.current) setImages(null) }
    finally { if (mounted.current) scan(false) }
  }
  const [busy, setBusy] = useState(false)
  const [released, setReleased] = useState()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState(false)
  const mounted = useRef(false)
  const pending = useRef(false)
  const read = async clear => {
    if (pending.current) return
    pending.current = true
    setBusy(true); setError(false)
    try {
      const result = unwrap(await rpc.call(CHANNEL, clear ? 'storage/clear-forecast' : 'storage/status', {}))
      if (mounted.current) { if (clear) setReleased(Math.max(0,(usage?.bytes ?? 0) - result.bytes)); setUsage(result); setConfirm(false) }
    } catch { if (mounted.current) setError(true) }
    finally { pending.current = false; if (mounted.current) setBusy(false) }
  }
  useEffect(() => { mounted.current = true; void read(false); return () => { mounted.current = false } }, [rpc])
  return <section className="codexSubscriptionCard codexSubscriptionStorage" aria-label={t('storageForecast')}>
    <div className="codexSubscriptionStorageHead">
      <div className="codexSubscriptionStorageTitle"><SettingsLabel as="h3" className="" description={t('storageHint')}>{t('storageForecast')}</SettingsLabel><output role="status">{usage ? `${(usage.bytes / 1024).toLocaleString(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / ${(usage.limit / 1024).toLocaleString(uiLocale())} KiB` : t('storageLoading')}</output></div>
      <div className="codexSubscriptionActions">
        <Button type="button" variant="outline" disabled={busy} onClick={() => void read(false)}>{t('runtimeRefresh')}</Button>
        <Button type="button" variant="outline" disabled={busy || !usage?.bytes} onClick={() => setConfirm(true)}>{t('storageClear')}</Button>
      </div>
    </div>
    {usage ? <div className="codexSubscriptionStorageMeter"><progress aria-label={t('storageForecast')} value={usage.bytes} max={usage.limit} /></div> : null}
    {usage?.cycles?.length > 0 && <details className="codexAdvancedFold codexAdvancedInline">
      <summary>{t('sampleTotal')} · {usage.cycles.reduce((n,item) => n + item.count,0)}</summary>
      {usage.cycles.map(({duration,count,status},i) => <div className="codexInlineStats" key={i}>
        <span>#{i+1} · {Math.round(duration/3600*10)/10} h</span>
        <span>{t('sampleTotal')} · {count} · {t(status === 'ready' ? 'calibrated' : status === 'flat' ? 'quotaForecastIdle' : 'quickQuotaForecastCalibrating')}</span>
      </div>)}
    </details>}
    {confirm ? <div className="codexSubscriptionConfirm" role="group" aria-label={t('storageClear')}><p>{t('storageConfirm')} · {Math.ceil(usage.bytes/1024)} KiB<br/>{t('storageHint')}</p>
      <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>{t('sketchCancel')}</Button>{' '}
      <Button type="button" variant="outline" disabled={busy} onClick={() => void read(true)}>{t('storageClear')}</Button></div> : null}
    {released !== undefined && <output role="status">{t('storageClear')} · −{Math.ceil(released/1024)} KiB · {t('sampleTotal')} {usage?.cycles?.reduce((n,item)=>n+item.count,0) ?? 0}</output>}
    <div className="codexInlineStats">
      <Button type="button" variant="outline" disabled={scanning} onClick={inventory}>{t(scanning ? 'refreshing' : 'imageInventory')}</Button>
      {images && <output role="status">{images.partial && '≥ '}{images.count} · {(images.bytes/1048576).toFixed(2)} MiB · {t('imageIncomplete')} {images.incomplete}</output>}
      {images === null && <span role="alert">{t('storageFailed')}</span>}
    </div>
    {error ? <p role="alert">{t('storageFailed')}</p> : null}
  </section>
}
