import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { createSoundPlayback } from '../src/sound-playback.js'
import { SOUND_KIND, SOUND_CHUNK } from '../src/sound-output.js'
import { createSoundTool } from '../src/codex-sound.js'

const args = { description: 'quiet rain', seconds: 2.5 }
const link = { type: 'resource_link', mimeType: 'audio/wav', uri: 'sediment://private',
  name: '../../outside.wav', size: 48, _meta: { 'openai/downloadUrl': 'https://sdmnttest.oaiusercontent.com/file?private' } }
const success = { content: [link, {type:'text',text:'Task ID: private'}, {type:'resource_link', mimeType:'application/octet-stream'}] }
const wav = Buffer.alloc(48)
wav.write('RIFF')
wav.writeUInt32LE(40,4)
wav.write('WAVEfmt ',8)
wav.writeUInt32LE(16,16)
wav.writeUInt16LE(1,20)
wav.writeUInt16LE(2,22)
wav.writeUInt32LE(48000,24)
wav.writeUInt32LE(192000,28)
wav.writeUInt16LE(4,32)
wav.writeUInt16LE(16,34)
wav.write('data',36)
wav.writeUInt32LE(4,40)

function fixture() {
  const controller = new AbortController()
  const exec = { agent:{session:{id:'session'}}, signal:controller.signal,callId:'call' }
  const state = { calls:[], writes:[], requests:[], answers:[success], grants:[], cwd:'/workspace', mode:'workspace-write' }
  const services = {
    approval: { async request(req) { state.grants.push(req); return 'allowed-once' } },
    workingDirectory: { ensure:async()=>state.cwd },
    sandboxPolicy: {resolve:()=>({mode:state.mode})},
    fs: {
      sandboxMode:'workspace-write',
      resolve: async (name,{cwd}) => ({displayPath:cwd+'/'+name}),
      writeBytes:async (...values)=>state.writes.push(values),
    },
  }
  state.route = { mode:'ask',id:'pin', describeAccount:async()=>'Pinned',
    client:{
      listTools:async()=>[{name:'sound.generate_audio'},{name:'sound.get_audio_result'}],
      async callTool(name, input) { state.calls.push({name,input}); return state.answers.shift() },
    },
  }
  const tool = createSoundTool({
    get:key=>services[key],open:async()=>state.route,
    wait:async()=>state.onWait?.(),
    async fetch(id,url,init,allowed) {
      state.requests.push({id,url,init,allowed})
      return new Response(state.bytes ?? wav)
    },
  })
  return Object.assign(state,{services,exec,controller,run:(input=args)=>tool.execute(input,exec)})
}

test('Sound asks once, uses the inference account and publishes only a new workspace WAV', async()=>{
  const f=fixture()
  const result=await f.run()
  assert.equal(f.grants.length,1)
  assert.match(f.grants[0].reason,/Pinned/)
  assert.deepEqual(f.calls,[{name:'sound.generate_audio',input:{caption:{description:'quiet rain'},seconds:2.5}}])
  assert.equal(f.requests[0].id,'pin')
  assert.equal(f.requests[0].init.redirect,'error')
  assert.equal(f.requests[0].init.headers,undefined)
  assert.equal(f.requests[0].allowed('chatgpt.com'),false)
  assert.equal(f.writes.length,1)
  assert.deepEqual(f.writes[0][1],wav)
  assert.deepEqual(f.writes[0][2],{kind:'createIfAbsent'})
  assert.equal(f.writes[0][4].mode,'workspace-write')
  assert.match(result.path,/^\/workspace\/sound-[\da-f-]+\.wav$/)
  assert.doesNotMatch(JSON.stringify(result),/private|sediment|outside|https/)
})

test('Sound never submits when permissions, session, approval, availability or parameters are invalid',async()=>{
  for (const change of [
    f=>{f.route.mode='read'}, f=>{f.route.mode='off'}, f=>{f.mode='read-only'},
    f=>{f.exec.host={id:'remote'}}, f=>{f.services.workingDirectory.host=()=>({id:'remote'})},
    f=>{f.route.client.listTools=async()=>[]},f=>{f.services.approval.request=async()=>'cancelled'},
    f=>{f.services.approval.request=async()=>{f.route={...f.route,id:'other'};return 'allowed-once'}},
    f=>{f.controller.abort()}, f=>{delete f.services.fs.writeBytes},
  ]) {
    const f=fixture()
    change(f)
    await assert.rejects(f.run())
    assert.equal(f.calls.length,0)
  }
  for(const input of [{seconds:181},{seconds:0.25},{seconds:0},{description:' '},{path:'../outside'},{accountId:'other'}]){
    const f=fixture()
    await assert.rejects(f.run({...args,...input}))
    assert.equal(f.calls.length,0)
  }
})

