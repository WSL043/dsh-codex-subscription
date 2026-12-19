import { watchSkydive } from '../src/skydive-tool.js'
import { createSketchDocumentLifecycle } from '../src/sketch-document-lifecycle.js'
import { createSketchLayers } from '../src/sketch-layers.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWindowsSkydive, withWindowsHelper, runWindowsHelper } from '../src/windows-skydive.js'
import { hiddenEfforts, visibleReasoning } from '../src/effort-visibility.js'
import { createPersistentPreset } from '../src/persistent-execution.js'
import { creditExpiry } from '../src/credit-expiry.js'
import { activitySummary, safeTimeline } from '../src/activity-summary.js'
import { recordReplayState, replayTrimmed } from '../src/sketch-replay.js'
import { applySketchCommands } from '../src/sketch-commands.js'
import { objectBounds } from '../src/sketch-objects.js'

const helper = async fn => fn('virtual', tmpdir())
const id = 'DSH0123456789ab'
const request = { action: 'run', task: 'offline fixture' }

test('Windows readiness requires an empty composer and does not certify screen permission', async () => {
  const bridge = createWindowsSkydive({ helper, run: async (_, [arg]) => ({state:'idle', composer:arg === 'await-focus'}) })
  assert.equal((await bridge.status()).state, 'unknown')
  const ready = await bridge.status(undefined, true)
  assert.equal(ready.state, 'idle')
  assert.equal(ready.screen_access, 'unverified')
})
test('Windows text is sent once on stdin, only a scoped accessible receipt is accepted', async () => {
  let count = 0
  const bridge = createWindowsSkydive({ helper, run: async (_, args, task) => {
    assert.deepEqual(args, ['run'])
    assert.equal(task, request.task)
    return {id: count++ ? 'stale' : id, source:'windows_uia', state:'result', text:'完成'}
  } })
  assert.equal((await bridge.submit(request)).text, '完成')
  assert.equal((await bridge.submit(request)).state, 'unconfirmed')
  assert.equal(count, 2)
})
test('Windows stop cancels only the active request and blocks concurrent sends', async () => {
  const bridge = createWindowsSkydive({ helper, run: async (_, args, task, signal) =>
    new Promise(resolve => signal.addEventListener('abort', () => resolve({stopped:true}))) })
  assert.equal((await bridge.stop()).stopped, false)
  const pending = assert.rejects(bridge.submit(request), {name:'AbortError'})
  await assert.rejects(bridge.submit(request), /busy/)
  assert.equal((await bridge.stop()).stopped, true)
  await pending
  assert.equal((await bridge.stop()).stopped, false)
})
test('Windows frame import stays inside the job directory and validates size and header', async t => {
  const dir = await realpath(await mkdtemp(join(tmpdir(),'dsh-frame-test-')))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  let invalid = false
  const bridge = createWindowsSkydive({ helper: async fn => fn('virtual',dir), run: async (_, [action,target,path]) => {
    assert.equal(action,'frame')
    assert.equal(target,'notepad.exe')
    await writeFile(path, invalid ? Buffer.alloc(32) : png)
    return {id, state:'frame_ready',path:'ignored'}
  } })
  const frame = {...request, action:'frame', target:'notepad.exe'}
  const attachments = { imageLimits:{maxImageBytes:1024,maxMessageImageBytes:1024}, saveImage: ({data}) => data }
  assert.deepEqual((await bridge.submit(frame,attachments)).image,png)
  invalid = true
  await assert.rejects(bridge.submit(frame,attachments), /Invalid Skydive PNG/)
})
test('Windows packaged helper compiles and parses synthetic receipts without opening Skydive', {skip:process.platform !== 'win32'}, async () => {
  const reply = await withWindowsHelper(binary => runWindowsHelper(binary, ['self-test']))
  assert.equal(reply.state, 'ok')
})
test('hidden effort preferences keep a normal fallback and preserve original capabilities', () => {
  const reasoning = {efforts:['low','high','ultra','persistent'].map(id=>({id})),defaultEffort:'high'}
  assert.deepEqual(hiddenEfforts(['low','low','bad']), ['low'])
  assert.equal(visibleReasoning(reasoning,['high']).defaultEffort,'low')
  assert.deepEqual(visibleReasoning(reasoning,['low','high']).efforts.map(e=>e.id),['high','ultra','persistent'])
  assert.equal(reasoning.efforts.length,4)
})
test('late wake events cannot interrupt a newer sleep or a different session', () => {
  const { monitor } = createPersistentPreset({})
  let count = 0
  const begin = () => monitor.begin({session:{id:'A'}},30,()=>count++)
  const end = begin()
  const first = monitor.read('A').waitId
  begin()
  end()
  const second = monitor.read('A').waitId
  assert.ok(!monitor.read('A',true,first))
  assert.ok(!monitor.read('B',true,second))
  assert.ok(monitor.read('A',true,second))
  assert.ok(!monitor.read('A',true,second))
  assert.equal(count,1)
})
test('a known expired API grant cannot fall back to an estimated future expiry', () => {
  const now = Date.UTC(2026,10,20)
  assert.equal(creditExpiry({planType:'pro',balance:62500,apiExpiresAt:now}, now), undefined)
})
test('diagnostic activity has a closed set of names and positive integer values', () => {
  assert.deepEqual(activitySummary({account:'secret',user:42,audioCount:4,imageHigh:-4,predictionMs:'text'}), {audioCount:4})
})
test('drawing bounds work for very long strokes without spreading function arguments', () => {
  const points = Array.from({length:150000}, (_,i)=>({x:i/150000,y:1}))
  assert.deepEqual(objectBounds({points}),{x:0,y:1,width:149999/150000,height:0})
})
test('a failed drawing batch reports the command index and preserves the original', () => {
  const doc = {layers:[{id:1,strokes:[]}]}
  assert.throws(()=>applySketchCommands(doc,[{op:'layer',action:'rename',id:1,value:'OK'},null]),/commands\[1\]/)
  assert.equal(doc.layers[0].name,undefined)
})
test('replay warns only when history was actually dropped, resetting for a new drawing', () => {
  const states = []
  for(let i=0;i<2000;i++) recordReplayState(states,{i})
  assert.equal(replayTrimmed(states),false)
  recordReplayState(states,{i:2000})
  assert.equal(replayTrimmed(states),true)
  assert.equal(states[0].i,1)
  states.length = 0
  recordReplayState(states,{i:0})
  assert.equal(replayTrimmed(states),false)
})

