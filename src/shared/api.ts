// Contrat du pont : seules ces fonctions passent entre l'interface et Windows (window.photon).
import type { ClipView } from './clipboard'
import type { FpsState } from './gamebar'
import type {
  Bounds,
  CompanionMaterial,
  CompanionSkin,
  Profile,
  ProfileInfo,
  Settings,
  SoundPreset,
  Theme
} from './model'
import type { AgentSession, Tile } from './bridge'
import type { CallState } from './call'
import type { WinNotifyState } from './winnotify'
import type { PluginInfo } from './plugins'
import type { CheckAction, JourneeState } from './journee'
import type { BarPatch } from './bar' // --- bar ---

export interface AppState {
  settings: Settings
  theme: Theme
  profile: Profile // profil actif
  profiles: ProfileInfo[] // tous, du plus ancien au plus récent
}

// Création d'un profil : 'blank' (vierge), 'duplicate' (copie du profil actif) ou id d'un modèle
// (shared/templates.ts).
export type ProfileSource = string

// Position du curseur dans la fenêtre au moment de l'ouverture : origine de la révélation.
// mini : seulement la barre de commande, petite et centrée (2e raccourci).
// Écran sous la fenêtre, en coordonnées de la fenêtre : où poser sa capture pour qu'elle tombe
// juste derrière Photon (src/main/backdrop.ts).
export interface Placement {
  id: number
  x: number
  y: number
  width: number
  height: number
  moving: boolean // fenêtre glissée : capture masquée
}

export interface ShowEvent {
  origin: { x: number; y: number }
  mini: boolean
}

// Barre de commande (src/main/search/) : l'interface ne manipule que des identifiants.
export interface SearchResult {
  id: string // « ui:… » = action de l'interface, « claude » = question pour Claude
  kind: 'app' | 'file' | 'folder' | 'site' | 'web' | 'calc' | 'command' | 'action' | 'claude'
  title: string
  subtitle: string
  confirm: boolean // commande lourde (redémarrer…) : Entrée deux fois
}

export interface CpuRam {
  cpu: number // % d'utilisation (0 à 100) depuis la lecture précédente
  ramUsed: number // octets
  ramTotal: number // octets
}

// Températures en °C, null si inconnue. CPU : seulement si LibreHardwareMonitor tourne (lhm).
export interface Temperatures {
  cpu: number | null
  gpu: number | null
  gpuLoad: number | null // % (nvidia-smi)
  lhm: boolean // serveur web de LibreHardwareMonitor joignable
}

// Écran proposé dans les réglages (id Electron en texte).
export interface DisplayInfo {
  id: string
  label: string // « DELL U2719D (2560×1440), principal »
}

export interface Disk {
  mount: string // « C: »
  total: number // octets
  free: number // octets disponibles
}

// Agenda : événements à venir d'une adresse iCal, lus en fond par Photon (src/main/calendar.ts).
export interface CalendarEvent {
  title: string
  start: number // ms depuis 1970
  end: number // ms, exclue (un événement « journée » finit à minuit le lendemain)
  allDay: boolean
  location: string
}

export interface CalendarFeed {
  events: CalendarEvent[] // pas encore finis, sur 14 jours, triés
  updatedAt: number | null // dernière lecture réussie ; null = jamais
  error: string | null // échec de la dernière lecture (les événements précédents restent)
}

// Barre Claude : Claude Code lancé côté Windows (src/main/claude.ts), conversation gardée par Photon.
export interface ClaudeMessage {
  role: 'user' | 'assistant'
  text: string // Markdown pour Claude ; se remplit mot par mot pendant la réponse
  files?: string[] // fichiers joints (chemins Windows)
  status?: string // activité en cours (« Lecture de notes.txt… ») ; absent une fois fini
  error?: string // réponse en échec ou interrompue
  own?: boolean // phrase dite de lui-même par le compagnon, avant toute question (non enregistré)
  step?: boolean // le texte est une étape du mode prof, déjà montrée par la bulle (non enregistré)
}

// Statut d'une recherche web : le compagnon sort sa loupe.
export const WEB_STATUS = 'Recherche sur le web…'

export interface Conversation {
  id: string // UUID, aussi identifiant de session Claude Code (--session-id puis --resume)
  title: string // début de la première question
  updatedAt: number
  started: boolean // Claude Code a créé la session : les questions suivantes la reprennent
  messages: ClaudeMessage[]
  source?: ClaudeSource // qui l'a commencée ; absent = 'photon' (conversations d'avant le compagnon)
}

// D'où part une question : la barre et le widget Claude de Photon, ou la bulle du compagnon.
// Chaque source a sa conversation courante et son mode ; une seule réponse à la fois en tout.
export type ClaudeSource = 'photon' | 'companion'

// Question : lecture seule ; Agent : agit sur le PC après accord ; Bypass : agit sans demander.
export type ClaudeMode = 'question' | 'agent' | 'bypass'

// Action que Claude veut faire en mode Agent, à accepter ou refuser.
export interface ClaudeApproval {
  id: string
  title: string // « Exécuter une commande »
  detail: string // la commande entière, le fichier et son contenu…
}

export interface ClaudeState {
  available: boolean // claude.exe trouvé côté Windows
  busy: boolean // une réponse est en cours
  mode: ClaudeMode // revient à Question quand Photon se cache (Bypass) ou redémarre
  approval: ClaudeApproval | null // action en attente d'accord
  current: Conversation
  history: { id: string; title: string; updatedAt: number }[] // plus récentes d'abord
}

// Lecteurs de musique (src/main/music.ts) : YT Music, Deezer et SoundCloud dans une page cachée,
// Spotify par son app Windows. Le type du widget est le nom du service.
export const MUSIC_SERVICES = {
  ytmusic: 'YT Music',
  deezer: 'Deezer',
  soundcloud: 'SoundCloud',
  spotify: 'Spotify'
} as const
export type MusicService = keyof typeof MUSIC_SERVICES
export type MusicCommand =
  'toggle' | 'next' | 'previous' | 'like' | 'dislike' | 'shuffle' | 'repeat' // désactivée → toute la file → un titre → désactivée

export interface MusicTrack {
  title: string
  artist: string
  artwork: string // data URL ; '' tant que la pochette n'est pas téléchargée
  playing: boolean
  time: number // secondes
  duration: number // secondes
  canSeek: boolean // le service accepte qu'on change la position
  volume: number // 0 à 100 ; -1 : inconnu (curseur caché)
  // null : le service ne l'offre pas, ou bouton introuvable dans la page (bouton caché)
  like: 'like' | 'dislike' | 'none' | null // dislike : YT Music seulement
  shuffle: boolean | null
  repeat: 'none' | 'all' | 'one' | null
}

