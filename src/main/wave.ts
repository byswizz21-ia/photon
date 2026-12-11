// Onde musicale de l'îlot : le bord de la pilule ondule au rythme de la musique. L'outil natif
// meter.cs lit le niveau de crête de l'app qui joue (sessions audio de Spotify, ou de Photon pour
// YT Music, Deezer et SoundCloud qui jouent dans ses fenêtres cachées) ; on le relève toutes les
// 50 ms et on l'envoie à l'îlot, qui le rejoue en douceur. Actif seulement si l'îlot est affiché
// en pilule, la musique en lecture, l'option cochée et « réduire les animations » décochée ;
// sinon tout s'arrête, outil compris. Rien au démarrage tant que ce n'est pas utile.
import { app } from 'electron'
import type { MusicService } from '../shared/api'
import { WAVE_POLL_MS, fakeLevel, parseLevels, type IslandWave } from '../shared/wave'
import { data } from './data'
import source from './meter.cs?raw'
import { nativeTool } from './native'

const tool = nativeTool(source, 'Photon.Meter')
const SIMULATE_MS = 10_000
const FAKE_HZ = 60

// Fourni par l'îlot (src/main/island.ts) à chaque rendu.
export interface WaveHost {
  service: MusicService | null // service qui joue, null : rien ne joue
  send: (wave: IslandWave | null) => void // aux îlots affichés en pilule
}

let host: WaveHost | null = null
let running = false
// Menu Debug : faux signal, ou son réel de la sortie par défaut (sans musique en cours).
let debug = { until: 0, fake: true }

const enabled = (): boolean => {
  const { enabled, wave } = data.settings.island
  return enabled && wave.enabled && !data.settings.reduceMotion
}

const wanted = (): boolean =>
  host !== null && enabled() && (host.service !== null || Date.now() < debug.until)

// Sessions audio à écouter : Spotify (son app), sinon les processus de Photon (son audio passe
// par son processus « Audio Service »). Aucune (debug) : sortie par défaut.
function targets(service: MusicService | null): string {
  if (service === null) return ''
  if (service === 'spotify') return 'name:spotify'
  return app
    .getAppMetrics()
    .map((metric) => `pid:${metric.pid}`)
    .join(',')
}

const delay = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

async function loop(): Promise<void> {
  running = true
  let fakeAt = Date.now()
  while (wanted()) {
    const started = Date.now()
    let levels: number[]
    const debugging = started < debug.until
    if (debugging && debug.fake) {
      const count = Math.round(((started - fakeAt) / 1000) * FAKE_HZ)
      levels = Array.from({ length: count }, (_, i) =>
        fakeLevel((fakeAt + (i * 1000) / FAKE_HZ) / 1000)
      )
      fakeAt += (count * 1000) / FAKE_HZ
    } else {
      const service = debugging ? null : (host?.service ?? null)
      levels = parseLevels(await tool.send(`read ${targets(service)}`, 1000))
      fakeAt = Date.now()
    }
    host?.send({ levels, strength: data.settings.island.wave.strength })
    await delay(Math.max(0, WAVE_POLL_MS - (Date.now() - started)))
  }
  host?.send(null)
  tool.stop()
  running = false
}

// Appelé par l'îlot à chaque rendu (et réglages changés) : démarre ou arrête l'onde.
export function syncWave(next: WaveHost | null): void {
  host = next
  if (wanted() && !running) void loop()
}

// Menu Debug, 10 s sans musique : faux signal (~120 BPM), ou son réel du PC (fake faux).
export function simulateWave(fake = true): void {
  debug = { until: Date.now() + SIMULATE_MS, fake }
  if (!host) console.warn('[debug] îlot désactivé ou caché : pas d’onde')
  if (wanted() && !running) void loop()
}
