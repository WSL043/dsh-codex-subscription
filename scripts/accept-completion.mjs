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
const entry = resolve('src/activity-test-fixture.jsx')
const bundle = await rolldown({
  input: entry, platform: 'browser',
  plugins: [{ name: 'virtual-fixture', resolveId(id) { if (id === entry) return id },
    load(id) { if (id === entry) return `
      import { createRoot } from 'react-dom/client'
      import {useState} from 'react'
      import {SoundOutput} from './client-sound.jsx'
      import {TaskActivity} from './client-task-activity.jsx'
      import {ReferenceQueue} from './client-reference-queue.jsx'
      import {LocalCheck} from './client-local-check.jsx'
      import {STYLE} from './client-styles.js'
      import {SUBSCRIPTION_IMAGE_VIEWER_CSS} from './subscription-image-viewer-styles.js'
      import {zh} from './locales/zh.js'
      document.head.appendChild(document.createElement('style')).textContent = STYLE+SUBSCRIPTION_IMAGE_VIEWER_CSS
      const selection = {current:{provider:'openai-codex'}}
      const directory = {subscribe:()=>()=>{},getSnapshot:()=>selection}
      const t = k=>zh[k] ?? k
      const now=Date.now()
      const task = {live:{phase:'streaming',start:now-3000},ultra:{effort:'high',count:2},started:2,
        speeds:['standard','fast','standard'],children:[{number:1,status:'done',ms:5000},{number:2,status:'running',time:now-1800}],
        history:[{time:now,event:'done',ms:5000,failure:'WS_CLOSED',after:false}],budget:{window:380000,reserved:16000,threshold:298464,original:52,kept:8}}
      const rpc = {call:async(_,method)=>({ok:true,value:method==='activity/status'?task:method==='activity/web'?
        [{time:now,source:'Codex',event:'searchEmpty',total:0,ms:20}]:{installed:true,present:true,adapter:true,spawn:true,policy:true,models:3,version:'1.0.0'}})}
      const canvas=document.createElement('canvas')
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#7c91ac';ctx.fillRect(0,0,300,150)
      const item={src:canvas.toDataURL()}
      function Test() {
        const [show,set]=useState(false)
        const close=()=>set(false)
        const service={invoke:async(_,data)=>{window.sent=data.references.map(f=>f.name)},getSnapshot:()=>({revision:1}),close}
        return <><LocalCheck active rpc={rpc} t={t} />
          <LocalCheck active subagent rpc={rpc} t={t} accountSnapshot={{account:{authenticated:true}}} />
          <footer style={{display:'flex',justifyContent:'space-between',padding:'12px'}}>
            <button id="order" style={{background:'transparent',border:0,cursor:'pointer'}} onClick={()=>set(true)}>{t('referenceOrder')}</button>
            <TaskActivity available sessionId="test" directory={directory} rpc={rpc} t={t}/>
          </footer>
          {show&&<ReferenceQueue item={item} service={service} revision={1} t={t} close={close}/>}</>
      }
      const root=createRoot(document.getElementById('root'))
      root.render(<Test/>)
      window.checkNative=()=>{
        const row={label:'Codex A',start:now,last:now,calls:1,phase:'nativeThinking',events:[],inputTokens:60,outputTokens:10,cachedInputTokens:0,tokens:70}
        const state={time:now+1000,rows:[{...row,id:'a'},{...row,id:'b',label:'Codex B',end:now+500,status:'task_done'}]}
        const feed={subscribe:()=>()=>{},read:()=>state,refresh:()=>{}}
        const local={call:async(_,method,payload)=>{
          if(method==='activity/native-stop')window.stopRequest=payload
          return {ok:true,value:method==='activity/native-result'?'Test preview':method==='activity/native-stop'?true:null}
        }}
        root.render(<TaskActivity available nativeEnabled nativeActivity={feed} sessionId="native" directory={directory} rpc={local} t={t}/>)
      }
      window.checkSound=()=>{
        const wav=new Uint8Array(48044)
        const view=new DataView(wav.buffer)
        const label=(i,s)=>wav.set(new TextEncoder().encode(s),i)
        label(0,'RIFF');label(8,'WAVEfmt ');label(36,'data')
        for(const [i,n] of [[4,48036],[16,16],[24,12000],[28,24000],[40,48000]]) view.setUint32(i,n,true)
        for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(i,n,true)
        const clip={seq:3,name:'sound.wav',seconds:2,bytes:wav.length}
        const sound={call:async()=>({ok:true,value:{total:wav.length,offset:0,encoded:btoa(String.fromCharCode(...wav))}})}
        const idle={call:async()=>({ok:true,value:{history:task.history}})}
        window.historyRef={current:null}
        root.render(<><TaskActivity available sessionId="idle" directory={directory} rpc={idle} t={t} activity={window.historyRef}/>
          <SoundOutput node={{data:{clips:[clip]}}} rpc={sound} t={t} sessionId="idle"/></>)
      }
    ` } }],
})
const { output } = await bundle.generate({ format: 'iife' })
await bundle.close()
function html() {
  return `<!doctype html><meta charset="utf-8"><title>长任务和图片编辑 · v3.5.1 本地交互预览</title><meta name="viewport" content="width=device-width"><style>
    :root{color-scheme:dark}
    body{margin:28px auto;padding:0 18px;max-width:564px;font:14px/1.55 system-ui;background:#2b2b2d;color:#eeeeef;
      --dsw-alias-label-secondary:#b0b3b9;--dsw-alias-label-tertiary:#979ba3;--dsw-alias-label-dimmed:#808288;--dsw-alias-label-primary:#f0f0f2;
      --dsw-alias-bg-layer-1:#303032;--dsw-alias-border-l2:#444448;--dsw-alias-bg-layer-2:#393a3e;--dsw-alias-bg-module-platform:#353639;--dsw-alias-interactive-bg-hover:#494b50;
      --dsw-elevation-prominent:0 12px 28px #0003,0 2px 6px #0002}
    button{font:inherit;color:inherit}
    p{margin:16px 2px;color:#aeb2b9;font-size:13px}
    @media(max-width:430px){body{padding:0 12px}}
    h3{font-size:15px}h3 small{font-weight:400;color:#b0b3b9;margin-inline-start:12px}
    </style><main class="codexSubscription codexFlat"><h3>任务面板<small>本地模拟数据 · v3.5.1</small></h3><section id="root" class="codexSubscriptionCard codexSubscriptionPreferencesCard"></section><p>仅供体验。使用模拟模型，刷新即可重置，不连接账号。</p></main><script>` + output[0].code.replaceAll('</script', '<\\/script') + '</script>'
}
if (process.argv[3]) writeFileSync(process.argv[3],html())
const server = createServer((req,res) => {
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end(html())
})
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
let page
try {
  page = await launchChrome({width:540,height:620})
  await page.goto('http://127.0.0.1:' + server.address().port + '/', {waitMs:350})
  const interact = async fn => {
    const result = await page.eval('(' + fn.toString() + ')()')
    await page.wait(90)
    return result
  }
  await page.until('document.querySelector(".codexActivityButton")!==null',3000,'activity button')
  await interact(()=>document.querySelectorAll('summary').forEach(s=>s.click()))
  assert.match(await page.eval('document.body.innerText'),/搜索无结果/)
  assert.match(await page.eval('document.body.innerText'),/沙箱策略接口/)
  await interact(()=>document.querySelector('.codexActivityButton').click())
  const panel=await page.eval('document.querySelector(".codexTaskPanel").innerText')
  assert.match(panel,/WebSocket → SSE/)
  assert.match(panel,/Ultra/)
  assert.doesNotMatch(panel,/task_|undefined|NaN/)
  if(process.argv[2]) await page.shot(process.argv[2])
  await page.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await page.until('!document.querySelector(".codexTaskPanel")',2000,'dismiss task popover')
  await page.send('Emulation.setDeviceMetricsOverride',{width:340,height:640,deviceScaleFactor:1,mobile:true})
  await interact(()=>document.getElementById('order').click())
  await interact(()=>{
    const input=document.querySelector('input[type=file]'), transfer=new DataTransfer()
    const raw=atob(document.querySelector('.dcsiv-refrow img').src.split(',')[1])
    for(const name of ['a.png','b.png','c.png']) transfer.items.add(new File([Uint8Array.from(raw,c=>c.charCodeAt(0))],name,{type:'image/png'}))
    input.files=transfer.files
    input.dispatchEvent(new Event('change',{bubbles:true}))
  })
  assert.equal(await page.eval('document.querySelectorAll(".dcsiv-refrow").length'),4)
  await interact(()=>document.querySelectorAll('.dcsiv-refrow')[3].querySelector('button').click())
  await interact(()=>document.querySelectorAll('.dcsiv-refrow')[1].querySelectorAll('button')[2].click())
  assert.ok(await page.eval('document.querySelector(".dcsiv-references").scrollWidth <= document.querySelector(".dcsiv-references").clientWidth'))
  if(process.argv[3]) await page.shot(process.argv[3])
  await interact(()=>document.querySelector('.dcsiv-references footer button:last-child').click())
  assert.deepEqual(await page.eval('sent'),['c.png','b.png'])
  await interact(()=>window.checkSound())
  await page.clickElement('.codexSoundCard>button','▶ 播放')
  await page.until('document.querySelector(".codexSoundCard audio")?.currentTime>0.1',5000,'WAV playback')
  assert.equal(await page.eval('document.querySelectorAll(".codexActivityButton").length'),0)
  await interact(()=>window.historyRef.current())
  await page.until('!!document.querySelector(".codexTaskPanel")',3000,'idle history')
  await interact(()=>window.checkNative())
  await page.until('document.querySelector(".codexNativeCount")?.textContent==="1"',3000,'running count')
  assert.equal(await page.eval('document.querySelectorAll(".codexActivityButton").length'),1)
  await interact(()=>document.querySelector('.codexActivityButton').click())
  await page.until('document.querySelectorAll(".codexNativeTask").length===2',3000,'parallel tasks')
  const detail=await page.eval('document.querySelector(".codexNativeTask").innerText')
  assert.match(detail,/思考中/)
  assert.match(detail,/输入 60 · 输出 10 · 缓存输入 0/)
  await interact(()=>document.querySelectorAll('.codexNativeTask')[1].querySelector('button').click())
  assert.equal(await page.eval('document.querySelector(".codexTaskPreview").textContent'),'Test preview')
  await interact(()=>document.querySelector('.codexNativeTask button').click())
  assert.equal(await page.eval('!!window.stopRequest'),false)
  await interact(()=>document.querySelector('.codexNativeTask button').click())
  assert.deepEqual(await page.eval('window.stopRequest'),{sessionId:'native',id:'a'})
  assert.deepEqual(page.problems,[])
  console.log('PASS: web history, runtime checks, task transport and keyboard, 340px reference order to draft')
} finally {
  await page?.close()
  server.close()
}