// File d'attente (YT Music seulement), à partir du morceau en cours.
export interface MusicQueueItem {
  id: string // identifiant de la vidéo YouTube
  title: string
  artist: string
  duration: string // « 3:18 »
  current: boolean
  artwork: string // data URL ; '' tant que la miniature n'est pas téléchargée
}

// Ligne de paroles synchronisées (design « Adapté » de Spotify, src/main/lyrics.ts).
export interface LyricLine {
  time: number // secondes depuis le début du morceau
  text: string
}

export interface MusicState {
  ready: boolean // page du service chargée (false aussi sans widget de ce service)
  signedIn: boolean // Spotify : app ouverte
  track: MusicTrack | null // null : rien en cours
}

// Pomodoro (src/main/pomodoro.ts) : un seul, partagé par tous les profils.
export type PomodoroCommand = 'start' | 'pause' | 'skip' | 'reset'

export interface PomodoroState {
  phase: 'idle' | 'focus' | 'pause'
  running: boolean
  endsAt: number // ms depuis 1970, phase en cours
  left: number // ms restantes, phase en pause
  total: number // ms, durée de la phase
}

// Météo (src/main/weather.ts) : cache lu en fond, codes météo WMO.
export interface WeatherDay {
  date: string // « 2026-11-01 »
  code: number
  max: number // °C
  min: number // °C
  sunrise: number | null // ms
  sunset: number | null // ms
  uv: number | null // indice UV maximal
  rain: number | null // % de risque de pluie, maximum du jour
}

export interface WeatherHour {
  time: number // ms, début de l'heure
  temperature: number
  code: number
  day: boolean
  rain: number | null // % de risque de pluie
}

export interface WeatherNow {
  temperature: number
  code: number
  day: boolean
  feels: number | null // ressenti, °C
  humidity: number | null // %
  wind: number | null // km/h
  windFrom: number | null // degrés, direction d'où vient le vent
  gusts: number | null // km/h
  dewPoint: number | null // °C
}

export interface WeatherFeed {
  place: string // nom trouvé par le géocodage
  current: WeatherNow | null
  hours: WeatherHour[] // 5 jours heure par heure, à filtrer sur l'heure actuelle
  days: WeatherDay[] // aujourd'hui d'abord
  updatedAt: number | null // dernière lecture réussie ; null = jamais
  error: string | null
}

export interface NetworkRate {
  down: number // octets/s reçus
  up: number // octets/s envoyés
}

export interface AudioDevice {
  id: string
  name: string // « Casque (Realtek Audio) »
}

export interface AudioState {
  volume: number // 0 à 100, sortie par défaut
  muted: boolean
  current: string // identifiant de la sortie par défaut
  devices: AudioDevice[] // sorties actives
}

// App qui joue du son (mélangeur de Windows), sur la sortie par défaut.
export interface AudioApp {
  id: string // nom du processus en minuscules ; « ~system » : sons système
  name: string // « Spotify », « Sons système »
  volume: number // 0 à 100
  muted: boolean
}

// Usage de Claude Code, lu dans ses journaux (src/main/usage.ts). Tokens = entrée + sortie +
// écriture en cache.
export interface ClaudeUsage {
  session: number // fenêtre de 5 h en cours ; 0 si aucune
  messages: number // réponses dans cette fenêtre
  resetsAt: number | null // fin de la fenêtre en cours (ms) ; null si aucune
  today: number
  week: number // 7 derniers jours
  days: number[] // 7 jours de calendrier, aujourd'hui en dernier
  sources: number // dossiers de journaux trouvés (0 : Claude Code jamais lancé)
}

// Batterie d'un appareil sans fil connu (src/main/batteries.cs).
export interface Battery {
  name: string
  level: number | null // % ; null : éteint ou hors de portée
  charging: boolean
}

// Cours (src/main/markets.ts) : cache lu en fond.
export interface MarketSeries {
  points: number[] // cours, du plus ancien au plus récent
  times: number[] // ms, un par point
}

// Périodes des designs détaillés ; 1J = la journée (points / times du cours).
export type MarketRange = '1J' | '5J' | '1M' | '1A'

export interface MarketQuote extends MarketSeries {
  symbol: string // BTC-EUR, AAPL…
  name: string
  price: number
  previous: number // clôture de la veille (crypto : il y a 24 h)
  currency: string
  time: number // ms, heure du dernier cours
  kind: 'crypto' | 'index' | 'stock'
  exchange: string // « Paris », « NasdaqGS »
  // Séance (ms), décalage et fuseau de la place (« Europe/Paris », pour le changement d'heure).
  session: { start: number; end: number; offset: number; zone?: string } | null
  history: Partial<Record<Exclude<MarketRange, '1J'>, MarketSeries>> // designs détaillés seulement
}

// Symboles d'un widget Cours jamais réglé : partagés par le widget et le téléchargement en fond.
export const DEFAULT_MARKET_SYMBOLS = 'BTC-EUR, ETH-EUR'

export interface MarketFeed {
  quotes: MarketQuote[] // dans l'ordre du widget, seulement ceux déjà lus
  missing: string[] // symboles introuvables ou illisibles
  updatedAt: number | null // dernière lecture réussie ; null = jamais
}

// Actualités (src/main/news.ts) : flux RSS lus en fond, un par sujet.
export interface NewsItem {
  title: string
  link: string // https
  source: string // « Le Monde »
  date: number // ms ; 0 si inconnue
  topic: string // sujet du widget qui l'a trouvé
}

// Sujets d'un widget Actualités jamais réglé : partagés par le widget et la lecture en fond.
export const DEFAULT_NEWS_TOPICS = 'Intelligence artificielle, Tech, Jeux vidéo'

export interface NewsFeed {
  items: NewsItem[] // plus récents d'abord
  loading: boolean // un sujet n'a pas encore été lu
  failed: string[] // sujets jamais lus (hors ligne, adresse fausse)
  updatedAt: number | null // dernière lecture réussie ; null = jamais
}

// Problème d'échecs Lichess (src/main/chess.ts). Coups en notation UCI (« e2e4 », « e7e8q »).
export interface ChessPuzzle {
  id: string
  fen: string // position de départ, au joueur de trouver
  solution: string[] // coups du joueur et réponses adverses, en alternance
  lastMove: string | null // coup adverse qui a mené à la position
  rating: number
  themes: string[] // « fork », « mateIn2 »…
}

// Processus regroupés par nom (src/main/processes.ts).
export interface ProcessGroup {
  name: string // nom du processus (« chrome »), sert aussi d'identifiant
  label: string // nom lisible de l'exécutable (« Google Chrome »), sinon le nom
  count: number // processus de ce nom
  cpu: number // % de tout le processeur
  memory: number // octets
  closable: boolean // false : Windows ou Photon
}

