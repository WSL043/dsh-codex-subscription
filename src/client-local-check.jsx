import { useEffect, useState } from 'react'
import { useDateTime } from './client-date-time.js'
import { CHANNEL, unwrap } from './rpc-contract.js'
import { Button } from './client-primitives.jsx'
import { Hint } from './client-hint.jsx'

// All checks read local state. Opening the panel cannot trigger a search,
// launch a child process, request permissions or authenticate the user.
export function LocalCheck({rpc, active, t, subagent, accountSnapshot, retryAccount, openSubagentBundle}) {
  const { format } = useDateTime()
  const [open, setOpen] = useState(false)
  const [revision, refresh] = useState(0)
  const [value, setValue] = useState()
  useEffect(() => {
    if (!active || !open) return
    const controller = new AbortController()
    setValue(undefined)
    async function check() {
      try {
        const data = unwrap(await rpc.call(CHANNEL, subagent ? 'subagent/check' : 'activity/web', {}, controller.signal))
        if (!controller.signal.aborted) setValue(data ?? null)
      } catch { if (!controller.signal.aborted) setValue(null) }
    }
    void check()
    return () => controller.abort()
  }, [active, open, revision, rpc, subagent])
  const signedIn = accountSnapshot?.account?.authenticated
  const mark = ok => ok ? '✓' : '—'
  const last = Array.isArray(value) && value.findLast(item => item.event.startsWith('search'))
  return <details className="codexAdvancedFold codexAdvancedInline" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t(subagent ? 'runtimeCheck' : 'webLog')}</summary>
    <div className="codexInlineStats">
      <span role="status">{value === undefined ? t('refreshing') : value === null ? t('failed') :
        subagent ? t('localChecksOnly') : value.length ? t('activityTimeline') : t('emptyResults')}</span>
      <Button type="button" variant="outline" disabled={value === undefined} onClick={() => refresh(i => i+1)}>{t('refresh')}</Button>
    </div>
    {subagent && value && <>
      <div className="codexInlineStats">
        <span>DSH · {mark(value.adapter)}</span>
        <span>CLI · {value.version ?? mark(value.installed)}</span>
        <span>{t('browserLogin')} · {mark(signedIn)}</span>
        <span>{t('modelsSectionTitle')} · {value.models}</span>
      </div>
      <div className="codexInlineStats">
        <span>{t('childProcess')} · {mark(value.spawn)}</span>
        <span>{t('policyService')} · {mark(value.policy)}</span>
      </div>
      {!value.adapter && openSubagentBundle && <Button type="button" variant="outline" onClick={openSubagentBundle}>{t('runtimeOpenPlugins')}</Button>}
      {(!value.installed || !value.adapter) && <Hint>{t(value.present ? 'runtimeUpdateRequired' : 'runtimeUnavailable')}</Hint>}
      {(!value.policy || !value.spawn) && <Hint>{t('runtimeUnavailable')}</Hint>}
      {!signedIn && retryAccount && <Button type="button" variant="outline" onClick={() => retryAccount()}>{t('accountRetry')}</Button>}
      {signedIn && !value.models && <Hint>{t('subagentDefaultUnavailable')}</Hint>}
    </>}
    {!subagent && Array.isArray(value) && <>
      {last?.total === 0 && <Hint>{t('searchDomainsHint')}</Hint>}
      {last?.event === 'searchUnavailable' && <Hint>{t('checkSearch')}</Hint>}
      {value.slice().reverse().map(({time,event,source,total,ms},i) => <div className="codexInlineStats" key={i}>
        <time>{format(time, 'time')}</time>
        <span>{t('event_' + event)}{total != null && ' · ' + total}</span>
        <span>{source === 'codex-subscription-fetch' ? 'Codex' : source === 'deepseek-fetch-api' ? 'DeepSeek' : source}
          {ms != null && ' · ' + ms + ' ms'}</span>
      </div>)}
    </>}
  </details>
}
