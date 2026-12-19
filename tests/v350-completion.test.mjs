import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createSubscriptionPreferencesTool} from '../src/subscription-preferences-tool.js'
import {createSessionPreferences} from '../src/session-preferences.js'
import {createResponseScopes} from '../src/response-scopes.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createTaskMonitor} from '../src/task-monitor.js'
import {createImageRecovery} from '../src/image-save-recovery.js'
import {draftAudioStatus} from '../src/media-intake.js'
import {moveReference, referenceDraft} from '../src/reference-queue.js'
import {createSketchLayers} from '../src/sketch-layers.js'
import {applySketchCommands, createSketchCommandSession} from '../src/sketch-commands.js'
import {alignmentCommands, objectBounds} from '../src/sketch-objects.js'
import {previewBudget, compactionThreshold} from '../src/context-budget.js'
import {observeQuotaForecast, estimateQuotaForecast, createQuotaForecastReader} from '../src/quota-forecast.js'
import {draftModelDirectory} from '../src/composer-attachment-native.js'
import {safeTimeline} from '../src/activity-summary.js'

test('DSH session-maybe attachments render natively before a session is resolved',()=>{
  const store={}, seen=[]
  const dirs={directoryFor(id){ seen.push(id); return {store} }}
  assert.equal(draftModelDirectory(undefined,dirs),undefined)
  assert.equal(draftModelDirectory('',dirs),undefined)
  assert.deepEqual(seen,[])
  assert.equal(draftModelDirectory('s',dirs),store)
  assert.deepEqual(seen,['s'])
  assert.equal(draftModelDirectory('s',{directoryFor(){throw Error('disposed')}}),undefined)
})

