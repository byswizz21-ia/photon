// Serveur du téléphone en vrai (HTTP sur 127.0.0.1) : réseau, étagère et actions simulés.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'photon-phone-test-'))
const shared = join(dir, 'partagé.txt')
writeFileSync(shared, 'bonjour')
const added: string[][] = []

vi.mock('electron', () => ({ app: { getPath: () => dir } }))
vi.mock('./network', () => ({
  localNetwork: async () => ({ ok: true, ip: '127.0.0.1', alias: 'test' })
}))
vi.mock('../shelf', () => ({
  shelfFiles: async () => [{ id: 'a1', path: shared, name: 'partagé.txt', size: 7, added: 0 }],
  shelfAdd: async (paths: string[]) => void added.push(paths)
}))
vi.mock('./remote', () => ({
  remoteApps: () => ['Bloc-notes'],
  runRemote: async (command: { action: string }) => `fait : ${command.action}`
}))
const { phoneClose, phonePair, phoneStart, phoneStop } = await import('./server')

afterAll(() => phoneStop())

interface Reply {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: string
}

function http(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { method: options.method ?? 'GET', headers: options.headers },
      (res) => {
        let body = ''
        res.on('data', (chunk) => (body += String(chunk)))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }))
      }
    )
    req.on('error', reject)
    req.end(options.body)
  })
}

test('partage : jeton, fichiers de l’étagère seulement, envoi sans écrasement', async () => {
  const state = await phoneStart(false)
  expect(state.on && state.sharing).toBe(true)
  expect(state.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[\w-]{32}\/$/)
  expect(state.qr).toMatch(/^data:image\/svg\+xml;base64,/)
  const base = state.url
  const origin = new URL(base).origin

  expect((await http(`${origin}/`)).status).toBe(404)
  expect((await http(`${origin}/${'x'.repeat(32)}/api/files`)).status).toBe(404)
  expect((await http(base, { headers: { Host: 'evil.example' } })).status).toBe(400)
  expect((await http(base.slice(0, -1))).status).toBe(301)

  const page = await http(base)
  expect(page.status).toBe(200)
  expect(page.headers['content-security-policy']).toContain("script-src 'nonce-")
  expect(page.body).toContain('Envoyer vers le PC')
  expect(page.body).not.toContain('Télécommande</button>') // option désactivée

  expect(JSON.parse((await http(`${base}api/files`)).body)).toEqual([
    { id: 'a1', name: 'partagé.txt', size: 7 }
  ])
  const file = await http(`${base}files/a1`)
  expect(file.body).toBe('bonjour')
  expect(file.headers['content-disposition']).toContain("filename*=UTF-8''partag%C3%A9.txt")
  expect((await http(`${base}files/..%2F..%2Fwindows`)).status).toBe(404)

  const send = (name: string, body: string): Promise<Reply> =>
    http(`${base}upload`, {
      method: 'POST',
      headers: { 'X-File-Name': encodeURIComponent(name), 'Content-Length': String(body.length) },
      body
    })
  expect((await send('../../evil.txt', 'un')).status).toBe(200)
  expect((await send('..\\evil.txt', 'deux')).status).toBe(200)
  expect(readFileSync(join(dir, 'Photon', 'evil.txt'), 'utf8')).toBe('un')
  expect(readFileSync(join(dir, 'Photon', 'evil (2).txt'), 'utf8')).toBe('deux')
  expect(added).toEqual([[join(dir, 'Photon', 'evil.txt')], [join(dir, 'Photon', 'evil (2).txt')]])
  expect((await http(`${base}api/remote`)).status).toBe(401)

  phoneClose() // QR fermé sans télécommande : serveur arrêté
  await expect(http(`${base}api/files`)).rejects.toThrow()
})

test('télécommande : appairage par code, liste blanche, survit au QR fermé', async () => {
  const base = (await phoneStart(true)).url
  const remote = (session: string, body?: object): Promise<Reply> =>
    http(`${base}api/remote`, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Photon-Session': session, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    })
  expect((await remote('rien')).status).toBe(401)

  const { id, code } = JSON.parse((await http(`${base}api/pair`, { method: 'POST' })).body)
  expect(code).toMatch(/^\d{4}$/)
  expect(JSON.parse((await http(`${base}api/pair/${id}`)).body)).toEqual({ state: 'pending' })
  expect(phonePair(code === '0000' ? '0001' : '0000')).toBe(false)
  expect(phonePair('12a4')).toBe(false)
  expect(phonePair(code)).toBe(true)
  const status = JSON.parse((await http(`${base}api/pair/${id}`)).body)
  expect(status.state).toBe('paired')

  expect(JSON.parse((await remote(status.session)).body)).toEqual({ apps: ['Bloc-notes'] })
  const shell = await remote(status.session, { action: 'shell', command: 'calc' })
  expect(shell.status).toBe(400)
  const up = await remote(status.session, { action: 'volume:up' })
  expect(JSON.parse(up.body)).toEqual({ message: 'fait : volume:up' })

  phoneClose() // télécommande active : le serveur reste, fichiers et appairage fermés
  expect((await http(`${base}api/files`)).status).toBe(403)
  expect((await http(`${base}api/pair`, { method: 'POST' })).status).toBe(403)
  expect((await remote(status.session, { action: 'music:toggle' })).status).toBe(200)

  phoneStop()
  await expect(http(base)).rejects.toThrow()
})

test('QR fermé pendant le démarrage : aucun serveur ne reste ouvert', async () => {
  const starting = phoneStart(false)
  phoneClose()
  expect((await starting).on).toBe(false)
})
