import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, expect, test, vi } from 'vitest'
import { dayKey } from '../shared/day'

const dir = mkdtempSync(join(tmpdir(), 'photon-journee-'))
const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const sent = vi.fn()
let canEncrypt = true
const flip = (b: Buffer): Buffer => Buffer.from(b.map((x) => x ^ 0x5a)) // faux chiffrement

vi.mock('electron', () => ({
  app: { getPath: () => dir },
  net: { fetch: (url: string, init: RequestInit) => fetch(url, init) },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => canEncrypt,
    encryptStringAsync: async (text: string) => flip(Buffer.from(text)),
    decryptStringAsync: async (b: Buffer) => ({ result: flip(b).toString() })
  }
}))
vi.mock('./window', () => ({ send: (...args: unknown[]) => sent(...args), isVisible: () => false }))
vi.mock('./feeds', () => ({ backgroundFeed: () => ({ reset: () => undefined }) }))

// Écritures en cours du module actuel (start en charge un neuf, avec son propre store).
const allWrites = async (): Promise<unknown> => (await import('./store')).allWrites()
const file = (name: string): string => join(dir, 'cap', name)
const CAP = 'https://mon-cap.example'

const jour = (done = false) => ({
  version: 1,
  date: dayKey(new Date()),
  blocks: [],
  overflow: [],
  tasks: [],
  habits: [{ id: 'h1', title: 'Lire', done, month_pct: null, streak: 0 }],
  tasks_pct: null
})
const reply = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status })

// Faux Cap : jetons tournants, chaque jeton de renouvellement ne sert qu'une fois.
let n = 0
let life = 3600 // secondes
let refuseAccess = false
const offline = new TypeError('net::ERR_INTERNET_DISCONNECTED')
const cap = async (url: string, init: RequestInit): Promise<Response> => {
  const body = init.body ? JSON.parse(init.body as string) : null
  if (url === `${CAP}/api/session`) {
    if (body.password ? body.password !== 'bon' : body.refresh_token !== `refresh-${n}`)
      return reply({ error: 'refusé' }, 401)
    n++
    return reply({
      access_token: `access-${n}`,
      refresh_token: `refresh-${n}`,
      expires_at: Date.now() / 1000 + life
    })
  }
  const auth = (init.headers as Record<string, string>)['Authorization']
  if (refuseAccess || auth !== `Bearer access-${n}`) return reply({ error: 'refusé' }, 401)
  return reply(jour(body?.done))
}
const calls = (path: string): number =>
  fetch.mock.calls.filter(([url]) => url.endsWith(path)).length

// Module neuf, comme après un redémarrage de Photon ; les fichiers restent.
async function start(): Promise<typeof import('./journee')> {
  await allWrites()
  vi.resetModules()
  const module = await import('./journee')
  await module.loadJournee()
  return module
}