// Dépôt du widget Projets Git (src/main/git.ts).
export interface GitRepo {
  path: string
  name: string // nom du dossier
  branch: string
  upstream: boolean // branche suivie sur un dépôt distant
  ahead: number // commits pas encore poussés
  behind: number // commits du distant pas encore récupérés (au dernier fetch)
  changed: number // fichiers modifiés, renommés ou en conflit
  untracked: number // nouveaux fichiers
  commit: { subject: string; at: number } | null // dernier commit ; null : dépôt vide
  error: string | null // « Pas un dépôt Git », « Dossier introuvable »…
}

// Anti-veille (src/main/awake.ts) : un seul, partagé par tous les profils.
export interface AwakeState {
  on: boolean
  screen: boolean // l'écran reste allumé aussi
  until: number | null // ms depuis 1970 ; null : jusqu'à l'arrêt
}

// Pause des yeux (src/main/eyes.ts) : rappel régulier, réglé par le widget.
export interface EyesState {
  on: boolean
  minutes: number // entre deux rappels
  next: number | null // ms depuis 1970 du prochain rappel ; null : coupé
}

// Port TCP en écoute (src/main/ports.ts).
export interface PortInfo {
  port: number
  pid: number
  name: string // nom du processus (« node ») ; « pid 1234 » si illisible
  local: boolean // seulement 127.0.0.1 / ::1 : invisible depuis le réseau
  closable: boolean // false : Windows, Photon, processus protégé
}

// Minuteur d'arrêt (src/main/shutdown.ts) : un seul, partagé par tous les profils.
export type ShutdownAction = 'shutdown' | 'restart' | 'sleep'

export interface ShutdownState {
  action: ShutdownAction | null // null : aucun minuteur
  at: number | null // ms depuis 1970
}

export interface RecentFile {
  path: string
  name: string
  folder: boolean
}

// Images de fond servies par le protocole photon:// (src/main/background.ts).
export const WALLPAPER_URL = 'photon://wallpaper'
export const IMAGE_URL = 'photon://image'

// Fichiers que les widgets Image, GIF et Vidéo copient chez Photon (importFile, importUrl).
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp']
export const VIDEO_EXTENSIONS = ['mp4', 'webm', 'm4v', 'mov', 'ogv']
const extensionOf = (name: string): string => name.split('.').pop()?.toLowerCase() ?? ''
export const isVideo = (name: string): boolean => VIDEO_EXTENSIONS.includes(extensionOf(name))
export const isImage = (name: string): boolean => IMAGE_EXTENSIONS.includes(extensionOf(name))
// Adresse d'une copie : photon://videos/<nom> ou photon://images/<nom>.
export const copyUrl = (name: string): string =>
  `photon://${isVideo(name) ? 'videos' : 'images'}/${encodeURIComponent(name)}`

export type FileKind = 'image' | 'video' | 'font'

// Widgets du 2026-11-03 ----------------------------------------------------------------------

// Données réseau lues en fond par Photon (src/main/feeds.ts) : l'interface ne lit que le cache.
export interface Feed<T> {
  items: T[]
  updatedAt: number | null // dernière lecture réussie ; null = jamais (1re lecture en cours)
  error: string | null // échec de la dernière lecture (les données précédentes restent)
}

// Corbeille de tous les disques (src/main/trash.ts).
export interface TrashState {
  count: number // éléments
  bytes: number
}

// Capture d'écran récente (src/main/screenshots.ts).
export interface Screenshot {
  path: string
  name: string
  at: number // dernière modification, ms depuis 1970
  thumb: string // data URL ; '' si illisible
}

// Commande du widget Scripts (src/main/scripts.ts), identifiée par l'id choisi par le widget.
export interface ScriptRun {
  id: string
  running: boolean
  code: number | null // code de sortie du dernier lancement ; null : en cours ou jamais lancé
  output: string // fin de la sortie (texte brut, couleurs retirées)
  startedAt: number | null
}

// Traduction (src/main/translate.ts) : DeepL avec une clé, sinon MyMemory (gratuit, sans clé).
export interface Translation {
  text: string
  from: string // langue détectée (« en »), '' si inconnue
  error: string | null
}

// Widget Cerveau (src/main/brain.ts) : réponse JSON de Claude Code, validée ensuite par le widget.
export interface BrainReply {
  value: unknown // null en cas d'erreur
  error: string | null
}

// Jeu offert (src/main/freegames.ts).
export interface FreeGame {
  id: string
  title: string
  store: string // « Epic Games », « Steam », « GOG »…
  url: string // https
  image: string // data URL ; '' si absente
  until: number | null // fin de l'offre (ms) ; null : inconnue
  upcoming: boolean // pas encore gratuit (Epic annonce la semaine suivante)
}

// Live Twitch (src/main/twitch.ts).
export interface TwitchStream {
  login: string // pseudo, adresse twitch.tv/<login>
  name: string
  title: string
  game: string // '' si aucun
  viewers: number
  since: number | null // début du live (ms)
  avatar: string // data URL ; '' si absente
  preview: string // aperçu du live, data URL ; '' si absent
}

// Prochains passages (src/main/transit.ts) : un arrêt d'une ligne, par direction.
export interface TransitDeparture {
  direction: string
  times: { at: number; realtime: boolean }[] // ms depuis 1970, triés
}
export interface TransitLine {
  id: string
  code: string // « L3 », « T1 »
  name: string
  color: string // « EA619F » ; '' si inconnue
}
export interface TransitStop {
  id: string
  name: string
}

// Match (src/main/matches.ts) : foot (ESPN), League of Legends (lolesports), Valorant (vlr.gg).
export type MatchSport = 'foot' | 'lol' | 'valorant'
export interface MatchTeam {
  name: string
  short: string // « OM », « G2 »
  logo: string // data URL ; '' si absent
  score: number | null
}
export interface Match {
  id: string
  start: number // ms depuis 1970
  state: 'upcoming' | 'live' | 'done'
  home: MatchTeam
  away: MatchTeam
  event: string // ligue, tournoi
  url: string // page du match ; '' si aucune
}
export interface FootTeam {
  id: string
  name: string
}

// Sortie à venir (src/main/releases.ts) : films et séries (TMDB, clé gratuite), jeux (Steam).
export type ReleaseKind = 'movie' | 'tv' | 'game'
export interface Release {
  id: string
  title: string
  date: string // « 2026-11-12 » ou texte libre de Steam (« 2027 », « Bientôt »)
  image: string // data URL ; '' si absente
  url: string
}

// --- Widgets du lot 6 : Devises, Qualité de l'air, Soleil et lune, Sites en ligne ---
// Taux de la BCE (src/main/currency.ts) : unités pour 1 euro, euro compris.
export interface CurrencyRates {
  date: string // « 2026-11-18 », jour des taux
  rates: Record<string, number>
  previous: Record<string, number> // jour ouvré d'avant ; {} si inconnu
}