test('Sound polls receipts without ever submitting twice and stops on account changes',async()=>{
  const pending={structuredContent:{status:'pending',task_id:'private'}}
  const f=fixture()
  f.route.mode='write'
  f.answers.unshift(pending)
  await f.run()
  assert.equal(f.grants.length,0)
  assert.deepEqual(f.calls.map(c=>c.name),['sound.generate_audio','sound.get_audio_result'])
  const g=fixture()
  g.answers.unshift(pending)
  g.onWait=()=>{g.route={...g.route,id:'other'}}
  await assert.rejects(g.run(),/changed/)
  assert.equal(g.calls.length,1)
  assert.equal(g.writes.length,0)
})

test('Sound reports limits and uncertain results without leaking details or changing providers', async()=>{
  for(const [result,message] of [
    [{isError:true,content:[{type:'text',text:'quota reached private'}]},/usage limit/],
    [{isError:true,content:[{type:'text',text:'private'}]},/declined/],
    [{content:[]},/unconfirmed/],
  ]) {
    const f=fixture()
    f.answers=[result]
    await assert.rejects(f.run(),e=>message.test(e.message)&&!e.message.includes('private'))
    assert.equal(f.calls.length,1)
    assert.equal(f.requests.length,0)
  }
})

test('Sound rejects unsafe downloads, wrong sizes, non-WAV bodies and failed writes',async()=>{
  for(const url of ['http://sdmnttest.oaiusercontent.com/','https://sdmnttest.oaiusercontent.com.evil.example/','https://user@sdmnttest.oaiusercontent.com/']){
    const f=fixture()
    f.answers=[{content:[{...link,_meta:{'openai/downloadUrl':url}}]}]
    await assert.rejects(f.run(),/could not save/)
    assert.equal(f.requests.length,0)
  }
  for(const bytes of [wav.subarray(0,42),Buffer.alloc(49),Buffer.alloc(48)]){
    const f=fixture()
    f.bytes=bytes
    await assert.rejects(f.run(),/could not save/)
    assert.equal(f.writes.length,0)
  }
  const f=fixture()
  f.services.fs.writeBytes=async()=>{throw Error('private')}
  await assert.rejects(f.run(),/could not save/)
  assert.equal(f.calls.length,1)
})

test('playback binds WAV chunks to the session receipt and rejects changed audio and unrelated legacy results', async () => {
  const bytes = Buffer.alloc(SOUND_CHUNK + 48)
  wav.copy(bytes)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  const path = resolve('sound-00000000-0000-0000-0000-000000000001.wav')
  const part = { type: 'tool-call', id: 'call', name: 'codex_sound' }
  const receipt = { path, mimeType: 'audio/wav', bytes: bytes.length, requestedSeconds: 6 }
  const message = { toolCallId: 'call', content: [{ type: 'text', text: JSON.stringify(receipt) }] }
  const result = { turn: 1, step: 1, message, meta: { kind: SOUND_KIND, sha256: createHash('sha256').update(bytes).digest('hex') } }
  const events = [
    { type: 'assistant/message', seq: 0, data: { turn: 1, step: 1, message: { content: [part] } } },
    { type: 'tool/result', seq: 1, data: result },
  ]
  const session = { header: { cwd: resolve('.') }, snapshotEvents: (a,b) => events.slice(a,b) }
  let reads = 0
  const playback = createSoundPlayback({ liveSession: id => id === 'a' ? session : undefined,
    get: () => ({ resolve: displayPath => ({ displayPath }), readBytes(target) {
      assert.equal(target.displayPath, path)
      reads++
      return bytes
    } }) })
  const request = { sessionId: 'a', seq: 1, offset: 0 }
  const first = await playback.read({ ...request, path: 'ignored.wav' })
  const last = await playback.read({ ...request, offset: SOUND_CHUNK })
  assert.deepEqual(Buffer.concat([first,last].map(row => Buffer.from(row.encoded,'base64'))),bytes)
  assert.equal(reads,1)
  for (const change of [{sessionId:'b'}, {offset:1}, {seq:0}]) assert.equal(await playback.read({...request,...change}),undefined)
  bytes[48]++
  assert.equal(await playback.read(request),undefined)
  delete result.meta
  assert.ok(await playback.read(request))
  part.name = 'other'
  assert.equal(await playback.read(request),undefined)
  part.name = 'codex_sound'
  session.header.cwd = resolve('other')
  assert.equal(await playback.read(request),undefined)
  playback.clear()
})
