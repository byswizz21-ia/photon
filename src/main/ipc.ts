// Côté Windows du pont : un canal par fonction de window.photon, entrées validées ici.
import {
  clipboard,
  ipcMain,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type WebContents
} from 'electron'
import type { AppState } from '../shared/api'
import type { Settings } from '../shared/model'
import {
  audio,
  audioAppIcon,
  audioApps,
  audioAppVolume,
  audioDevice,
  audioMute,
  audioVolume
} from './audio'
import { awake, awakeStart, awakeStop, syncAwake } from './awake'
import { eyes, eyesSet, syncEyes } from './eyes'
import { notifyTest } from './notify'
import { setToastLook, toastLook } from './toast'
import { checkFps } from './gamebar'
import { reactChecked, reactSaved } from './companion/reactions'
import { setCompanionLook } from './companion/window'
import { pickColor } from './colorpicker'
import { portClose, ports } from './ports'
import { shutdownCancel, shutdownStart, shutdownState, syncShutdown } from './shutdown'
import { importFile, pickFile } from './background'
import { importUrl } from './download'
import { batteries } from './batteries'
import { brainAsk } from './brain'
import { calendar, onProfileSaved } from './calendar'
import {
  answerApproval,
  ask,
  claudeState,
  newConversation,
  openConversation,
  saveImage,
  setMode,
  stopAnswer,
  validFiles
} from './claude'
import {
  clipboardClear,
  clipboardCopy,
  clipboardDrag,
  clipboardHistory,
  clipboardOpen,
  clipboardPin,
  syncClipboard
} from './clipboard'
import { gitOpen, gitStatus } from './git'
import {
  createProfile,
  data,
  deleteProfile,
  exportConfig,
  importConfig,
  importProfile,
  loadAll,
  saveProfile,
  saveTheme,
  switchProfile
} from './data'
import { openFile, saveToFile } from './backup'
import { markets, onMarketsProfile } from './markets'
import { news, onNewsProfile, openNews } from './news'
import { chessPuzzle, onChessProfile } from './chess'
import {
  musicControl,
  musicPlay,
  musicQueue,
  musicSeek,
  musicState,
  musicVolume,
  openMusic,
  syncMusic
} from './music'
import { lyrics } from './lyrics'
import { pomodoro, pomodoroControl } from './pomodoro'
import { processClose, processes, processIcon } from './processes'
import { recentFiles } from './search/files'
import { openResult, resultIcon, search } from './search/search'
import { sharedLoad, sharedSave } from './shared'
import { windowsPinned } from './taskbar' // --- taskbar ---
import { cpuRam, disks, fileIcon, launch, network, pickApps, pickFolders } from './system'
import { temperatures } from './temperatures'
import { displayList } from './screens'
import { syncFocus } from './focus'
import { pickAutoApps } from './auto'
import { claudeUsage } from './usage'
import { onWeatherProfile, weather } from './weather'
import {
  hideWindow,
  isMirror,
  logShown,
  ownsSender,
  resizeBar,
  sendOthers,
  setIntro
} from './window'
import { syncFeeds } from './feeds'
import { freeGames } from './freegames'
import { twitch, twitchLogin, twitchLogout } from './twitch'
import { twitchChat, twitchChatClose, twitchChatOpen } from './twitchChat'
import { footTeams, matches } from './matches'
import { journee, journeeCheck, journeeLogin, journeeLogout, journeeRefresh } from './journee'
import { releases } from './releases'
import { screenshotCopy, screenshotDelete, screenshotDrag, screenshots } from './screenshots'
import { scriptStart, scripts, scriptStop } from './scripts'
import { transit, transitLines, transitStops } from './transit'
import { translate } from './translate'
import { trash, trashEmpty, trashOpen } from './trash'
import { httpsHref } from './web'
import { bridgeStatus, newToken } from './bridge'
import { removeTile, tiles } from './tiles'
import { agents, forgetAgent } from './agents'
import { call, setMic } from './mic'
import { shelf, shelfAdd, shelfDrag, shelfOpen, shelfRemove, shelfShow } from './shelf'
import {
  phoneClose,
  phonePair,
  phoneRemote,
  phoneStart,
  phoneState,
  phoneStop
} from './phone/server'
import { quickOpen, quickPower, quickRadio, quickState } from './quick'
// --- Widgets du lot 6 ---
import { airQuality } from './airquality'
import { currencies } from './currency'
import { place } from './places'
import { sites } from './uptime'
import { syncWinNotify, winNotifications, winNotifyDismiss, winNotifyOpen } from './winnotify'
import {
  recordOpen,
  recordSources,
  recordStart,
  recordState,
  recordStop,
  syncRecorder
} from './recorder'
import { drawerBounds, drawerCommand, drawerOpen } from './webdrawer'
import { deskPin, deskResize, deskSave, deskUnpin, deskWidget, refreshDesks } from './desk'
import { refreshBar } from './island' // --- bar ---
import { openPluginsDir, plugins } from './plugins'