// Air et pollens (src/main/airquality.ts) : valeurs absentes = null.
export interface AirQuality {
  place: string
  time: number // heure de la mesure (ms)
  aqi: number | null // indice européen (0 = très bon, plus de 100 = extrêmement mauvais)
  pm25: number | null // µg/m³
  pm10: number | null
  ozone: number | null
  no2: number | null
  pollens: Record<string, number | null> // grains/m³ : alder, birch, grass, mugwort, olive, ragweed
}

// Coordonnées d'une ville (géocodage Open-Meteo de src/main/weather.ts, lu par src/main/places.ts).
export interface GeoPlace {
  name: string
  latitude: number
  longitude: number
  timezone: string // « Europe/Paris » ; '' si inconnu
}

// Site surveillé (src/main/uptime.ts).
export interface SiteCheck {
  at: number // ms
  up: boolean
  status: number | null // code HTTP ; null : pas de réponse
  ms: number | null // latence jusqu'aux en-têtes
}
export interface SiteStatus {
  url: string
  last: SiteCheck
  history: SiteCheck[] // plus ancien d'abord, 30 au plus
  since: number // début de l'état actuel (en ligne ou en panne)
}

export interface PhotonApi {
  // Fenêtre et données
  load(): Promise<AppState>
  ready(): void // interface montée : la fenêtre peut s'afficher
  saveSettings(patch: Partial<Settings>): Promise<Settings>
  saveTheme(theme: Theme): Promise<void>
  saveProfile(profile: Profile): Promise<void>
  // Profils : null si refusé ; sinon tout l'état du profil devenu actif. Avant d'appeler,
  // l'interface envoie ses sauvegardes en attente (elles visent encore l'ancien profil).
  switchProfile(id: string): Promise<AppState | null>
  createProfile(source: ProfileSource): Promise<AppState | null>
  deleteProfile(): Promise<AppState | null> // le profil actif, jamais le dernier
  // Import / export par boîte de dialogue. Export : false si annulé. Import : état du profil
  // devenu actif, texte = erreur à afficher, null = annulé. Une config remplace tout.
  exportProfile(): Promise<boolean> // profil actif
  exportConfig(): Promise<boolean> // réglages, thèmes et profils
  importProfile(): Promise<AppState | string | null> // ajouté aux autres
  importConfig(): Promise<AppState | string | null>
  hide(reason: string): void // raison écrite dans le log
  shown(): void // première image après affichage (mesure du délai)
  onShow(callback: (event: ShowEvent) => void): () => void
  onHide(callback: () => void): () => void
  intro(playing: boolean): void // animation d'ouverture : les raccourcis globaux la passent
  onSkipIntro(callback: () => void): () => void
  onSettings(callback: (settings: Settings) => void): () => void
  onSwitchTo(callback: (profileId: string) => void): () => void // bascule auto (src/main/auto.ts)
  onPlace(callback: (place: Placement) => void): () => void // écran sous la fenêtre (flou réglable)
  // Système, pour les widgets : à lire seulement fenêtre visible (lib/poll.svelte.ts)
  cpuRam(): Promise<CpuRam>
  temperatures(): Promise<Temperatures>
  displays(): Promise<DisplayInfo[]>
  disks(): Promise<Disk[]>
  // Apps
  fileIcon(path: string): Promise<string | null> // data URL PNG 32 px, null si introuvable
  launch(path: string): Promise<boolean> // ouvre puis cache Photon ; false si Windows échoue
  pickApps(): Promise<string[]> // boîte de dialogue ; [] si annulée
  // --- taskbar ---
  windowsPinned(): Promise<string[]> // raccourcis épinglés à la barre de Windows (import)
  onOpenSettings(callback: () => void): () => void // menus du bouton Démarrer et du compagnon › Réglages
  pickAutoApps(): Promise<string[]> // idem, noms d'exécutables (règles de bascule auto)
  pathForFile(file: File): string // chemin d'un fichier glissé-déposé ; '' si inconnu
  // Agenda : cache seulement, aucun appel réseau ; null si l'adresse n'est pas en https/webcal
  calendar(url: string): Promise<CalendarFeed | null>
  // Barre Claude : l'état complet arrive par onClaude à chaque changement
  claudeState(): Promise<ClaudeState>
  onClaude(callback: (state: ClaudeState) => void): () => void
  claudeAsk(text: string, files: string[]): Promise<boolean> // false si occupé ou indisponible
  claudeStop(): void
  claudeNew(): void
  claudeOpen(id: string): void
  claudeMode(mode: ClaudeMode): void
  claudeApprove(id: string, allow: boolean): void
  claudeImage(png: Uint8Array): Promise<string | null> // capture collée → fichier temporaire
  clipboardText(): Promise<string>
  copyText(text: string): void
  // Musique : état lu dans la page cachée ou auprès de Windows, sans appel réseau
  music(service: MusicService): Promise<MusicState>
  musicControl(service: MusicService, command: MusicCommand): Promise<void>
  musicSeek(service: MusicService, seconds: number): Promise<void>
  musicVolume(service: MusicService, volume: number): Promise<void> // 0 à 100
  musicOpen(service: MusicService): void // interface complète (navigation, connexion) ou app
  // File de YT Music : 20 morceaux au plus, le morceau en cours d'abord ; jouer l'un d'eux
  musicQueue(): Promise<MusicQueueItem[]>
  musicPlay(id: string): Promise<void>
  // Paroles synchronisées (LRCLIB) ; null : introuvables ou réseau en panne
  musicLyrics(title: string, artist: string, duration: number): Promise<LyricLine[] | null>
  // Barre de commande
  search(query: string): Promise<SearchResult[]>
  openResult(id: string, inFolder: boolean): Promise<boolean> // true : ouvert, Photon se cache
  resultIcon(id: string): Promise<string | null>
  barResize(height: number): void // mini-mode : la fenêtre suit la hauteur de la barre
  // Petits widgets
  sharedLoad(key: string): Promise<unknown> // données partagées entre profils ; null si absentes
  sharedSave(key: string, value: unknown): Promise<void>
  // V4 : le compagnon a écrit dans une donnée partagée (to-do, notes) : le widget la relit.
  onSharedChanged(callback: (key: string) => void): () => void
  pomodoro(): Promise<PomodoroState>
  pomodoroControl(command: PomodoroCommand, focus?: number, pause?: number): Promise<PomodoroState>
  weather(city: string): Promise<WeatherFeed | null> // cache seulement, aucun appel réseau
  network(): Promise<NetworkRate | null> // null : 1re lecture, la suivante donne le débit
  recentFiles(): Promise<RecentFile[]> // derniers fichiers et dossiers ouverts dans Windows
  pickFolders(): Promise<string[]> // boîte de dialogue ; [] si annulée
  // Son : null si l'outil natif ne répond pas ; chaque réglage renvoie le nouvel état
  audio(): Promise<AudioState | null>
  audioVolume(volume: number): Promise<AudioState | null> // 0 à 100
  audioMute(muted: boolean): Promise<AudioState | null>
  audioDevice(id: string): Promise<AudioState | null> // une sortie de la dernière liste lue
  audioApps(): Promise<AudioApp[] | null> // volume par app ; null : outil indisponible
  audioAppVolume(id: string, volume: number): Promise<AudioApp[] | null> // app de la dernière liste
  audioAppIcon(id: string): Promise<string | null> // icône de l'exe (data URL)
  // Widgets ajoutés après la V3
  claudeUsage(): Promise<ClaudeUsage> // 1re lecture lente (journaux), ensuite incrémentale
  // Historique (src/main/clipboard.ts) ; null : rien n'a changé depuis la version `rev`
  clipboardHistory(rev: number): Promise<{ rev: number; items: ClipView[] } | null>
  clipboardClear(): void // les épinglés restent
  batteries(): Promise<Battery[] | null> // null : outil natif indisponible
  markets(symbols: string): Promise<MarketFeed> // cache seulement, aucun appel réseau
  news(topics: string): Promise<NewsFeed> // cache seulement, aucun appel réseau
  newsOpen(link: string): Promise<boolean> // lien d'un flux lu seulement ; ouvre puis cache Photon
  // 'daily' : cache ; 'next' : problème suivant (lu d'avance, sinon téléchargé)
  chessPuzzle(kind: 'daily' | 'next'): Promise<ChessPuzzle | null>
  processes(sort: 'cpu' | 'ram'): Promise<ProcessGroup[] | null> // 10 premiers ; null : outil absent
  processIcon(name: string): Promise<string | null>
  processClose(name: string): Promise<boolean> // fenêtres fermées comme la croix, sinon arrêt
  gitStatus(paths: string[]): Promise<GitRepo[]> // aucun appel réseau
  gitOpen(path: string): Promise<boolean> // ouvre dans VS Code puis cache Photon
  awake(): Promise<AwakeState>
  awakeStart(minutes: number | null, screen: boolean): Promise<AwakeState> // null : sans fin
  awakeStop(): Promise<AwakeState>
  eyes(): Promise<EyesState>
  ports(): Promise<PortInfo[] | null> // null : netstat indisponible
  portClose(pid: number): Promise<boolean> // processus de la dernière lecture, jamais protégé
  shutdownState(): Promise<ShutdownState>
  shutdownStart(action: ShutdownAction, minutes: number): Promise<ShutdownState> // 1 à 1440 min
  shutdownCancel(): Promise<ShutdownState>
  pickColor(): Promise<string | null> // « #rrggbb » cliqué à l'écran ; null : annulé
  eyesSet(on: boolean, minutes: number): Promise<EyesState> // 5 à 120 min
  notifyTest(): void // notification d'essai (Réglages › Notifications)
  toastLook(look: ToastLook): void // thème courant, pour la fenêtre des notifications
  // Thème
  pickFile(kind: FileKind): Promise<string | null> // boîte de dialogue ; null si annulée
  // Copie chez Photon ; nom pour photon://images|videos|fonts/<nom>, null si refusé
  importFile(kind: FileKind, path: string): Promise<string | null>
  // Télécharge un lien (image, vidéo, page Giphy ou Tenor) chez Photon ; nom de la copie
  // (images ou videos, voir copyUrl), null si refusé. Appel réseau : sur action seulement.
  importUrl(url: string): Promise<string | null>
  // Widgets du 2026-11-03
  openUrl(url: string): void // https seulement, dans le navigateur ; Photon se cache
  trash(): Promise<TrashState | null> // null : outil natif indisponible
  trashEmpty(): Promise<TrashState | null>
  trashOpen(): void
  screenshots(folder: string): Promise<Screenshot[]> // '' : dossier Captures d'écran de Windows
  screenshotDrag(path: string): void // à appeler pendant dragstart : glisser le fichier ailleurs
  screenshotCopy(path: string): Promise<boolean> // image dans le presse-papiers
  screenshotDelete(path: string): Promise<boolean> // vers la corbeille
  scripts(ids: string[]): Promise<ScriptRun[]>
  scriptStart(id: string, folder: string, command: string): Promise<ScriptRun | null>
  scriptStop(id: string): Promise<void>
  // Appels réseau sur action seulement : traduire, choisir une ligne de bus ou une équipe
  translate(text: string, to: string, deeplKey: string): Promise<Translation>
  transitLines(): Promise<TransitLine[] | null> // null : réseau injoignable
  transitStops(line: string): Promise<TransitStop[] | null>
  footTeams(league: string): Promise<FootTeam[] | null>
  brainAsk(prompt: string, schema: object): Promise<BrainReply> // Cerveau : sur clic seulement
  // Caches lus en fond (src/main/feeds.ts) : le widget passe ses réglages ; null : pas réglé
  freeGames(): Promise<Feed<FreeGame>>
  transit(settings: Record<string, unknown>): Promise<Feed<TransitDeparture> | null>
  matches(settings: Record<string, unknown>): Promise<Feed<Match> | null>
  releases(settings: Record<string, unknown>): Promise<Feed<Release> | null>
  twitch(
    settings: Record<string, unknown>
  ): Promise<{ feed: Feed<TwitchStream>; signedIn: boolean }>
  twitchLogin(): void // fenêtre de connexion de Twitch
  twitchLogout(): Promise<void>
  // --- Ma journée (src/main/journee.ts) : cache seulement, jamais de jeton ---
  journee(): Promise<JourneeState>
  onJournee(callback: (state: JourneeState) => void): () => void
  // Réseau, sur action seulement. Renvoient l'erreur à afficher, null si c'est fait.
  journeeLogin(address: string, email: string, password: string): Promise<string | null>
  journeeCheck(action: CheckAction, id: string, done: boolean): Promise<string | null>
  journeeRefresh(): Promise<void>
  journeeLogout(): Promise<void>
  // --- Point d'entrée local, agents Claude Code, micro ---
  bridgeStatus(): Promise<BridgeStatus>
  bridgeNewToken(): Promise<Settings> // nouveau jeton : les anciens scripts sont refusés
  tiles(): Promise<Tile[]>
  onTiles(callback: (tiles: Tile[]) => void): () => void
  tileRemove(id: string): void
  agents(): Promise<AgentSession[]>
  onAgents(callback: (sessions: AgentSession[]) => void): () => void
  agentForget(id: string): void
  call(): Promise<CallState>
  callMute(muted: boolean): Promise<CallState | null>
  // --- Étagère et téléphone ---
  shelf(): Promise<ShelfFile[]>
  shelfAdd(paths: string[]): Promise<number> // fichiers seulement ; renvoie le nombre ajouté
  shelfRemove(ids: string[]): Promise<void>
  shelfOpen(id: string): Promise<boolean>
  shelfShow(id: string): void // dans l'Explorateur
  shelfDrag(ids: string[]): void // pendant dragstart : vrai glisser de fichiers vers une autre app
  phoneState(): Promise<PhoneState>
  phoneStart(remote: boolean): Promise<PhoneState> // QR affiché : serveur local démarré
  phoneClose(): void // QR fermé : partage arrêté (le serveur reste pour une télécommande)
  phoneStop(): void // tout arrêter, télécommande comprise
  phoneRemote(remote: boolean): void // option Télécommande changée
  phonePair(code: string): Promise<boolean> // code à 4 chiffres affiché sur le téléphone
  // --- Chat Twitch (src/main/twitchChat.ts) ---
  twitchChatOpen(channel: string): Promise<string | null> // pseudo retenu ; null : refusé
  twitchChat(channel: string, version: number): Promise<TwitchChat | null> // null : pas ouvert
  twitchChatClose(channel: string): void
  // --- Presse-papiers complet ---
  clipboardCopy(id: string): Promise<boolean> // texte, image ou fichiers de l'historique
  clipboardPin(id: string, pinned: boolean): void
  clipboardOpen(id: string): void // lien de l'historique (http/https) ; Photon se cache
  clipboardDrag(id: string): void // à appeler pendant dragstart : image ou fichiers glissés
  // --- Accès rapides --- (src/main/quick.ts ; null : outil natif indisponible)
  quickState(): Promise<QuickState | null>
  quickRadio(radio: 'wifi' | 'bluetooth', on: boolean): Promise<QuickState | null>
  quickPower(mode: Exclude<PowerMode, 'other'>): Promise<QuickState | null>
  quickOpen(page: QuickPage): void // page des Paramètres de Windows ; Photon se cache
  // --- Widgets du lot 6 (caches lus en fond, aucun appel réseau ici) ---
  currencies(): Promise<Feed<CurrencyRates>>
  airQuality(settings: Record<string, unknown>): Promise<Feed<AirQuality> | null> // null : pas de ville
  place(settings: Record<string, unknown>): Promise<Feed<GeoPlace> | null> // null : pas de ville
  sites(settings: Record<string, unknown>): Promise<Feed<SiteStatus> | null> // null : aucun site
  // --- Notifications Windows ---
  // null : liste inchangée depuis `known` (version déjà reçue)
  winNotifications(known: number): Promise<WinNotifyState | null>
  winNotifyDismiss(ids: number[], alsoWindows: boolean): Promise<void>
  winNotifyOpen(id: number): Promise<boolean> // ouvre l'app qui l'a envoyée
  // --- Barre de jeu ---
  gameBarFps(): Promise<FpsState> // le compteur FPS peut-il marcher (droits) ?
  // --- Enregistrement d'écran ---
  recordState(): Promise<RecordState>
  recordSources(): Promise<RecordSource[]> // écrans et fenêtres, avec miniature (sur clic)
  // source : id de recordSources, null = écran sous la souris. Photon se cache s'il démarre.
  recordStart(source: string | null, options: RecordOptions): Promise<RecordState>
  recordStop(): Promise<RecordState>
  recordOpen(path: string | null): void // un enregistrement de la liste, null = le dossier
  onRecord(callback: (state: RecordState) => void): () => void
  // --- Tiroir web ---
  drawerOpen(url: string, mobile: boolean, bounds: DrawerBounds): void // http(s) seulement
  drawerBounds(bounds: DrawerBounds): void // place de la page dans le tiroir (px de la fenêtre)
  drawerCommand(command: DrawerCommand): void
  onDrawer(callback: (state: DrawerState) => void): () => void
  // --- Widgets sur le bureau (src/main/desk.ts) ---
  // Fenêtre de Photon : propose une place au bureau (taille actuelle de la carte, px) ; la
  // réponse arrive par onDeskPatch, comme les gestes faits dans les fenêtres épinglées.
  deskPin(id: string, width: number, height: number): void
  onDeskPatch(callback: (patch: DeskPatch) => void): () => void
  onBarPatch(callback: (patch: BarPatch) => void): () => void // --- bar --- geste fait dans la barre
  onShared(callback: (update: SharedUpdate) => void): () => void // donnée partagée enregistrée ailleurs
  // Fenêtre d'un widget épinglé seulement.
  deskWidget(): Promise<string | null>
  onDesk(callback: (event: DeskEvent) => void): () => void
  deskSave(settings: Record<string, unknown>): void
  deskResize(width: number, height: number, done: boolean): void
  deskUnpin(): void
  // --- Widgets externes (src/main/plugins.ts) ---
  plugins(): Promise<PluginInfo[]> // vide si le réglage est coupé
  pluginsOpen(): void // ouvre le dossier des plugins dans l'Explorateur
}

