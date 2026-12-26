// Démarrage de Photon : instance unique, données, fenêtre cachée, zone de notification, raccourci.
import { app, globalShortcut } from 'electron'
import { BAR_SHORTCUTS, SHORTCUTS, type Settings } from '../shared/model'
import { registerBackgroundScheme, serveBackgrounds } from './background'
import { startCalendars } from './calendar'
import { companionCanUse, leaveBypass, loadClaude, requestApproval } from './claude'
import { data, loadAll, saveSettings } from './data'
import { sharedLoad } from './shared'
import { allWrites } from './store'
import { registerIpc } from './ipc'
import { loadSearch } from './search/search'
import { loadMusic } from './music'
import { startWeather } from './weather'
import { startMarkets } from './markets'
import { startNews } from './news'
import { startChess } from './chess'
import { syncClipboard } from './clipboard'
import { registerShortcut } from './shortcut'
import { createTray, refreshTray } from './tray'
import {
  allowQuit,
  applyMode,
  createWindow,
  hideWindow,
  isVisible,
  pinnedWindow,
  send,
  showWindow,
  toggleBar,
  toggleWindow
} from './window'
import { startScreens } from './screens'
import { startBackdrop } from './backdrop'
import { leaveFocus } from './focus'
import { startAuto } from './auto'
import { startReminders } from './reminders'
import { MEMORY_KEY } from './companion/memory'
import { startMemos } from './companion/memos'
import { startFeeds } from './feeds'
import { loadJournee } from './journee'
import { stopScripts } from './scripts'
import { createToasts } from './toast'
// --- Îlot ---
import { refreshBar, startIsland, syncIsland } from './island'
import { syncHud } from './hud'
import { startIslandActions } from './islandActions'
import { syncBridge } from './bridge'
import { loadTiles } from './tiles'
import { registerMicShortcut } from './mic'
import { syncWinNotify } from './winnotify'
import { applyGameBar } from './gamebar'
import { stopRecording, syncRecorder } from './recorder'
import { refreshDesks, startDesks } from './desk'
import { servePlugins } from './plugins'
import { startTaskbar, syncTaskbar } from './taskbar' // --- taskbar ---
import { applyCompanion, startCompanion } from './companion/window'
import { applyBrain, startBrain } from './companion/brain'
import { startBrief } from './companion/brief'
import { startLife } from './companion/life'
import { startReactions } from './companion/reactions'
import { applyGroove, startGroove } from './companion/groove'
import { COMPANION_TOOLS } from './companion/tools'
import { startMcp, stopMcp } from './mcp'

// Argument passé par le lancement au démarrage de Windows : rester caché dans la zone de notif.
const HIDDEN_ARG = '--hidden'
const startHidden = process.argv.includes(HIDDEN_ARG)

let activeShortcut: string | null = null
let booted = false
let leaving = false

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// Quitter (zone de notif, arrêt de Windows) : Photon ouvert se cache d'abord, ce qui fait partir
// les sauvegardes en attente de l'interface ; on attend leur écriture et le retour du « Ne pas
// déranger » d'avant le Focus, 3 s au plus, puis on quitte pour de bon.
function beforeQuit(event: Electron.Event): void {
  allowQuit()
  if (leaving) return
  leaving = true
  event.preventDefault()
  const visible = booted && isVisible()
  if (visible) hideWindow('Photon quitte')
  const settled = (visible ? delay(300) : Promise.resolve()).then(() =>
    Promise.all([allWrites(), leaveFocus(), stopScripts(), stopRecording()])
  )
  void Promise.race([settled, delay(3000)]).finally(() => app.quit())
}

function enableLaunchAtLogin(): void {
  if (!app.isPackaged) return // en dev, on n'inscrit pas electron.exe au démarrage
  const options = { args: [HIDDEN_ARG] }
  // Vérifier d'abord : si l'utilisateur l'a désactivé dans Windows, on ne le réactive pas.
  if (!app.getLoginItemSettings(options).openAtLogin) {
    app.setLoginItemSettings({ ...options, openAtLogin: true })
  }
}

// Réglages qui changent la fenêtre elle-même.
const WINDOW_KEYS: readonly (keyof Settings)[] = ['mode', 'alwaysOnTop', 'liveBlur', 'screen']

