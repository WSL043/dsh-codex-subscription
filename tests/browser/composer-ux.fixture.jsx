import { createRoot } from 'react-dom/client'
import { useSyncExternalStore } from 'react'
import { PickerModelsPreference } from '../../src/client-preferences.jsx'
import { WindowsSkydiveGuide } from '../../src/client-skydive-guide.jsx'
import { SwitchRow } from '../../src/client-preferences-shared.jsx'
import { CodexNativeModelOptions } from '../../src/client-model-select.jsx'
import { TaskActivity } from '../../src/client-task-activity.jsx'
import { ComposerImagePreviews } from '../../src/client-image-previews.jsx'
import { STYLE } from '../../src/client-styles.js'
import ja from '../../src/locales/ja.js'
import { zh } from '../../src/locales/zh.js'
import { en } from '../../src/locales/en.js'
import de from '../../src/locales/de.js'
import es from '../../src/locales/es.js'
import fr from '../../src/locales/fr.js'
import pt from '../../src/locales/pt.js'
import ru from '../../src/locales/ru.js'

document.head.appendChild(document.createElement('style')).textContent = STYLE
let state = {
  locale:'ja',status:'ready',writable:true,skydive:'on',skydiveWindowsMode:'status',
  disabledModels:['b','c'],speedMode:'standard',verbosityModels:['a'],fastModels:['a'],
  imageViewer:true,imageEditing:true,imageAnnotations:true,inputImageDetail:'auto',
  draftAttachmentCount:1,
  availableModels:[
    {id:'a',name:'GPT-6.3-Astra',recommended:'low',image:true,audio:true},
    {id:'b',name:'GPT-6.2-Astra',recommended:'low',image:true},
    {id:'c',name:'GPT-6.2-Sol',recommended:'medium',image:true},
  ],
}
const listeners = new Set()
const preference = window.prefs = {
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
  getSnapshot: () => state,
  set(patch) { state={...state,...patch}; for (const fn of listeners) fn() },
}
const selection = {current:{provider:'openai-codex',model:'a'}}
const session = {writable:true,status:'ready',speedMode:'default',outputVerbosity:'default'}
const directory = {subscribe:()=>()=>{},getSnapshot:()=>selection}
const sessionPreferences = {...directory,getSnapshot:()=>session}
window.calls = []
const rpc = {async call(_,method) {
  window.calls.push(method)
  if (method==='account/routing') return {ok:true,value:{account:'fixture-a',writable:true,
    accounts:[{id:'fixture-a',alias:'Work'},{id:'fixture-b',alias:'Other',active:true}]}}
  return {ok:true,value:method==='skydive/check' ? 'focus_required' : null}
}}
window.viewerOpened = 0
window.retryClicked = 0
const previewService = {
  getSnapshot: () => null,
  open: () => { window.viewerOpened += 1 },
  close: () => {},
}
const NativeMockAttachments = ({ attachments, uploads }) => <div className="mockRail">
  {attachments.map(att => <button key={att.id} type="button" data-att-id={att.id}
    onClick={() => { if (uploads?.[att.id]?.status === 'error') window.retryClicked += 1 }}>
    <img src={att.previewUrl} alt={att.file.name} width="64" height="64" />
  </button>)}
</div>
const nativeAttachmentEntry = { component: NativeMockAttachments, locale: 'conversation' }
const watchNativeAttachments = () => () => {}
const nativeAttachments = () => nativeAttachmentEntry
const pixelPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function Test() {
  const snapshot=useSyncExternalStore(preference.subscribe,preference.getSnapshot)
  const t = k=>({ja,zh,en,de,es,fr,pt,ru})[snapshot.locale][k] ?? k
  const props = {preference,rpc,t,snapshot,active:true}
  const composer = {...props,directory,sessionPreferences,available:true,sessionId:'test'}
  const draftAttachments = Array.from({ length: snapshot.draftAttachmentCount ?? 1 }, (_, index) => ({
    id: `img-${index + 1}`,
    kind: 'image',
    previewUrl: `${pixelPng}#${index + 1}`,
    width: 120,
    height: 120,
    file: { name: `sample-${index + 1}.png`, type: 'image/png', size: 1024 },
  }))
  const uploads = { 'img-2': { status: 'error' } }
  return <>
    <section id="composer-card" data-composer-card>
      <ComposerImagePreviews
        attachments={draftAttachments}
        uploads={uploads}
        directory={directory}
        preference={preference}
        service={previewService}
        nativeAttachments={nativeAttachments}
        watchNativeAttachments={watchNativeAttachments}
        nativeTranslate={t}
        sessionId="test"
        t={t}
      />
      <div id="composer-scroll" data-input-scroll>
        <div id="composer-input" data-composer-input contentEditable suppressContentEditableWarning>
          测试中文输入：开启图片查看器并上传图片后，文字和光标完整显示不被裁切。
        </div>
      </div>
      <div id="composer-row">Toolbar</div>
    </section>
    <section id="menu" role="menu"><CodexNativeModelOptions {...composer}/><TaskActivity {...composer}/></section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard">
      <PickerModelsPreference {...props}/>
    </section>
    <section className="codexSubscriptionCard codexSubscriptionPreferencesCard">
      <SwitchRow title="Skydive" beta t={t} loaded checked={snapshot.skydive==='on'} stateText={t('skydiveWindows')}
        onChange={on=>preference.set({skydive:on?'on':'off', skydiveWindowsMode:'status'})}/>
      {snapshot.skydive==='on' && <WindowsSkydiveGuide {...props}/>}
    </section>
  </>
}
createRoot(document.getElementById('root')).render(<Test />)
