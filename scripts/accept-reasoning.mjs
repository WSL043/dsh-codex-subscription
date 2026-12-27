// Isolated React fixture. No login, provider, network API or paid model call.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChrome } from './support/cdp.mjs'

const require = createRequire(import.meta.resolve('tsdown'))
const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')))
const entry = resolve('src/effort-test-fixture.jsx')
const bundle = await rolldown({
  input: entry, platform: 'browser',
  plugins: [{ name: 'virtual-fixture', resolveId(id) { if (id === entry) return id },
    load(id) { if (id === entry) return `
      import { createRoot } from 'react-dom/client'
      import { DefaultReasoningEffortPreference } from './default-reasoning-preferences.jsx'
      import { QuotaProbe } from './client-quota-probe.jsx'
      import { STYLE } from './client-styles.js'
      import { zh } from './locales/zh.js'
      document.head.appendChild(document.createElement('style')).textContent = STYLE
      let state = {status:'ready',writable:true,hiddenEfforts:[],defaultReasoningEffort:'high',subagentDefaultEffort:'high',
        availableModels:[
          {id:'small',name:'示例模型 A',efforts:['low','medium'],recommended:'medium'},
          {id:'large',name:'示例模型 B',efforts:['low','medium','high','xhigh','persistent'],recommended:'low'}
        ]}
      const listeners = new Set()
      window.prefs = {
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
        getSnapshot: () => state,
        set(patch) { state = {...state,...patch}; for (const fn of listeners) fn() }
      }
      window.showProbe = () => {
        const root = document.createElement('section')
        document.body.replaceChildren(root)
        window.sent = []
        const rpc = { async call(channel, endpoint, payload) {
          window.sent.push({ endpoint, ...payload })
          return { ok: true, value: { results: payload.ids.map(id => ({
            id, status:'completed', windows:[{windowSeconds:18000,remainingPercent:0}]
          })) } }
        } }
        const names = ['A','B','C','D','E']
        createRoot(root).render(<QuotaProbe t={key=>zh[key]} accounts={names.map(id=>({id}))}
          names={names} entries={{}} rpc={rpc} refresh={()=>{}} />)
      }
      createRoot(document.getElementById('root')).render(<DefaultReasoningEffortPreference preference={prefs} t={key=>zh[key] ?? key} />)
    ` } }],
})
const { output } = await bundle.generate({ format: 'iife' })
await bundle.close()
function html() {
  return `<!doctype html><meta charset="utf-8"><title>推理档位 · v3.5.1 本地交互预览</title><meta name="viewport" content="width=device-width"><style>
    :root{color-scheme:dark}
    body{margin:28px auto;padding:0 18px;max-width:564px;font:14px/1.55 system-ui;background:#2b2b2d;color:#eeeeef;
      --dsw-alias-label-secondary:#b0b3b9;--dsw-alias-label-tertiary:#979ba3;--dsw-alias-label-dimmed:#808288;--dsw-alias-label-primary:#f0f0f2;
      --dsw-alias-border-l2:#444448;--dsw-alias-bg-layer-2:#393a3e;--dsw-alias-bg-module-platform:#353639;--dsw-alias-interactive-bg-hover:#494b50;
      --dsw-elevation-prominent:0 12px 28px #0003,0 2px 6px #0002}
    button{font:inherit;color:inherit}
    p{margin:16px 2px;color:#aeb2b9;font-size:13px}
    @media(max-width:430px){body{padding:0 12px}}
    h3{font-size:15px}h3 small{font-weight:400;color:#b0b3b9;margin-inline-start:12px}
    </style><main class="codexSubscription codexFlat"><h3>模型<small>本地模拟目录 · v3.5.1</small></h3><section id="root" class="codexSubscriptionCard codexSubscriptionPreferencesCard"></section><p>仅供体验。使用模拟模型，刷新即可重置，不连接账号。</p></main><script>` + output[0].code.replaceAll('</script', '<\\/script') + '</script>'
}
if (process.argv[3]) writeFileSync(process.argv[3],html())
const server = createServer((req,res) => {
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end(html())
})
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
let page
try {
  page = await launchChrome({width:640,height:480})
  // Reproduce the settings search jump before loading the React fixture.
  // The sticky tab moves after the first measurement and its old centre
  // lands on the section underneath it.
  await page.eval(`(() => {
    document.body.innerHTML = '<section style="height:300px"><button role="tab" style="position:fixed;top:178px;height:34px">はじめに</button></section>'
    const tab = document.querySelector('[role=tab]')
    document.addEventListener('click', event => { document.title = event.target === tab ? 'tab' : 'miss' })
    tab.scrollIntoView = () => requestAnimationFrame(() => { tab.style.top = '154px' })
  })()`)
  await page.clickElement('button[role=tab]', 'はじめに')
  assert.equal(await page.eval('document.title'), 'tab', 'search scroll must settle before clicking a sticky tab')
  await page.goto('http://127.0.0.1:' + server.address().port + '/', {waitMs:350})
  await page.until('document.querySelector(".codexEffortDefaults") !== null',3000,'render model defaults')
  const interact = async fn => {
    const result = await page.eval('(' + fn.toString() + ')()')
    await page.wait(90)
    return result
  }
  const labels = () => [...document.querySelectorAll('[role=menuitemradio]')].map(el=>el.textContent.trim())
  const openScope = () => document.querySelector('button[aria-label="按模型设置默认档位"]').click()
  const openDefaults = () => document.querySelector('button[aria-label="默认推理等级"]').click()
  const openVisibility = () => document.querySelector('.codexEffortVisibility button').click()
  await interact(openScope)
  await interact(() => document.querySelectorAll('[role=menuitemradio]')[1].click())
  await interact(openDefaults)
  assert.deepEqual(await interact(labels),['跟随全局','模型默认','低','中'])
  await interact(() => document.querySelectorAll('[role=menuitemradio]')[2].click())
  assert.deepEqual(await interact(() => prefs.getSnapshot().modelReasoningEfforts),{small:'low'})
  await interact(openScope)
  await interact(() => document.querySelectorAll('[role=menuitemradio]')[2].click())
  await interact(openVisibility)
  await interact(() => document.querySelectorAll('[role=menuitemcheckbox]')[2].click())
  assert.deepEqual(await interact(() => {
    const s = prefs.getSnapshot()
    return [s.hiddenEfforts,s.defaultReasoningEffort,s.subagentDefaultEffort]
  }),[['high'],'high','high'])
  assert.match(await interact(() => document.querySelector('.codexEffortDefaults').innerText),/“高”已隐藏，当前使用“低”/)
  assert.equal(await interact(() => document.querySelectorAll('[role=menuitemcheckbox]').length),5)
  if (process.argv[2]) await page.shot(process.argv[2])
  await page.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await page.wait(70)
  assert.equal(await page.eval("document.activeElement.matches('.codexEffortVisibility button')"),true)
  await interact(openDefaults)
  assert.deepEqual(await interact(labels),['跟随全局','模型默认','低','中','超高'])
  await interact(() => document.querySelector('[role=menuitemradio]').click())
  await interact(openVisibility)
  await interact(() => document.querySelectorAll('[role=menuitemcheckbox]')[1].click())
  assert.equal(await interact(() => document.querySelector('[role=menuitemcheckbox]').disabled),true)
  await interact(() => document.querySelector('[role=menuitem]').click())
  assert.match(await interact(() => document.querySelector('.codexEffortDefaults').innerText),/实际默认 · 高/)
  await page.send('Emulation.setDeviceMetricsOverride', {width:340,height:640,deviceScaleFactor:1,mobile:true})
  await interact(() => prefs.set({availableModels:[{id:'large',name:'Very long example model — 测试长名称',efforts:['off','minimal','low','medium','high','xhigh','max','ultra','persistent']}]}))
  await interact(openVisibility)
  assert.deepEqual(await interact(() => {
    const menu = document.querySelector('.codexEffortVisibility [role=menu]')
    const rect = menu.getBoundingClientRect()
    return [menu.querySelectorAll('[role=menuitemcheckbox]').length, rect.left >= 0 && rect.right <= innerWidth,
      document.documentElement.scrollWidth <= innerWidth, rect.top >= 0 && rect.bottom <= innerHeight]
  }), [9,true,true,true])
  await page.send('Input.dispatchKeyEvent',{type:'keyDown',key:'End',code:'End'})
  assert.equal(await page.eval("document.activeElement.textContent"),'Persistent')
  await page.send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowUp',code:'ArrowUp'})
  assert.equal(await page.eval("document.activeElement.textContent"),'Ultra')
  await interact(() => {
    const commit = prefs.set
    prefs.set = patch => {
      if (prefs.getSnapshot().saving) throw Error('overlapping writes')
      commit({...patch,saving:true,writable:false})
      setTimeout(() => commit({saving:false,writable:true}),160)
    }
    document.querySelectorAll('[role=menuitemcheckbox]')[0].click()
  })
  await interact(() => document.querySelectorAll('[role=menuitemcheckbox]')[1].click())
  await page.wait(350)
  assert.deepEqual(await interact(() => prefs.getSnapshot().hiddenEfforts),['off','minimal'])
  await interact(() => prefs.set({availableModels:[]}))
  assert.equal(await page.eval("document.querySelectorAll('[role=menuitemcheckbox]').length"),0)
  assert.equal(await interact(() => document.querySelector('.codexEffortVisibility button').disabled),true)
  await interact(() => window.showProbe())
  await interact(() => document.querySelector('button[aria-expanded]').click())
  assert.equal(await page.eval('document.querySelector("button[data-variant=primary]").disabled'), true)
  await interact(() => [...document.querySelectorAll('[role=switch]')].slice(0,4).forEach(el=>el.click()))
  assert.equal(await page.eval('document.querySelectorAll("[role=switch]")[4].disabled'), true)
  assert.deepEqual(await page.eval('window.sent'), [])
  await interact(() => document.querySelector('button[data-variant=primary]').click())
  assert.deepEqual(await page.eval('window.sent'), [{endpoint:'usage/probe',confirmed:true,ids:['A','B','C','D']}])
  assert.match(await page.eval('document.body.textContent'), /0%/)
  assert.equal(await page.eval('document.querySelector("button[data-variant=primary]").disabled'), true)
  assert.deepEqual(page.problems,[])
  console.log('PASS: account capabilities, overrides, hidden default, restore, protected last level, keyboard, 340px, rapid toggles, sign-out')
} finally {
  await page?.close()
  server.close()
}