beforeEach(async () => {
  await allWrites()
  rmSync(join(dir, 'cap'), { recursive: true, force: true })
  fetch.mockReset().mockImplementation(cap)
  sent.mockReset()
  n = 0
  life = 3600
  refuseAccess = false
  canEncrypt = true
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test('connexion : jetons chiffrés, jamais envoyés à l’interface, journée relue au redémarrage', async () => {
  const a = await start()
  expect(await a.journeeLogin(CAP, 'moi@mon-cap.example', 'faux')).toBe(
    'Email ou mot de passe refusé'
  )
  expect(existsSync(file('session.json'))).toBe(false)
  expect(await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')).toBeNull()
  await a.journeeRefresh()
  const saved = readFileSync(file('session.json'), 'utf8')
  const secret = Buffer.from(JSON.parse(saved).secret, 'base64').toString()
  expect(saved + secret).not.toMatch(/access-|refresh-|bon/)
  expect(JSON.stringify([sent.mock.calls, a.journee()])).not.toMatch(/access-|refresh-|"bon"/)

  fetch.mockClear()
  const b = await start()
  expect(b.journee()).toMatchObject({ connected: true, url: CAP, error: null, day: jour() })
  expect(fetch).not.toHaveBeenCalled()
})

test('jeton bientôt fini : un seul renouvellement pour des demandes simultanées, nouveau gardé', async () => {
  const a = await start()
  life = 30
  await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')
  life = 3600
  await Promise.all([a.journeeRefresh(), a.journeeRefresh(), a.journeeRefresh()])
  expect(calls('/api/session')).toBe(2) // connexion, puis un renouvellement
  expect(calls('/api/jour')).toBe(3)

  const b = await start()
  await b.journeeRefresh() // le jeton enregistré est bien le dernier
  expect(b.journee()).toMatchObject({ connected: true, error: null })
})

test('401 : un renouvellement et un seul nouvel essai', async () => {
  const a = await start()
  await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')
  refuseAccess = true
  await a.journeeRefresh()
  expect(calls('/api/session')).toBe(2)
  expect(calls('/api/jour')).toBe(2)
  expect(a.journee()).toMatchObject({ connected: true, error: 'Cap a répondu 401' })
})

test('réseau coupé ou panne de Cap pendant le renouvellement : toujours connecté', async () => {
  const a = await start()
  life = 30
  await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')
  fetch.mockRejectedValue(offline)
  await a.journeeRefresh()
  expect(a.journee()).toMatchObject({ connected: true, error: 'Hors ligne' })
  fetch.mockImplementation(async () => reply({}, 503))
  await a.journeeRefresh()
  expect(a.journee()).toMatchObject({ connected: true, error: 'Cap a répondu 503' })
  fetch.mockImplementation(cap)
  await a.journeeRefresh()
  expect(a.journee()).toMatchObject({ connected: true, error: null })
})

test('renouvellement refusé : déconnecté, fichiers effacés', async () => {
  const a = await start()
  await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')
  await a.journeeRefresh()
  n = 99 // session fermée côté Cap
  await a.journeeRefresh()
  expect(a.journee()).toMatchObject({
    connected: false,
    day: null,
    error: 'Session expirée : reconnecte-toi'
  })
  await a.journeeLogout()
  for (const name of ['session.json', 'session.json.bak', 'jour.json', 'jour.json.bak'])
    expect(existsSync(file(name))).toBe(false)
})

test('déconnexion pendant une lecture : la réponse en retard est ignorée', async () => {
  const a = await start()
  await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')
  let answer: (response: Response) => void = () => undefined
  fetch.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
  const reading = a.journeeRefresh()
  await vi.waitFor(() => expect(calls('/api/jour')).toBe(1))
  await a.journeeLogout()
  answer(reply(jour()))
  await reading
  await allWrites()
  expect(a.journee()).toMatchObject({ connected: false, day: null, error: null })
  expect(existsSync(file('jour.json'))).toBe(false)
})

test('cocher : journée renvoyée gardée ; hors ligne ou réponse illisible, rien ne change', async () => {
  const a = await start()
  await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')
  await a.journeeRefresh()
  expect(await a.journeeCheck('habit', 'inconnu', true)).toBe('Action refusée')
  expect(await a.journeeCheck('habit', 'h1', true)).toBeNull()
  expect(a.journee().day?.habits[0]?.done).toBe(true)
  fetch.mockImplementation(async () => reply({ version: 1 }))
  expect(await a.journeeCheck('habit', 'h1', false)).toMatch(/illisible.*annulée/)
  fetch.mockRejectedValue(offline)
  expect(await a.journeeCheck('habit', 'h1', false)).toMatch(/Hors ligne.*annulée/)
  expect(a.journee().day?.habits[0]?.done).toBe(true)
})

test('chiffrement indisponible : connecté, mais aucun jeton écrit', async () => {
  canEncrypt = false
  const a = await start()
  expect(await a.journeeLogin(CAP, 'moi@mon-cap.example', 'bon')).toBeNull()
  expect(a.journee()).toMatchObject({ connected: true, remembered: false })
  expect(existsSync(file('session.json'))).toBe(false)
})
