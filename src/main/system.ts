// Accès au système pour les widgets : CPU, RAM, disques, icônes et lancement d'apps.
// Node pur (os, fs.statfs) : quelques ms par lecture, contre 0,4 à 1 s pour systeminformation
// qui lance PowerShell à chaque appel (mesuré sur la machine cible).
import { app, dialog, shell } from 'electron'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { cpus, freemem, totalmem } from 'node:os'
import { extname, isAbsolute, join } from 'node:path'
import type { CpuRam, Disk, NetworkRate } from '../shared/api'
import { nativeTool } from './native'
import { withModal } from './window'

const DRIVE_LETTERS = [...'CDEFGHIJKLMNOPQRSTUVWXYZ']

const STALE_MS = 3000 // au-delà, l'ancienne mesure date d'avant la fermeture de Photon
const FRESH_WINDOW_MS = 250

let lastCpu = cpuTimes()
let lastCpuAt = Date.now()

function cpuTimes(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += times.user + times.nice + times.sys + times.idle + times.irq
  }
  return { idle, total }
}

// Plusieurs widgets Système : les appels rapprochés partagent la même mesure, sinon le 2e
// mesurerait une fenêtre de quelques ms (0 % ou pics).
const SHARE_MS = 1000
let lastMeasure: { at: number; value: Promise<CpuRam> } | null = null

export function cpuRam(): Promise<CpuRam> {
  if (!lastMeasure || Date.now() - lastMeasure.at > SHARE_MS) {
    lastMeasure = { at: Date.now(), value: measureCpuRam() }
  }
  return lastMeasure.value
}

// CPU : part du temps actif depuis la lecture précédente. RAM : mémoire physique utilisée.
// Mesure précédente périmée (Photon était caché) : on mesure sur une fenêtre courte et fraîche,
// sinon la première valeur serait la moyenne de toute la période cachée.
async function measureCpuRam(): Promise<CpuRam> {
  if (Date.now() - lastCpuAt > STALE_MS) {
    lastCpu = cpuTimes()
    await new Promise((resolve) => setTimeout(resolve, FRESH_WINDOW_MS))
  }
  lastCpuAt = Date.now()
  const now = cpuTimes()
  const total = now.total - lastCpu.total
  const idle = now.idle - lastCpu.idle
  lastCpu = now
  const ramTotal = totalmem()
  return {
    cpu: total > 0 ? 100 * (1 - idle / total) : 0,
    ramUsed: ramTotal - freemem(),
    ramTotal
  }
}

// Un lecteur réseau déconnecté peut bloquer statfs longtemps : au-delà de DRIVE_TIMEOUT_MS il est
// ignoré pour ce tour, et on ne relance pas une lettre dont la lecture précédente n'a pas fini
// (sinon les lectures bloquées s'empileraient et occuperaient les threads de Node).
const DRIVE_TIMEOUT_MS = 1500
const pending = new Map<string, Promise<Disk | null>>()

async function readDrive(letter: string): Promise<Disk | null> {
  try {
    const stats = await fs.statfs(`${letter}:\\`)
    if (stats.blocks <= 0) return null
    return {
      mount: `${letter}:`,
      total: stats.blocks * stats.bsize,
      free: stats.bavail * stats.bsize
    }
  } catch {
    return null // lettre absente ou lecteur sans support
  } finally {
    pending.delete(letter)
  }
}

// Lecteurs C: à Z: présents, lus en parallèle.
export async function disks(): Promise<Disk[]> {
  const found = await Promise.all(
    DRIVE_LETTERS.map((letter) => {
      let read = pending.get(letter)
      if (!read) {
        read = readDrive(letter)
        pending.set(letter, read)
      }
      const timeout = new Promise<null>((resolve) => setTimeout(resolve, DRIVE_TIMEOUT_MS, null))
      return Promise.race([read, timeout])
    })
  )
  return found.filter((disk) => disk !== null)
}

// Icône d'une app (data URL PNG, 32 px). Pour un raccourci .lnk, Electron rendrait une icône
// générique : on lit l'icône déclarée par le raccourci, sinon celle de sa cible.
// Chemins réseau (\\serveur\…) ignorés : aucun appel réseau pour une icône.
const isLocal = (path: string): boolean => isAbsolute(path) && !path.startsWith('\\\\')

