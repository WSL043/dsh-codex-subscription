import { CHANNEL } from './rpc-contract.js'
import { voiceCallCapability } from './voice-problems.js'

const ICE_WAIT_MS = 3_000

const waitForCandidates = connection => new Promise(resolve => {
  if (connection.iceGatheringState === 'complete') { resolve(); return }
  const done = () => { clearTimeout(timer); connection.removeEventListener('icegatheringstatechange', check); resolve() }
  const check = () => { if (connection.iceGatheringState === 'complete') done() }
  const timer = setTimeout(done, ICE_WAIT_MS)
  connection.addEventListener('icegatheringstatechange', check)
})

/** Two short soft tones: rising when a call starts, falling when it ends. */
const chime = (context, frequencies) => {
  try {
    const now = context.currentTime
    frequencies.forEach((frequency, index) => {
      const tone = context.createOscillator()
      const gain = context.createGain()
      const start = now + index * 0.11
      tone.type = 'sine'
      tone.frequency.value = frequency
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.07, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16)
      tone.connect(gain).connect(context.destination)
      tone.start(start)
      tone.stop(start + 0.18)
    })
  } catch { /* a missing chime is not a failed call */ }
}

/** Loudness of an analyser as 0..1 (the root mean square of the waveform, lifted so quiet speech still moves the orb). */
const loudness = (analyser, buffer) => {
  if (!analyser) return 0
  analyser.getByteTimeDomainData(buffer)
  let sum = 0
  for (const value of buffer) { const centred = (value - 128) / 128; sum += centred * centred }
  return Math.min(1, Math.sqrt(sum / buffer.length) * 3.2)
}

/**
 * A voice call from this window: the microphone and the model's voice travel over WebRTC straight to OpenAI; the
 * plugin's host turns the offer into a call, joins it, and runs what is asked as turns of this conversation.
 * Resolves with a handle once the call is connected; rejects with the reason when it could not start.
 */
export async function openVoiceCall({ rpc, sessionId, onEnd, onRecovering, signal }) {
  signal?.throwIfAborted()
  const unsupported = voiceCallCapability()
  if (unsupported) throw Object.assign(new Error('Voice is not supported in this environment'), { code: unsupported })
  let connection
  try { connection = new RTCPeerConnection() }
  catch {
    throw Object.assign(new Error('WebRTC could not initialize'), { code: 'voice-no-webrtc' })
  }
  let stream, sound, context
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    signal?.throwIfAborted()
    sound = new Audio()
    sound.autoplay = true
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext
    context = AudioContextClass ? new AudioContextClass() : undefined
  } catch (error) { stream?.getTracks().forEach(track => track.stop()); connection.close(); throw error }
  const analysers = { mic: undefined, assistant: undefined }
  const watch = (name, source) => {
    if (!context) return
    try {
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      context.createMediaStreamSource(source).connect(analyser)
      analysers[name] = analyser
    } catch { /* the call works without the moving orb */ }
  }
  watch('mic', stream)
  connection.ontrack = event => { sound.srcObject = event.streams[0]; watch('assistant', event.streams[0]) }
  let ended = false, disconnectTimer, ticket, started = false, stopping
  const stopHost = () => stopping ??= Promise.resolve().then(() =>
    rpc.call(CHANNEL, 'voice/stop', { sessionId, ...(ticket ? { ticket } : {}) }, AbortSignal.timeout(4000))
  ).catch(() => {})
  const notePlayback = state => {
    if (!ended) void rpc.call(CHANNEL, 'voice/playback', { sessionId, state }).catch(() => {})
  }
  sound.addEventListener('playing', () => notePlayback('playing'))
  sound.addEventListener('waiting', () => notePlayback('waiting'))
  const end = async () => {
    if (ended) return
    ended = true
    signal?.removeEventListener('abort', aborted)
    if (context) chime(context, [740, 520])
    for (const track of stream.getTracks()) track.stop()
    sound.srcObject = null
    try { connection.close() } catch { /* already closed */ }
    clearTimeout(disconnectTimer)
    if (started) await stopHost()
    setTimeout(() => { void context?.close().catch(() => {}) }, 600)
    onEnd?.()
  }
  const aborted = () => { void end() }
  signal?.addEventListener('abort', aborted, { once: true })
  connection.addEventListener('connectionstatechange', () => {
    clearTimeout(disconnectTimer)
    if (ended) return
    onRecovering?.(connection.connectionState === 'disconnected')
    if (connection.connectionState === 'disconnected') disconnectTimer = setTimeout(() => { void end() }, 5000)
    else if (['failed', 'closed'].includes(connection.connectionState)) void end()
  })
  try {
    for (const track of stream.getTracks()) connection.addTrack(track, stream)
    connection.createDataChannel('oai-events')
    await context?.resume()
    await connection.setLocalDescription(await connection.createOffer())
    await waitForCandidates(connection)
    signal?.throwIfAborted()
    if (ended) throw new Error('Voice closed')
    const result = await rpc.call(CHANNEL, 'voice/start', { sessionId, sdp: connection.localDescription.sdp }, signal)
    started = result.ok
    ticket = result.value?.ticket
    signal?.throwIfAborted()
    if (ended) throw new Error('Voice closed')
    if (!result.ok) throw new Error(result.error?.message ?? 'start failed')
    await connection.setRemoteDescription({ type: 'answer', sdp: result.value.answer })
    signal?.throwIfAborted()
    if (ended) throw new Error('Voice closed')
  } catch (error) {
    ended = true
    signal?.removeEventListener('abort', aborted)
    for (const track of stream.getTracks()) track.stop()
    try { connection.close() } catch { /* already closed */ }
    clearTimeout(disconnectTimer)
    sound.srcObject = null
    void context?.close().catch(() => {})
    if (started) await stopHost()
    throw error
  }
  if (context) chime(context, [520, 740])
  const buffers = { mic: new Uint8Array(512), assistant: new Uint8Array(512) }
  let muted = false
  // Both media directions stay open. The voice service handles turn-taking; levels only drive the UI.
  return {
    stop: end,
    isMuted: () => muted,
    setMuted: value => { muted = value; for (const track of stream.getAudioTracks()) track.enabled = !value },
    isOutputMuted: () => sound.muted,
    setOutputMuted: value => { sound.muted = value },
    /** How loud the person (mic) and the model (voice) are right now, 0..1 each. */
    levels: () => ({ mic: muted ? 0 : loudness(analysers.mic, buffers.mic), assistant: loudness(analysers.assistant, buffers.assistant) }),
  }
}
