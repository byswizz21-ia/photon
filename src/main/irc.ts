// Lecture des lignes IRC du chat Twitch (IRCv3 avec tags) : calcul pur, sans réseau.
// « @color=#FF0000;display-name=Zerator :zerator!zerator@zerator.tmi.twitch.tv PRIVMSG #zerator :salut »
import type { TwitchChatMessage } from '../shared/api'

export interface IrcLine {
  tags: Record<string, string>
  prefix: string // « nick!user@host », ou '' sans préfixe
  command: string // PRIVMSG, PING, CLEARCHAT…
  params: string[] // le dernier peut contenir des espaces (après « : »)
}

const MAX_TEXT = 500
const COLOR = /^#[0-9a-f]{6}$/i
// Badges reconnus (les autres : abonnements de saison, prédictions… ignorés).
const BADGES = ['broadcaster', 'moderator', 'vip', 'subscriber', 'partner'] as const

// Valeur de tag échappée (« \s » = espace, « \: » = point-virgule…).
const unescapeTag = (value: string): string =>
  value.replace(/\\(.)?/g, (_, c?: string) =>
    c === 's' ? ' ' : c === ':' ? ';' : c === 'r' ? '\r' : c === 'n' ? '\n' : (c ?? '')
  )

export function parseIrc(raw: string): IrcLine | null {
  let rest = raw.replace(/\r?\n$/, '')
  const tags: Record<string, string> = {}
  if (rest.startsWith('@')) {
    const end = rest.indexOf(' ')
    if (end < 0) return null
    for (const pair of rest.slice(1, end).split(';')) {
      const eq = pair.indexOf('=')
      if (eq < 0) tags[pair] = ''
      else tags[pair.slice(0, eq)] = unescapeTag(pair.slice(eq + 1))
    }
    rest = rest.slice(end + 1).trimStart()
  }
  let prefix = ''
  if (rest.startsWith(':')) {
    const end = rest.indexOf(' ')
    if (end < 0) return null
    prefix = rest.slice(1, end)
    rest = rest.slice(end + 1).trimStart()
  }
  const trailing = rest.indexOf(' :')
  const head = trailing < 0 ? rest : rest.slice(0, trailing)
  const [command = '', ...params] = head.split(' ').filter(Boolean)
  if (trailing >= 0) params.push(rest.slice(trailing + 2))
  if (!command) return null
  return { tags, prefix, command: command.toUpperCase(), params }
}

// PRIVMSG → message affichable ; null pour toute autre commande.
export function chatMessage(line: IrcLine): TwitchChatMessage | null {
  if (line.command !== 'PRIVMSG') return null
  const login = line.prefix.split('!')[0] ?? ''
  let text = line.params[1] ?? ''
  // « /me salue » arrive en « \x01ACTION salue\x01 ».
  const action = text.startsWith('\x01ACTION ') && text.endsWith('\x01')
  if (action) text = text.slice(8, -1)
  const color = line.tags['color'] ?? ''
  const badges = (line.tags['badges'] ?? '')
    .split(',')
    .map((badge) => badge.split('/')[0] ?? '')
    .filter((badge): badge is (typeof BADGES)[number] =>
      (BADGES as readonly string[]).includes(badge)
    )
  return {
    id: line.tags['id'] || `${login}-${Date.now()}-${Math.random()}`,
    login,
    user: (line.tags['display-name'] || login).slice(0, 40),
    color: COLOR.test(color) ? color : '',
    text: text.slice(0, MAX_TEXT),
    action,
    badges
  }
}
