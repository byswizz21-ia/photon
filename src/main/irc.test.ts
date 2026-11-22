import { expect, test } from 'vitest'
import { chatMessage, parseIrc } from './irc'

const PRIVMSG =
  '@badge-info=subscriber/8;badges=moderator/1,subscriber/6,glhf-pledge/1;color=#1E90FF;display-name=Zera\\sToR;id=abc-1;tmi-sent-ts=1 :zerator!zerator@zerator.tmi.twitch.tv PRIVMSG #zerator :salut : tout le monde'

test('tags échappés, préfixe, commande et dernier paramètre avec espaces', () => {
  const line = parseIrc(PRIVMSG)!
  expect(line.command).toBe('PRIVMSG')
  expect(line.prefix).toBe('zerator!zerator@zerator.tmi.twitch.tv')
  expect(line.tags['display-name']).toBe('Zera ToR')
  expect(line.params).toEqual(['#zerator', 'salut : tout le monde'])
})

test('PING sans tags ni préfixe', () => {
  expect(parseIrc('PING :tmi.twitch.tv\r\n')).toEqual({
    tags: {},
    prefix: '',
    command: 'PING',
    params: ['tmi.twitch.tv']
  })
})

test('lignes vides ou tronquées : null', () => {
  expect(parseIrc('')).toBeNull()
  expect(parseIrc('@a=b')).toBeNull()
  expect(parseIrc(':seulement-un-prefixe')).toBeNull()
})

test('PRIVMSG → message : couleur, badges connus, id', () => {
  expect(chatMessage(parseIrc(PRIVMSG)!)).toEqual({
    id: 'abc-1',
    login: 'zerator',
    user: 'Zera ToR',
    color: '#1E90FF',
    text: 'salut : tout le monde',
    action: false,
    badges: ['moderator', 'subscriber']
  })
})

test('/me, couleur absente ou invalide', () => {
  const message = chatMessage(
    parseIrc('@color=red;id=2 :bob!bob@bob.tmi.twitch.tv PRIVMSG #a :\x01ACTION danse\x01')!
  )!
  expect(message).toMatchObject({ user: 'bob', color: '', text: 'danse', action: true, badges: [] })
})

test('autre commande que PRIVMSG : pas de message', () => {
  expect(chatMessage(parseIrc(':tmi.twitch.tv 001 justinfan1 :Welcome, GLHF!')!)).toBeNull()
})
