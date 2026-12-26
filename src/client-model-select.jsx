import { useInferenceAccount } from './client-inference-account.js'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { BoltIcon } from '@heroicons/react/16/solid'
import { IconCheckOutline16, IconChevronRightOutline14, useDismissOnOutsidePointer, usePopover } from './client-primitives.jsx'
import { effectiveCodexSpeedMode, OUTPUT_VERBOSITY_DEFAULT, OUTPUT_VERBOSITY_FIELD, OUTPUT_VERBOSITY_HIGH, OUTPUT_VERBOSITY_LOW, OUTPUT_VERBOSITY_MEDIUM, resolveSessionSpeedMode, SPEED_MODE_FAST, SPEED_MODE_FIELD, SPEED_MODE_STANDARD, SPEED_MODE_ULTRAFAST, supportsCodexFastMode } from './settings-contract.js'
import { usePreferenceSnapshot, useSessionPreferenceSnapshot } from './client-shared.js'
export function createModelOptionsMenu() {
  const changes = new EventTarget()
  let request
  const set = value => {
    if (request === value) return
    request = value
    changes.dispatchEvent(new Event('change'))
  }
  return {
    getSnapshot: () => request,
    subscribe(listener) {
      changes.addEventListener('change', listener)
      return () => changes.removeEventListener('change', listener)
    },
    set,
    clearSession(sessionId) { if (request?.sessionId === sessionId) set(undefined) },
  }
}

// DSH owns the trigger and selection. Only decorate its published inline label.
export function CodexModelLabel({ available, sessionId, sessionPreferences, provider, model, placement, selected, preference, resolveText, t }) {
  const profile = usePreferenceSnapshot(preference)
  const tracksSpeed = available && placement === 'trigger' && selected && provider.id === 'openai-codex'
  const snapshot = useSessionPreferenceSnapshot(sessionPreferences, tracksSpeed ? sessionId : undefined)
  const supportsFast = profile.fastModels?.includes(model.id) ?? supportsCodexFastMode(model.id)
  const speed = effectiveCodexSpeedMode(resolveSessionSpeedMode(snapshot.speedMode, profile.speedMode), model.id, {
    supportsFast, supportsUltrafast: profile.ultrafastModels?.includes(model.id) ?? false,
  })
  const badge = model.badge && <span className="codexModelCatalogBadge" data-tone={model.badge.tone}>{resolveText(model.badge.text)}</span>
  const shortcutShown = profile.speedShortcut && profile.speedShortcut !== 'off' && supportsFast
  const bolt = tracksSpeed && speed !== SPEED_MODE_STANDARD && !shortcutShown
  if (!badge && !bolt) return model.name
  return <span className="codexModelInlineLabel" data-placement={placement}>
    {bolt && <BoltIcon className="codexModelSelectBolt"
      aria-label={t(speed === SPEED_MODE_ULTRAFAST ? 'speedUltrafast' : 'speedFast')} />}
    {placement === 'trigger' && badge}{model.name}{placement !== 'trigger' && badge}
  </span>
}