// État du serveur local (Réglages › Point d'entrée local).
export interface BridgeStatus {
  listening: boolean
  error: string | null // « Port 47615 déjà pris »
}

// --- Étagère et téléphone ---
export interface ShelfFile {
  id: string
  name: string
  path: string
  size: number // octets
  missing: boolean // fichier déplacé ou supprimé : grisé
  icon: string | null // data URL
}

export interface PhoneState {
  on: boolean // serveur lancé
  url: string // adresse du QR (contient le jeton)
  qr: string // QR code, data URL SVG
  sharing: boolean // QR ouvert : fichiers et appairage acceptés
  until: number // ms : fin du partage
  visits: number // pages ouvertes par un téléphone
  received: number // fichiers reçus
  pairing: number // téléphones qui attendent leur code
  remotes: number // télécommandes appairées actives
  error: string // dernier échec de démarrage ('' sinon)
}

// --- Chat Twitch (src/main/twitchChat.ts) : lecture seule, anonyme ---
export interface TwitchChatMessage {
  id: string
  login: string // pseudo en minuscules
  user: string // pseudo affiché
  color: string // '#rrggbb' choisi sur Twitch ; '' si aucun
  text: string
  action: boolean // « /me »
  badges: string[] // broadcaster, moderator, vip, subscriber, partner
}
export interface TwitchChat {
  state: 'connecting' | 'live' | 'error' // error : coupé, reconnexion en cours
  version: number
  messages?: TwitchChatMessage[] // absents si rien n'a changé depuis la version demandée
}

