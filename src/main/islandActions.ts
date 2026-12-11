// Îlot interactif (src/main/island.ts) : ce que l'on fait AVEC la pilule, pas ce qu'elle montre.
// Molette : volume du lecteur affiché s'il joue, sinon volume de Windows. Les crans arrivent un
// par un et sont regroupés : un seul aller-retour natif à la fois, puis une courte pause.
// Fichiers déposés sur l'îlot : ajoutés à l'Étagère (chemins validés par shelfAdd).
// Lecteur détaché : son widget épinglé sur le bureau (src/main/desk.ts).
import { ipcMain, type IpcMainEvent } from 'electron'
import { MUSIC_SERVICES, type MusicService } from '../shared/api'
import {
  detachActivity,
  detachPlan,
  dropActivity,
  nextVolume,
  volumeActivity,
  WHEEL
} from '../shared/islandActions'
import { MAX_DESK } from '../shared/model'
import { audio, audioVolume } from './audio'
import { data } from './data'
import { deskAdd, deskPin } from './desk'
import { isIslandSender, islandPlayer, showIslandActivity } from './island'
import { musicState, musicVolume } from './music'
import { shelfAdd } from './shelf'

const GROUP_MS = 80 // crans arrivés pendant ce temps : envoyés ensemble
const PLAYER_SIZE = { width: 360, height: 200 } // px du lecteur posé sur le bureau
const KNOWN_MS = 2000 // volume gardé en mémoire d'un envoi à l'autre (pas relu à chaque cran)

let pending = 0
let flushing = false
let known: { key: string; level: number; at: number } | null = null

const delay = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

// Volume actuel ; null : illisible (Spotify ne joue sur aucune sortie : -1).
async function readLevel(service: MusicService | null): Promise<number | null> {
  const level = service ? (await musicState(service)).track?.volume : (await audio())?.volume
  return typeof level === 'number' && level >= 0 ? level : null
}

async function apply(steps: number): Promise<void> {
  const music = islandPlayer()
  let service = music?.playing ? music.service : null
  let level =
    known && known.key === (service ?? '') && Date.now() - known.at < KNOWN_MS
      ? known.level
      : await readLevel(service)
  if (level === null && service) {
    service = null
    level = await readLevel(null)
  }
  if (level === null) return
  const next = nextVolume(level, steps)
  known = { key: service ?? '', level: next, at: Date.now() }
  showIslandActivity(volumeActivity(service ? MUSIC_SERVICES[service] : 'Volume', next))
  if (next === level) return
  if (service) await musicVolume(service, next)
  else await audioVolume(next)
}

async function flush(): Promise<void> {
  flushing = true
  try {
    while (pending !== 0) {
      const steps = pending
      pending = 0
      await apply(steps).catch((error: unknown) => console.warn('[photon] molette :', error))
      await delay(GROUP_MS)
    }
  } finally {
    flushing = false
  }
}

function wheel(event: IpcMainEvent, steps: unknown): void {
  if (!isIslandSender(event.sender) || typeof steps !== 'number' || !Number.isInteger(steps)) return
  pending = Math.max(-WHEEL.maxSteps, Math.min(WHEEL.maxSteps, pending + steps))
  if (!flushing) void flush()
}

// Fichiers seulement, disques locaux, 50 au plus : contrôlés par shelfAdd.
async function drop(event: IpcMainEvent, paths: unknown): Promise<void> {
  if (!isIslandSender(event.sender) || !Array.isArray(paths)) return
  const added = await shelfAdd(paths).catch(() => 0)
  showIslandActivity(dropActivity(added, paths.length))
}

// Lecteur affiché par l'îlot (même en pause) : son widget sur le bureau, sans doublon.
function detach(event: IpcMainEvent): void {
  const music = islandPlayer()
  if (isIslandSender(event.sender) && music) detachPlayer(music.service)
}

// Aussi appelé par le menu Debug (src/main/debug.ts).
export function detachPlayer(service: MusicService): void {
  const grid = data.profile.widgets.filter((w) => !w.bar) // --- bar --- celui de la barre y reste
  const plan = detachPlan(grid, service, MAX_DESK)
  const { width, height } = PLAYER_SIZE
  if (plan.do === 'pin') deskPin(plan.id, width, height)
  else if (plan.do === 'add') deskAdd(service, width, height)
  showIslandActivity(detachActivity(plan, MUSIC_SERVICES[service]))
}

export function startIslandActions(): void {
  ipcMain.on('island:wheel', wheel)
  ipcMain.on('island:drop', (event, paths) => void drop(event, paths))
  ipcMain.on('island:detach', detach)
}