interface IpcActions {
  ready: () => void
  updateSettings: (patch: Partial<Settings>) => Promise<Settings>
}

const MAX_TEXT = 100_000 // caractères : question, presse-papier

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

// Réglages modifiables depuis l'interface. Profil actif : seulement par switchProfile (il
// recharge profil et thème), sinon l'interface écraserait le nouveau profil avec l'ancien.
const EDITABLE: readonly string[] = [
  'shortcut',
  'barShortcut',
  'mode',
  'alwaysOnTop',
  'pinned',
  'screen',
  'reduceMotion',
  'autoProfiles',
  'liveBlur',
  'sound',
  'notifications',
  'introSeen',
  'favorites',
  'island', // Îlot (validé par parseSettings)
  // --- Point d'entrée local et micro ---
  'bridge',
  'micShortcut',
  'windowsNotifications',
  'gameBar', // --- Barre de jeu --- (validé par parseGameBar)
  'plugins', // widgets externes
  'companion' // compagnon (validé par parseCompanion)
]

const editable = (patch: unknown): Partial<Settings> =>
  isObject(patch)
    ? Object.fromEntries(Object.entries(patch).filter(([key]) => EDITABLE.includes(key)))
    : {}

// Seule la fenêtre de Photon peut appeler le pont ; les widgets épinglés sur le bureau
// (src/main/desk.ts) aussi, sauf ce qui change profil, thème, réglages ou fenêtre de Photon.
const MAIN_ONLY: ReadonlySet<string> = new Set([
  'photon:ready',
  'photon:saveSettings',
  'photon:saveTheme',
  'photon:saveProfile',
  'photon:switchProfile',
  'photon:createProfile',
  'photon:deleteProfile',
  'photon:exportProfile',
  'photon:exportConfig',
  'photon:importProfile',
  'photon:importConfig',
  'photon:hide',
  'photon:shown',
  'photon:intro',
  'photon:barResize',
  'photon:deskPin'
])

const allowed = (sender: WebContents, channel: string): boolean =>
  ownsSender(sender) || (isMirror(sender) && !MAIN_ONLY.has(channel))

function handle(channel: string, run: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!allowed(event.sender, channel)) throw new Error(`Appel refusé : ${channel}`)
    return run(...args)
  })
}

function on(channel: string, run: (...args: unknown[]) => void): void {
  ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
    if (allowed(event.sender, channel)) run(...args)
  })
}

