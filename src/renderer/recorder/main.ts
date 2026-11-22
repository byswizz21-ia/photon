// Fenêtre cachée de l'enregistrement d'écran (src/main/recorder.ts) : filme la source choisie
// par Photon, mixe son du PC et micro, envoie le fichier par morceaux d'1 s. Aucune interface.
import type { RecorderApi } from '../../shared/api'
import { chooseMime } from '../../shared/recorder'

declare global {
  interface Window {
    recorder: RecorderApi
  }
}

const SLICE_MS = 1000
const VIDEO_BPS = 8_000_000 // texte net en 1080p, ≈ 60 Mo par minute
const AUDIO_BPS = 160_000

const streams: MediaStream[] = []
let context: AudioContext | null = null
let recorder: MediaRecorder | null = null

function release(): void {
  for (const stream of streams.splice(0)) for (const track of stream.getTracks()) track.stop()
  void context?.close()
  context = null
}

// Une seule piste son : telle quelle. Son du PC et micro : mixés par WebAudio.
function audioTracks(): MediaStreamTrack[] {
  const sources = streams.filter((s) => s.getAudioTracks().length > 0)
  if (sources.length < 2) return sources.flatMap((s) => s.getAudioTracks())
  context = new AudioContext()
  const mix = context.createMediaStreamDestination()
  for (const stream of sources) context.createMediaStreamSource(stream).connect(mix)
  return mix.stream.getAudioTracks()
}

async function start({ sound, mic }: { sound: boolean; mic: boolean }): Promise<void> {
  const screen = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: sound
  })
  streams.push(screen)
  if (mic) {
    const voice = await navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .catch(() => {
        throw new Error('Micro indisponible ou refusé par Windows')
      })
    streams.push(voice)
  }
  const video = screen.getVideoTracks()
  const mimeType = chooseMime((mime) => MediaRecorder.isTypeSupported(mime))
  recorder = new MediaRecorder(new MediaStream([...video, ...audioTracks()]), {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: VIDEO_BPS,
    audioBitsPerSecond: AUDIO_BPS
  })
  // Les morceaux partent dans l'ordre ; « fini » seulement après le dernier.
  let queue = Promise.resolve()
  recorder.ondataavailable = (event) => {
    if (event.data.size === 0) return
    queue = queue.then(async () =>
      window.recorder.chunk(new Uint8Array(await event.data.arrayBuffer()))
    )
  }
  recorder.onstop = () =>
    void queue.then(() => {
      release()
      window.recorder.done()
    })
  recorder.onerror = () => {
    release()
    window.recorder.fail("L'encodeur vidéo s'est arrêté")
  }
  // Fenêtre filmée fermée, écran débranché : fin normale.
  video[0]?.addEventListener('ended', stop)
  recorder.start(SLICE_MS)
  window.recorder.started()
}

function stop(): void {
  if (recorder && recorder.state !== 'inactive') recorder.stop()
  else {
    release()
    window.recorder.done()
  }
}

window.recorder.onStart((options) => {
  start(options).catch((error: unknown) => {
    release()
    window.recorder.fail(error instanceof Error ? error.message : String(error))
  })
})
window.recorder.onStop(stop)
