import { test } from 'node:test'
import assert from 'node:assert/strict'


import { setTimeout as wait } from 'node:timers/promises'
const load = name => import('../src/' + name + '.js')
const {createDshRemoteControl} = await load('remote-control-dsh')
const {createConnectorsClient} = await load('connectors')
const {parsePlanHistory} = await load('plan-history')
const {openVoiceCall} = await load('voice-call')
function fixture(t, search = async () => ({items:[]})) {
  const session = {id:'s1', meta:{createdAt:1000000,cwd:'C:/w'}, deriveMessages:()=>[]}
  const controller = {
    resolveAgent:async()=>({agent:{session,options:{}}}),
    list:async()=>({items:[{sessionId:'s1',createdAt:1000000,updatedAt:3000000,running:false,blank:false,cwd:'C:/w',projections:{values:{title:'Login'}}}]}),
    modelCatalog:async()=>({default:{provider:'openai-codex',model:'gpt-6'},groups:[]}), search,
  }
  const bridge=createDshRemoteControl({controller:()=>controller,agents:()=>({}),userAgent:'local-test'})
  t.after(()=>bridge.close())
  return {bridge, m:bridge.methods, opts:{notify:Object.assign(async()=>{}, {clientId:'test'}),signal:new AbortController().signal}}
}
test('R1 | 流式搜索取消应传到尚未完成的宿主检索', {timeout:3000}, async t=>{
  const started=Promise.withResolvers(), finish=Promise.withResolvers()
  let observed
  const {m,opts}=fixture(t,async(req,signal)=>{
    observed=signal
    started.resolve()
    await finish.promise
    signal?.throwIfAborted()
    return {items:[]}
  })
  const result=Promise.resolve(m['thread/search/stream']({requestId:'1',searchTerm:'login'},opts)).catch(e=>e)
  await started.promise
  const cancel=m['thread/search/stream/cancel']({requestId:'1'},opts)
  await wait(0)
  finish.resolve()
  await Promise.all([result,cancel])
  assert.equal(observed?.aborted,true)
})
test('R2 | 中断全文检索后不能再返回标题命中',async t=>{
  const ac=new AbortController()
  const {m,opts}=fixture(t,async()=>{ac.abort(); ac.signal.throwIfAborted()})
  await assert.rejects(m['thread/search']({searchTerm:'login'},{...opts,signal:ac.signal}),{name:'AbortError'})
})
test('R3 | 最后一位客户端取消订阅后不再列为已订阅',async t=>{
  const {m,opts}=fixture(t)
  await m['thread/resume']({threadId:'s1'},opts)
  assert.deepEqual((await m['thread/loaded/list']({},opts)).data,['s1'])
  await m['thread/unsubscribe']({threadId:'s1'},opts)
  assert.deepEqual((await m['thread/loaded/list']({},opts)).data,[])
})
test('R4 | 列表和详情的创建时间应一致',async t=>{
  const {m,opts}=fixture(t)
  const first=(await m['thread/list']({},opts)).data[0]
  const info=(await m['thread/read']({threadId:'s1',includeTurns:false},opts)).thread
  assert.equal(first.createdAt,info.createdAt)
})
test('R5 | Windows 同目录大小写和尾斜杠应等价',{skip:process.platform!=='win32'},async t=>{
  const {m,opts}=fixture(t)
  assert.equal((await m['thread/list']({cwd:'c:/W/'},opts)).data.length,1)
})
test('R6 | 两个调用方共享工具目录，首个取消不应中断另一个',{timeout:3000},async()=>{
  const first=new AbortController(), second=new AbortController(), entry=Promise.withResolvers()
  const c=createConnectorsClient({
    getAuth:async()=>({auth:{apiKey:'mock'}}), readCredential:async()=>({type:'oauth',access:'mock',accountId:'mock'}),
    fetch:async(_, {signal})=>{entry.resolve();await wait(40,null,{signal});return Response.json({id:1,result:{tools:[]}})}
  })
  const result=Promise.allSettled([first,second].map(x=>c.listTools({signal:x.signal})))
  await entry.promise
  first.abort()
  assert.deepEqual((await result).map(x=>x.reason?.name??x.status),['AbortError','fulfilled'])
})
test('R7 | 超出明细行数限制时仍保留用量最大的条目',()=>{
  const rows=Array.from({length:25},(_,i)=>({key:'model'+i,basis_points:i===24?5000:1}))
  const h=parsePlanHistory({periods:[{starts_at:'2026-12-18T10:00Z',ends_at:'2026-12-18T15:00Z',breakdowns:[{dimension:'model',rows}]}]})
  assert.equal(Math.max(...h.periods[0].breakdowns.model.map(x=>x.percent)),50)
})
test('R8 | voice/start 成功后本地 SDP 失败应通知宿主结束本次通话',async t=>{
  const methods=[]
  class Peer {
    iceGatheringState='complete'
    localDescription={sdp:'mock'}
    addTrack(){} createDataChannel(){} addEventListener(){} close(){}
    async createOffer(){return {}}
    async setLocalDescription(){}
    async setRemoteDescription(){throw Error('mock-sdp')}
  }
  const mocks={isSecureContext:true,navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}},RTCPeerConnection:Peer,Audio:class {addEventListener(){}},window:{}}
  for(const [name,value] of Object.entries(mocks)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>prior?Object.defineProperty(globalThis,name,prior):delete globalThis[name])
  }
  const rpc={call:async(_,method)=>{methods.push(method);return {ok:true,value:{answer:'mock'}}}}
  await assert.rejects(openVoiceCall({rpc,sessionId:'s1',signal:new AbortController().signal}),/mock-sdp/)
  assert.deepEqual(methods,['voice/start','voice/stop'])
})
