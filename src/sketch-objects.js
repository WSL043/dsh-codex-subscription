export const objectId = (stroke, index) => stroke.id ?? `legacy-${index}`
export const identifyObjects = doc => ({...doc,layers:doc.layers.map(layer=>({...layer,strokes:layer.strokes.map((s,i)=>s.id?s:{...s,id:objectId(s,i)})}))})
export function objectBounds(stroke) {
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  for (const point of stroke.points) {
    x = Math.min(x, point.x)
    y = Math.min(y, point.y)
    right = Math.max(right, point.x)
    bottom = Math.max(bottom, point.y)
  }
  return { x, y, width: right - x, height: bottom - y }
}
export function transformObject(stroke, {dx=0,dy=0,scaleX=1,scaleY=1}) {
  if(![dx,dy,scaleX,scaleY].every(Number.isFinite)||scaleX<=0||scaleY<=0)throw Error('Invalid object transform')
  const box=objectBounds(stroke)
  const points=stroke.points.map(p=>({x:box.x+(p.x-box.x)*scaleX+dx,y:box.y+(p.y-box.y)*scaleY+dy}))
  if(points.some(p=>p.x<0||p.x>1||p.y<0||p.y>1))throw Error('Object would leave the canvas')
  const clip=stroke.clip&&{...stroke.clip,points:stroke.clip.points.map(p=>({x:box.x+(p.x-box.x)*scaleX+dx,y:box.y+(p.y-box.y)*scaleY+dy}))}
  if(clip&&clip.points.some(p=>p.x<0||p.x>1||p.y<0||p.y>1))throw Error('Object clip would leave the canvas')
  return {...stroke,points,...(clip?{clip}:{})}
}
export function sketchObjectSummary(doc) {
  return doc.layers.flatMap(layer=>layer.strokes.map((stroke,i)=>({layer:layer.id,id:objectId(stroke,i),shape:stroke.shape,color:stroke.color,bounds:objectBounds(stroke),...(stroke.text?{text:stroke.text}:{})})))
}

// Alignment uses the outer bounds of the whole selection. All edits are
// returned as one command batch so one undo restores the original objects.
export function alignmentCommands(layer, strokes, axis, anchor) {
  if (!['x','y'].includes(axis) || ![0,0.5,1].includes(anchor) || strokes.length < 2) return []
  const size = axis === 'x' ? 'width' : 'height'
  const boxes = strokes.map(objectBounds)
  const min = Math.min(...boxes.map(b=>b[axis]))
  const max = Math.max(...boxes.map(b=>b[axis]+b[size]))
  return strokes.map((stroke,index) => {
    const b = boxes[index]
    const delta = min + anchor * (max-min-b[size]) - b[axis]
    return {op:'object', layer, id:stroke.id, action:'update', transform:{[axis === 'x' ? 'dx':'dy']: delta}}
  })
}
