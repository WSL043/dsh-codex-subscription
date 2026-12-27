import { useEffect, useRef, useState } from 'react'
import { CHANNEL, unwrap } from './rpc-contract.js'
import { SOUND_CHUNK } from './sound-output.js'
import { Button } from './client-primitives.jsx'

async function loadClip(rpc, sessionId, clip, signal) {
  const parts = []
  for (let offset = 0; offset < clip.bytes; offset += SOUND_CHUNK) {
    const row = unwrap(await rpc.call(CHANNEL, 'sound/chunk', { sessionId, seq: clip.seq, offset }, signal))
    signal.throwIfAborted()
    if (row?.offset !== offset || row.total !== clip.bytes || typeof row.encoded !== 'string' || row.encoded.length > SOUND_CHUNK * 2) throw Error()
    const binary = atob(row.encoded)
    if (binary.length !== Math.min(SOUND_CHUNK, clip.bytes - offset)) throw Error()
    const part = new Uint8Array(binary.length)
    for (let i = 0; i < part.length; i++) part[i] = binary.charCodeAt(i)
    parts.push(part)
  }
  return URL.createObjectURL(new Blob(parts, { type: 'audio/wav' }))
}

function Clip({ clip, rpc, sessionId, t }) {
  const audio = useRef(null), url = useRef(), flight = useRef()
  const [busy, loading] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState()
  useEffect(() => {
    const player = audio.current
    return () => {
      flight.current?.abort()
      player.pause()
      player.removeAttribute('src')
      if (url.current) URL.revokeObjectURL(url.current)
    }
  }, [])
  async function loadOrDownload(play) {
    if (flight.current) return
    const controller = new AbortController()
    flight.current = controller
    loading(true)
    setError(undefined)
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)])
      if (!url.current) {
        const href = await loadClip(rpc, sessionId, clip, signal)
        if (signal.aborted) { URL.revokeObjectURL(href); signal.throwIfAborted() }
        url.current = href
        audio.current.src = href
        setReady(true)
      }
      if (play) await audio.current.play()
      else {
        const link = document.createElement('a')
        link.href = url.current
        link.download = clip.name
        document.body.appendChild(link)
        link.click()
        link.remove()
      }
    } catch {
      if (!controller.signal.aborted) setError(url.current ? 'voicePlaybackFailed' : 'soundUnavailable')
    } finally {
      flight.current = undefined
      if (!controller.signal.aborted) loading(false)
    }
  }
  return <section className="codexSoundCard" aria-label={'OpenAI Sound · ' + clip.name}>
    <div className="codexSoundHeader">
      <strong>OpenAI Sound</strong><span>WAV · {clip.seconds}s</span>
      <Button size="sm" disabled={busy} onClick={() => void loadOrDownload(false)}>{t('sketchDownload')}</Button>
    </div>
    {!ready && <Button variant="outline" disabled={busy} onClick={() => void loadOrDownload(true)}>
      {busy ? t('voiceLoading') : '▶ ' + t('sketchReplayPlay')}
    </Button>}
    <audio ref={audio} controls hidden={!ready} preload="none" aria-label={clip.name} onError={() => setError('voicePlaybackFailed')} />
    <details><summary>{clip.name}</summary><code>{clip.path}</code></details>
    {error && <small role="alert">{t(error)}</small>}
  </section>
}

export function SoundOutput({ node, ...props }) {
  return <div>{node.data.clips.map(clip => <Clip {...props} clip={clip}
    key={JSON.stringify([props.sessionId, clip.seq, clip.name])} />)}</div>
}