export function CodexNativeModelOptions({ rpc, available, sessionId, sessionPreferences, locked, directory, preference, t, dismiss, reportFailure, optionsMenu }) {
  const { current } = useSyncExternalStore(directory.subscribe, directory.getSnapshot)
  const profile = usePreferenceSnapshot(preference)
  const enabled = available && current?.provider === 'openai-codex'
  const snapshot = useSessionPreferenceSnapshot(sessionPreferences, enabled ? sessionId : undefined)
  const account = useInferenceAccount(enabled && sessionId ? rpc : undefined, t, sessionId)
  if (!enabled) return null
  const fast = profile.fastModels?.includes(current.model) ?? supportsCodexFastMode(current.model)
  const ultrafast = profile.ultrafastModels?.includes(current.model) ?? false
  const verbosity = profile.verbosityModels.includes(current.model)
  const speed = snapshot.status === 'ready' ? effectiveCodexSpeedMode(resolveSessionSpeedMode(snapshot.speedMode, profile.speedMode), current.model, { supportsFast: fast, supportsUltrafast: ultrafast }) : undefined
  const disabled = locked || snapshot.status !== 'ready' || !snapshot.writable || snapshot.saving
  const requested = resolveSessionSpeedMode(snapshot.speedMode, profile.speedMode)
  const speedName = id => t(id === 'ultrafast' ? 'speedUltrafast' : id === 'fast' ? 'speedFast' : 'speedStandard')
  const matchesModel = () => {
    const model = directory.getSnapshot().current
    return model?.provider === current.provider && model.model === current.model
  }
  const option = (id, label) => ({ id, label: t(label) })
  const speedItems = [option('default', 'speedFollowDefault'), option(SPEED_MODE_STANDARD, 'speedStandard')]
  if (fast) speedItems.push(option(SPEED_MODE_FAST, 'speedFast'))
  if (ultrafast) speedItems.push(option(SPEED_MODE_ULTRAFAST, 'speedUltrafast'))
  const verbosityItems = [
    option(OUTPUT_VERBOSITY_DEFAULT, 'verbosityDefault'),
    option(OUTPUT_VERBOSITY_LOW, 'verbosityLow'),
    option(OUTPUT_VERBOSITY_MEDIUM, 'verbosityMedium'),
    option(OUTPUT_VERBOSITY_HIGH, 'verbosityHigh'),
  ]
  const row = (field, label, items, value) => {
    const selected = items.find(item => item.id === value)?.label ?? t('accountUnavailable')
    const isSpeed = field === SPEED_MODE_FIELD && !!speed
    const info = [t('activeOnly'), label, selected]
    if (isSpeed && value === 'default') info.push(speedName(speed))
    if (isSpeed && requested !== speed) info.push(t('speedLimited') + ' ' + speedName(requested))
    const open = event => {
      const menu = event.currentTarget.closest('[role="menu"]')
      if (!menu?.id) return
      const trigger = [...menu.ownerDocument.querySelectorAll('button[aria-controls]')]
        .find(button => button.getAttribute('aria-controls') === menu.id)
      if (!trigger || disabled) return
      const { width, right, bottom } = menu.getBoundingClientRect()
      const { innerWidth, innerHeight } = menu.ownerDocument.defaultView
      const isCurrent = () => trigger.isConnected && matchesModel() && sessionPreferences.getSnapshot(sessionId) === snapshot
      optionsMenu.set({ sessionId, field, label, items, value, trigger, isCurrent, width, right: innerWidth - right, bottom: innerHeight - bottom,
        async select(next) {
          if (!isCurrent() || next === value) return
          const accepted = field === 'inferenceAccount' ? await account.select(next)
            : await sessionPreferences.set(sessionId, { [field]: next }, snapshot)
          if (accepted === false && trigger.isConnected && matchesModel() && (field === 'inferenceAccount' || sessionPreferences.getSnapshot(sessionId).error)) reportFailure(t('preferenceFailed'))
        } })
      dismiss()
    }
    return <button type="button" role="menuitem" className="codexModelSelectCell" aria-haspopup="menu"
      data-codex-model-option={field} title={info.join(' · ')} disabled={disabled} onClick={open} onKeyDown={event => {
        if (event.key !== 'ArrowRight') return
        event.preventDefault()
        event.stopPropagation()
        open(event)
      }}>
      <span className="codexModelSelectCellLabel">{label}</span>
      <span className="codexModelSelectCellValue">{isSpeed ? speedName(speed) : selected}</span>
      <IconChevronRightOutline14 className="codexModelSelectCellChevron" />
    </button>
  }
  return <>
    {(fast || ultrafast) && row(SPEED_MODE_FIELD, t('speedTitle'), speedItems, snapshot.speedMode === 'default' ? 'default' : speed)}
    {verbosity && row(OUTPUT_VERBOSITY_FIELD, t('verbosityTitle'), verbosityItems, snapshot.outputVerbosity)}
    {account?.writable && row('inferenceAccount', t('inferenceAccount'), account.items, account.value)}
  </>
}

export function CodexModelOptionsOverlay({ optionsMenu }) {
  const request = useSyncExternalStore(optionsMenu.subscribe, optionsMenu.getSnapshot)
  return request ? <ModelOptionChoices key={`${request.sessionId}:${request.field}`} request={request} close={() => optionsMenu.set(undefined)} /> : null
}

function ModelOptionChoices({ request, close }) {
  const panel = useRef(null)
  const outside = useRef(null)
  usePopover(panel, true)
  useDismissOnOutsidePointer(outside, true, close, panel)
  useLayoutEffect(() => {
    const menu = panel.current
    const selected = menu.querySelector('[aria-checked="true"]') ?? menu.firstElementChild
    selected?.focus()
  }, [])
  const returnToMenu = () => {
    close()
    if (!request.isCurrent()) return
    request.trigger.click()
    requestAnimationFrame(() => {
      const menu = request.trigger.ownerDocument.getElementById(request.trigger.getAttribute('aria-controls'))
      menu?.querySelector(`[data-codex-model-option="${request.field}"]`)?.focus()
    })
  }
  const select = value => {
    close()
    if (request.isCurrent()) {
      request.trigger.focus()
      void request.select(value)
    }
  }
  const onKeyDown = event => {
    const { key } = event
    if (!['Escape', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Tab'].includes(key)) return
    if (key === 'Tab' && !event.shiftKey) {
      close()
      if (request.isCurrent()) request.trigger.focus()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (key === 'Escape' || key === 'ArrowLeft' || key === 'Tab' && event.shiftKey) { returnToMenu(); return }
    const choices = [...panel.current.children]
    const index = choices.indexOf(event.target)
    const next = key === 'Home' ? 0 : key === 'End' ? choices.length - 1
      : (index + (key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length
    choices[next]?.focus()
  }
  return <div ref={panel} popover="manual" className="codexModelSelectMenu codexModelOptionsMenu" role="menu" aria-label={request.label}
    style={{
      right: `min(${request.right}px, max(12px, calc(100vw - ${request.width + 12}px)))`,
      bottom: `min(${request.bottom}px, max(12px, calc(100dvh - 240px)))`,
      maxHeight: `min(360px, calc(100dvh - ${request.bottom + 12}px))`,
      minWidth: 0,
      width: request.width,
    }} onKeyDown={onKeyDown}>
    {request.items.map(item => <button key={item.id} type="button" role="menuitemradio" className="codexModelSelectOption"
      aria-checked={item.id === request.value} onClick={() => select(item.id)}>
      <span className="codexModelSelectOptionCopy"><span className="codexModelSelectOptionName">{item.label}</span></span>
      <span className="codexModelSelectCheck">{item.id === request.value && <IconCheckOutline16 />}</span>
    </button>)}
  </div>
}
