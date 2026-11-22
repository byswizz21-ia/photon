// Tiroir web (widget Sites épinglés) : un site ouvert dans un tiroir de la fenêtre de Photon
// (WebContentsView posée sur l'interface, rien n'est rechargé). Isolé : session à part, aucun
// préchargement, donc ni window.photon ni accès à Windows ; permissions refusées ; nouvelles
// fenêtres et téléchargements partent dans le navigateur. Fermé et détruit quand Photon se
// cache : rien ne tourne en fond, rien ne se charge à la prochaine ouverture.
import { session, shell, WebContentsView, type Session } from 'electron'
import type { DrawerBounds, DrawerCommand, DrawerState } from '../shared/api'
import { siteUrl } from '../shared/sites'
import { USER_AGENT } from './web'
import { hideWindow, isVisible, mainWindow, send } from './window'

const PARTITION = 'persist:webdrawer' // connexions aux sites gardées d'une fois sur l'autre
const COMMANDS: readonly DrawerCommand[] = ['back', 'reload', 'external', 'close']

let view: WebContentsView | null = null
let drawerSession: Session | null = null
let hooked = false

const isWeb = (url: string): boolean => /^https?:\/\//i.test(url)

// Lien quitté vers le navigateur : http(s) seulement, jamais file:, ms-settings:…
function external(url: string): void {
  if (isWeb(url)) void shell.openExternal(url)
}

// Version mobile : même Chromium, annoncé comme un téléphone Android.
const mobileAgent = (): string =>
  `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${
    process.versions.chrome.split('.')[0]
  }.0.0.0 Mobile Safari/537.36`

function own(): Session {
  if (drawerSession) return drawerSession
  const s = session.fromPartition(PARTITION)
  s.setUserAgent(USER_AGENT) // sans « Electron » : certains sites refusent sinon
  s.setPermissionRequestHandler((_wc, _permission, allow) => allow(false))
  s.setPermissionCheckHandler(() => false)
  s.setDisplayMediaRequestHandler((_request, callback) => callback({}))
  s.on('will-download', (event, item) => {
    event.preventDefault()
    external(item.getURL())
  })
  drawerSession = s
  return s
}

export function parseBounds(raw: unknown): DrawerBounds | null {
  if (typeof raw !== 'object' || raw === null) return null
  const v = raw as Record<string, unknown>
  const keys = ['x', 'y', 'width', 'height', 'radius'] as const
  const ok = keys.every((k) => {
    const n = v[k]
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 20_000
  })
  if (!ok) return null
  const [x, y, width, height, radius] = keys.map((k) => Math.round(v[k] as number))
  return width! >= 40 && height! >= 40
    ? { x: x!, y: y!, width: width!, height: height!, radius: Math.min(radius!, 48) }
    : null
}

function state(): DrawerState {
  const wc = view?.webContents
  if (!wc || wc.isDestroyed())
    return { open: false, url: '', title: '', back: false, loading: false }
  return {
    open: true,
    url: wc.getURL(),
    title: wc.getTitle(),
    back: wc.navigationHistory.canGoBack(),
    loading: wc.isLoading()
  }
}

const push = (): void => send('photon:drawer', state())

function place(bounds: DrawerBounds): void {
  if (!view) return
  // L'interface mesure en px CSS ; la vue se place en px de la fenêtre (zoom de la page).
  const zoom = mainWindow().webContents.getZoomFactor()
  view.setBounds({
    x: Math.round(bounds.x * zoom),
    y: Math.round(bounds.y * zoom),
    width: Math.round(bounds.width * zoom),
    height: Math.round(bounds.height * zoom)
  })
  view.setBorderRadius(Math.round(bounds.radius * zoom))
}

export function drawerOpen(rawUrl: unknown, mobile: unknown, rawBounds: unknown): void {
  const url = siteUrl(rawUrl)
  const bounds = parseBounds(rawBounds)
  if (!url || !bounds || !isVisible()) return
  closeView() // un seul tiroir à la fois
  const win = mainWindow()
  if (!hooked) {
    hooked = true
    win.on('hide', drawerClose) // Photon caché : page fermée, plus rien ne tourne
  }
  const next = new WebContentsView({
    webPreferences: {
      session: own(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      safeDialogs: true,
      navigateOnDragDrop: false,
      spellcheck: false
    }
  })
  view = next
  const wc = next.webContents
  if (mobile === true) wc.setUserAgent(mobileAgent())
  wc.setWindowOpenHandler(({ url: target }) => {
    external(target)
    return { action: 'deny' }
  })
  // Le tiroir ne quitte jamais le web (file:, schémas d'apps…).
  const guard = (event: Electron.Event<{ url: string }>): void => {
    if (!isWeb(event.url)) event.preventDefault()
  }
  wc.on('will-navigate', guard)
  wc.on('will-redirect', guard)
  wc.on('will-frame-navigate', guard)
  wc.on('will-attach-webview', (event) => event.preventDefault())
  for (const event of [
    'did-start-loading',
    'did-stop-loading',
    'did-navigate',
    'did-navigate-in-page',
    'page-title-updated',
    'render-process-gone'
  ] as const)
    wc.on(event as 'did-start-loading', push)
  win.contentView.addChildView(next)
  place(bounds)
  void wc.loadURL(url).catch(() => {}) // page injoignable : Chromium affiche son erreur
  push()
}

export function drawerBounds(raw: unknown): void {
  const bounds = parseBounds(raw)
  if (bounds) place(bounds)
}

function closeView(): boolean {
  const old = view
  if (!old) return false
  view = null
  const win = mainWindow()
  if (!win.isDestroyed()) win.contentView.removeChildView(old)
  if (!old.webContents.isDestroyed()) old.webContents.close()
  return true
}

export function drawerClose(): void {
  if (closeView()) push()
}

export function drawerCommand(raw: unknown): void {
  const command = COMMANDS.find((c) => c === raw)
  const wc = view?.webContents
  if (!command || !wc || wc.isDestroyed()) return
  if (command === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
  else if (command === 'reload') wc.reload()
  else if (command === 'external') {
    external(wc.getURL())
    hideWindow('site ouvert dans le navigateur') // ferme aussi le tiroir
  } else if (command === 'close') drawerClose()
}