// --- Widgets sur le bureau ---
// Changement d'un widget épinglé, appliqué et enregistré par la fenêtre de Photon.
// desk : nouvelle place ; null : désépinglé. settings : réglages changés dans la fenêtre épinglée.
export interface DeskPatch {
  id: string
  desk?: Bounds | null
  settings?: Record<string, unknown>
  // Îlot › lecteur détaché : type de widget à épingler (id ignoré) ; celui du profil s'il y est,
  // sinon un nouveau, ajouté à la grille.
  add?: string
}

// Widget à afficher par une fenêtre épinglée (null : aucun, fenêtre cachée) et état à jour.
export interface DeskEvent {
  id: string | null
  state: AppState
}

export interface SharedUpdate {
  key: string
  value: unknown
}

// --- Accès rapides --- (src/main/quick.ts) ; null : lecture impossible
export type RadioState = 'on' | 'off' | 'none' // none : pas de carte, ou carte désactivée
export type PowerMode = 'eco' | 'balanced' | 'perf' | 'other' // other : mode personnalisé
export interface QuickState {
  wifi: RadioState | null
  bluetooth: RadioState | null
  night: boolean | null // lumière nocturne (lecture seule)
  power: PowerMode | null
  saver: boolean | null // économiseur de batterie ; null : pas de batterie
}
export type QuickPage = 'wifi' | 'bluetooth' | 'airplane' | 'night' | 'power' | 'saver' | 'dnd'

