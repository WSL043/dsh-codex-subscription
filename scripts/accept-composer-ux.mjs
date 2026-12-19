// Local, mock-only rendering of the composer slots and Windows settings.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { launchChrome } from './support/cdp.mjs'

const require = createRequire(import.meta.resolve('tsdown'))
const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')))
const bundle = await rolldown({input:'tests/browser/composer-ux.fixture.jsx',platform:'browser'})
const { output } = await bundle.generate({format:'iife'})
await bundle.close()
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>
:root{color-scheme:dark}
body{max-width:564px;margin:16px auto;padding:0 12px;background:#2b2b2d;color:#eee;font:14px/1.5 system-ui;
--dsw-alias-label-primary:#f0f0f1;--dsw-alias-label-secondary:#c3c5c9;--dsw-alias-label-tertiary:#aaadb3;--dsw-alias-label-dimmed:#929498;
--dsw-alias-border-l2:#444448;--dsw-alias-border-l3:#56585c;--dsw-alias-border-l4:#4a4b50;--dsw-alias-bg-layer-1:#2b2b2e;
--dsw-alias-bg-layer-2:#2b2b2d;--dsw-alias-bg-module-platform:#353639;--dsw-alias-interactive-bg-hover:#46484c;
--dsw-alias-brand-primary:#fff;--dsw-alias-switch-thumb:#313236;--dsw-alias-label-primary-foreground:#17181a}
button{font:inherit;color:inherit}
#menu{width:min(234px,95%);background:#303034;border:1px solid var(--dsw-alias-border-l2);padding:5px;border-radius:14px;display:grid;margin-bottom:12px}
</style><main id="root" class="codexSubscription codexFlat"></main><script>${output[0].code.replaceAll('</script','<\\/script')}</script>`
const server = createServer((req,res) => { res.setHeader('Content-Type','text/html; charset=utf-8'); res.end(html) })
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
let page
try {
  page=await launchChrome({width:610,height:800})
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitMs:450})
  const run = async fn => {
    const result=await page.eval('('+fn.toString()+')()')
    await page.wait(70)
    return result
  }
  assert.deepEqual(page.problems,[])
  await page.until('!!document.querySelector(".codexSubscriptionPickerSetting")',3000,'model visibility control')
  assert.deepEqual(await run(()=>[...document.querySelector('#menu').children].map(n=>n.getAttribute('role'))),['menuitem','menuitem'])
  assert.deepEqual(await run(()=>calls),['activity/status'])
  await run(()=>document.querySelector('.codexSubscriptionContextTrigger').click())
  assert.equal(await run(()=>document.querySelectorAll('select,input[type=checkbox],.codexSessionSummary,.codexActivityButton').length),0)
  assert.equal(await run(()=>document.querySelectorAll('.codexSubscriptionPickerModel').length),3)
  if (process.argv[2]) {
    await page.send('Emulation.setDeviceMetricsOverride',{width:610,height:678,deviceScaleFactor:1.5,mobile:false})
    await page.wait(100)
    await page.shot(process.argv[2])
  }
  await run(()=>document.querySelectorAll('.codexModelTools input[type=radio]')[2].click())
  assert.equal(await run(()=>document.querySelectorAll('.codexSubscriptionPickerModel').length),1)
  await run(()=>document.querySelector('.codexModelHidden button').click())
  assert.ok(await run(()=>document.querySelector('.codexModelEmpty')!==null))
  await run(()=>document.querySelector('.codexModelEmpty button').click())
  assert.equal(await run(()=>document.querySelectorAll('.codexSubscriptionPickerModel').length),3)
  assert.deepEqual(await run(()=>prefs.getSnapshot().disabledModels),['b','c'])
  await run(()=>document.querySelector('.codexModelTools button').click())
  assert.deepEqual(await run(()=>prefs.getSnapshot().disabledModels),[])
  await run(()=>document.querySelector('.codexSkydiveCheck button').click())
  assert.deepEqual(await run(()=>calls),['activity/status','skydive/check'])
  assert.match(await run(()=>document.querySelector('.codexSkydiveCheck').innerText),/空の入力欄/)
  await run(()=>document.querySelectorAll('.codexSkydiveGuide input')[1].click())
  assert.match(await run(()=>document.querySelector('.codexSkydiveSteps').innerText),/12/)
  if (process.argv[3]) {
    await run(()=>prefs.set({locale:'zh',disabledModels:['b','c']}))
    await page.shot(process.argv[3])
  }
  await run(()=>document.querySelectorAll('.codexSkydiveGuide input')[2].click())
  assert.match(await run(()=>document.querySelector('.codexSkydiveSteps').innerText),/notepad\.exe/)
  await page.send('Emulation.setDeviceMetricsOverride',{width:340,height:780,deviceScaleFactor:1,mobile:true})
  for (const locale of ['ja','en','zh','es','de','fr','pt','ru']) {
    await page.eval('prefs.set({locale:"'+locale+'"})')
    await page.wait(50)
    assert.equal(await run(()=>document.documentElement.scrollWidth<=innerWidth),true,locale)
    assert.doesNotMatch(await run(()=>document.body.innerText),/skydiveHow_|skydiveResult_|undefined|NaN/)
  }
  assert.deepEqual(await run(()=>calls),['activity/status','skydive/check'])
  assert.deepEqual(page.problems,[])
  console.log('PASS: two native rows, idle session, visibility filters, local check, permission guide, 8 locales at 340px')
} finally {
  await page?.close()
  server.close()
}
