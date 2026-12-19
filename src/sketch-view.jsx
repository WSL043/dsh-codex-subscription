import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSketchDismiss } from './sketch-interactions.js'
import { sketchShortcutAction } from './sketch-shortcuts.js'
export const DEFAULT_KEYS = {pen:'b',eraser:'e',line:'l',rectangle:'r',circle:'o',pan:' ',zoomIn:'=',zoomOut:'-',fit:'0'}
export function useSketchView(canvas, open) {
  const [view,setView]=useState({scale:1,x:0,y:0}),[keys,setKeys]=useState(()=>{try{return {...DEFAULT_KEYS,...JSON.parse(localStorage.getItem('codex-sketch-keys'))}}catch{return DEFAULT_KEYS}})
  const [shortcuts,setShortcuts]=useState(()=>{try{return localStorage.getItem('codex-sketch-shortcuts')!=='off'}catch{return true}}),[space,setSpace]=useState(false)
  const drag=useRef(null),viewRef=useRef(view);viewRef.current=view
  const fingers = useRef(new Map()), pinch = useRef()
  const pair = () => {
    const [a,b] = fingers.current.values()
    return { x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)) }
  }
  const zoom=factor=>setView(v=>({...v,scale:Math.max(.25,Math.min(8,v.scale*factor))}))
  const reset=()=>setView({scale:1,x:0,y:0})
  useEffect(()=>{const node=canvas.current;if(!node||!open)return;const wheel=e=>{if(!shortcuts||!e.altKey)return;e.preventDefault();zoom(e.deltaY<0?1.1:1/1.1)};node.addEventListener('wheel',wheel,{passive:false});return()=>node.removeEventListener('wheel',wheel)},[open,shortcuts])
  useEffect(()=>{const stop=()=>{drag.current=null;fingers.current.clear();pinch.current=undefined;setSpace(false)};window.addEventListener('blur',stop);return()=>window.removeEventListener('blur',stop)},[])
  useEffect(()=>{if(!open){fingers.current.clear();pinch.current=undefined} if(!open||!shortcuts){setSpace(false);drag.current=null}},[open,shortcuts])
  const setKey=(action,key)=>{key=key.toLowerCase();if(!key||Object.entries(keys).some(([a,k])=>a!==action&&k===key)||['[',']'].includes(key))return;const next={...keys,[action]:key};setKeys(next);try{localStorage.setItem('codex-sketch-keys',JSON.stringify(next))}catch{}}
  return {view,keys,shortcuts,space,zoom,reset,setKey,toggle:()=>setShortcuts(v=>{try{localStorage.setItem('codex-sketch-shortcuts',v?'off':'on')}catch{}return !v}),
    keyDown:e=>{if(!shortcuts||e.ctrlKey||e.metaKey||e.altKey)return false;const action=sketchShortcutAction(keys,e.key);if(action==='pan'){e.preventDefault();setSpace(true);return true}if(['zoomIn','zoomOut','fit'].includes(action)){e.preventDefault();if(action==='fit')reset();else zoom(action==='zoomOut'?1/1.2:1.2);return true}return false},
    keyUp:e=>{if(e.key.toLowerCase()===keys.pan)setSpace(false)},
    track(e, cancelDrawing) {
      const points = fingers.current
      if (points.size >= 2) return true
      points.set(e.pointerId,{x:e.clientX,y:e.clientY})
      if (points.size === 1) return false
      const first = [...points.entries()]
      cancelDrawing()
      fingers.current = new Map(first)
      for(const [id] of first) canvas.current.setPointerCapture(id)
      const rect = canvas.current.getBoundingClientRect()
      pinch.current = { ...pair(), view:viewRef.current, cx:rect.left+rect.width/2, cy:rect.top+rect.height/2 }
      return true
    },
    down:e=>{if(e.button!==1&&!space)return false;e.preventDefault();drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,view:viewRef.current};canvas.current.setPointerCapture(e.pointerId);return true},
    move:e=>{
      if (fingers.current.has(e.pointerId)) {
        fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
        const p = pinch.current
        if (p && fingers.current.size === 2) {
          const q = pair(), scale = Math.max(.25,Math.min(8,p.view.scale*q.distance/p.distance))
          const ratio = scale / p.view.scale
          setView({scale,x:p.view.x+q.x-p.x+(p.x-p.cx)*(1-ratio),y:p.view.y+q.y-p.y+(p.y-p.cy)*(1-ratio)})
          return true
        }
      }
      const d=drag.current;if(!d||d.id!==e.pointerId)return false;setView({...d.view,x:d.view.x+e.clientX-d.x,y:d.view.y+e.clientY-d.y});return true},
    end:e=>{if(fingers.current.delete(e.pointerId) && pinch.current){pinch.current=undefined;return true}if(drag.current?.id!==e.pointerId)return false;drag.current=null;if(canvas.current.hasPointerCapture(e.pointerId))canvas.current.releasePointerCapture(e.pointerId);return true}}
}
export function SketchViewControls({navigation,t}) {
  const [open,setOpen]=useState(false),[placement,setPlacement]=useState(null)
  const host=useRef(null),trigger=useRef(null)
  const close=()=>{setOpen(false);trigger.current?.focus({preventScroll:true})}
  useSketchDismiss(open,setOpen,host,['.codexSketchViewControls','.codexSketchKeyPanel'])
  useLayoutEffect(()=>{
    if(!open)return
    const dialog=host.current.closest('dialog')
    const place=()=>{
      const box=dialog.getBoundingClientRect(),anchor=trigger.current.getBoundingClientRect()
      const width=Math.min(360,box.width-24)
      setPlacement({dialog,style:{width,left:Math.max(12,Math.min(anchor.left-box.left,box.width-width-12)),bottom:box.bottom-anchor.top+8,maxHeight:Math.max(80,anchor.top-box.top-24)}})
    }
    place()
    const observer=new ResizeObserver(place);observer.observe(dialog);observer.observe(host.current)
    window.addEventListener('resize',place)
    return()=>{observer.disconnect();window.removeEventListener('resize',place)}
  },[open])
  return <div ref={host} className="codexSketchViewControls">
    <button type="button" aria-label={t('sketchZoomOut')} onClick={()=>navigation.zoom(1/1.2)}>−</button>
    <button type="button" title={t('sketchFit')} onClick={navigation.reset}>{Math.round(navigation.view.scale*100)}%</button>
    <button type="button" aria-label={t('sketchZoomIn')} onClick={()=>navigation.zoom(1.2)}>＋</button>
    <button ref={trigger} type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{t('sketchKeys')}</button>
    {open&&placement?createPortal(<section className="codexSketchKeyPanel" aria-label={t('sketchKeys')} style={placement.style} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}}}>
      <header><strong>{t('sketchKeys')}</strong><button type="button" aria-label={t('sketchFileClose')} onClick={close}>×</button></header>
      <label className="codexSketchKeysEnabled"><span>{t('sketchKeysEnabled')}</span><input type="checkbox" checked={navigation.shortcuts} onChange={navigation.toggle}/></label>
      <p>{t('sketchNavigationHint')}</p>
      <div className="codexSketchKeyGrid">{Object.entries(navigation.keys).map(([action,key])=><label key={action}>{t(`sketchKey_${action}`)}<input aria-label={t(`sketchKey_${action}`)} value={key===' '?'Space':key} readOnly onKeyDown={e=>{if(e.key==='Tab'||e.key==='Escape')return;e.preventDefault();e.stopPropagation();if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey)navigation.setKey(action,e.key)}}/></label>)}</div>
      <small>{t('sketchKeyHint')}</small>
    </section>,placement.dialog):null}
  </div>
}
