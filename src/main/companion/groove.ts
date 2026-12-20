// Mode concert du compagnon (V5 « Il vibe ») : dit aux calques si la musique de Photon joue
// (casque, danse) et accorde au seul calque du corps l'écoute du son du PC (loopback de Windows),
// analysée sur place : rien n'est enregistré ni envoyé. Mode écoute : le micro en permanence,
// pour la musique autour de toi, accordé au même calque et à lui seul.
import { app, session, type DesktopCapturerSource, type WebContents } from 'electron'
import type { CompanionMusic } from '../../shared/api'
import type { Settings } from '../../shared/model'
import { data } from '../data'
import { musicAvailable, onMusicAudio, webMusicAudible } from '../music'
import { spotifyState } from '../spotify'
import { isBodyContents, onBodyLayer, setCompanionMusic } from './window'

export const SPOTIFY_POLL_MS = 5_000 // Spotify n'a pas d'évènement : relu toutes les 5 s
export const STOP_DELAY_MS = 4_000 // blanc entre deux morceaux, pub : le casque reste

let state: CompanionMusic = { playing: false, mic: false } // dernier état envoyé aux calques
let spotifyPlaying = false
let stopTimer: ReturnType<typeof setTimeout> | undefined
let poll: ReturnType<typeof setInterval> | undefined

// --- Logique pure (testée) ---

export const grooveWanted = (settings: Settings): boolean =>
  settings.companion.enabled && settings.companion.groove

export const musicPlaying = (wanted: boolean, web: boolean, spotify: boolean): boolean =>
  wanted && (web || spotify)

// Mode écoute : seulement avec la danse (le micro ne sert qu'à elle).
export const micWanted = (settings: Settings): boolean =>
  grooveWanted(settings) && settings.companion.mic

// Micro accordé au seul calque du corps, mode écoute actif, son seul (jamais la caméra).
export const micAllowed = (page: WebContents | null, mediaTypes: readonly string[]): boolean =>
  page !== null &&
  micWanted(data.settings) &&
  isBodyContents(page) &&
  mediaTypes.length > 0 &&
  mediaTypes.every((type) => type === 'audio')

// --- État ---

function send(playing: boolean): void {
  const next = { playing, mic: micWanted(data.settings) }
  if (next.playing === state.playing && next.mic === state.mic) return
  state = next
  setCompanionMusic(next)
}

// Musique qui démarre : tout de suite. Qui s'arrête : 4 s plus tard, si rien n'a repris.
// Réglage coupé : tout de suite.
function update(): void {
  const wanted = grooveWanted(data.settings)
  if (musicPlaying(wanted, webMusicAudible(), spotifyPlaying)) {
    clearTimeout(stopTimer)
    stopTimer = undefined
    send(true)
  } else if (!wanted) {
    clearTimeout(stopTimer)
    stopTimer = undefined
    send(false)
  } else if (state.playing && stopTimer === undefined) {
    stopTimer = setTimeout(() => {
      stopTimer = undefined
      if (!musicPlaying(grooveWanted(data.settings), webMusicAudible(), spotifyPlaying)) send(false)
    }, STOP_DELAY_MS)
  }
  send(state.playing) // mode écoute changé
}

// Spotify relu seulement si un widget Spotify existe (sinon l'outil natif n'est jamais lancé).
async function readSpotify(): Promise<void> {
  const was = spotifyPlaying
  spotifyPlaying = musicAvailable('spotify')
    ? (await spotifyState().catch(() => null))?.track?.playing === true
    : false
  if (spotifyPlaying !== was) update()
}

// Relecture de Spotify seulement compagnon et danse actifs.
function syncPoll(): void {
  const wanted = grooveWanted(data.settings)
  if (wanted && poll === undefined) {
    poll = setInterval(() => void readSpotify(), SPOTIFY_POLL_MS)
    void readSpotify()
  } else if (!wanted && poll !== undefined) {
    clearInterval(poll)
    poll = undefined
    spotifyPlaying = false
  }
}

// update : sauvegarde des réglages (index.ts), pour « Mode écoute » du menu du clic droit.
export function startGroove(save?: (patch: Partial<Settings>) => void): void {
  onMusicAudio(update)
  guardMedia()
  onBodyLayer('companion:menu', (action) => {
    if (action !== 'mic' || !save) return
    const companion = data.settings.companion
    const mic = !companion.mic
    save({ companion: { ...companion, mic, groove: mic || companion.groove } })
  })
  syncPoll()
  update()
}

// Session par défaut : sans gestionnaire, Electron accorde tout ; on garde ça pour le reste et
// on réserve le micro au mode écoute (refusé partout ailleurs, caméra comprise).
function guardMedia(): void {
  const s = session.defaultSession
  s.setPermissionRequestHandler((page, permission, allow, details) =>
    allow(
      permission !== 'media' ||
        micAllowed(page, 'mediaTypes' in details ? (details.mediaTypes ?? []) : [])
    )
  )
  s.setPermissionCheckHandler(
    (page, permission, _origin, details) =>
      permission !== 'media' || micAllowed(page, details.mediaType ? [details.mediaType] : [])
  )
}

// Réglages du compagnon changés (Activé, Danser sur la musique).
export function applyGroove(): void {
  syncPoll()
  update()
}

// --- Écoute ---

// Demande de capture d'écran (getDisplayMedia, backdrop.ts) : le calque du corps, musique en
// cours et animations permises, reçoit l'écran de son calque (vidéo exigée, jamais lue) et le
// son du PC. null : demande qui ne le concerne pas, backdrop.ts garde sa logique.
export async function captureFor(
  page: WebContents,
  screenOf: (page: WebContents) => Promise<DesktopCapturerSource | undefined>
): Promise<Electron.Streams | null> {
  if (!state.playing || data.settings.reduceMotion || !isBodyContents(page)) return null
  const source = await screenOf(page)
  if (!source) return {}
  if (!app.isPackaged) console.log('[photon] compagnon : écoute de la musique')
  return { video: source, audio: 'loopback' }
}
