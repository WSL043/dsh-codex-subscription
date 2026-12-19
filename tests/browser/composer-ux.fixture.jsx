import { createRoot } from 'react-dom/client'
import { useSyncExternalStore } from 'react'
import { PickerModelsPreference } from '../../src/client-preferences.jsx'
import { WindowsSkydiveGuide } from '../../src/client-skydive-guide.jsx'
import { SwitchRow } from '../../src/client-preferences-shared.jsx'
import { CodexNativeModelOptions } from '../../src/client-model-select.jsx'
import { TaskActivity } from '../../src/client-task-activity.jsx'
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
  return {ok:true,value:method==='skydive/check' ? 'focus_required' : null}
}}
function Test() {
  const snapshot=useSyncExternalStore(preference.subscribe,preference.getSnapshot)
  const t = k=>({ja,zh,en,de,es,fr,pt,ru})[snapshot.locale][k] ?? k
  const props = {preference,rpc,t,snapshot,active:true}
  const composer = {...props,directory,sessionPreferences,available:true,sessionId:'test'}
  return <>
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
