// Chat Twitch du widget Twitch, en lecture seule : IRC par WebSocket, anonyme (pseudo
// « justinfan<n> », aucun jeton). Ici et pas dans l'interface : la CSP de Photon interdit le réseau
// au renderer. Connexion seulement quand le widget ouvre un chat (Photon visible), coupée quand
// il le ferme, quand Photon est caché, ou si plus personne ne le lit depuis 15 s (garde-fou).
import type { TwitchChat, TwitchChatMessage } from '../shared/api'
import { chatMessage, parseIrc } from './irc'
import { parseChannels } from './twitch'

const URL = 'wss://irc-ws.chat.twitch.tv:443'
const MAX_MESSAGES = 200
const MAX_CHATS = 4
const IDLE_MS = 15_000 // plus lu depuis : coupé
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000] // attente avant de se reconnecter

// Ce que la connexion utilise d'un WebSocket (remplaçable dans les tests).
export interface Socket {
  onopen: (() => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
  send(data: string): void
  close(): void
}

export class ChatConnection {
  messages: TwitchChatMessage[] = []
  state: TwitchChat['state'] = 'connecting'
  version = 0 // change à chaque modification de la liste ou de l'état
  users = 1 // widgets qui lisent ce chat
  readAt = Date.now()
  private socket: Socket | null = null
  private retries = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private closed = false

  constructor(
    readonly channel: string,
    private readonly connect: (url: string) => Socket = (url) =>
      new WebSocket(url) as unknown as Socket // mêmes champs, évènements ignorés
  ) {
    this.open()
  }

  private open(): void {
    const socket = this.connect(URL)
    this.socket = socket
    socket.onopen = () => {
      socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
      socket.send(`NICK justinfan${10_000 + Math.floor(Math.random() * 89_999)}`)
      socket.send(`JOIN #${this.channel}`)
    }
    socket.onmessage = (event) => {
      if (typeof event.data === 'string') for (const raw of event.data.split('\r\n')) this.line(raw)
    }
    socket.onerror = () => socket.close()
    socket.onclose = () => {
      if (this.socket !== socket || this.closed) return
      this.socket = null
      this.setState('error')
      const wait = RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)]!
      this.timer = setTimeout(() => this.open(), wait)
    }
  }

  // Une ligne reçue du serveur.
  line(raw: string): void {
    const line = parseIrc(raw)
    if (!line) return
    switch (line.command) {
      case 'PING':
        this.socket?.send(`PONG :${line.params[0] ?? 'tmi.twitch.tv'}`)
        return
      case 'RECONNECT': // le serveur va redémarrer : nouvelle connexion tout de suite
        this.retries = 0
        this.socket?.close()
        return
      case 'ROOMSTATE': // envoyé juste après l'entrée dans le salon
        this.retries = 0
        this.setState('live')
        return
      case 'CLEARCHAT': {
        // Messages d'un utilisateur (banni / exclu), ou tout le salon.
        const login = line.params[1]
        this.remove((m) => !login || m.login === login)
        return
      }
      case 'CLEARMSG': {
        const id = line.tags['target-msg-id']
        this.remove((m) => m.id === id)
        return
      }
    }
    const message = chatMessage(line)
    if (!message) return
    this.messages = [...this.messages, message].slice(-MAX_MESSAGES)
    this.version++
  }

  private remove(drop: (message: TwitchChatMessage) => boolean): void {
    const kept = this.messages.filter((m) => !drop(m))
    if (kept.length === this.messages.length) return
    this.messages = kept
    this.version++
  }

  private setState(state: TwitchChat['state']): void {
    if (this.state === state) return
    this.state = state
    this.version++
  }

  close(): void {
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
    const socket = this.socket
    this.socket = null
    socket?.close()
  }
}

const chats = new Map<string, ChatConnection>()
let sweeper: ReturnType<typeof setInterval> | null = null

function drop(channel: string): void {
  chats.get(channel)?.close()
  chats.delete(channel)
  if (!chats.size && sweeper) {
    clearInterval(sweeper)
    sweeper = null
  }
}

const channelOf = (raw: unknown): string | null =>
  typeof raw === 'string' ? (parseChannels(raw)[0] ?? null) : null

// Le widget ouvre le chat d'une chaîne (pseudo ou adresse twitch.tv) ; renvoie le pseudo retenu.
export function twitchChatOpen(raw: unknown): string | null {
  const channel = channelOf(raw)
  if (!channel) return null
  const chat = chats.get(channel)
  if (chat) {
    chat.users++
    chat.readAt = Date.now()
    return channel
  }
  if (chats.size >= MAX_CHATS) return null
  chats.set(channel, new ChatConnection(channel))
  sweeper ??= setInterval(() => {
    for (const [name, c] of chats) if (Date.now() - c.readAt > IDLE_MS) drop(name)
  }, IDLE_MS / 3)
  return channel
}

// Messages du chat, seulement s'ils ont changé depuis `version` ; null si le chat n'est pas ouvert.
export function twitchChat(raw: unknown, version: unknown): TwitchChat | null {
  const channel = channelOf(raw)
  const chat = channel ? chats.get(channel) : undefined
  if (!chat) return null
  chat.readAt = Date.now()
  return chat.version === version
    ? { state: chat.state, version: chat.version }
    : { state: chat.state, version: chat.version, messages: chat.messages }
}

export function twitchChatClose(raw: unknown): void {
  const channel = channelOf(raw)
  const chat = channel ? chats.get(channel) : undefined
  if (chat && --chat.users <= 0) drop(chat.channel)
}
