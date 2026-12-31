import { alignmentCommands } from './sketch-objects.js'
import { SketchLayerPanel } from './sketch-layer-panel.jsx'
import { randomUuid } from './browser-uuid.js'
import { SketchPicturePanel } from './sketch-picture-panel.jsx'
import { SketchControls } from './sketch-controls.jsx'
import { newTextBounds } from './sketch-text.js'
import { updateSketchGesture } from './sketch-gesture.js'
import { createSketchDocumentLifecycle } from './sketch-document-lifecycle.js'
import { createSketchOperationGate } from './sketch-operation-gate.js'
import { exportSketchAgentFile } from './sketch-agent-export.js'
import { SketchRunStatus } from './sketch-run-status.jsx'
import { switchSketchToolWidth, stepSketchWidth } from './sketch-tool-widths.js'
import { sketchShortcutAction } from './sketch-shortcuts.js'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  SKETCH_SIZE,
  MAX_SKETCH_STROKES,
  sketchPoint
} from './sketch-document.js'
import {
  changeSketchLayer,
  strokeCount,
  strokeHit,
  SKETCH_RATIOS,
  resizeSketch
} from './sketch-layers.js'
import { paintSketchLayers } from './sketch-layer-renderer.js'
import { composeSketchPreview } from './sketch-preview.js'
import { smoothStrokePoints } from './sketch-input.js'
import { sketchDrafts } from './sketch-drafts.js'
import { useSketchView } from './sketch-view.jsx'
import { SketchFiles } from './sketch-files.jsx'
import { SketchReplay } from './sketch-replay.jsx'
import { recordReplayState } from './sketch-replay.js'
import { useSketchDismiss, useSketchCursor } from './sketch-interactions.js'
import { WorkspaceIcon } from './workspace-icons.jsx'
import { SketchSizeControl } from './sketch-size-control.jsx'
import {
  identifyObjects,
  objectId,
  objectBounds,
  sketchObjectSummary
} from './sketch-objects.js'
import {
  applySketchCommands,
  createSketchCommandSession,
  MAX_SKETCH_POINTS
} from './sketch-commands.js'
import { createSketchAgentRun } from './sketch-agent-run.js'
import { encodeSketchDocument } from './sketch-formats.js'
import { colorRegions, dominantColors, measureDifference, sampleColors, scanLine } from './sketch-measure.js'
export function SketchStudio({
  open,
  agentEnabled,
  onOpen,
  onClose,
  attachSketch,
  enabled,
  t,
  formatTimestamp,
  incoming,
  sessionId,
  sessionState,
  onAgentReady,
  onAgentError,
  onAgentState,
  visible = true
}) {
  const {
    doc,
    undo,
    redo,
    images,
    timeline,
    saved,
    dirty,
    documentId,
    documentRevision,
    agentAdapter,
    agentSession,
    agentRun
  } = sessionState
  const dialog = useRef(null),
    canvas = useRef(null),
    cache = useRef(new Map())
  const active = useRef(null),
    frame = useRef(null),
    updateUi = useRef(false)
  const [agentState, setAgentState] = useState(
    agentRun.current?.state ?? 'idle'
  )
  const agentLocked = agentState === 'drawing'
  const [noticeHidden, setNoticeHidden] = useState(false)
  const [pointer, setPointer] = useState('mouse')
  const [smoothing, setSmoothing] = useState(() => {
    try { return JSON.parse(localStorage.getItem('codex-sketch-stability') || '{}') ?? {} } catch { return {} }
  })
  const stability = smoothing[pointer] ?? 0
  const setStability = value => {
    const next = { ...smoothing, [pointer]: value }
    setSmoothing(next)
    try { localStorage.setItem('codex-sketch-stability', JSON.stringify(next)) } catch {}
  }
  const [flow, setFlow] = useState(100),
    [picturesOpen, setPicturesOpen] = useState(false)
  const pictureInput = useRef(null),
    received = useRef(null)
  const navigation = useSketchView(canvas, open)
  const toolWidths = useRef({})
  const [revision, redraw] = useState(0),
    [tool, setTool] = useState('pen'),
    [brush, setBrush] = useState('pen')
  const [eraser, setEraser] = useState('pixel'),
    [color, setColor] = useState('#0088ff'),
    [width, setWidth] = useState(12)
  const [selection, setSelection] = useState(null),
    [textEdit, setTextEdit] = useState(null),
    [shapesOpen, setShapesOpen] = useState(false)
  const sizeGesture = useRef(false)
  const [sizeMode, setSizeMode] = useState('size')
  const showOpacity = tool !== 'eraser'
  const opacityMode = showOpacity && sizeMode === 'opacity'
  const selectedLayer = doc.current.layers.find(
      (l) => l.id === selection?.layer
    ),
    selected = selectedLayer?.strokes.find(
      (s, i) => objectId(s, i) === selection?.id
    )
  const members = selected && selection.ids?.length ? selectedLayer.strokes.filter(s=>selection.ids.includes(s.id)) : []
  const group = members.length > 1
  const [guide,setGuide] = useState()
  const align = (axis, anchor) => {
    if (busy || active.current || agentRun.current?.locked || !group) return
    try {
      const next = applySketchCommands(doc.current, alignmentCommands(selection.layer,members,axis,anchor))
      const box = objectBounds(next.layers.find(l=>l.id === selection.layer).strokes.find(s=>s.id===selection.id))
      checkpoint()
      doc.current = next
      setGuide({axis, at:box[axis]+anchor*box[axis === 'x' ? 'width':'height']})
      schedule()
    } catch (e) { setError(e.message) }
  }
  useEffect(() => {
    if (!guide) return
    const id = setTimeout(()=>setGuide(undefined),1000)
    return () => clearTimeout(id)
  },[guide])
  const editObject = (patch, action = 'update', transform) => {
    if (agentRun.current?.locked || busy || !selected) return
    try {
      const targets = group && !patch.text ? members.map(s=>s.id) : [selection.id]
      const next = applySketchCommands(doc.current, targets.map(id => ({
        op:'object', layer:selection.layer, id, action, patch, ...(transform ? { transform } : {})
      })))
      if (!sizeGesture.current) checkpoint()
      doc.current = next
      schedule()
      if (action === 'delete') setSelection(null)
    } catch (e) {
      setError(e.message)
    }
  }
  const pickColor = (value) => {
    setColor(value)
    if (selected) editObject({ color: value })
  }
  const chooseTool = (name, nextBrush = brush) => {
    setWidth(
      switchSketchToolWidth(
        toolWidths.current,
        { tool, brush, width },
        { tool: name, brush: nextBrush }
      )
    )
    setBrush(nextBrush)
    setTool(name)
    if (name !== 'select') setSelection(null)
  }
  const chooseBrush = (name) => chooseTool('pen', name)
  const [fillShape, setFillShape] = useState(false)
  const [hydrated, setHydrated] = useState(false),
    [recovered, setRecovered] = useState(false)
  const [restoreAttempt, retryRestore] = useState(0)
  const [replayOpen, setReplayOpen] = useState(false)
  const [layersOpen, setLayersOpen] = useState(false),
    [busy, setBusy] = useState(true),
    [error, setError] = useState('')
  const cursorRing = useRef(null)
  const cursor = useSketchCursor(
    canvas,
    cursorRing,
    width,
    tool === 'pen' ? brush : 'pen',
    navigation.view.scale,
    !open ||
      navigation.space ||
      busy ||
      agentLocked ||
      tool === 'select' ||
      tool === 'text'
  )
  useSketchDismiss(shapesOpen, setShapesOpen, dialog, [
    '.codexSketchShapeMenu',
    '.codexSketchShapeToggle'
  ])
  useSketchDismiss(layersOpen, setLayersOpen, dialog, [
    '.codexSketchLayers',
    '.codexSketchLayersToggle'
  ])
  useSketchDismiss(picturesOpen, setPicturesOpen, dialog, [
    '.codexSketchPictures',
    '.codexSketchPicturesToggle'
  ])
  const paint = () => {
    if (!canvas.current) return
    const width = doc.current.width ?? SKETCH_SIZE, height = doc.current.height ?? SKETCH_SIZE
    const scale = sizeGesture.current || active.current?.object?.clip || active.current?.object?.blur
      ? Math.min(1, 640 / Math.max(width,height)) : 1
    const w = Math.max(1,Math.round(width*scale)), h = Math.max(1,Math.round(height*scale))
    if (canvas.current.width !== w) canvas.current.width = w
    if (canvas.current.height !== h) canvas.current.height = h
    const preview = scale === 1 ? doc.current : { ...doc.current, layers:doc.current.layers.map(l => ({...l,
      strokes:l.strokes.map(s=>({...s,width:s.width*scale,...(s.blur ? {blur:s.blur*scale} : {})}))})) }
    paintSketchLayers(
      canvas.current.getContext('2d'),
      preview,
      cache.current,
      w,
      h,
      active.current?.object || active.current?.eraseStroke ? undefined : active.current?.layer,
      images.current
    )
  }
  const schedule = (ui = true) => {
    updateUi.current ||= ui
    if (frame.current !== null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      if (dialog.current?.open) paint()
      if (updateUi.current) {
        updateUi.current = false
        redraw((value) => value + 1)
      }
    })
  }
  const checkpoint = () => {
    documentRevision.current++
    dirty.current = true
    recordReplayState(timeline.current, doc.current)
    undo.current.push(doc.current)
    if (undo.current.length > 30) undo.current.shift()
    redo.current = []
  }
  const change = (action, id, value) => {
    if (busy || agentRun.current?.locked || active.current) return
    const next = changeSketchLayer(doc.current, action, id, value)
    if (next === doc.current) return
    if (action !== 'select') checkpoint()
    else documentRevision.current++
    doc.current = next
    setError('')
    schedule()
  }
  useEffect(() => {
    if (open) {
      dialog.current.showModal()
      canvas.current.width = doc.current.width ?? SKETCH_SIZE
      paint()
    } else {
      dialog.current?.close()
      setReplayOpen(false)
    }
  }, [open])
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      cache.current.clear()
    },
    []
  )
  const { save, saveChanges, fresh, load, importImage, restore } =
    createSketchDocumentLifecycle(sessionState, {
      sessionId,
      t,
      schedule,
      checkpoint,
      cache,
      setSelection,
      setTextEdit,
      setRecovered,
      approveImport(file, next, source, report) {
        if (!report && next.layers.length < 7 && file.size < 4 * 1024 * 1024) return true
        const px = source.width ?? SKETCH_SIZE, py = source.height ?? SKETCH_SIZE
        const pixels = (source.originalWidth && source.originalWidth !== px ? source.originalWidth + ' × ' + source.originalHeight + ' → ' : '') +
          px + ' × ' + py + ' · RGBA ≈ ' + (px * py * 4 * next.layers.length / 1048576).toFixed(1) + ' MiB'
        const size = (file.size / 1048576).toFixed(2) + ' MiB'
        const layers = t('sketchLayers') + ' ' + next.layers.length + '/8'
        return window.confirm([t('sketchImport') + ' · ' + file.name, pixels + ' · ' + size + ' · ' + layers,
          ...(report?.warnings ?? []).slice(0, 8), report?.clampedPoints ? 'SVG · ' + report.clampedPoints + ' ↦ [0, 1]' : ''].join('\n'))
      }
    })
  useEffect(() => {
    let live = true
    setHydrated(false)
    setBusy(true)
    setError('')
    void (enabled ? restore(() => live) : Promise.resolve())
      .then(() => {
        if (live) {
          setHydrated(true)
          setBusy(false)
        }
      })
      .catch((error) => {
        if (live) onAgentError?.(error)
        if (live)
          setError(
            t(
              error.code === 'SKETCH_STORAGE_BLOCKED'
                ? 'sketchStorageBlocked'
                : 'sketchStorageFailed'
            )
          )
      })
    return () => {
      live = false
    }
  }, [enabled, sessionId, restoreAttempt, onAgentError])
  useEffect(() => {
    if (!hydrated || !enabled || !dirty.current || busy || agentLocked) return
    const timer = setTimeout(() => {
      if (active.current || sizeGesture.current || !dirty.current) return
      const row = {
        id: sessionId,
        updated: Date.now(),
        doc: structuredClone(doc.current)
      }
      void sketchDrafts('checkpoint', row).catch(() =>
        setError(t('sketchRecoveryFailed'))
      )
    }, 1500)
    return () => clearTimeout(timer)
  }, [revision, hydrated, enabled, busy, agentLocked, sessionId])
  const close = () => {
    if (!hydrated || agentRun.current?.locked) {
      onClose()
      return
    }
    return runFile(async () => {
      await saveChanges()
      onClose()
    })
  }
  const operationGate = useRef(null)
  operationGate.current ??= createSketchOperationGate()
  const runFile = (operation) =>
    operationGate.current.run(operation, {
      blocked: busy || agentRun.current?.locked || Boolean(active.current),
      working: setBusy,
      report: (error) =>
        setError(error ? error?.message || t('sketchStorageFailed') : '')
    })
  useEffect(() => {
    if (
      open &&
      hydrated &&
      !busy &&
      !agentLocked &&
      incoming &&
      incoming !== received.current
    ) {
      received.current = incoming
      void runFile(() => importImage(incoming.file))
    }
  }, [open, incoming, agentLocked, hydrated, busy])
  const keyDown = (event) => {
    if (
      replayOpen ||
      event.target.closest('input,textarea,select,[contenteditable=true]') ||
      event.isComposing ||
      busy ||
      active.current
    )
      return
    if (!navigation.shortcuts) return
    if (navigation.keyDown(event)) return
    if (agentRun.current?.locked) return
    if (selection && !event.ctrlKey && !event.metaKey && !event.altKey && /^Arrow(Up|Down|Left|Right)$/.test(event.key)) {
      event.preventDefault()
      event.stopPropagation()
      const step = event.shiftKey ? 10 : 1
      const x = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
      const y = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
      editObject({}, 'update', { dx: x / (doc.current.width ?? SKETCH_SIZE), dy: y / (doc.current.height ?? SKETCH_SIZE) })
      return
    }
    if (selection && ['Delete', 'Backspace'].includes(event.key)) {
      event.preventDefault()
      editObject({}, 'delete')
      return
    }
    const key = event.key.toLowerCase(),
      command = event.ctrlKey || event.metaKey
    if (command && ['z', 'y', 's'].includes(key)) {
      event.preventDefault()
      event.stopPropagation()
      if (key === 's') void runFile(() => save())
      else history(key === 'y' || event.shiftKey ? 'redo' : 'undo')
      return
    }
    if (command || event.altKey) return
    const action = sketchShortcutAction(navigation.keys, key)
    if (
      [
        'pen',
        'eraser',
        'line',
        'rectangle',
        'circle',
        'select',
        'text'
      ].includes(action)
    ) {
      event.preventDefault()
      chooseTool(action)
    }
    if (key === '[' || key === ']') {
      event.preventDefault()
      const value = stepSketchWidth(
        selected?.width ?? width,
        key === ']' ? 1 : -1
      )
      if (selected) editObject({ width: value })
      else setWidth(value)
    }
  }
  const current = doc.current.layers.find(
    (layer) => layer.id === doc.current.active
  )
  const move = (event, bounds) => {
    if (navigation.move(event)) return
    const gesture = active.current
    if (!gesture || gesture.id !== event.pointerId || busy) return
    const rect = bounds ?? canvas.current.getBoundingClientRect()
    const native = event.nativeEvent ?? event
    const samples = native.getCoalescedEvents?.() ?? []
    try {
      doc.current = updateSketchGesture(
        doc.current,
        gesture,
        samples.length ? [...samples, native] : [native],
        rect,
        width,
        event.shiftKey
      )
      schedule(Boolean(gesture.object))
    } catch (error) {
      setError(error?.message || t('sketchFailed'))
    }
  }
  const end = (event, cancel = false) => {
    if (navigation.end(event)) return
    if (active.current?.id !== event.pointerId) return
    if (!cancel) {
      move(event)
      const gesture = active.current,
        stroke = doc.current.layers
          .find((layer) => layer.id === gesture.layer)
          ?.strokes.at(-1)
      if (gesture.smoothing && stroke)
        stroke.points = smoothStrokePoints(stroke.points, gesture.smoothing)
    }
    const drawn = active.current
    if (
      !cancel &&
      !drawn.object &&
      ['line', 'arrow', 'rectangle', 'circle'].includes(tool)
    ) {
      const stroke = doc.current.layers
        .find((l) => l.id === drawn.layer)
        ?.strokes.at(-1)
      if (stroke) {
        setSelection({ layer: drawn.layer, id: stroke.id })
        chooseTool('select')
      }
    }
    active.current = null
    if (canvas.current.hasPointerCapture(event.pointerId))
      canvas.current.releasePointerCapture(event.pointerId)
    if (cancel) {
      doc.current = undo.current.pop() ?? doc.current
    }
    schedule()
  }
  const abortGesture = useRef()
  abortGesture.current = () => { if (active.current) end({ pointerId:active.current.id }, true) }
  useEffect(() => {
    const stop = () => abortGesture.current?.()
    window.addEventListener('blur', stop)
    return () => window.removeEventListener('blur', stop)
  }, [])
  const history = (direction) => {
    if (busy || agentRun.current?.locked || active.current) return
    const source = direction === 'undo' ? undo : redo,
      target = direction === 'undo' ? redo : undo
    if (!source.current.length) return
    documentRevision.current++
    dirty.current = true
    target.current.push(doc.current)
    doc.current = source.current.pop()
    schedule()
  }
  Object.assign(agentAdapter.current, {
    changed: (state) => {
      setAgentState(state)
      setNoticeHidden(false)
      onAgentState?.(state)
    },
    available: () => enabled && agentEnabled,
    open: () => onOpen(),
    busy: () =>
      operationGate.current.running ||
      busy ||
      Boolean(active.current) ||
      Boolean(textEdit) ||
      sizeGesture.current,
    document: () => doc.current,
    snapshot: () => ({
      documentId: documentId.current,
      revision: documentRevision.current,
      width: doc.current.width ?? SKETCH_SIZE,
      height: doc.current.height ?? SKETCH_SIZE,
      active: doc.current.active,
      layers: doc.current.layers.map((layer) => ({
        id: layer.id,
        name: layer.name,
        visible: layer.visible,
        ...(layer.blend ? { blend: layer.blend } : {}),
        strokes: layer.strokes.length,
        image: Boolean(layer.image)
      })),
      strokeCount: strokeCount(doc.current)
    }),
    objects: () => sketchObjectSummary(doc.current),
    object: (id, layer = doc.current.active) => {
      const target = doc.current.layers
        .find((l) => l.id === layer)
        ?.strokes.find((s, i) => objectId(s, i) === id)
      if (!target) throw Error('Object not found')
      return { ...target, id }
    },
    commit: (next) => {
      checkpoint()
      doc.current = next
      setError('')
      schedule()
    },
    preview: async (options, previewDoc = doc.current) => {
      const w = previewDoc.width ?? SKETCH_SIZE,
        h = previewDoc.height ?? SKETCH_SIZE
      return composeSketchPreview({
        doc: previewDoc,
        images: images.current,
        width: w,
        height: h,
        options,
        paintLayers: paintSketchLayers,
        makeSurface: (width, height) =>
          Object.assign(document.createElement('canvas'), { width, height })
      })
    },
    // The reference picture as it sits on the board, as pixels (optionally one part of it), for tracing and measuring.
    pixels: ({ source, box = { x: 0, y: 0, width: 1, height: 1 }, maxSide = 768 }) => {
      const layer = doc.current.layers.find((item) => (source === undefined ? item.image : item.id === source))
      const picture = layer?.image && images.current.get(layer.image.src)
      if (!picture) throw Error('There is no reference picture on the board; add one with the reference action first')
      const w = doc.current.width ?? SKETCH_SIZE,
        h = doc.current.height ?? SKETCH_SIZE
      const scale = Math.min(1, maxSide / Math.max(box.width * w, box.height * h))
      const target = Object.assign(document.createElement('canvas'), {
        width: Math.max(1, Math.round(box.width * w * scale)),
        height: Math.max(1, Math.round(box.height * h * scale))
      })
      const context = target.getContext('2d', { willReadFrequently: true })
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, target.width, target.height)
      const at = layer.image
      context.drawImage(picture, (at.x - box.x) * w * scale, (at.y - box.y) * h * scale, at.width * w * scale, at.height * h * scale)
      return context.getImageData(0, 0, target.width, target.height)
    },
    measure: async ({ columns, rows, cells = false, points, palette = 0, regions = 0, scan, box = { x: 0, y: 0, width: 1, height: 1 } }) => {
      const reference = agentAdapter.current.pixels({ box, maxSide: 480 })
      // The drawing at the same scale: the whole canvas rendered at that scale, then the part in question cut out.
      const w = doc.current.width ?? SKETCH_SIZE,
        h = doc.current.height ?? SKETCH_SIZE
      const scale = reference.width / (box.width * w)
      const whole = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) })
      const drawn = { ...doc.current, layers: doc.current.layers.map((layer) => (layer.image ? { ...layer, visible: false } : layer)) }
      paintSketchLayers(whole.getContext('2d'), drawn, new Map(), whole.width, whole.height, undefined, images.current)
      const target = Object.assign(document.createElement('canvas'), { width: reference.width, height: reference.height })
      const context = target.getContext('2d', { willReadFrequently: true })
      context.drawImage(whole, Math.round(box.x * whole.width), Math.round(box.y * whole.height), target.width, target.height, 0, 0, target.width, target.height)
      const drawing = context.getImageData(0, 0, target.width, target.height)
      return {
        ...measureDifference(reference, drawing, { columns, rows, ...(cells ? { worst: columns * rows } : {}) }),
        ...(points.length ? { points: sampleColors(reference, drawing, points) } : {}),
        ...(palette ? { palette: dominantColors(reference, palette) } : {}),
        ...(regions ? { regions: colorRegions(reference, regions) } : {}),
        ...(scan ? { scan: { reference: scanLine(reference, scan), drawing: scanLine(drawing, scan) } } : {})
      }
    },
    // Takes back the last `steps` batches (each apply was one undo step).
    undo: (steps = 1) => {
      let taken = 0
      while (taken < steps && undo.current.length) {
        redo.current.push(doc.current)
        doc.current = undo.current.pop()
        taken++
      }
      if (taken) {
        documentRevision.current++
        dirty.current = true
        schedule()
      }
      return taken
    },
    addReference: async (dataUrl, name) => {
      const blob = await (await fetch(dataUrl)).blob()
      await importImage(new File([blob], name, { type: blob.type }), { visible: false })
    },
    save: save
  })
  agentSession.current ??= createSketchCommandSession(agentAdapter.current)
  agentRun.current ??= createSketchAgentRun({
    execute: (request) => agentSession.current(request),
    open: () => agentAdapter.current.open(),
    changed: (state) => agentAdapter.current.changed?.(state),
    busy: () => agentAdapter.current.busy()
  })
  useEffect(() => {
    if (!enabled || !agentEnabled || !hydrated) return
    const api = Object.freeze({
      version: 2,
      sessionId,
      execute: (request) => agentRun.current.execute(request),
      export: (format) => exportSketchAgentFile(format, {
        gate: operationGate.current,
        blocked: agentAdapter.current.busy() || agentRun.current.locked,
        working: setBusy,
        report: (error) => setError(error ? error.message || t('sketchFailed') : ''),
        exportFile: (value) => agentAdapter.current.export(value)
      })
    })
    onAgentReady(api)
    return () => onAgentReady(undefined)
  }, [enabled, agentEnabled, sessionId, hydrated, onAgentReady])
  useEffect(() => {
    if ((!enabled || !agentEnabled) && agentRun.current.locked) agentRun.current.stop()
  }, [enabled, agentEnabled])
  const attach = () => {
    if (!enabled) return
    return runFile(async () => {
      paint()
      const blob = await new Promise((resolve, reject) =>
        canvas.current.toBlob(
          (blob) => (blob ? resolve(blob) : reject(Error(t('sketchFailed')))),
          'image/png'
        )
      )
      await saveChanges()
      await attachSketch(blob)
      onClose()
    })
  }
  const exportFile = async (format = 'png') => {
    paint()
    if (format === 'draft')
      return {
        blob: new Blob([encodeSketchDocument(doc.current)], {
          type: 'application/json'
        }),
        extension: 'dsh-sketch.json'
      }
    if (format !== 'png') throw Error('Unsupported format')
    return {
      blob: await new Promise((resolve, reject) =>
        canvas.current.toBlob(
          (blob) => (blob ? resolve(blob) : reject(Error('PNG'))),
          'image/png'
        )
      ),
      extension: 'png'
    }
  }
  agentAdapter.current.export = exportFile
  const download = async (format) => {
    setError('')
    const { blob, extension } = await exportFile(format)
    const url = URL.createObjectURL(blob),
      link = document.createElement('a')
    link.href = url
    link.download = `${(saved.current?.name || 'sketch').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 80)}.${extension}`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return (
    <>
      {enabled && agentEnabled && visible && !open && !noticeHidden ? createPortal(
        <SketchRunStatus
          state={agentState}
          floating
          t={t}
          onOpen={onOpen}
          onStop={() => agentRun.current.stop()}
          onResume={() => {
            setError('')
            agentRun.current.resume()
          }}
          onDismiss={() => setNoticeHidden(true)}
        />,
        document.body
      ) : null}
      <dialog
        ref={dialog}
        className="codexSketchDialog codexSketchStudio codexLayerStudio"
        aria-label={t('sketchTitle')}
        onKeyDown={keyDown}
        onKeyUp={navigation.keyUp}
        onPaste={(event) => {
          if (agentRun.current?.locked) {
            event.preventDefault()
            event.stopPropagation()
            return
          }
          if (event.target.closest('input,textarea')) return
          const file = Array.from(event.clipboardData.items)
            .find((item) => item.type.startsWith('image/'))
            ?.getAsFile()
          if (file) {
            event.preventDefault()
            event.stopPropagation()
            void runFile(() => importImage(file))
          }
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          event.stopPropagation()
          const file = event.dataTransfer.files[0]
          if (file) void runFile(() => importImage(file))
        }}
        onCancel={(event) => {
          event.preventDefault()
          close()
        }}
      >
        <div
          ref={cursorRing}
          hidden
          className="codexSketchCursor"
          aria-hidden="true"
        />
        <header className="codexSketchTop">
          <button
            className="codexSketchRound"
            type="button"
            aria-label={t('sketchCancel')}
            title={t('sketchCancel')}
            disabled={busy && hydrated && !agentLocked}
            onClick={close}
          >
            <WorkspaceIcon name="close" />
          </button>
          <div className="codexSketchHeading">
            <strong>{t('sketchTitle')}</strong>
            <span>Beta</span>
          </div>
          <SketchFiles
            formatTimestamp={formatTimestamp}
            save={save}
            load={load}
            fresh={fresh}
            importImage={importImage}
            download={download}
            hasContent={doc.current.layers.some(
              (l) => l.visible && (l.image || l.strokes.length)
            )}
            disabled={agentLocked || busy}
            t={t}
            runOperation={runFile}
            extra={
              <button type="button" className="codexSketchReplayToggle" disabled={agentLocked || busy || !timeline.current.length} title={t('sketchReplayTitle')} aria-label={t('sketchReplayTitle')} onClick={() => setReplayOpen(true)}>
                <WorkspaceIcon name="play" size={15} />
                <span>{t('sketchReplay')}</span>
              </button>
            }
          />
          <div className="codexSketchUtility">
            <div className="codexSketchHistory">
              {['undo', 'redo'].map((name) => (
                <button
                  key={name}
                  type="button"
                  className="codexSketchRound"
                  aria-label={t(name === 'undo' ? 'sketchUndo' : 'sketchRedo')}
                  title={t(name === 'undo' ? 'sketchUndo' : 'sketchRedo')}
                  disabled={
                    agentLocked ||
                    busy ||
                    !(name === 'undo' ? undo : redo).current.length
                  }
                  onClick={() => history(name)}
                >
                  <WorkspaceIcon name={name} size={20} />
                </button>
              ))}
            </div>
            <select
              className="codexSketchRatio"
              aria-label={t('sketchRatio')}
              title={t('sketchRatioHint')}
              value={doc.current.ratio ?? '1:1'}
              disabled={agentLocked || busy}
              onChange={(event) => {
                if (active.current || agentRun.current?.locked) return
                const next = resizeSketch(doc.current, event.target.value)
                if (next === doc.current) return
                checkpoint()
                doc.current = next
                schedule()
              }}
            >
              {doc.current.ratio === 'custom' ? (
                <option value="custom" disabled>
                  {doc.current.width}×{doc.current.height}
                </option>
              ) : null}
              {Object.keys(SKETCH_RATIOS).map((ratio) => (
                <option key={ratio} value={ratio}>
                  {ratio}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="codexSketchLayersToggle"
              aria-label={t('sketchLayers')}
              aria-expanded={layersOpen}
              onClick={() => setLayersOpen((v) => !v)}
            >
              <WorkspaceIcon name="layers" size={18} />
              <span className="codexSketchLayersLabel">{t('sketchLayers')}</span>
              <span className="codexSketchLayersCount">{doc.current.layers.length}</span>
            </button>
          </div>
          <button
            type="button"
            className="codexSketchConfirm"
            aria-label={t('sketchAttach')}
            disabled={
              agentLocked ||
              busy ||
              !enabled ||
              !doc.current.layers.some(
                (l) => l.visible && (l.strokes.length || l.image)
              )
            }
            onClick={() => void attach()}
          >
            <WorkspaceIcon name="check" size={18} />
            <span>{t('sketchAttachShort')}</span>
          </button>
        </header>
        {enabled && agentEnabled && !noticeHidden ? (
          <SketchRunStatus
            state={agentState}
            t={t}
            onStop={() => agentRun.current.stop()}
            onResume={() => {
              setError('')
              agentRun.current.resume()
            }}
            onDismiss={() => setNoticeHidden(true)}
          />
        ) : null}
        {recovered ? (
          <div className="codexSketchAgentStatus" role="status">
            {t('sketchRecovered')}
            <button
              type="button"
              onClick={() => setRecovered(false)}
              aria-label={t('sketchDismissStatus')}
            >
              <WorkspaceIcon name="close" size={14} />
            </button>
          </div>
        ) : null}
        <div className="codexLayerBody">
          <canvas
            tabIndex={0}
            style={{
              transform: `translate(${navigation.view.x}px,${navigation.view.y}px) scale(${navigation.view.scale})`,
              cursor: navigation.space
                ? 'grab'
                : agentLocked
                  ? 'default'
                  : tool === 'select'
                    ? 'default'
                    : tool === 'text'
                      ? 'text'
                      : 'none',
              '--sketch-ratio':
                (doc.current.width ?? SKETCH_SIZE) /
                (doc.current.height ?? SKETCH_SIZE)
            }}
            ref={canvas}
            width={SKETCH_SIZE}
            height={SKETCH_SIZE}
            aria-label={t('sketchTitle')}
            onDoubleClick={() => {
              if (!busy && !agentRun.current?.locked && tool === 'select' && selected?.shape === 'text') setTextEdit({ selection, value: selected.text })
            }}
            onPointerDown={(event) => {
              if (busy || !enabled) return
              if (event.pointerType === 'touch' && navigation.track(event, () => {
                if (active.current) end({pointerId:active.current.id}, true)
              })) return
              if (active.current || navigation.down(event)) return
              setPointer(event.pointerType || 'mouse')
              if (agentRun.current?.locked) return
              if (event.button !== 0) return
              const point = sketchPoint(
                event.clientX,
                event.clientY,
                canvas.current.getBoundingClientRect()
              )
              if (!point) return
              if (tool === 'text') {
                setTextEdit({ point, value: '' })
                return
              }
              if (tool === 'select') {
                doc.current = identifyObjects(doc.current)
                if (selected && !event.shiftKey && !group) {
                  const b = objectBounds(selected),
                    end = ['line', 'arrow'].includes(selected.shape)
                      ? selected.points.at(-1)
                      : { x: b.x + b.width, y: b.y + b.height },
                    rect = canvas.current.getBoundingClientRect()
                  if (
                    Math.hypot(
                      (end.x - point.x) * rect.width,
                      (end.y - point.y) * rect.height
                    ) < 12
                  ) {
                    checkpoint()
                    active.current = {
                      id: event.pointerId,
                      layer: selection.layer,
                      object: { ...selected, id: selection.id },
                      start: point,
                      handle: ['line', 'arrow'].includes(selected.shape)
                        ? 'end'
                        : 'size'
                    }
                    canvas.current.setPointerCapture(event.pointerId)
                    return
                  }
                }
                let hit
                for (const l of doc.current.layers.slice().reverse()) {
                  if (!l.visible) continue
                  const stroke = l.strokes
                    .slice()
                    .reverse()
                    .find(
                      (s) =>
                        s.shape !== 'eraser' &&
                        strokeHit(
                          s,
                          point,
                          6,
                          doc.current.width,
                          doc.current.height
                        )
                    )
                  if (stroke) {
                    hit = { layer: l.id, stroke }
                    break
                  }
                }
                if (event.shiftKey && hit && selection?.layer === hit.layer) {
                  const ids = new Set(selection.ids ?? [selection.id])
                  if (ids.has(hit.stroke.id)) ids.delete(hit.stroke.id)
                  else ids.add(hit.stroke.id)
                  setSelection(ids.size ? {layer:hit.layer,id:[...ids].at(-1),ids:[...ids]} : null)
                  return
                }
                setSelection(
                  hit ? { layer: hit.layer, id: hit.stroke.id } : null
                )
                if (hit) {
                  checkpoint()
                  active.current = {
                    id: event.pointerId,
                    layer: hit.layer,
                    object: hit.stroke,
                    start: point
                  }
                  canvas.current.setPointerCapture(event.pointerId)
                }
                return
              }
              setSelection(null)
              cursor.down(event)
              if (!current.visible) {
                setError(t('sketchHiddenLayer'))
                return
              }
              if (
                !(tool === 'eraser' && eraser === 'stroke') &&
                strokeCount(doc.current) >= MAX_SKETCH_STROKES
              ) {
                setError(t('sketchLimit'))
                return
              }
              if (
                tool !== 'eraser' &&
                doc.current.layers.reduce(
                  (n, l) =>
                    n + l.strokes.reduce((m, s) => m + s.points.length, 0),
                  0
                ) >= MAX_SKETCH_POINTS
              ) {
                setError(t('sketchLimit'))
                return
              }
              const start = sketchPoint(
                event.clientX,
                event.clientY,
                canvas.current.getBoundingClientRect()
              )
              if (!start) return
              checkpoint()
              const layers = doc.current.layers.map((layer) =>
                layer.id === doc.current.active
                  ? { ...layer, strokes: layer.strokes.slice() }
                  : layer
              )
              doc.current = { ...doc.current, layers }
              const layer = layers.find(
                (layer) => layer.id === doc.current.active
              )
              const eraseStroke = tool === 'eraser' && eraser === 'stroke'
              if (!eraseStroke)
                layer.strokes.push({
                  id: randomUuid(),
                  color,
                  opacity: flow / 100,
                  shape: tool,
                  width,
                  fill: fillShape && ['rectangle', 'circle'].includes(tool),
                  brush: tool === 'pen' ? brush : 'pen',
                  ...(tool === 'pen' ? { brushVersion: 2 } : {}),
                  pressure:
                    event.pointerType === 'pen'
                      ? Math.max(0.2, event.pressure)
                      : 1,
                  points: [start]
                })
              active.current = {
                id: event.pointerId,
                layer: layer.id,
                eraseStroke,
                last: start,
                smoothing: tool === 'pen' ? smoothing[event.pointerType] ?? 0 : 0
              }
              canvas.current.setPointerCapture(event.pointerId)
              setError('')
              move(event)
              schedule()
            }}
            onPointerMove={(event) => {
              const rect = canvas.current.getBoundingClientRect()
              move(event, rect)
              cursor.move(event, rect)
            }}
            onPointerEnter={cursor.move}
            onPointerLeave={cursor.leave}
            onPointerUp={(event) => end(event)}
            onPointerCancel={(event) => end(event, true)}
          />
          {selected && tool === 'select' && !agentLocked ? (
            <svg
              className="codexSketchSelection"
              viewBox="0 0 1 1"
              preserveAspectRatio="none"
              style={{
                '--sketch-ratio':
                  (doc.current.width ?? 1024) / (doc.current.height ?? 1024),
                transform: `translate(${navigation.view.x}px,${navigation.view.y}px) scale(${navigation.view.scale})`
              }}
              aria-hidden="true"
            >
                {group && members.filter(s=>s.id !== selection.id).map(s=><rect key={s.id} {...objectBounds(s)} fill="none" stroke="#0088ff" strokeWidth=".002" strokeDasharray=".008 .005"/>)}
                {group && guide && (guide.axis === 'x'
                  ? <line x1={guide.at} x2={guide.at} y1="0" y2="1" stroke="#ed5397" strokeWidth=".002"/>
                  : <line y1={guide.at} y2={guide.at} x1="0" x2="1" stroke="#ed5397" strokeWidth=".002"/>)}
                <rect
                  {...objectBounds(selected)}
                fill="none"
                stroke="#0088ff"
                strokeWidth=".002"
                strokeDasharray=".008 .005"
              />
                {!group && <circle
                  cx={
                  ['line', 'arrow'].includes(selected.shape)
                    ? selected.points.at(-1).x
                    : objectBounds(selected).x + objectBounds(selected).width
                }
                cy={
                  ['line', 'arrow'].includes(selected.shape)
                    ? selected.points.at(-1).y
                    : objectBounds(selected).y + objectBounds(selected).height
                }
                r=".007"
                fill="white"
                stroke="#0088ff"
                strokeWidth=".002"
              />}
            </svg>
          ) : null}

            {selected && tool === 'select' && !agentLocked && !textEdit && <div className="codexObjectTools" role="group" aria-label={t('sketchTool_select')}>
              {group ? <><span>× {members.length}</span>{['x','y'].map((axis,i) => <div key={axis}>
                {[0,0.5,1].map((anchor,j) => <button type="button" key={anchor} title={t('sketchAlign') + ' · ' + ['←','↔','→','↑','↕','↓'][3*i+j]}
                  onClick={() => align(axis,anchor)}>{['←','↔','→','↑','↕','↓'][3*i+j]}</button>)}
              </div>)}</> : <small>{t('sketchMulti')}</small>}
              <label>{t('sketchSoftness')} <input type="range" min={0} max={64} step={1} value={selected.blur ?? 0} disabled={busy}
                onPointerDown={e => { if (busy || active.current) return; e.currentTarget.setPointerCapture(e.pointerId); checkpoint(); sizeGesture.current=true }}
                onLostPointerCapture={() => { sizeGesture.current=false; schedule() }}
                onChange={e => editObject({blur:Number(e.target.value)})}/></label>
              <output>{selected.blur ?? 0}px</output>
            </div>}
          {textEdit ? (
            <form
              className="codexSketchTextEditor"
              onSubmit={(event) => {
                event.preventDefault()
                if (!textEdit.value.trim()) {
                  setTextEdit(null)
                  return
                }
                try {
                  if (textEdit.selection) {
                    editObject({ text: textEdit.value })
                  } else {
                    const [a, b] = newTextBounds(textEdit.point),
                      id = randomUuid()
                    const next = applySketchCommands(doc.current, [
                      {
                        op: 'stroke',
                        id,
                        shape: 'text',
                        text: textEdit.value,
                        color,
                        width: Math.max(24, width),
                        points: [a, b]
                      }
                    ])
                    checkpoint()
                    doc.current = next
                    setSelection({ layer: doc.current.active, id })
                    schedule()
                  }
                  setTextEdit(null)
                  chooseTool('select')
                } catch (e) {
                  setError(e.message)
                }
              }}
            >
              <textarea
                autoFocus
                aria-label={t('sketchText')}
                maxLength={500}
                onKeyDown={event => {
                  if (event.nativeEvent.isComposing) return
                  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setTextEdit(null) }
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.currentTarget.form.requestSubmit() }
                }}
                value={textEdit.value}
                onChange={(e) =>
                  setTextEdit({ ...textEdit, value: e.target.value })
                }
              />
              <button type="submit">{t('sketchTextDone')}</button>
              <button type="button" onClick={() => setTextEdit(null)}>
                {t('sketchCancel')}
              </button>
            </form>
          ) : null}
          {picturesOpen ? (
            <SketchPicturePanel
              document={doc.current}
              disabled={agentLocked || busy}
              pictureInput={pictureInput}
              importImage={importImage}
              runFile={runFile}
              change={change}
              t={t}
            />
          ) : null}
          {open && replayOpen && dialog.current ? createPortal(
            <SketchReplay
              states={timeline.current}
              current={doc.current}
              images={images.current}
              name={saved.current?.name}
              onRestore={(prior, baseline) => {
                if (busy || active.current || agentRun.current?.locked || doc.current !== baseline || !timeline.current.includes(prior)) return
                checkpoint()
                saved.current = null
              doc.current = identifyObjects(structuredClone(prior))
                setSelection(null); setTextEdit(null); cache.current.clear()
                setReplayOpen(false)
                schedule()
              }}
              onClose={() => setReplayOpen(false)}
              t={t}
            />,
            dialog.current
          ) : null}
          {layersOpen ? (
            <SketchLayerPanel
              document={doc.current}
              disabled={agentLocked || busy}
              change={change}
              t={t}
            />
          ) : null}
        </div>
        <SketchControls
          t={t}
          navigation={navigation}
          picturesOpen={picturesOpen}
          setPicturesOpen={setPicturesOpen}
          disabled={agentLocked || busy}
          tool={tool}
          brush={brush}
          chooseBrush={chooseBrush}
          chooseTool={chooseTool}
          shapesOpen={shapesOpen}
          setShapesOpen={setShapesOpen}
          fillShape={fillShape}
          setFillShape={setFillShape}
          selected={selected}
          editObject={editObject}
          selection={selection}
          setTextEdit={setTextEdit}
          stability={stability}
          setStability={setStability}
          eraser={eraser}
          setEraser={setEraser}
          color={color}
          pickColor={pickColor}
          sizeControl={
            <SketchSizeControl
              label={t(
                opacityMode
                  ? 'sketchFlow'
                  : selected?.shape === 'text' || tool === 'text'
                    ? 'sketchTextSize'
                    : 'sketchWidth'
              )}
              mode={opacityMode ? 'opacity' : 'size'}
              modes={
                showOpacity
                  ? [
                      {
                        value: 'size',
                        label: t(
                          selected?.shape === 'text' || tool === 'text'
                            ? 'sketchTextSize'
                            : 'sketchSizeShort'
                        )
                      },
                      { value: 'opacity', label: t('sketchFlow') }
                    ]
                  : undefined
              }
              onModeChange={setSizeMode}
              min={opacityMode ? 5 : 1}
              max={opacityMode ? 100 : 256}
              suffix={opacityMode ? '%' : ''}
              value={
                opacityMode
                  ? (selected?.opacity ?? flow / 100) * 100
                  : (selected?.width ?? width)
              }
              disabled={agentLocked || busy}
              onStart={() => {
                if (selected) {
                  checkpoint()
                  sizeGesture.current = true
                }
              }}
              onEnd={() => {
                sizeGesture.current = false
                schedule()
              }}
              onChange={(value) => {
                if (opacityMode) {
                  if (selected) editObject({ opacity: value / 100 })
                  else setFlow(value)
                } else {
                  if (selected) editObject({ width: value })
                  else setWidth(value)
                }
              }}
            />
          }
        />
        {error ? (
          <p className="codexSketchHint" role="alert">
            {error}
            {!hydrated ? (
              <button
                type="button"
                onClick={() => retryRestore((value) => value + 1)}
              >
                {t('accountRetry')}
              </button>
            ) : null}
          </p>
        ) : null}
      </dialog>
    </>
  )
}
