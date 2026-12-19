import { useEffect, useSyncExternalStore, useState } from 'react'
import { isSupportedAudioFilename } from './audio-header.js'
import { draftAudioStatus } from './media-intake.js'
import { effectiveInputImageDetail } from './settings-contract.js'

export function MediaIntake({attachments, preference, directory, t}) {
  const profile = useSyncExternalStore(preference.subscribe,preference.getSnapshot)
  const current = useSyncExternalStore(fn=>directory.subscribe(fn),()=>directory.getSnapshot()).current
  const model = current?.provider === 'openai-codex' && profile.availableModels?.find(m=>m.id===current.model)
  const [report,setReport] = useState()
  const key = JSON.stringify(attachments.map(a=>[a.id,a.file?.size,a.file?.name]))
  useEffect(() => {
    if (!model || !attachments.some(a=>isSupportedAudioFilename(a.file?.name))) return
    const controller = new AbortController()
    draftAudioStatus(attachments,model.audio,controller.signal).then(values => {
      if (!controller.signal.aborted) setReport({key,id:model.id,values})
    }).catch(()=>{})
    return ()=>controller.abort()
  }, [model?.id,model?.audio,key])
  if (!model) return null
  const detail = effectiveInputImageDetail(profile.inputImageDetail,model)
  const images = attachments.filter(a=>a.file?.type?.startsWith('image/'))
  const audio = attachments.filter(a=>isSupportedAudioFilename(a.file?.name))
  if (!images.length && !audio.length) return null
  return <div className="codexDraftMedia" role="status">
    {images.map(({id,width,height,file},i)=><span key={id} title={file.name}>
      <b>#{i+1}</b> {file.name} · {width && height ? width+'×'+height+' · ' : ''}
      {model.image ? <>{detail !== profile.inputImageDetail && <>{t('inputImageDetail_'+profile.inputImageDetail)} → </>}
        {t('inputImageDetail_'+detail)}{detail !== profile.inputImageDetail && ' · ' + t('unsupportedMedia')}</> : t('unsupportedMedia')}
    </span>)}
    {audio.map(({id,file})=>{
      const status = report?.key===key && report.id===model.id && report.values.get(id)
      return <span key={id} data-skipped={!!status && status!=='audioReady'}>{file.name} · {status ? t(status) : '…'}</span>
    })}
  </div>
}
