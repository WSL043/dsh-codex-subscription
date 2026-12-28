import test from 'node:test'
import assert from 'node:assert/strict'
import { createDirectSkydive, skydiveAnswer } from '../src/skydive-direct.js'
import { watchSkydive } from '../src/skydive-tool.js'
import { readSkydiveWindow } from '../src/skydive-peer.js'

test('Windows direct requires allowed-once, binds one offer to its session, never enters desktop bridge', async t => {
  let tool, sync, allow = false, calls = 0, account = 'a'
  const config = {skydive:'on', skydiveWindowsMode:'direct'}
  const settings = {get:()=>config, watch(fn){sync=fn; return ()=>{}}}
  const session = {id:'s'}, controller = new AbortController()
  const direct = createDirectSkydive({identity:()=>account, enabled:()=>true,
    exchange: async id => { calls++; assert.equal(id,'a'); return 'answer' }})
  const ctx = {tools:{register(v){tool=v;return ()=>{}}}, get:()=>({request:async req=>{
    assert.match(req.reason,/Read-only/)
    return allow ? 'allowed-once' : 'denied'
  }})}
  t.after(watchSkydive(ctx,settings,{platform:'win32',direct,cli:{status:assert.fail,submit:assert.fail,stop:assert.fail}}))
  const run = (action='run')=>tool.execute({action,...(action==='run'?{task:'Read digits'}:{})},
    {agent:{session},signal:controller.signal,callId:'test'})
  const state = () => direct.status({sessionId:'s'})
  assert.equal((await run('status')).mode,'window-read-only')
  await assert.rejects(run(),/approve/)
  assert.equal(state(),null)
  assert.equal(calls,0)
  allow = true
  const start = async () => {
    const result = run()
    await new Promise(resolve=>setImmediate(resolve))
    return {result,key:{sessionId:'s',id:state().id}}
  }
  const first = await start()
  assert.equal(direct.status({sessionId:'other'}),null)
  await assert.rejects(direct.offer({...first.key,sessionId:'other'},controller.signal))
  assert.equal(await direct.offer(first.key,controller.signal),'answer')
  await assert.rejects(direct.offer(first.key,controller.signal))
  assert.equal(direct.finish({...first.key,text:'1234'}),true)
  assert.equal((await first.result).text,'1234')
  const second = await start()
  assert.equal(direct.finish(first.key),false)
  await run('stop')
  await assert.rejects(second.result)
  assert.equal(state(),null)
  const third = await start()
  account = 'b'
  assert.equal(state(),null)
  await assert.rejects(third.result)
  const fourth = await start()
  config.skydiveWindowsMode='frame'
  sync()
  await assert.rejects(fourth.result)
  assert.equal(calls,1)
})

test('signaling uses one fixed endpoint, no credentials in SDP result, no retry on refusal', async () => {
  const signal = new AbortController().signal
  const cred = {access:'test-key',accountId:'account'}
  const sdp = 'v=0\r\nm=video 9\r\nm=application 9'
  let calls=0
  const fetch = async (url,init) => {
    calls++
    assert.equal(url,'https://chatgpt.com/realtime/sd')
    assert.equal(init.redirect,'error')
    assert(!init.body.includes(cred.access))
    return calls===1 ? Response.json({transport:{type:'webrtc',sdp},private:'test-key'}) : new Response(null,{status:403})
  }
  assert.equal(await skydiveAnswer(sdp,cred,fetch,signal),sdp)
  await assert.rejects(skydiveAnswer(sdp,cred,fetch,signal),/denied/)
  assert.equal(calls,2)
})

test('screen, tab, ambiguous source, cancelled picker and revoked window never send a frame', async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis,'navigator')
  t.after(()=>descriptor ? Object.defineProperty(globalThis,'navigator',descriptor) : Reflect.deleteProperty(globalThis,'navigator'))
  for (const displaySurface of ['monitor','browser',undefined,'window']) {
    const controller = new AbortController()
    let stopped = false
    const track = {readyState:'live', getSettings:()=>({displaySurface}),stop:()=>{stopped=true},removeEventListener(){}}
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getDisplayMedia:async options=>{
      assert.equal(options.audio,false)
      if (displaySurface==='window') controller.abort()
      return {getTracks:()=>[track],getVideoTracks:()=>[track]}
    }}}})
    await assert.rejects(readSkydiveWindow({signal:controller.signal,offer:assert.fail,onShare:assert.fail}))
    assert.equal(stopped,true)
  }
})

test('read-only peer rejects input commands and tears down tracks and channel when stopped', async t => {
  function inject(key,value) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>descriptor ? Object.defineProperty(globalThis,key,descriptor) : Reflect.deleteProperty(globalThis,key))
  }
  for (const end of ['stop','window']) {
    const abort = new AbortController(), track = new EventTarget(), sent = []
    let closed = false
    Object.assign(track,{readyState:'live',getSettings:()=>({displaySurface:'window'}),stop(){track.readyState='ended'}})
    const channel = {send:data=>sent.push(JSON.parse(data)),close(){closed=true}}
    inject('navigator',{mediaDevices:{getDisplayMedia:async()=>({getVideoTracks:()=>[track],getTracks:()=>[track]})}})
    inject('RTCRtpSender',{getCapabilities:()=>({codecs:[{mimeType:'video/H264'}]})})
    inject('RTCPeerConnection',class {
      iceGatheringState='complete'
      localDescription={sdp:'test'}
      createDataChannel(){return channel}
      addTransceiver(){return {setCodecPreferences(){}}}
      createOffer(){}
      setLocalDescription(){}
      async setRemoteDescription() {
        const emit = msg=>channel.onmessage({data:JSON.stringify(msg)})
        emit({type:'session.created'})
        emit({type:'session.created'})
        emit({type:'input.accepted'})
        emit({type:'computer.commands',updates:[{op:'ready',command_id:'a',command:{type:'computer.click'}}]})
        if (end==='stop') abort.abort()
        else track.dispatchEvent(new Event('ended'))
        emit({type:'session.created'})
      }
      close(){}
    })
    await assert.rejects(readSkydiveWindow({task:'test',signal:abort.signal,offer:async()=>'answer',onShare(){}}))
    assert.equal(track.readyState,'ended')
    assert.equal(closed,true)
    assert.deepEqual(sent.map(e=>e.type),['input.text.append','computer.command.results'])
    assert.equal(sent[1].results[0].status,'failed')
  }
})
