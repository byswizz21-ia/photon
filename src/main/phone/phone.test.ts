import { expect, test } from 'vitest'
import { appName, launcherApps, parseAction } from './actions'
import { attachment, numbered, safeName } from './names'
import { isPrivateIPv4, parseProfiles, pickNetwork } from './network'
import { newToken, Pairing, sameToken } from './pairing'

test('noms reçus : jamais de chemin ni de nom interdit', () => {
  expect(safeName('..\\..\\Windows\\system32\\evil.dll')).toBe('evil.dll')
  expect(safeName('../../etc/passwd')).toBe('passwd')
  expect(safeName('..')).toBe('fichier')
  expect(safeName('')).toBe('fichier')
  expect(safeName('  .cache. ')).toBe('cache')
  expect(safeName('a<b>c:d"e|f?g*h\u0000.txt')).toBe('a_b_c_d_e_f_g_h_.txt')
  expect(safeName('CON')).toBe('_CON')
  expect(safeName('nul.txt')).toBe('_nul.txt')
  expect(safeName('com1.jpg')).toBe('_com1.jpg')
  expect(safeName('console.txt')).toBe('console.txt')
  expect(safeName('nul .txt')).toBe('_nul .txt')
  expect(safeName('CONOUT$')).toBe('_CONOUT$')
  expect(safeName('photo\u202Egpj.exe')).toBe('photo_gpj.exe')
  expect(safeName('Photo été.jpg')).toBe('Photo été.jpg')
  const long = safeName(`${'a'.repeat(300)}.jpeg`)
  expect(long).toHaveLength(150)
  expect(long.endsWith('.jpeg')).toBe(true)
})

test('noms numérotés et en-tête de téléchargement', () => {
  expect(numbered('photo.jpg', 1)).toBe('photo.jpg')
  expect(numbered('photo.jpg', 2)).toBe('photo (2).jpg')
  expect(numbered('README', 3)).toBe('README (3)')
  expect(numbered('.env', 2)).toBe('.env (2)')
  expect(attachment('été "1".pdf')).toBe(
    `attachment; filename="_t_ _1_.pdf"; filename*=UTF-8''%C3%A9t%C3%A9%20%221%22.pdf`
  )
  expect(attachment("l'an (2).txt")).toContain("filename*=UTF-8''l%27an%20%282%29.txt")
})

test('jetons : longs, uniques, comparés exactement', () => {
  const token = newToken()
  expect(token).toMatch(/^[\w-]{32}$/) // 24 octets = 192 bits
  expect(newToken()).not.toBe(token)
  expect(sameToken(token, token)).toBe(true)
  expect(sameToken(token.slice(0, -1), token)).toBe(false)
  expect(sameToken(`${token.slice(0, -1)}x`, token)).toBe(token.endsWith('x'))
})

test('appairage : session seulement après le bon code tapé côté PC', () => {
  let now = 0
  const pairing = new Pairing(() => now)
  const asked = pairing.request()!
  expect(asked.code).toMatch(/^\d{4}$/)
  expect(pairing.status(asked.id)).toEqual({ state: 'pending' })
  expect(pairing.use('n’importe quoi')).toBe(false)
  const wrong = asked.code === '0000' ? '0001' : '0000'
  expect(pairing.approve(wrong)).toBe(false)
  expect(pairing.approve(asked.code)).toBe(true)
  const status = pairing.status(asked.id)
  expect(status.state).toBe('paired')
  const session = status.state === 'paired' ? status.session : ''
  expect(pairing.status(asked.id)).toEqual({ state: 'gone' }) // remise une seule fois
  expect(pairing.use(session)).toBe(true)
  expect(pairing.active()).toBe(1)
  now += 14 * 60_000
  expect(pairing.use(session)).toBe(true) // prolongée
  now += 16 * 60_000
  expect(pairing.use(session)).toBe(false) // expirée
  expect(pairing.active()).toBe(0)
})

