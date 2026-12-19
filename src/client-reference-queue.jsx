import { useLayoutEffect, useRef, useState } from 'react'
import { moveReference, referenceDraft } from './reference-queue.js'

function Thumbnail({file}) {
  const image = useRef()
  useLayoutEffect(() => {
    const url = URL.createObjectURL(file)
    image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img alt="" ref={image} draggable="false"/>
}

export function ReferenceQueue({item, action, service, revision, close, t}) {
  const dialog = useRef(), picker = useRef(), drag = useRef()
  const [files, update] = useState([])
  const [error, fail] = useState()
  const [pending, setPending] = useState(false)
  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  const change = next => { update(next); fail(undefined) }
  const choose = event => {
    const next = [...files, ...event.target.files]
    event.target.value = ''
    try { referenceDraft(next, t); change(next) } catch { fail('referenceLimits') }
  }
  const add = async () => {
    if (pending || !files.length) return
    setPending(true)
    try {
      await service.invoke(action,{item, src:item.src, annotations:[], references:files, prompt:referenceDraft(files,t)},revision)
      if (service.getSnapshot()?.revision === revision) service.close()
    } catch (err) {
      fail(err.code === 'DRAFT_OCCUPIED' ? 'referenceBusy' : 'imageEditFailed')
      setPending(false)
    }
  }
  const cancel = () => { if (pending) service.cancelPending(); close() }
  return <dialog ref={dialog} className="dcsiv-references" aria-label={t('referenceOrder')}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();e.stopPropagation();cancel()}}>
    <strong>{t('referenceOrder')}</strong>
    <p>{t('referenceLimits')}</p>
    <div className="dcsiv-refrow"><img alt="" src={item.src} /><span>#1 · {t('referenceBase')} · {item.download ? t('inputImageDetail_original') : t('referenceChat')}</span></div>
    {files.map((file,i)=><div key={i} className="dcsiv-refrow" draggable={!pending}
      onDragStart={e=>{drag.current=i;e.dataTransfer.effectAllowed='move'}} onDragEnd={()=>{drag.current=undefined}}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if (!pending) change(moveReference(files,drag.current,i))}}>
      <Thumbnail file={file}/><span title={file.name}>#{i+2} · {file.name}</span>
      {[-1,1].map(d=><button key={d} type="button" disabled={pending || !files[i+d]}
        aria-label={'#'+(i+2)+' '+t(d<0?'referenceUp':'referenceDown')} onClick={()=>change(moveReference(files,i,i+d))}>{d<0?'↑':'↓'}</button>)}
      <button type="button" disabled={pending} aria-label={t('removeAccount')+' #'+(i+2)} onClick={()=>change(files.filter((_,j)=>i!==j))}>×</button>
    </div>)}
    <input hidden ref={picker} type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={choose}/>
    <button type="button" disabled={pending || files.length>=4} onClick={()=>picker.current.click()}>＋ {t('referenceFile')}</button>
    {files.length>0 && <p role="status">{referenceDraft(files,t)}</p>}
    {error && <p role="alert">{t(error)}</p>}
    <footer><button type="button" onClick={cancel}>{t('cancel')}</button>
      <button type="button" disabled={pending || !files.length} onClick={add}>{t(pending?'imageEditPreparing':'imageEdit')}</button></footer>
  </dialog>
}
