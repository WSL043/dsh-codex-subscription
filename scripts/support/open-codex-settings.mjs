// Drive the first-run Web UI of an isolated DSH profile. The notice may
// arrive before the sidebar, or interrupt navigation during a cold restart.
export async function openCodexSettings(chrome) {
  function inspect() {
    const visible = el => el.getClientRects().length && !el.closest('[hidden],[inert]') &&
      getComputedStyle(el).visibility !== 'hidden'
    const buttons = [...document.querySelectorAll('button, a, [role="button"], [role="menuitem"], [role="tab"]')].filter(visible)
    const label = el => (el.textContent || el.getAttribute('aria-label') || '').trim()
    const matches = (el, re) => [el.textContent,el.getAttribute('aria-label'),el.title].some(s => re.test(s?.trim() ?? ''))
    const notice = buttons.find(b => matches(b,/^(Continue|続ける|继续)$/iu) &&
      /Preview Notice|预览版说明|プレビューに関するお知らせ/iu.test(b.closest('dialog,[role="dialog"]')?.innerText ?? ''))
    if (notice) {
      if (!notice.disabled) notice.click()
      return {stage:'notice'}
    }
    const tabs = [...document.querySelectorAll('.codexSettingsTabs button[role="tab"]')].filter(visible).map(label)
    if (tabs.length === 5) return {stage:'ready',tabs}
    const nav = buttons.find(b => /^Codex(?:\s*(?:Subscription|订阅|サブスクリプション))?$/iu.test(label(b)))
    if (nav) {
      nav.click()
      return {stage:'plugin',label:label(nav)}
    }
    // DSH appends the shortcut directly to textContent (e.g. SettingsCtrl+Alt+,).
    const settings = buttons.find(b => matches(b,/^(Settings|设置|設定)/iu))
    if (settings) {
      settings.click()
      return {stage:'settings'}
    }
    // The workspace and the account menu may both use the label "More".
    const triggers = buttons.filter(b => matches(b,/^(Account menu|More|更多|その他)$/iu))
    const trigger = triggers.find(b=>b.getAttribute('aria-label')==='Account menu') ??
      triggers.sort((a,b)=>b.getBoundingClientRect().bottom-a.getBoundingClientRect().bottom)[0]
    if (trigger) trigger.click()
    return {stage:trigger?'menu':'mount'}
  }
  const deadline=Date.now()+45000
  let stage, codexLabel
  while (Date.now()<deadline) {
    const step=await chrome.eval('('+inspect.toString()+')()')
    stage=step.stage
    if (step.label) codexLabel=step.label
    if (step.tabs) return {tabs:step.tabs,codexLabel,foundCodexSection:step.tabs.length === 5}
    await chrome.wait(stage==='notice' || stage==='settings' ? 1200 : 550)
  }
  throw Error('The five Codex settings tabs did not mount. Last navigation stage: '+stage)
}