test('activity keeps no raw tool, task, session, or transport error data and rejects stale finishes',()=>{
  let now=100
  const m=createTaskMonitor({now:()=>now})
  const stale=m.stream('private','private')
  const active=m.stream('private','websocket-preferred')
  stale.finish('failed',true)
  assert.equal(m.read('private').live.phase,'connecting')
  active.headers()
  assert.equal(m.read('private').live.phase,'waiting')
  active.event()
  assert.equal(m.read('private').live.phase,'streaming')
  now+=900
  active.finish('completed',true,{websocketFailure:'WS_CLOSED',websocketFailurePhase:'before-first-event',message:'private'})
  const {history}=m.read('private')
  assert.equal(history[0].failure,'WS_CLOSED')
  assert.equal(history[0].ms,900)
  history.pop()
  assert.equal(m.read('private').history.length,1)
  const child={parentSessionId:'private',runId:'private',stopReason:'aborted'}
  m.child(child,true); m.child(child,true); m.child(child,false)
  m.delegation('private',{effectiveEffort:'high',tools:['private']})
  m.speeds('private','fast','standard','private')
  m.audio('private',{current:[1,0,0,0],history:[2,3,4,5]})
  const state=m.read('private')
  assert.equal(state.started,1)
  assert.equal(state.children[0].status,'cancelled')
  assert.equal(state.ultra.count,1)
  assert.deepEqual(state.speeds,['fast','standard',undefined])
  assert.deepEqual(state.audio[1],[2,3,4,5])
  assert.ok(!JSON.stringify(state).includes('private'))
  assert.equal(m.read('other'),null)
  m.clear()
  assert.equal(m.read('private'),null)
})
test('quota wait cancellation applies once and cannot stop a replacement timer',()=>{
  const m=createTaskMonitor({now:()=>300})
  const a=m.wait('a',500), first=m.read('a').wait.token
  const b=m.wait('a',700), second=m.read('a').wait.token
  assert.equal(a.signal.aborted,true)
  a.close('cancel')
  assert.equal(m.read('a').wait.until,1000)
  assert.equal(m.cancel('a',first),false)
  assert.equal(m.cancel('b',second),false)
  assert.equal(m.cancel('a',second),true)
  assert.equal(m.cancel('a',second),false)
  assert.ok(b.signal.aborted)
  b.close('cancel')
  assert.equal(m.read('a').history.at(-1).event,'quotaCancel')
})
test('temporary image recovery shares duplicate saves, rejects replay and expires without generating',async()=>{
  let now=0, attempts=0
  const store={async save(id,bytes){
    attempts++
    assert.equal(id,'a')
    assert.deepEqual([...bytes],[5,7])
    if(attempts===1) throw Error('Disk full')
    return {assetId:'new'}
  }}
  const cache=createImageRecovery({store,now:()=>now,ttl:10000,limit:4})
  const keep=()=>cache.retain('a',new Uint8Array([5,7]),'x.png','image/png')
  keep()
  const {token}=cache.status('a')
  await assert.rejects(cache.retry('b',token))
  await assert.rejects(cache.retry('a',token),/Disk full/)
  const [one,two]=await Promise.all([cache.retry('a',token),cache.retry('a',token)])
  assert.deepEqual(one,two)
  assert.equal(attempts,2)
  await assert.rejects(cache.retry('a',token))
  keep()
  now+=10001
  assert.equal(cache.status('a'),undefined)
  assert.equal(attempts,2)
})
test('discard during a delayed local save prevents restoring an old account image',async()=>{
  let release,removed
  const cache=createImageRecovery({store:{save:()=>new Promise(resolve=>{release=resolve}),remove:async v=>{removed=v}}})
  cache.retain('a',new Uint8Array([1]),'x.png','image/png')
  const retry=cache.retry('a',cache.status('a').token)
  await Promise.resolve()
  cache.clear()
  release('old')
  await assert.rejects(retry,/expired/)
  assert.equal(removed,'old')
})
test('draft audio admission inspects at most the first 64 bytes, prioritizes newest and separates failures',async()=>{
  const clip=(id,size=12,data='RIFF0000WAVE')=>({id,file:{size,name:'clip.wav',slice(start,end){
    assert.equal(start,0);assert.equal(end,64)
    return new Blob([data])
  }}})
  const clips=Array.from({length:9},(_,i)=>clip(i))
  const results=await draftAudioStatus(clips,true)
  assert.equal(results.get(0),'audioTooMany')
  assert.equal([...results.values()].filter(v=>v==='audioReady').length,8)
  const over=await draftAudioStatus([clip('old'),clip('new',50*1024*1024),clip('bad',8,'invalid')],true)
  assert.equal(over.get('bad'),'badAudio')
  assert.equal(over.get('old'),'audioTooLarge')
  assert.equal(over.get('new'),'audioReady')
  assert.equal((await draftAudioStatus(clips,false)).get(3),'unsupportedMedia')
})
test('reference order and numbering follow the actual files after moves and removal',()=>{
  const files=['a','b','c'].map(name=>({name,type:'image/png',size:50}))
  const order=moveReference(files,2,0).filter(f=>f.name!=='b')
  assert.deepEqual(order.map(f=>f.name),['c','a'])
  assert.deepEqual(files.map(f=>f.name),['a','b','c'])
  assert.equal(referenceDraft(order,()=>'{order}'),'#2 → #3')
  assert.throws(()=>referenceDraft([...files,...files],()=>''),/Invalid/)
  assert.throws(()=>referenceDraft([{type:'image/gif',size:1}],()=>''),/Invalid/)
})
const shape=(x,y,id)=>({op:'stroke',id,shape:'polygon',color:'#123456',fill:true,points:[{x,y},{x:x+.12,y},{x,y:y+.15}]})
const two=[shape(.1,.2,'a'),shape(.6,.5,'b')]
test('all six group alignment actions preserve geometry and original undo state',()=>{
  const doc=applySketchCommands(createSketchLayers(),two), previous=structuredClone(doc)
  for(const axis of ['x','y']) for(const anchor of [0,.5,1]){
    const commands=alignmentCommands(doc.active,doc.layers[0].strokes,axis,anchor)
    const next=applySketchCommands(doc,commands)
    const [a,b]=next.layers[0].strokes.map(objectBounds)
    const edge=r=>r[axis]+anchor*r[axis==='x'?'width':'height']
    assert.ok(Math.abs(edge(a)-edge(b))<1e-9)
    assert.ok(Math.abs(a.width-.12)<1e-9)
    assert.deepEqual(doc,previous)
  }
})
test('preview projects the entire batch, invalid command 99 and stale render cannot commit',async()=>{
  const doc=createSketchLayers()
  let revision=0, change=false
  const run=createSketchCommandSession({available:()=>true,busy:()=>false,document:()=>doc,
    snapshot:()=>({documentId:'d',revision}),commit:()=>assert.fail('preview committed'),
    preview:async (_,next)=>{assert.equal(next.layers[0].strokes.length,2); if(change) revision++; return 'preview'}})
  const req={action:'preview',revision:0,documentId:'d',commands:two}
  const result=await run(req)
  assert.deepEqual(result.projection,{layers:1,strokes:2,points:6,applied:false})
  const commands=Array.from({length:98},(_,i)=>shape(.1,.1,'id'+i)).concat({op:'invalid'})
  await assert.rejects(run({...req,commands}),/commands\[98\]/)
  change=true
  await assert.rejects(run(req),{code:'SKETCH_STALE'})
  assert.equal(doc.layers[0].strokes.length,0)
})
test('context estimates respect both reservation and pressure limits',()=>{
  for(const reserve of [0,16000,64000]){
    const value=previewBudget(400000,95,reserve)
    assert.equal(value.effective,380000)
    assert.equal(value.threshold,compactionThreshold(380000,reserve))
  }
  assert.equal(previewBudget(80000,95,40000).threshold,null)
})
test('web history admits only safe statuses and totals, never targets, URLs or free-form providers',()=>{
  const timeline=safeTimeline([{time:1,event:'fetchStopped',source:'http',ms:10,url:'private'},
    {time:2,event:'searchEmpty',source:'private',total:0},{time:3,event:'private'}])
  assert.deepEqual(timeline,[{time:1,event:'fetchStopped',source:'http',ms:10},{time:2,event:'searchEmpty',total:0}])
})
test('quota replay covers steady, idle, reset and burst. Calibration storage has no account identifiers',async()=>{
  const now=1700000000000
  const scope={scope:'private',limitId:'private'}
  const step=5*60000
  const limits={windowSeconds:18000,resetsAt:now/1000+18000}
  function replay(seq) {
    let state, window, stamp
    const results=seq.map((remainingPercent,i)=>{
      window={...limits,remainingPercent}; stamp=now+i*step
      state=observeQuotaForecast(state,[window],stamp,scope).state
      return estimateQuotaForecast(state,window,stamp,scope)
    })
    return {results,state,stamp}
  }
  const steady=replay([90,85,80,75,70,65,60])
  const ready=steady.results.filter(f=>f.status==='ready')
  assert.ok(ready.length>=4)
  const last=ready.at(-1)
  assert.ok(last.runwayMinSeconds<=3600 && last.runwayMaxSeconds>=3600)
  assert.ok(Math.abs(last.runwaySeconds-3600)<120)
  assert.equal(replay([90,90,90,90,90,90,90]).results.at(-1).status,'flat')
  assert.notEqual(replay([90,85,80,75,100]).results.at(-1).status,'ready')
  assert.ok(replay([90,89,88,60,50,40]).results.every(f=>!(f.runwaySeconds<0)))
  const reader=createQuotaForecastReader({now:()=>steady.stamp,enabled:()=>true,
    stateStore:{load:async()=>steady.state,usage:async()=>({bytes:80,limit:200})}})
  const data=await reader.storage()
  assert.deepEqual(data.cycles,[{duration:18000,count:7,status:'ready'}])
  assert.ok(!JSON.stringify(data).includes('private'))
})