test('appairage : demandes bornées, expirées, annulées après 5 codes faux', () => {
  let now = 0
  const pairing = new Pairing(() => now)
  const first = pairing.request()!
  pairing.request()
  pairing.request()
  expect(pairing.request()).toBeNull()
  expect(pairing.pending()).toBe(3)
  now += 3 * 60_000
  expect(pairing.status(first.id)).toEqual({ state: 'gone' })
  expect(pairing.pending()).toBe(0)
  const asked = pairing.request()!
  const others = ['0000', '1111', '2222', '3333', '4444', '5555'].filter((c) => c !== asked.code)
  for (const code of others.slice(0, 5)) expect(pairing.approve(code)).toBe(false)
  expect(pairing.status(asked.id)).toEqual({ state: 'gone' })
  expect(pairing.approve(asked.code)).toBe(false)
  pairing.request()
  pairing.clear()
  expect(pairing.pending()).toBe(0)
})

test('réseau : IPv4 privée, jamais un réseau Public', () => {
  expect(isPrivateIPv4('192.168.1.20')).toBe(true)
  expect(isPrivateIPv4('10.0.0.5')).toBe(true)
  expect(isPrivateIPv4('172.20.1.1')).toBe(true)
  expect(isPrivateIPv4('172.32.1.1')).toBe(false)
  expect(isPrivateIPv4('169.254.3.3')).toBe(false)
  expect(isPrivateIPv4('8.8.8.8')).toBe(false)
  expect(isPrivateIPv4('192.168.1')).toBe(false)
  const wifi = { alias: 'Wi-Fi', category: 'Private', connectivity: 'Internet', ip: '192.168.1.20' }
  const wsl = {
    alias: 'vEthernet',
    category: 'Public',
    connectivity: 'NoTraffic',
    ip: '172.20.1.1'
  }
  expect(pickNetwork([wsl, wifi])).toEqual({ ok: true, ip: '192.168.1.20', alias: 'Wi-Fi' })
  expect(pickNetwork([{ ...wifi, category: 'Public' }]).ok).toBe(false)
  expect(pickNetwork([{ ...wifi, ip: '82.1.2.3' }]).ok).toBe(false)
  expect(pickNetwork([]).ok).toBe(false)
  expect(parseProfiles(JSON.stringify(wifi))).toEqual([wifi])
  expect(parseProfiles(JSON.stringify([wifi, { alias: 1 }]))).toEqual([wifi])
  expect(parseProfiles('pas du json')).toEqual([])
})

test('télécommande : liste blanche stricte', () => {
  expect(parseAction({ action: 'music:toggle' })).toEqual({ action: 'music:toggle' })
  expect(parseAction({ action: 'volume:up', extra: 'rm -rf' })).toEqual({ action: 'volume:up' })
  expect(parseAction({ action: 'launch', app: 2 })).toEqual({ action: 'launch', app: 2 })
  expect(parseAction({ action: 'launch', app: 'C:\\Windows\\cmd.exe' })).toBeNull()
  expect(parseAction({ action: 'launch', app: -1 })).toBeNull()
  expect(parseAction({ action: 'launch', app: 1.5 })).toBeNull()
  expect(parseAction({ action: 'launch' })).toBeNull()
  expect(parseAction({ action: 'shell', command: 'calc' })).toBeNull()
  expect(parseAction({ action: 'toString' })).toBeNull()
  expect(parseAction(null)).toBeNull()
  expect(parseAction('music:toggle')).toBeNull()
})

test('télécommande : apps du Lanceur sans doublon', () => {
  const widgets = [
    { type: 'launcher', settings: { apps: ['C:\\A\\Discord.lnk', 'c:\\a\\discord.lnk', 3] } },
    { type: 'clock', settings: { apps: ['C:\\x.exe'] } },
    { type: 'launcher', settings: { apps: ['C:\\B\\Spotify.exe'] } },
    { type: 'launcher', settings: {} }
  ]
  expect(launcherApps(widgets)).toEqual(['C:\\A\\Discord.lnk', 'C:\\B\\Spotify.exe'])
  expect(appName('C:\\A\\Discord.lnk')).toBe('Discord')
  expect(appName('D:\\Jeux\\')).toBe('Jeux')
})
