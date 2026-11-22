import { afterEach, expect, test, vi } from 'vitest'

vi.mock('electron', () => ({}))
vi.mock('../../assets/icon.ico?asset', () => ({ default: '' }))
vi.mock('./feeds', () => ({ backgroundFeed: () => ({}), FeedError: Error }))
const { ChatConnection } = await import('./twitchChat')
type Socket = import('./twitchChat').Socket

// Faux WebSocket : garde ce qui est envoyé, le test déclenche les évènements.
class FakeSocket implements Socket {
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []
  closed = false
  send(data: string): void {
    this.sent.push(data)
  }
  close(): void {
    this.closed = true
    this.onclose?.()
  }
}

function setup(): { chat: InstanceType<typeof ChatConnection>; sockets: FakeSocket[] } {
  const sockets: FakeSocket[] = []
  const chat = new ChatConnection('zerator', () => {
    const socket = new FakeSocket()
    sockets.push(socket)
    return socket
  })
  return { chat, sockets }
}

const msg = (id: string, login = 'bob', text = 'yo'): string =>
  `@id=${id};color=#ff0000 :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #zerator :${text}`

afterEach(() => {
  vi.useRealTimers()
})

test('connexion anonyme : tags demandés, pseudo justinfan, salon rejoint', () => {
  const { sockets } = setup()
  sockets[0]!.onopen?.()
  expect(sockets[0]!.sent[0]).toBe('CAP REQ :twitch.tv/tags twitch.tv/commands')
  expect(sockets[0]!.sent[1]).toMatch(/^NICK justinfan\d+$/)
  expect(sockets[0]!.sent[2]).toBe('JOIN #zerator')
})

test('PING → PONG, ROOMSTATE → en direct, plusieurs lignes par trame', () => {
  const { chat, sockets } = setup()
  sockets[0]!.onmessage?.({
    data: 'PING :tmi.twitch.tv\r\n@room-id=1 :tmi.twitch.tv ROOMSTATE #zerator\r\n'
  })
  expect(sockets[0]!.sent).toContain('PONG :tmi.twitch.tv')
  expect(chat.state).toBe('live')
})

test('200 messages au plus, les plus récents ; version qui change', () => {
  const { chat } = setup()
  const before = chat.version
  for (let i = 0; i < 250; i++) chat.line(msg(String(i)))
  expect(chat.messages).toHaveLength(200)
  expect(chat.messages[0]!.id).toBe('50')
  expect(chat.version).toBeGreaterThan(before)
})

test('messages supprimés (CLEARMSG) et utilisateur exclu (CLEARCHAT)', () => {
  const { chat } = setup()
  chat.line(msg('1', 'bob'))
  chat.line(msg('2', 'alice'))
  chat.line(msg('3', 'bob'))
  chat.line('@target-msg-id=2 :tmi.twitch.tv CLEARMSG #zerator :yo')
  expect(chat.messages.map((m) => m.id)).toEqual(['1', '3'])
  chat.line(':tmi.twitch.tv CLEARCHAT #zerator :bob')
  expect(chat.messages).toEqual([])
})

test('coupure : reconnexion après une attente croissante ; fermeture : plus rien', () => {
  vi.useFakeTimers()
  const { chat, sockets } = setup()
  sockets[0]!.close()
  expect(chat.state).toBe('error')
  vi.advanceTimersByTime(999)
  expect(sockets).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(sockets).toHaveLength(2)
  sockets[1]!.close()
  vi.advanceTimersByTime(1_000)
  expect(sockets).toHaveLength(2) // 2e essai : 2 s
  vi.advanceTimersByTime(1_000)
  expect(sockets).toHaveLength(3)
  chat.close()
  expect(sockets[2]!.closed).toBe(true)
  vi.advanceTimersByTime(60_000)
  expect(sockets).toHaveLength(3)
})

test('RECONNECT du serveur : nouvelle connexion sans attendre plus d’une seconde', () => {
  vi.useFakeTimers()
  const { sockets } = setup()
  sockets[0]!.onmessage?.({ data: ':tmi.twitch.tv RECONNECT' })
  expect(sockets[0]!.closed).toBe(true)
  vi.advanceTimersByTime(1_000)
  expect(sockets).toHaveLength(2)
})