test('Windows status-only, task, and window permissions are separate and checked after approval', async t => {
  const config = {skydive:'on'}
  let tool, listener, approvals=0, sends=0, revoked=false
  const settings = {get:()=>config,watch(fn){listener=fn;return ()=>{}}}
  const ctx = {
    tools:{register(value){tool=value;return ()=>{}}},
    attachments:{imageLimits:{mediaTypes:['image/png']}},
    get:()=>({request:async req=>{
      approvals++
      assert.match(req.displayReason.zh,/12/)
      if (revoked) {config.skydiveWindowsMode='status';listener()}
      return 'allowed-once'
    }})
  }
  const cli = {status:async()=>({state:'idle',composer:true}),submit:async()=>{sends++;return {state:'unconfirmed'}}}
  t.after(watchSkydive(ctx,settings,{platform:'win32',cli}))
  const exec = args => tool.execute(args,{agent:{session:{}},callId:'fixture',signal:new AbortController().signal})
  const frame = {...request,action:'frame',target:'notepad.exe'}
  assert.deepEqual((await exec({action:'status'})).permissions,{run:false,frame:false,stop:false})
  await assert.rejects(exec(request), /disabled/)
  assert.equal(approvals,0)
  config.skydiveWindowsMode='text'
  await assert.rejects(exec(frame),/disabled/)
  assert.equal((await exec(request)).state,'unconfirmed')
  assert.equal(sends,1)
  config.skydiveWindowsMode='frame'
  await assert.rejects(exec({...frame,target:'../invalid.exe'}))
  revoked=true
  await assert.rejects(exec(frame))
  assert.equal(approvals,2)
  assert.equal(sends,1)
})
test('SVG import is editable, previews warnings, and cancellation leaves no checkpoint', async () => {
  const before=createSketchLayers()
  let accepted=false, checkpoints=0
  const state={doc:{current:before}}
  const lifecycle=createSketchDocumentLifecycle(state,{
    schedule(){}, checkpoint(){checkpoints++},
    approveImport(file,next,source,report){
      assert.ok(next.layers[1].strokes.length)
      assert.ok(report.warnings?.length)
      return accepted
    }
  })
  const file={name:'test.svg',size:200,text:async()=>'<svg viewBox="0 0 100 100"><rect width="30" height="25" fill="#ffffff" filter="url(#unavailable)"/></svg>'}
  await lifecycle.importImage(file)
  assert.equal(state.doc.current,before)
  assert.equal(checkpoints,0)
  accepted=true
  await lifecycle.importImage(file)
  assert.equal(state.doc.current.layers.length,2)
  assert.equal(checkpoints,1)
})

test('support timeline strips unknown sources, fields and identifiers and caps retention', () => {
  const input = Array.from({length:30}, (_,i)=>({event:'fetchFailed',time:i+1,ms:3,source:'private',prompt:'secret'}))
  const safe = safeTimeline(input)
  assert.equal(safe.length,20)
  assert.deepEqual(safe[0],{event:'fetchFailed',time:11,ms:3})
  assert.deepEqual(safeTimeline([{event:'untrusted',time:10}]),[])
})
