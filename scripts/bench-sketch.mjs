// Deterministic browser-side draw benchmark. Readback flushes drawing work, not display latency.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { launchChrome } from './support/cdp.mjs'

const ref = process.argv[2] ?? 'main'
if (!/^[a-zA-Z0-9][a-zA-Z0-9./_-]*$/.test(ref)) throw Error('Invalid baseline')
const files = new Map()
for (const name of ['sketch-layer-renderer','sketch-document','sketch-brushes','sketch-effects','sketch-text']) {
  files.set('/'+name+'.js',readFileSync(new URL('../src/'+name+'.js',import.meta.url)))
}
files.set('/baseline.js',execFileSync('git',['show',ref+':src/sketch-layer-renderer.js']))
const server = createServer((req,res) => {
  if (req.url === '/') return res.end('<!doctype html><title>Canvas benchmark</title>')
  if (!files.has(req.url)) {res.writeHead(404);res.end();return}
  res.setHeader('Content-Type','text/javascript')
  res.end(files.get(req.url))
})
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
async function measure() {
  const modules = await Promise.all([import('/baseline.js'),import('/sketch-layer-renderer.js')])
  const results = []
  for (const size of [512,2048]) {
    const strokes = Array.from({length:1000},(_,i) => ({
      shape:'pen', brush:'pen', color:'#136ec0', opacity:1, width:3,
      points:Array.from({length:16},(_,j)=>({x:((i*11)%870+j*7)/1000,y:((i*17)%900+j*3)/1000}))
    }))
    const doc = {layers:[{id:1,visible:true,strokes}]}
    const runners = modules.map(({paintSketchLayers}) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d',{willReadFrequently:true}), cache = new Map()
      const samples = []
      return {ctx,samples,commit:()=>paintSketchLayers(ctx,doc,cache,size,size),paint() {
        const start = performance.now()
        paintSketchLayers(ctx,doc,cache,size,size,1)
        ctx.getImageData(0,0,1,1)
        return performance.now()-start
      }}
    })
    for(let i=0;i<90;i++) {
      strokes[999].points.push({x:0.5+i/200,y:0.5+Math.sin(i/5)/10})
      for (const r of (i%2 ? [...runners].reverse() : runners)) {
        const time = r.paint()
        if(i>=10) r.samples.push(time)
      }
    }
    const [a,b] = runners.map(r=>r.ctx.getImageData(0,0,size,size).data)
    let changedPixels = 0, maxChannelDelta = 0
    for(let i=0;i<a.length;i+=4) {
      const delta = Math.max(...[0,1,2,3].map(c=>Math.abs(a[i+c]-b[i+c])))
      if(delta) changedPixels++
      maxChannelDelta = Math.max(maxChannelDelta,delta)
    }
    const [baseline,current] = runners.map(({samples})=>{
      samples.sort((a,b)=>a-b)
      return {p50:samples[39],p95:samples[75]}
    })
    for(const r of runners) r.commit()
    const [c,d] = runners.map(r=>r.ctx.getImageData(0,0,size,size).data)
    const committedEqual = c.every((value,index)=>value===d[index])
    results.push({size,baseline,current,changedPixels,maxChannelDelta,committedEqual})
  }
  return results
}
let page
try {
  page = await launchChrome({})
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitMs:100})
  console.log(JSON.stringify(await page.eval('('+measure.toString()+')()')))
} finally {
  await page?.close()
  server.close()
}