// Fenêtre des notifications de Photon (src/main/toast.ts, src/renderer/toast/).
export interface Toast {
  id: number
  source: string // NotifySource, 'always' ou 'test' : choisit l'icône et l'étiquette
  title: string
  body: string
  image: string | null // data: URL (pochette)
  actions: string[] // boutons, dans l'ordre
  sticky: boolean // reste jusqu'au clic (rappel, arrêt du PC)
  sound: number // volume du tintement, 0 = muet
  preset: SoundPreset // ambiance sonore de Photon
  still: boolean // « Réduire les animations »
}

// Thème résolu par l'interface (accent « auto » compris), repris par les notifications.
export interface ToastLook {
  accent: string
  onAccent: string
  radius: number
  font: string // famille du thème ('' = Satoshi, « file:… » = importée)
  weight: number
  scale: number
}

export interface ToastApi {
  onShow(callback: (toast: Toast) => void): () => void
  onLook(callback: (look: ToastLook) => void): () => void
  onHide(callback: (id: number) => void): () => void // carte retirée par Photon
  click(id: number, action: number): void // action -1 : la carte elle-même
  close(id: number): void // fermée, ou temps écoulé
  hover(inside: boolean): void // souris sur une carte : la fenêtre capte les clics
  empty(): void // plus aucune carte : la fenêtre se cache
}

// Compagnon de bureau (design/compagnon/SPEC.md). Coordonnées en pixels Electron de l'écran
// virtuel, les mêmes pour tous les calques : le corps passe d'un écran à l'autre sans saut.

// Bord du haut visible d'une fenêtre, ou sol d'un écran : là où le compagnon se pose.
export interface Platform {
  id: string // handle de la fenêtre, ou « sol:<id de l'écran> »
  win: string | null // handle de la fenêtre portée ; null pour le sol
  x1: number // segment visible [x1, x2] à la hauteur y
  x2: number
  y: number
  left: number // bord gauche de la fenêtre : le compagnon s'y accroche quand elle bouge
  screen: number // id Electron de l'écran
}

export interface CompanionScreen {
  id: number
  area: Bounds // zone de travail (sans la barre des tâches) : le calque la couvre
  busy: boolean // app en plein écran : le compagnon s'y cache
}

export interface CompanionWorld {
  screens: CompanionScreen[]
  platforms: Platform[] // segments visibles, fenêtres de la plus haute à la plus basse, sols à la fin
  active: string | null // handle de la fenêtre active
  cursor: { x: number; y: number }
  time: number // Date.now() de la lecture
}

// Lunettes : app de travail ou pomodoro ; béret : app de création.
export type CompanionWear = 'glasses' | 'beret'

export interface CompanionLook {
  accent: string
  onAccent: string
  reduceMotion: boolean // réglage de Photon ; le calque y ajoute celui de Windows
  size: number // diamètre du corps en pixels Electron (Réglages › Compagnon › Taille)
  roam: boolean // se balade de lui-même (Réglages › Compagnon), jamais pendant un pomodoro
  wear: CompanionWear | null // accessoire selon l'app active (life.ts)
  material: CompanionMaterial // matière du corps (Réglages › Compagnon)
  skin: CompanionSkin // forme du corps (Réglages › Compagnon)
  // Thème de Photon (comme ToastLook), absent tant que l'interface ne l'a pas envoyé.
  radius?: number
  font?: string
  weight?: number
  scale?: number
}

// Machine à états du corps (SPEC.md › Comportement) : Posé, Se déplace, Chute, Attrapé, Endormi,
// Caché.
export type BodyState = 'perched' | 'moving' | 'falling' | 'grabbed' | 'asleep' | 'hidden'

// Ce que le calque dit de son corps au processus principal : fréquence de lecture des fenêtres
// (rapide quand sa fenêtre bouge, arrêtée quand il dort ou est caché).
export interface CompanionBody {
  state: BodyState
  perch: string | null // id de la plateforme portée
  x: number // point de contact : milieu du bas du corps, posé sur la plateforme
  y: number
}

// Corps qui passe d'un calque à l'autre : de quoi reprendre le mouvement en cours.
export interface BodySnapshot extends CompanionBody {
  vx: number // vitesse en px/s
  vy: number
  target: string | null // id de la plateforme visée par un déplacement en cours
  hiddenUntil: number | null // « Se cacher 1 h » : Date.now() de la fin
  away?: boolean // en visite de lui-même : il ne rentre pas aussitôt arrivé
  move?: BodyMove // déplacement en cours, repris au même point par le calque suivant
}

// Saut, vol ou fondu en cours : seulement des nombres finis et kind, horloge de Date.now().
export interface BodyMove {
  kind: string // 'jump' | 'flight' | 'fade'
  t0: number // Date.now() du départ
  prep: number // ms d'anticipation avant de quitter le bord
  fromX: number // point de départ
  fromY: number
  offset: number // point visé : x - left de la fenêtre visée (BodySnapshot.target)
  duration: number // s en l'air
  dir: number // sens horizontal, -1 ou 1
  jumped: number // fondu : 1 s'il est déjà sur la cible
  vy0: number // saut : vitesse verticale de départ en px/s, 0 sinon
  y0: number // saut : hauteur de départ
  ty0: number // saut : hauteur de la cible au départ
  apex: number // saut : point le plus haut
}

export interface CompanionLayer {
  screen: number // id Electron de l'écran couvert
  area: Bounds // zone couverte, en coordonnées de l'écran virtuel
}

// Choix du menu du clic droit traités par le processus principal (les autres restent au calque).
// talk : ouvre la bulle ; new : nouvelle conversation ; photon : la reprend dans la barre Claude.
// mic : mode écoute ; hush : « Pas maintenant », il ne parle plus de lui-même pendant 2 h.
export type CompanionMenuAction = 'settings' | 'talk' | 'new' | 'photon' | 'mic' | 'hush'

// Modes proposés au compagnon : les trois, Bypass seulement pour la session (jamais au lancement).
export type CompanionMode = ClaudeMode

