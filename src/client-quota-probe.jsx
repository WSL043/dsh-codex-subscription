import { useEffect, useRef, useState } from 'react'
import { Button, Switch } from './client-primitives.jsx'
import { recoveryCall } from './client-recovery.js'
import { notifyQuickQuota } from './client-shared.js'
import { orderedQuotaWindows, QuotaPeriod } from './client-quota-period.jsx'

function ProbeComparison({ before = [], after = [], t }) {
  const periods = orderedQuotaWindows(new Map([...before, ...after].map(quota => [quota.windowSeconds, quota])).values())
  const column = (windows, previous) => <section style={{ gridRow: `span ${periods.length + 1}` }}>
    <h4>{t(previous ? 'probeBefore' : 'probeAfter')}</h4>
    {periods.map(({ windowSeconds }) => <QuotaPeriod key={windowSeconds} windowSeconds={windowSeconds} t={t}
      quota={windows.find(quota => quota.windowSeconds === windowSeconds)} previous={previous} />)}
  </section>
  return <div className="codexQuotaComparison">{column(before, true)}{column(after, false)}</div>
}

export function QuotaProbe({ rpc, accounts, names, entries, t, disabled, refresh }) {
  const [open, setOpen] = useState(false)
  const [ids, select] = useState([])
  const [results, show] = useState([])
  const [pending, setPending] = useState(false)
  const flight = useRef()
  useEffect(() => () => { flight.current?.abort(); flight.current = undefined }, [])
  const run = async () => {
    if (flight.current || !ids.length || disabled) return
    const controller = new AbortController()
    flight.current = controller
    setPending(true)
    show([])
    try {
      const value = await recoveryCall(rpc, 'usage/probe', { ids, confirmed: true }, undefined, controller.signal)
      if (flight.current !== controller) return
      show(value.results.map(row => ({ ...row, before: entries[row.id]?.usage?.rateLimits?.find(r => r.id === 'codex')?.windows })))
    } catch {
      if (flight.current === controller) show(ids.map(id => ({ id, status: 'unknown' })))
    } finally {
      if (flight.current === controller) {
        flight.current = undefined
        setPending(false)
        select([])
        void refresh()
        notifyQuickQuota()
      }
    }
  }
  return <div className="codexSubscriptionFlow">
    <div className="codexSubscriptionActions">
      <Button variant="outline" aria-expanded={open} disabled={pending || disabled}
        onClick={() => { setOpen(!open); select([]); show([]) }}>{t('probeTitle')}</Button>
    </div>
    {open && <>
      {accounts.map(({ id, needsRenewal }, i) => {
        const checked = ids.includes(id)
        const result = results.find(row => row.id === id)
        return <div key={id}>
          <div className="codexSubscriptionAccountRow">
            <strong style={{ overflowWrap: 'anywhere' }}>{names[i]}</strong>
            <Switch label={names[i]} checked={checked} disabled={pending || disabled || needsRenewal || (!checked && ids.length >= 4)}
              onChange={on => select(previous => on ? [...new Set([...previous, id])].slice(0, 4) : previous.filter(key => key !== id))} />
          </div>
          {result && <div role="status">
            <small className="codexSubscriptionAccountQuota"><span>{t('probe_' + result.status)}</span>{!result.windows?.length && t('accountQuotaNone')}</small>
            {result.before?.length || result.windows?.length ? <ProbeComparison before={result.before} after={result.windows} t={t} /> : null}
          </div>}
        </div>
      })}
      <small>{t('probeNotice')}</small>
      <div className="codexSubscriptionActions">
        <Button variant="primary" disabled={pending || disabled || !ids.length} onClick={() => void run()}>
          {pending ? t('accountVerifying') : t('probeConfirm')} ({ids.length}/4)
        </Button>
        {pending && <Button variant="outline" onClick={() => flight.current?.abort()}>{t('cancel')}</Button>}
      </div>
    </>}
  </div>
}
