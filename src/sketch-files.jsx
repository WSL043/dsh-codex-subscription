import { useEffect, useRef, useState } from 'react'
import { useSketchDismiss } from './sketch-interactions.js'
import { sketchDrafts } from './sketch-drafts.js'
import { SKETCH_FILE_ACCEPT } from './sketch-formats.js'
export function SketchFiles({
  formatTimestamp,
  save,
  load,
  fresh,
  importImage,
  download,
  hasContent,
  disabled,
  t,
  runOperation,
  extra
}) {
  const [open, setOpen] = useState(false),
    [rows, setRows] = useState([]),
    [name, setName] = useState(''),
    [remove, setRemove] = useState(null),
    [working, setWorking] = useState(false)
  const [storage, setStorage] = useState()
  const [format, setFormat] = useState('png')
  const maxSide = useRef(1024)
  const input = useRef(null),
    host = useRef(null)
  useEffect(() => {
    if (open && !working) {
      host.current
        ?.querySelector('input:not([type=file])')
        ?.focus({ preventScroll: true })
    } else if (!open && document.activeElement === document.body) {
      const dialog = host.current?.closest('dialog')
      if (dialog?.open)
        dialog.querySelector('canvas')?.focus({ preventScroll: true })
    }
  }, [open, working])
  useSketchDismiss(open, setOpen, host, ['.codexSketchFiles'])
  const run = (operation) =>
    runOperation(async () => {
      setWorking(true)
      try {
        await operation()
      } finally {
        setWorking(false)
      }
    })
  const refresh = async () => {
    setRows(await sketchDrafts('list'))
    setStorage(await sketchDrafts('usage'))
  }
  return (
    <div
      ref={host}
      className="codexSketchFiles"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          e.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <button
        type="button"
        disabled={disabled || working}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          if (!open) void run(refresh)
        }}
      >
        {t('sketchFiles')}
      </button>
      {extra}
      <input
        ref={input}
        type="file"
        accept={SKETCH_FILE_ACCEPT}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file)
            void run(async () => {
              await importImage(file,{maxSide:maxSide.current})
              setOpen(false)
            })
        }}
      />
      {open ? (
        <section className="codexSketchFilePanel" aria-label={t('sketchFiles')}>
          <div className="codexSketchFileActions">
            <button
              type="button"
              disabled={disabled || working}
              onClick={() =>
                void run(async () => {
                  await fresh()
                  setName('')
                  setOpen(false)
                })
              }
            >
              {t('sketchNew')}
            </button>
            <button
              type="button"
              disabled={disabled || working}
              onClick={() => {maxSide.current=1024; input.current.click()}}
            >
              {t('sketchImport')}
            </button>
            <button type="button" disabled={disabled || working} onClick={() => {maxSide.current=512; input.current.click()}}>
              {t('sketchSmallCopy')} · 512 px
            </button>
          </div>
          <input
            aria-label={t('sketchDraftName')}
            placeholder={t('sketchDraftName')}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="button"
            disabled={disabled || working}
            onClick={() =>
              void run(async () => {
                await save(name)
                await refresh()
              })
            }
          >
            {t('sketchSave')}
          </button>
          <div
            className="codexSketchExportFormats codexSketchSegment"
            role="group"
            aria-label={t('sketchExportFormat')}
          >
            {[
              ['png', 'PNG'],
              ['draft', t('sketchEditableFile')]
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={format === value}
                disabled={disabled || working}
                onClick={() => setFormat(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={disabled || working || !hasContent}
            onClick={() =>
              void run(async () => {
                await download(format)
                setOpen(false)
              })
            }
          >
            {t('sketchDownload')}
          </button>
          <small>{t('sketchFormatHint')}</small>
          <small>{t('sketchLocalDrafts')}</small>
          {storage && <small>{(storage.bytes/1048576).toFixed(2)} / {storage.limit/1048576} MiB
            {storage.recovery > 0 ? ' · ' + t('recoveryPoint') + ' ' + (formatTimestamp ? formatTimestamp(storage.recovery) : new Date(storage.recovery).toLocaleString()) : null}</small>}
          <div className="codexSketchDraftList">
            {rows.map((row) => (
              <div key={row.id}>
                <button
                  type="button"
                  disabled={disabled || working}
                  onClick={() =>
                    void run(async () => {
                      await load(row)
                      setName(row.name)
                      setOpen(false)
                    })
                  }
                >
                  {row.name} {Number.isFinite(row.size) && <small>· {Math.ceil(row.size/1024)} KiB</small>}
                </button>
                <button
                  type="button"
                  disabled={disabled || working}
                  aria-label={`${t('sketchDeleteDraft')} ${row.name}`}
                  onClick={() => {
                    if (remove !== row.id) {
                      setRemove(row.id)
                      return
                    }
                    void run(async () => {
                      await sketchDrafts('delete', row.id)
                      setRemove(null)
                      await refresh()
                    })
                  }}
                >
                  {remove === row.id
                    ? t('sketchDeleteConfirm')
                    : t('sketchDeleteDraft')}
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setOpen(false)}>
            {t('sketchFileClose')}
          </button>
        </section>
      ) : null}
    </div>
  )
}