test('preference approvals bind to the current turn or session, never leaking to another session or defaults',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'dsh-preferences-scopes-'))
  t.after(()=>rm(directory,{recursive:true,force:true}))
  const defaults=()=>({speedMode:'standard',outputVerbosity:'low',reasoningSummary:'auto'})
  const preferences=createSessionPreferences({directory,defaults})
  preferences.initialize()
  const session={id:'a',header:{createdAt:1}}, other={id:'b',header:{createdAt:2}}
  preferences.created(session); preferences.created(other)
  const scopes=createResponseScopes({live:id=>id==='a'?session:other,preferences,defaults})
  const exec={agent:{session},signal:AbortSignal.timeout(5000),callId:'1'}
  let approval='rejected'
  const tool=createSubscriptionPreferencesTool(()=>assert.fail('wrote global defaults'),()=>({request:()=>approval}),scopes)
  const run=(scope,patch)=>tool.execute({action:'update',scope,...patch},exec)
  scopes.event(session,{type:'turn/start'})
  await assert.rejects(run('session',{reasoningSummary:'concise'}),/approve/)
  assert.equal(preferences.current(session).reasoningSummary,undefined)
  approval='allowed-once'
  await run('session',{reasoningSummary:'concise'})
  await run('turn',{outputVerbosity:'high'})
  assert.equal(scopes.apply(session,preferences.forRequest(session)).outputVerbosity,'high')
  assert.equal(scopes.apply(other,preferences.forRequest(other)).outputVerbosity,'low')
  scopes.event(session,{type:'turn/end'})
  assert.equal(scopes.apply(session,preferences.forRequest(session)).outputVerbosity,'low')
  assert.equal(preferences.forRequest(session).reasoningSummary,'concise')
  assert.equal(preferences.forRequest(other).reasoningSummary,undefined)
  const restored=createSessionPreferences({directory,defaults})
  restored.initialize()
  assert.equal(restored.current(session).reasoningSummary,'concise')
  assert.equal(restored.current(session).outputVerbosity,'low')
  await assert.rejects(run('turn',{outputVerbosity:'high'}),/active Codex turn/)
  scopes.event(session,{type:'turn/start'})
  let release
  approval=new Promise(resolve=>{release=resolve})
  const delayed=run('turn',{outputVerbosity:'high'})
  await Promise.resolve()
  scopes.event(session,{type:'turn/end'})
  scopes.event(session,{type:'turn/start'})
  release('allowed-once')
  await assert.rejects(delayed,/expired/)
  assert.equal(scopes.apply(session,preferences.forRequest(session)).outputVerbosity,'low')
})