// État de la bulle (companion:bubble), envoyé à tous les calques ; seul celui du corps l'affiche.
export interface CompanionBubble {
  open: boolean
  available: boolean // claude.exe trouvé côté Windows
  busy: boolean // le compagnon attend ou écrit une réponse
  elsewhere: boolean // Claude répond déjà dans Photon : « Je réponds déjà dans Photon »
  mode: CompanionMode // mode de la session, revient au réglage à chaque lancement
  approval: ClaudeApproval | null // action en attente d'accord : la bulle montre la carte
  messages: ClaudeMessage[] // derniers messages de sa conversation (4 au plus), le dernier en cours
  conversation: string // id de sa conversation courante
  announce?: CompanionAnnounce | null // V3 · notification de Photon annoncée dans la bulle
  guide?: CompanionGuide | null // V6 · mode prof : étape montrée, repères sur l'écran
}

// V6 · étape du mode prof (outil etape). Coordonnées en pixels Electron de l'écran virtuel.
export interface CompanionGuide {
  id: number // nouveau à chaque étape montrée
  step: number
  total: number
  title: string
  text: string
  note: string // réponse à une question, ou ce qui n'a pas marché ; '' : rien
  keys: string[] // raccourci à faire (« Ctrl », « S »)
  marks: GuideMark[] // le principal d'abord
  click: boolean // un clic dans un repère passe à la suite
  checking: boolean // étape faite, Claude vérifie : repères retirés
}

export interface GuideMark {
  rect: Bounds
  label: string
  to: { x: number; y: number } | null // glisser-déposer : arrivée de la flèche
}

// V3 · notification annoncée par le compagnon : petite carte à la place de la saisie.
// own (V7) : phrase dite de lui-même (body seul), avec « Répondre » et « Pas maintenant ».
export interface CompanionAnnounce {
  title: string
  body: string
  own?: boolean
}

// V2 · émotions que Claude peut lui donner (outil emotion) : celles du Personnage, sans le sommeil.
export const COMPANION_EMOTIONS = [
  'neutral',
  'happy',
  'thinking',
  'surprised',
  'worried',
  'error',
  'curious',
  'love',
  'dizzy',
  'flip',
  'hello',
  'cheer'
] as const
export type CompanionEmotion = (typeof COMPANION_EMOTIONS)[number]

// V2 · geste demandé par Claude (companion:gesture), au seul calque du corps. Coordonnées en
// pixels Electron (DIP) de l'écran virtuel, comme WinInfo ; le calque les ramène aux siennes.
export type CompanionGesture =
  | { kind: 'goto'; x: number; y: number } // vole jusqu'à la plateforme la plus proche du point
  | { kind: 'point'; rect: Bounds } // désigne une zone : halo autour, il la regarde
  | { kind: 'emotion'; emotion: CompanionEmotion }

// V5 · musique de Photon qui joue (companion:music) : casque et danse.
export interface CompanionMusic {
  playing: boolean
  mic: boolean // mode écoute : le calque du corps écoute le micro en permanence
}

// Pont d'un calque du compagnon (src/preload/companion.ts) : window.companion, rien d'autre.
export interface CompanionApi {
  onLayer(callback: (layer: CompanionLayer) => void): () => void
  onWorld(callback: (world: CompanionWorld) => void): () => void
  onLook(callback: (look: CompanionLook) => void): () => void
  // Le compagnon arrive dans ce calque ; null : il apparaît (lancement, réactivé, écrans changés).
  onHandoff(callback: (body: BodySnapshot | null) => void): () => void
  onLeave(callback: () => void): () => void // il n'est plus dans ce calque (désactivé, écran parti)
  hover(inside: boolean): void // souris sur le corps ou le menu : le calque capte les clics (true renvoyé après chaque clic)
  body(body: CompanionBody): void // à chaque changement d'état ou de plateforme
  handoff(body: BodySnapshot): void // il sort de l'écran de ce calque
  menu(action: CompanionMenuAction): void
  // V1 · bulle
  onBubble(callback: (bubble: CompanionBubble) => void): () => void
  onSummon(callback: () => void): () => void // raccourci : il vient près du curseur (bulle déjà ouverte)
  open(open: boolean): void // clic sur le corps, Échap, fermeture au bout de 8 s
  focus(want: boolean): void // clic dans la bulle : le calque prend le clavier (false : le rend)
  // Refusé sans bruit si occupé : l'état de la bulle le dit. show : écran joint, mode prof.
  ask(text: string, show: boolean): void
  next(): void // V6 · mode prof : étape faite
  endGuide(): void // V6 · mode prof : arrêter le guide
  approve(id: string, allow: boolean): void
  mode(mode: CompanionMode): void
  stop(): void // interrompt la réponse du compagnon
  announceClick(): void // V3 · clic sur la notification annoncée : son action, puis la bulle se ferme
  // V2 · gestes
  onGesture(callback: (gesture: CompanionGesture) => void): () => void
  // V5 · musique de Photon : casque et danse
  onMusic(callback: (music: CompanionMusic) => void): () => void
}

declare global {
  interface Window {
    photon: PhotonApi
    toasts: ToastApi // fenêtre des notifications seulement
    companion: CompanionApi // calques du compagnon seulement
  }
}

// --- Enregistrement d'écran ---
export interface RecordSource {
  id: string // identifiant de desktopCapturer (« screen:… », « window:… »)
  name: string
  screen: boolean
  thumb: string // data: URL, '' si Windows n'en donne pas
}

export interface Recording {
  path: string
  name: string
  size: number // octets
  at: number // date de fin (ms)
}

export interface RecordOptions {
  sound: boolean // son du PC (loopback de Windows)
  mic: boolean // micro par défaut, mixé au son du PC
}

export interface RecordState {
  status: 'idle' | 'starting' | 'recording' | 'stopping'
  since: number | null // début de l'enregistrement (ms)
  source: string // nom de la source filmée
  error: string // dernier échec, '' sinon
  shortcut: string | null // raccourci global actif
  recent: Recording[] // les plus récents d'abord
}

// Fenêtre cachée qui filme (src/main/recorder.ts, src/renderer/recorder/) : window.recorder.
export interface RecorderApi {
  onStart(callback: (options: RecordOptions) => void): () => void
  onStop(callback: () => void): () => void
  started(): void
  chunk(data: Uint8Array): void // morceau du fichier, dans l'ordre
  done(): void // dernier morceau envoyé
  fail(message: string): void
}

// --- Tiroir web ---
export interface DrawerBounds {
  x: number
  y: number
  width: number
  height: number
  radius: number
}

export type DrawerCommand = 'back' | 'reload' | 'external' | 'close'

export interface DrawerState {
  open: boolean
  url: string
  title: string
  back: boolean // retour possible
  loading: boolean
}