// Réglages modifiés (zone de notif ou interface) : sauvegarde puis application partout.
async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const previousShortcut = data.settings.shortcut
  const previousBar = data.settings.barShortcut
  const previousMic = data.settings.micShortcut
  const settings = await saveSettings(patch)
  if (settings.shortcut !== previousShortcut) {
    activeShortcut = registerShortcut('photon', settings.shortcut, SHORTCUTS, toggleWindow)
  }
  if (settings.barShortcut !== previousBar) {
    registerShortcut('bar', settings.barShortcut, BAR_SHORTCUTS, toggleBar)
  }
  // --- Point d'entrée local et micro ---
  if (settings.micShortcut !== previousMic) registerMicShortcut(settings.micShortcut)
  if ('bridge' in patch) await syncBridge()
  // Favoris, sons, notifications… : la fenêtre ne bouge pas (applyMode la replacerait).
  if (WINDOW_KEYS.some((key) => key in patch)) applyMode()
  if ('island' in patch || 'reduceMotion' in patch) syncIsland() // Îlot
  if ('island' in patch) syncHud() // pop-ups système dans l'îlot
  if ('island' in patch) syncTaskbar() // --- taskbar --- barre de Windows cachée ou rétablie
  if ('windowsNotifications' in patch) syncWinNotify()
  if ('gameBar' in patch) applyGameBar() // --- Barre de jeu ---
  if ('companion' in patch || 'reduceMotion' in patch) applyCompanion(settings)
  if ('companion' in patch) applyBrain(settings) // mode, raccourci pour lui parler
  if ('companion' in patch) applyGroove() // danse sur la musique
  refreshTray(activeShortcut)
  send('photon:settings', settings)
  refreshDesks() // widgets sur le bureau : réglages et widgets externes à jour
  refreshBar() // --- bar ---
  return settings
}

// Interface prête : on affiche au lancement manuel (ou fenêtre épinglée, même au démarrage de
// Windows), ou on renvoie l'état si déjà visible.
function onRendererReady(): void {
  if (isVisible() || (!booted && (!startHidden || pinnedWindow()))) void showWindow()
  booted = true
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('before-quit', beforeQuit)
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    void stopMcp()
  })
  registerBackgroundScheme() // doit précéder app.whenReady()

  void app.whenReady().then(async () => {
    await Promise.all([
      loadAll(),
      loadClaude(),
      loadSearch(),
      loadJournee(),
      sharedLoad(MEMORY_KEY)
    ])
    serveBackgrounds()
    servePlugins()
    registerIpc({ ready: onRendererReady, updateSettings })
    const win = createWindow().on('hide', leaveBypass) // Bypass ne survit pas à la fermeture
    startBackdrop(win)
    createToasts() // cachée, prête pour la première notification
    // Branché après la fenêtre : un 2e lancement pendant le démarrage ne trouve pas de fenêtre vide.
    app.on('second-instance', showWindow)
    activeShortcut = registerShortcut('photon', data.settings.shortcut, SHORTCUTS, toggleWindow)
    const barShortcut = registerShortcut('bar', data.settings.barShortcut, BAR_SHORTCUTS, toggleBar)
    console.log(
      `[photon] raccourcis : ${activeShortcut ?? 'aucun'}, barre ${barShortcut ?? 'aucun'}`
    )
    const update = (patch: Partial<Settings>): void => void updateSettings(patch)
    createTray({ toggle: toggleWindow, update, quit: () => app.quit() }, activeShortcut)
    enableLaunchAtLogin()
    startCalendars()
    startWeather()
    startMarkets()
    startNews()
    startChess()
    syncClipboard()
    loadMusic()
    startScreens()
    startAuto()
    startReminders()
    startMemos() // rappels demandés au compagnon (en retard : envoyés au démarrage)
    startFeeds()
    startIsland(win) // Îlot : rien si désactivé
    syncHud()
    startIslandActions() // molette, dépôt, lecteur détaché
    // --- taskbar --- : barre de Windows rétablie au démarrage si l'option est coupée
    startTaskbar(win, {
      update,
      open: (settings) => void showWindow().then(() => settings && send('photon:openSettings'))
    })
    // --- Point d'entrée local et micro ---
    await loadTiles()
    await syncBridge()
    registerMicShortcut(data.settings.micShortcut)
    syncWinNotify()
    applyGameBar() // --- Barre de jeu --- : rien si désactivée
    syncRecorder() // raccourci du widget Enregistrer
    startDesks() // widgets épinglés sur le bureau : fenêtres créées maintenant, puis gardées
    startCompanion() // calques 5 s après le lancement
    startBrain() // bulle, conversation et raccourci du compagnon
    startBrief() // brief du matin : réveil, déverrouillage, 2 min après le lancement
    startLife() // il parle de lui-même et réagit aux apps
    startReactions()
    startGroove(update) // casque et danse sur la musique ; mode écoute (micro)
    // Outils de Photon pour Claude Code quand le compagnon répond (127.0.0.1, jeton par lancement).
    void startMcp({
      tools: COMPANION_TOOLS,
      canCall: companionCanUse,
      approve: requestApproval,
      version: app.getVersion()
    })
  })
}
