// Zone de notification de Photon (Wallpaper Engine, Lightshot, Discord…) quand sa barre remplace
// celle de Windows : l'outil src/main/notifyArea.cs reçoit les icônes des apps (et les transmet à
// Windows), ce fichier les envoie aux îlots en images et rend les clics. Arrêté sinon : sa fenêtre
// disparaît, les apps reparlent seulement à explorer.exe.
import { ipcMain, nativeImage, type IpcMainEvent } from 'electron'
import { parseTrayList, type RawTrayIcon, type TrayIcon } from '../shared/taskbar'
import { isIslandSender, sendIslands } from './island'
import { nativeTool } from './native'
import source from './notifyArea.cs?raw'

const WAIT_MS = 25_000 // attente d'un changement par tour (l'outil répond null au bout)
const RETRY_MS = 5_000
const SIZE = 32 // px des icônes reçues

// Deux outils : « next » bloque le sien jusqu'au prochain changement, les clics passent par l'autre.
const events = nativeTool(source, 'Photon.NotifyArea')
const control = nativeTool(source, 'Photon.NotifyArea')

let wanted = false
let looping = false
let icons: TrayIcon[] | null = null
let raw: RawTrayIcon[] = []
const images = new Map<string, string>() // pixels base64 → data URL

export function startTray(): void {
  ipcMain.handle('island:tray', (event) => (isIslandSender(event.sender) ? icons : null))
  ipcMain.on('island:tray-click', (event: IpcMainEvent, id: unknown, button: unknown) => {
    if (!isIslandSender(event.sender) || typeof id !== 'string') return
    const target = raw.find((i) => i.id === id)
    if (!target) return
    const which = button === 'right' || button === 'double' ? button : 'left'
    void control.send(`click ${target.owner} ${target.uid} ${target.cb} ${target.v} ${which}`)
  })
}

// Réglages changés : zone tenue tant que Photon remplace la barre de Windows.
export function syncTray(on: boolean): void {
  wanted = on
  if (on && !looping) void loop()
  if (!on) events.stop() // « next » en attente rendu tout de suite : la boucle s'arrête
}

function image(pixels: string): string {
  let url = images.get(pixels)
  if (url === undefined) {
    const bitmap = Buffer.from(pixels, 'base64')
    url =
      bitmap.length === SIZE * SIZE * 4
        ? nativeImage.createFromBitmap(bitmap, { width: SIZE, height: SIZE }).toDataURL()
        : ''
    images.set(pixels, url)
  }
  return url
}

async function loop(): Promise<void> {
  looping = true
  let watching = false
  while (wanted) {
    if (!watching) watching = (await events.send('watch')) === 'ok'
    const reply = watching ? await events.send(`next ${WAIT_MS}`, WAIT_MS + 5_000) : null
    if (reply === null) {
      watching = false // tué ou tombé : la commande suivante le relance
      await new Promise((done) => setTimeout(done, RETRY_MS))
      continue
    }
    const list = parseTrayList(reply)
    if (!list) continue
    raw = list
    const live = new Set(list.map((i) => i.icon))
    for (const pixels of images.keys()) if (!live.has(pixels)) images.delete(pixels)
    icons = list.map(({ id, tip, icon }) => ({ id, tip, icon: icon ? image(icon) : '' }))
    sendIslands('island:tray', icons)
  }
  events.stop()
  control.stop()
  raw = []
  icons = null
  sendIslands('island:tray', null)
  looping = false
}
