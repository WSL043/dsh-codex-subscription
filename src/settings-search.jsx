import { useState } from 'react'
import { DATE_TIME_FORMATS } from './settings-contract.js'

const sections = {
  start: ['quotaSettingsTitle','showQuotaCountdown','autoQuotaRetry','accountFailover','accountFailoverThreshold','quotaAlerts','historyTitle','creditsFoldTitle','overviewTitle','featureOverviewTitle'],
  models: ['pickerModelsTitle','effortVisibility','defaultModelTitle','defaultReasoningEffort','defaultSpeedTitle','speedShortcutTitle','customInstructionsTitle','contextTitle','reviewModelTitle','verbosityTitle','modelsSectionTitle','compactionTitle','answerStyleTitle','connectionTitle','advancedTitle','streamIdleTimeoutTitle','legacyModelPicker','composerPredictions','reasoningSummary','inputImageDetail','reasoningCache','retryPolicy'],
  tools: ['skydiveTitle','searchTitle','fetchTitle','connectors','subagentBackendTitle','subagentNativeFallbackTitle','otherModelsTitle'],
  create: ['imageSettings','featureSketchTitle','imageAdvancedTitle','imageGenerationRow','imageEditingRow','imageShortcutRow','imageViewerRow','imageModel','imageQuality'],
  more: ['remoteTitle','voiceTitle','dateTimeFormat','storageForecast','diagnostics','diagnosticsHealthTitle'],
}

const searchTerms = {
  showQuotaCountdown: t => t('quotaCountdownSearch'),
  accountFailoverThreshold: t => t('accountFailoverThresholdSearch'),
  dateTimeFormat: t => DATE_TIME_FORMATS.map(value => t(`dateTimeFormat_${value}`)).join(' '),
}

export function SettingsSearch({ t, go, root }) {
  const [input, setInput] = useState('')
  const term = input.trim().toLocaleLowerCase()
  const matches = term ? Object.entries(sections).flatMap(([page, keys]) => keys.map(key => ({ page, key, label:t(key) })))
    .filter(({ key, label }) => `${label} ${key} ${searchTerms[key]?.(t) ?? ''}`.toLocaleLowerCase().includes(term)) : []
  const jump = ({ page, key, label }) => {
    go(page)
    setInput('')
    requestAnimationFrame(() => {
      const panel = document.getElementById(root + '-' + page)
      if (!panel || panel.hidden) return
      const elements = [...panel.querySelectorAll('summary, label, h2, h3, h4, span, button, [aria-label]')]
      const control = key === 'showQuotaCountdown' || key === 'dateTimeFormat'
        ? elements.find(e => e.tagName === 'BUTTON' && !e.disabled && e.getAttribute('aria-label') === label) : undefined
      const target = control ?? elements.find(e => e.textContent.trim() === label || e.getAttribute('aria-label') === label)
        ?? elements.find(e => e.textContent.includes(label) && e.matches("summary,label,h2,h3,h4,button"))
      if (!target) { document.getElementById(root + '-' + page + '-tab')?.focus(); return }
      for (let node = target; node && node !== panel; node = node.parentElement) {
        if (node.tagName === 'DETAILS') node.open = true
      }
      if (!target.hasAttribute('tabindex') && target.tabIndex < 0) target.tabIndex = -1
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'center'})
    })
  }
  return <div className="codexSettingsSearch">
    <input type="search" value={input} aria-label={t('filterSettings')} placeholder={t('filterSettings')}
      onChange={e => setInput(e.target.value)} onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' && input) { e.preventDefault(); e.stopPropagation(); setInput('') }
        if (e.key === 'Enter' && matches.length) { e.preventDefault(); jump(matches[0]) }
      }}/>
    {term && <div>{matches.length ? matches.map(row => <button key={row.key} type="button" onClick={() => jump(row)}>
      {row.label}<small>{t('settingsTab_' + row.page)}</small></button>) : <span role="status">{t('emptyResults')}</span>}</div>}
  </div>
}
