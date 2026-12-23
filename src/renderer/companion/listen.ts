// Oreille du compagnon (V5 « Il vibe ») : écoute le son du PC (loopback accordé par le main au
// seul calque du corps) ou, en mode écoute, le micro, et l'analyse sur place. Rien n'est
// enregistré ni envoyé, et l'analyseur n'est jamais relié aux haut-parleurs (pas d'écho).
import { analyse, createGroove, MAX_DB, MIN_DB, QUIET_FRAME, type GrooveFrame } from './groove'

// system : son du PC (musique de Photon) ; mic : micro (mode écoute, musique autour de toi).
export type EarSource = 'system' | 'mic'

export interface Ear {
  source: EarSource
  read(now: number): GrooveFrame
  stop(): void
}

// Micro brut : sans annulation d'écho, réduction de bruit ni gain auto, qui mangent la musique.
const MIC: MediaStreamConstraints = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  video: false
}

// null : refusé ou pas de piste audio.
export async function startEar(source: EarSource = 'system'): Promise<Ear | null> {
  let stream: MediaStream
  try {
    // Vidéo exigée par getDisplayMedia, jamais lue : au minimum, puis arrêtée (le son continue).
    stream =
      source === 'mic'
        ? await navigator.mediaDevices.getUserMedia(MIC)
        : await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: 1, width: 64, height: 36 },
            audio: true
          })
  } catch {
    return null
  }
  const stopTracks = (): void => stream.getTracks().forEach((track) => track.stop())
  const audio = stream.getAudioTracks()[0]
  if (!audio) {
    stopTracks()
    return null
  }
  for (const video of stream.getVideoTracks()) video.stop()
  let context: AudioContext | null = null
  let analyser: AnalyserNode
  try {
    context = new AudioContext()
    analyser = context.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.5
    // Échelle en dB lue par groove.ts (plus haute que celle par défaut : pas de basses écrêtées)
    analyser.minDecibels = MIN_DB
    analyser.maxDecibels = MAX_DB
    // Source → analyseur seulement, jamais vers context.destination
    context.createMediaStreamSource(new MediaStream([audio])).connect(analyser)
  } catch {
    stopTracks()
    void context?.close().catch(() => undefined)
    return null
  }
  const ctx = context
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  const freq = new Uint8Array(analyser.frequencyBinCount)
  const state = createGroove()
  let ended = false
  let stopped = false
  audio.addEventListener('ended', () => (ended = true))
  return {
    source,
    read(now) {
      if (ended || audio.readyState === 'ended') return QUIET_FRAME
      analyser.getByteFrequencyData(freq)
      return analyse(state, freq, ctx.sampleRate, now)
    },
    stop() {
      if (stopped) return
      stopped = ended = true
      stopTracks()
      void ctx.close().catch(() => undefined)
    }
  }
}
