import { randomUUID } from 'node:crypto'

// Only decoded results whose local persistence failed are retained. No prompts,
// credentials or generation callbacks. The retry has no network dependency.
export function createImageRecovery({ store, now = Date.now, ttl = 10*60000, limit = 48*1024*1024 }) {
  const pending = new Map()
  let total = 0
  function discard(id) {
    const item = pending.get(id)
    if (!item) return
    clearTimeout(item.timer)
    total -= item.data.byteLength
    pending.delete(id)
  }
  return {
    retain(id,data,name,type) {
      if (!(data instanceof Uint8Array) || data.byteLength > limit || !id) return
      discard(id)
      while (total + data.byteLength > limit || pending.size >= 8) discard(pending.keys().next().value)
      const token = randomUUID(), expires = now()+ttl
      const timer = setTimeout(()=>{ if (pending.get(id)?.token === token) discard(id) }, ttl)
      timer.unref?.()
      pending.set(id,{data,name,type,token,expires,timer})
      total += data.byteLength
    },
    status(id) {
      const item = pending.get(id)
      if (!item || item.expires <= now()) { discard(id); return }
      return {token:item.token,expires:item.expires,bytes:item.data.byteLength}
    },
    async retry(id,token) {
      const item = pending.get(id)
      if (!item || item.token !== token || item.expires <= now()) throw Error('Image recovery unavailable')
      if (!item.saving) item.saving = Promise.resolve().then(async () => {
        const saved = await store.save(id,item.data,item.name,item.type)
        if (pending.get(id) !== item) { await store.remove(saved); throw Error('Image recovery expired') }
        discard(id)
        return saved
      }).finally(()=>{item.saving=undefined})
      return item.saving
    },
    discard,
    clear() { for (const id of pending.keys()) discard(id) },
  }
}
