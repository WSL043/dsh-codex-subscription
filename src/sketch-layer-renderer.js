import { paintSketch, SKETCH_SIZE } from './sketch-document.js'
const NO_IMAGES = new Map()
function unchangedPrefix(previous, strokes, count) {
  for (let i = 0; i < count; i++) if (previous[i] !== strokes[i]) return false
  return true
}
const movingSurfaces = new WeakMap()
const surface = (width,height) => { const c=document.createElement('canvas');c.width=width;c.height=height;return c }
export function paintSketchLayers(context, doc, cache, size = doc.width ?? SKETCH_SIZE, height = doc.height ?? size, activeLayer, images = NO_IMAGES) {
  context.globalCompositeOperation = 'source-over'; context.globalAlpha = 1
  context.fillStyle = '#fff'; context.fillRect(0, 0, size, height)
  if (cache.size > doc.layers.length || doc.layers.some(layer => !cache.has(layer.id) || !layer.visible)) {
    const visible = new Set(doc.layers.filter(layer => layer.visible).map(layer => layer.id))
    for (const id of cache.keys()) if (!visible.has(id)) cache.delete(id)
  }
  for (const layer of doc.layers) {
    if (!layer.visible) continue
    let entry = cache.get(layer.id)
    if (!entry || entry.base.width !== size || entry.base.height !== height) {
      entry = { base: surface(size,height) };cache.set(layer.id,entry)
    }
    const moving = layer.id === activeLayer && layer.strokes.length > 0
    const count = Math.max(0, layer.strokes.length - (moving ? 1 : 0))
    const prefix = layer.strokes[count - 1]
    // During drawing, reuse all committed strokes; repaint only the active stroke.
    if (entry.count !== count || entry.prefix !== prefix || entry.image !== layer.image || entry.strokes !== layer.strokes) {
      const ctx=entry.base.getContext('2d')
      // Appending a stroke must not rerasterize the entire layer on pointer-up.
      const append = entry.count !== undefined && count >= entry.count && entry.image === layer.image &&
        (entry.strokes === layer.strokes || unchangedPrefix(entry.strokes,layer.strokes,entry.count))
      if (!append) {
        ctx.clearRect(0,0,size,height)
        const ref=layer.image, image=ref && images.get(ref.src)
        if (image) ctx.drawImage(image,ref.x*size,ref.y*height,ref.width*size,ref.height*height)
      }
      paintSketch(ctx,layer.strokes,size,true,height,append ? entry.count : 0,count)
      entry.count=count;entry.prefix=prefix;entry.image=layer.image;entry.strokes=layer.strokes
    }
    context.globalCompositeOperation = layer.blend ?? 'source-over'
    const active = moving && layer.strokes.at(-1)
    // Ordinary source-over strokes do not need another full-size moving surface.
    if (active && active.shape !== 'eraser' && !active.blur && !active.blend &&
        !active.clip && (!layer.blend || layer.blend === 'source-over')) {
      context.drawImage(entry.base,0,0)
      paintSketch(context,layer.strokes,size,true,height,layer.strokes.length-1)
    } else if (moving) {
      let movingSurface = movingSurfaces.get(cache)
      if (!movingSurface || movingSurface.width !== size || movingSurface.height !== height) {
        movingSurface = surface(size, height)
        movingSurfaces.set(cache, movingSurface)
      }
      const ctx=movingSurface.getContext('2d');ctx.clearRect(0,0,size,height);ctx.drawImage(entry.base,0,0)
      paintSketch(ctx,layer.strokes,size,true,height,layer.strokes.length-1)
      context.drawImage(movingSurface,0,0)
    } else context.drawImage(entry.base,0,0)
    context.globalCompositeOperation = 'source-over'
  }
}