export async function fileIcon(path: string): Promise<string | null> {
  if (!isLocal(path)) return null
  const candidates = [path]
  if (extname(path).toLowerCase() === '.lnk') {
    try {
      const { icon, target } = shell.readShortcutLink(path)
      candidates.unshift(...[icon, target].filter((p): p is string => Boolean(p)))
    } catch {
      // raccourci illisible : icône du fichier lui-même
    }
  }
  for (const candidate of candidates.filter(isLocal)) {
    try {
      const icon = await app.getFileIcon(candidate, { size: 'large' })
      if (!icon.isEmpty()) return icon.toDataURL()
    } catch {
      // fichier introuvable : candidat suivant
    }
  }
  return null
}

const launcher = nativeTool('Launch', { rest: true })

// Ouvre une app, un raccourci ou un dossier. Renvoie false si Windows n'a rien pu ouvrir.
// Par l'Explorateur (launch.cs) : lancée par Photon, l'app serait son enfant et compterait dans sa
// mémoire. Explorateur indisponible ou fichier absent : Electron ouvre, ou donne l'erreur.
export async function launch(path: string): Promise<boolean> {
  if (!isAbsolute(path)) return false
  const exists = await fs.access(path).then(
    () => true,
    () => false
  )
  if (exists && (await launcher.send(`open ${path}`)) === 'ok') return true
  const error = await shell.openPath(path)
  if (error) console.warn(`[photon] lancement impossible : ${path} (${error})`)
  return error === ''
}

// Boîte « ajouter des apps », ouverte sur les raccourcis du menu Démarrer.
export async function pickApps(): Promise<string[]> {
  const result = await withModal((parent) =>
    dialog.showOpenDialog(parent, {
      title: 'Ajouter des apps',
      defaultPath: join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Apps et raccourcis', extensions: ['lnk', 'exe', 'url'] }]
    })
  )
  return result.canceled ? [] : result.filePaths
}

// Boîte « ajouter des dossiers » (widget Dossiers).
export async function pickFolders(): Promise<string[]> {
  const result = await withModal((parent) =>
    dialog.showOpenDialog(parent, {
      title: 'Ajouter des dossiers',
      properties: ['openDirectory', 'multiSelections']
    })
  )
  return result.canceled ? [] : result.filePaths
}

// Débit réseau : octets reçus / envoyés de toutes les interfaces, via `netstat -e` (≈ 40 ms,
// Node n'a pas ces compteurs). Ligne « Octets » / « Bytes » : 1re ligne libellé + 2 nombres.
const COUNTER = 2 ** 32 // compteurs 32 bits : ils repartent de zéro après 4 Go
let lastNet: { at: number; received: number; sent: number } | null = null

function netstat(): Promise<{ received: number; sent: number } | null> {
  return new Promise((resolve) => {
    execFile('netstat.exe', ['-e'], { windowsHide: true, timeout: 3000 }, (error, stdout) => {
      const match = error ? null : /^\S+\s+(\d+)\s+(\d+)\s*$/m.exec(stdout)
      resolve(match ? { received: Number(match[1]), sent: Number(match[2]) } : null)
    })
  })
}

// Octets par seconde depuis la lecture précédente ; null à la 1re lecture ou après une pause.
// Plusieurs widgets Réseau : les appels rapprochés partagent la même mesure, même en cours
// (sinon le 2e diviserait quelques octets par quelques ms : pics faux).
let lastRate: { at: number; value: Promise<NetworkRate | null> } | null = null

export function network(): Promise<NetworkRate | null> {
  if (!lastRate || Date.now() - lastRate.at > SHARE_MS * 0.8) {
    lastRate = { at: Date.now(), value: measureNetwork() }
  }
  return lastRate.value
}

async function measureNetwork(): Promise<NetworkRate | null> {
  const now = await netstat()
  if (!now) return null
  const previous = lastNet
  lastNet = { at: Date.now(), ...now }
  if (!previous || lastNet.at - previous.at > STALE_MS) return null
  const seconds = (lastNet.at - previous.at) / 1000
  const rate = (a: number, b: number): number => ((a - b + COUNTER) % COUNTER) / seconds
  return { down: rate(now.received, previous.received), up: rate(now.sent, previous.sent) }
}