export function registerIpc(actions: IpcActions): void {
  handle('photon:load', (): AppState => ({ ...data }))
  on('photon:ready', actions.ready)
  handle('photon:saveSettings', (patch) => actions.updateSettings(editable(patch)))
  handle('photon:saveTheme', async (raw) => {
    await saveTheme(raw) // validé par parseTheme
    refreshDesks()
    refreshBar() // --- bar ---
  })
  handle('photon:saveProfile', async (raw) => {
    await saveProfile(raw) // validé par parseProfile
    void syncFocus(data.profile.focus) // option Focus cochée ou décochée
    onProfileSaved()
    onWeatherProfile()
    onMarketsProfile()
    onNewsProfile()
    onChessProfile()
    syncClipboard()
    syncMusic()
    syncEyes()
    syncAwake()
    syncShutdown()
    syncFeeds()
    syncWinNotify()
    syncRecorder() // raccourci du widget Enregistrer
    refreshDesks()
    refreshBar() // --- bar ---
  })
  // Profil changé : agendas et lecteurs de musique suivent les widgets du nouveau profil.
  const switched = (ok: boolean): AppState | null => {
    if (!ok) return null
    void syncFocus(data.profile.focus)
    onProfileSaved()
    onWeatherProfile()
    onMarketsProfile()
    onNewsProfile()
    onChessProfile()
    syncClipboard()
    syncMusic()
    syncEyes()
    syncAwake()
    syncShutdown()
    syncFeeds()
    syncWinNotify()
    syncRecorder()
    refreshDesks()
    refreshBar() // --- bar ---
    return { ...data }
  }
  handle('photon:switchProfile', async (id) => switched(await switchProfile(id)))
  handle('photon:createProfile', async (source) => switched(await createProfile(source)))
  handle('photon:deleteProfile', async () => switched(await deleteProfile()))
  // Import / export (src/main/backup.ts) : texte = erreur à afficher, null = annulé.
  handle('photon:exportProfile', () => saveToFile(`Photon - ${data.profile.name}`, data.profile))
  handle('photon:exportConfig', async () => saveToFile('Photon - config', await exportConfig()))
  handle('photon:importProfile', async () => {
    const raw = await openFile()
    if (raw === undefined) return null
    return (
      (raw !== null && switched(await importProfile(raw))) ||
      "Ce fichier n'est pas un profil Photon"
    )
  })
  handle('photon:importConfig', async () => {
    const raw = await openFile()
    if (raw === undefined) return null
    const settings = raw === null ? null : await importConfig(raw)
    if (!settings) return "Ce fichier n'est pas une config Photon"
    await actions.updateSettings(settings) // raccourcis, fenêtre, îlot… appliqués
    await loadAll() // profil actif, son thème, liste des profils
    return switched(true)
  })
  on('photon:hide', (reason) => hideWindow(typeof reason === 'string' ? reason : 'interface'))
  on('photon:shown', logShown)
  on('photon:intro', (playing) => setIntro(playing === true))
  handle('photon:cpuRam', cpuRam)
  handle('photon:temperatures', temperatures)
  handle('photon:displays', displayList)
  handle('photon:disks', disks)
  handle('photon:fileIcon', (path) => (typeof path === 'string' ? fileIcon(path) : null))
  // Lancer une app depuis Photon le cache, seulement si Windows a pu l'ouvrir.
  handle('photon:launch', async (path) => {
    const launched = typeof path === 'string' && (await launch(path))
    if (launched) hideWindow('app lancée')
    return launched
  })
  handle('photon:pickApps', pickApps)
  handle('photon:windowsPinned', windowsPinned) // --- taskbar ---
  handle('photon:pickAutoApps', pickAutoApps)
  handle('photon:calendar', calendar)
  handle('photon:claudeState', claudeState)
  handle('photon:claudeAsk', (text, files) =>
    typeof text === 'string' && text.length <= MAX_TEXT ? ask(text, validFiles(files)) : false
  )
  // Source toujours 'photon' ici : la barre ne choisit pas la conversation du compagnon.
  on('photon:claudeStop', () => stopAnswer())
  on('photon:claudeNew', () => newConversation())
  on('photon:claudeOpen', (id) => openConversation(id))
  on('photon:claudeMode', (mode) => setMode(mode)) // validés dans claude.ts
  on('photon:claudeApprove', answerApproval)
  handle('photon:claudeImage', saveImage) // PNG vérifié, 10 Mo au plus
  handle('photon:clipboardText', async () => (await clipboard.readText()).slice(0, MAX_TEXT))
  on('photon:copyText', (text) => {
    if (typeof text === 'string') void clipboard.writeText(text.slice(0, MAX_TEXT))
  })
  handle('photon:music', musicState)
  handle('photon:musicControl', musicControl) // services, commandes, nombres : validés dans music.ts
  handle('photon:musicSeek', musicSeek)
  handle('photon:musicVolume', musicVolume)
  handle('photon:musicQueue', musicQueue)
  handle('photon:musicPlay', musicPlay) // identifiant YouTube validé dans music.ts
  handle('photon:musicLyrics', lyrics) // textes bornés dans lyrics.ts
  on('photon:musicOpen', (service) => {
    hideWindow('lecteur de musique ouvert')
    openMusic(service) // service validé dans music.ts
  })
  handle('photon:search', search) // texte borné, résultats gardés côté Windows
  handle('photon:openResult', async (id, inFolder) => {
    const opened = await openResult(id, inFolder)
    if (opened) hideWindow('barre de commande')
    return opened
  })
  handle('photon:resultIcon', resultIcon)
  on('photon:barResize', (height) => {
    if (typeof height === 'number' && Number.isFinite(height)) resizeBar(height)
  })
  handle('photon:pickFile', pickFile)
  handle('photon:importFile', importFile) // type, extension et taille vérifiés dans background.ts
  handle('photon:importUrl', importUrl) // https seulement, type et taille vérifiés (download.ts)
  handle('photon:sharedLoad', sharedLoad) // clé = nom de fichier validé, taille bornée
  // Enregistré : les autres fenêtres (widgets épinglés sur le bureau) reprennent la valeur.
  ipcMain.handle('photon:sharedSave', async (event, key, value) => {
    if (!allowed(event.sender, 'photon:sharedSave')) throw new Error('Appel refusé')
    const before = await sharedLoad(key)
    await sharedSave(key, value)
    const saved = await sharedLoad(key)
    reactSaved(key, before, saved) // tâche ou habitude cochée : le compagnon est content
    if (saved !== null) sendOthers(event.sender, 'photon:shared', { key, value: saved })
  })
  handle('photon:pomodoro', pomodoro)
  handle('photon:pomodoroControl', pomodoroControl) // commande et durées validées
  handle('photon:weather', weather)
  handle('photon:network', network)
  handle('photon:recentFiles', () =>
    recentFiles(12).map(({ path, name, folder }) => ({ path, name, folder }))
  )
  handle('photon:pickFolders', pickFolders)
  handle('photon:audio', audio)
  handle('photon:audioVolume', audioVolume) // valeurs validées dans audio.ts
  handle('photon:audioMute', audioMute)
  handle('photon:audioDevice', audioDevice)
  handle('photon:audioApps', audioApps)
  handle('photon:audioAppVolume', audioAppVolume)
  handle('photon:audioAppIcon', audioAppIcon)
  handle('photon:claudeUsage', claudeUsage)
  handle('photon:clipboardHistory', clipboardHistory)
  on('photon:clipboardClear', () => void clipboardClear())
  handle('photon:batteries', batteries)
  handle('photon:markets', markets) // symboles validés dans markets.ts
  handle('photon:news', news) // sujets validés dans news.ts
  handle('photon:newsOpen', async (link) => {
    const opened = await openNews(link) // seulement un lien d'un flux déjà lu
    if (opened) hideWindow('article ouvert')
    return opened
  })
  handle('photon:chessPuzzle', chessPuzzle)
  handle('photon:processes', processes) // nom validé contre la dernière lecture, jamais un pid
  handle('photon:processIcon', processIcon)
  handle('photon:processClose', processClose)
  handle('photon:gitStatus', gitStatus) // chemins absolus locaux seulement
  handle('photon:gitOpen', async (path) => {
    const opened = await gitOpen(path)
    if (opened) hideWindow('VS Code ouvert')
    return opened
  })
  handle('photon:awake', awake)
  handle('photon:awakeStart', awakeStart) // durée et choix de l'écran validés dans awake.ts
  handle('photon:awakeStop', awakeStop)
  handle('photon:eyes', eyes)
  handle('photon:eyesSet', eyesSet) // validé dans eyes.ts
  handle('photon:ports', ports)
  handle('photon:portClose', portClose) // pid validé contre la dernière lecture
  handle('photon:shutdownState', shutdownState)
  handle('photon:shutdownStart', shutdownStart) // action et durée validées dans shutdown.ts
  handle('photon:shutdownCancel', shutdownCancel)
  handle('photon:pickColor', pickColor)
  on('photon:notifyTest', notifyTest)
  // Widgets du 2026-11-03
  on('photon:openUrl', (url) => {
    const href = httpsHref(url)
    if (!href) return
    hideWindow('lien ouvert')
    void shell.openExternal(href)
  })
  handle('photon:trash', trash)
  handle('photon:trashEmpty', trashEmpty)
  on('photon:trashOpen', () => {
    hideWindow('corbeille ouverte')
    trashOpen()
  })
  handle('photon:screenshots', screenshots) // dossier absolu, sinon celui de Windows
  // Glisser : il faut l'expéditeur (startDrag), d'où ipcMain direct.
  ipcMain.on('photon:screenshotDrag', (event, path) => {
    if (ownsSender(event.sender)) screenshotDrag(event.sender, path)
  })
  handle('photon:screenshotCopy', screenshotCopy) // seulement les fichiers de la dernière liste
  handle('photon:screenshotDelete', screenshotDelete)
  handle('photon:scripts', scripts)
  handle('photon:scriptStart', scriptStart) // id, dossier existant et commande validés
  handle('photon:scriptStop', scriptStop)
  handle('photon:translate', translate) // texte borné, langue validée
  handle('photon:transitLines', transitLines)
  handle('photon:transitStops', transitStops) // identifiant de ligne validé
  handle('photon:footTeams', footTeams) // ligue validée
  handle('photon:brainAsk', brainAsk) // demande et schéma bornés, sans outils
  handle('photon:freeGames', freeGames)
  handle('photon:transit', transit)
  handle('photon:matches', matches)
  handle('photon:releases', releases)
  handle('photon:twitch', twitch)
  on('photon:twitchLogin', () => {
    hideWindow('connexion Twitch')
    twitchLogin()
  })
  handle('photon:twitchLogout', twitchLogout)
  // --- Ma journée --- (adresse, action et id validés dans journee.ts ; aucun jeton renvoyé)
  handle('photon:journee', journee)
  handle('photon:journeeLogin', journeeLogin)
  handle('photon:journeeCheck', async (action, id, done) => {
    const error = await journeeCheck(action, id, done)
    const { day } = journee()
    if (!error && done === true)
      reactChecked((action === 'task' ? day?.tasks : day?.habits)?.filter((i) => !i.done).length)
    return error
  })
  handle('photon:journeeRefresh', journeeRefresh)
  handle('photon:journeeLogout', journeeLogout)
  // --- Chat Twitch --- (pseudo validé dans twitchChat.ts)
  handle('photon:twitchChatOpen', twitchChatOpen)
  handle('photon:twitchChat', twitchChat)
  on('photon:twitchChatClose', twitchChatClose)
  // --- Point d'entrée local, agents Claude Code, micro ---
  handle('photon:bridgeStatus', bridgeStatus)
  handle('photon:bridgeNewToken', () =>
    actions.updateSettings({ bridge: { ...data.settings.bridge, token: newToken() } })
  )
  handle('photon:tiles', tiles)
  on('photon:tileRemove', removeTile) // id validé contre la liste
  handle('photon:agents', agents)
  on('photon:agentForget', forgetAgent)
  handle('photon:call', call)
  handle('photon:callMute', setMic) // booléen validé dans mic.ts
  // --- Étagère et téléphone ---
  handle('photon:shelf', shelf)
  handle('photon:shelfAdd', shelfAdd) // chemins locaux absolus, fichiers existants seulement
  handle('photon:shelfRemove', shelfRemove)
  handle('photon:shelfOpen', async (id) => {
    const opened = await shelfOpen(id) // identifiant d'un fichier de l'étagère, jamais un chemin
    if (opened) hideWindow('fichier ouvert')
    return opened
  })
  on('photon:shelfShow', (id) => {
    hideWindow('dossier ouvert')
    void shelfShow(id)
  })
  ipcMain.on('photon:shelfDrag', (event, ids) => {
    if (ownsSender(event.sender)) shelfDrag(event.sender, ids)
  })
  handle('photon:phoneState', phoneState)
  handle('photon:phoneStart', phoneStart)
  on('photon:phoneClose', phoneClose)
  on('photon:phoneStop', phoneStop)
  on('photon:phoneRemote', phoneRemote)
  handle('photon:phonePair', phonePair) // 4 chiffres, seulement une demande en attente
  // --- Presse-papiers complet --- (identifiants validés contre l'historique dans clipboard.ts)
  handle('photon:clipboardCopy', clipboardCopy)
  on('photon:clipboardPin', (id, pinned) => void clipboardPin(id, pinned))
  on('photon:clipboardOpen', (id) => {
    void clipboardOpen(id).then((opened) => opened && hideWindow('lien ouvert'))
  })
  ipcMain.on('photon:clipboardDrag', (event, id) => {
    if (ownsSender(event.sender)) void clipboardDrag(event.sender, id)
  })
  // --- Accès rapides --- (commandes validées dans quick.ts)
  handle('photon:quickState', quickState)
  handle('photon:quickRadio', quickRadio)
  handle('photon:quickPower', quickPower)
  on('photon:quickOpen', (page) => {
    if (quickOpen(page)) hideWindow('paramètres de Windows')
  })
  // --- Widgets du lot 6 : caches seulement, réglages validés par chaque source ---
  handle('photon:currencies', currencies)
  handle('photon:airQuality', airQuality)
  handle('photon:place', place)
  handle('photon:sites', sites)
  // --- Notifications Windows ---
  handle('photon:winNotifications', winNotifications)
  handle('photon:winNotifyDismiss', winNotifyDismiss) // seulement des ids de la dernière lecture
  handle('photon:winNotifyOpen', winNotifyOpen) // app de la dernière lecture, AUMID validé
  // --- Barre de jeu ---
  handle('photon:gameBarFps', checkFps)
  // --- Enregistrement d'écran ---
  handle('photon:recordState', recordState)
  handle('photon:recordSources', recordSources)
  handle('photon:recordStart', recordStart) // source et options validées dans recorder.ts
  handle('photon:recordStop', recordStop)
  on('photon:recordOpen', recordOpen) // seulement un fichier de la dernière liste
  // --- Tiroir web ---
  on('photon:drawerOpen', drawerOpen) // http(s) seulement, place bornée (webdrawer.ts)
  on('photon:drawerBounds', drawerBounds)
  on('photon:drawerCommand', drawerCommand)
  // --- Widgets sur le bureau ---
  on('photon:deskPin', deskPin) // id validé contre le profil, 8 au plus
  // Depuis la fenêtre d'un widget épinglé : le widget est celui de l'expéditeur, jamais un id reçu.
  ipcMain.handle('photon:deskWidget', (event) => deskWidget(event.sender))
  ipcMain.on('photon:deskSave', (event, settings) => deskSave(event.sender, settings))
  ipcMain.on('photon:deskResize', (event, w, h, done) => deskResize(event.sender, w, h, done))
  ipcMain.on('photon:deskUnpin', (event) => deskUnpin(event.sender))
  // --- Widgets externes ---
  handle('photon:plugins', plugins)
  on('photon:pluginsOpen', () => void openPluginsDir())
  // Thème : notifications et compagnon prennent le même accent, contrôlé par setToastLook.
  on('photon:toastLook', (raw) => {
    setToastLook(raw)
    const look = toastLook()
    if (look) setCompanionLook(look)
  })
}
