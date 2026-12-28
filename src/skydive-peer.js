// No remote command execution. Treat the first completed text annotation as
// untrusted output. No microphone track, desktop capture fallback or retries.
export async function readSkydiveWindow({ task, signal, offer, onShare }) {
  signal.throwIfAborted()
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface:'window', frameRate:{ max:6 } }, audio:false,
    monitorTypeSurfaces:'exclude', surfaceSwitching:'exclude', selfBrowserSurface:'exclude',
  })
  const [track] = stream.getVideoTracks()
  let pc, dc, timer
  const local = new AbortController()
  const lifetime = AbortSignal.any([signal, local.signal, AbortSignal.timeout(45000)])
  const close = () => {
    clearInterval(timer)
    for (const item of stream.getTracks()) item.stop()
    dc?.close()
    pc?.close()
  }
  const stop = () => local.abort()
  const valid = () => track?.readyState === 'live' && track.getSettings().displaySurface === 'window'
  try {
    lifetime.throwIfAborted()
    if (!valid() || stream.getTracks().length !== 1) throw Error('window-required')
    track.addEventListener('ended',stop,{once:true})
    lifetime.addEventListener('abort',close,{once:true})
    timer = setInterval(() => { if (!valid()) stop() },250)
    onShare()
    pc = new RTCPeerConnection({iceServers:[]})
    const video = pc.addTransceiver(track,{direction:'sendonly',streams:[stream]})
    const codecs = RTCRtpSender.getCapabilities('video').codecs.filter(c => c.mimeType === 'video/H264')
    if (!codecs.length) throw Error('H264 unavailable')
    video.setCodecPreferences(codecs)
    pc.addTransceiver('audio',{direction:'recvonly'})
    dc = pc.createDataChannel('',{ negotiated:true, id:0, ordered:true })
    pc.onconnectionstatechange = () => { if (['disconnected','failed','closed'].includes(pc.connectionState)) stop() }
    await pc.setLocalDescription(await pc.createOffer())
    if (pc.iceGatheringState !== 'complete') await new Promise(resolve => {
      const timeout = setTimeout(resolve,1200)
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(timeout); resolve() }
      }
    })
    lifetime.throwIfAborted()
    const sdp = await offer(pc.localDescription.sdp, lifetime)
    lifetime.throwIfAborted()
    if (!valid() || typeof sdp !== 'string') throw Error('Invalid session')
    return await new Promise((resolve,reject) => {
      let submitted = false, accepted = false
      const fail = () => reject(Error('Unconfirmed Skydive result'))
      lifetime.addEventListener('abort',fail,{once:true})
      dc.onclose = dc.onerror = fail
      dc.onmessage = event => {
        if (lifetime.aborted || !valid() || typeof event.data !== 'string' || event.data.length > 65536) return fail()
        try {
          const message = JSON.parse(event.data)
          if (['error','session.closed'].includes(message.type)) return fail()
          const send = payload => dc.send(JSON.stringify({event_id:crypto.randomUUID(),...payload}))
          if (message.type === 'session.created' && !submitted) {
            submitted = true
            send({ type:'input.text.append', source:'typed', text:task +
              '\nRead only. Write the answer as one short text annotation on the screen with the ink text tool. No desktop actions.' })
          } else if (message.type === 'input.accepted' && submitted) accepted = true
          else if (message.type === 'computer.commands') {
            const results = []
            for (const {op,command,command_id} of message.updates) {
              if (op !== 'ready') continue
              if (accepted && command?.type === 'computer.ink' && typeof command.text === 'string'
                && command.text.trim() && command.text.length <= 4096) return resolve(command.text.trim())
              results.push({ command_id, status:'failed', code:'unsupported' })
            }
            if (results.length) send({type:'computer.command.results',results})
          }
        } catch { fail() }
      }
      pc.setRemoteDescription({type:'answer',sdp}).catch(fail)
    })
  } finally {
    lifetime.removeEventListener('abort',close)
    track?.removeEventListener('ended',stop)
    close()
  }
}
