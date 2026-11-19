// Partage avec le téléphone : petit serveur HTTP temporaire sur l'adresse du réseau local.
// - Adresse : http://<IP privée>:<port choisi par Windows>/<jeton de 192 bits>/ (dans le QR code).
// - Réseau « Public » : refusé (network.ts). Écoute sur l'IP du réseau local seulement.
// - Fichiers (lister, télécharger, envoyer) et appairage : seulement tant que le QR est ouvert,
//   10 min au plus. Ensuite le serveur s'arrête, sauf si une télécommande appairée est active
//   (15 min sans commande = session expirée), et au plus 2 h dans tous les cas.
// - HTTP et non HTTPS : un certificat auto-signé afficherait une alerte de sécurité sur le
//   téléphone (qu'on apprendrait à ignorer) sans authentifier le PC pour autant. Le jeton
//   aléatoire, le réseau privé (Wi-Fi chiffré par WPA2/3) et la durée courte protègent l'accès ;
//   reste visible pour quelqu'un qui espionnerait ce même réseau privé pendant ces minutes.
import { app } from 'electron'
import { createReadStream, promises as fs } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { randomBytes } from 'node:crypto'
import type { PhoneState } from '../../shared/api'
import { shelfAdd, shelfFiles } from '../shelf'
import { parseAction } from './actions'
import { attachment, numbered, safeName } from './names'
import { localNetwork } from './network'
import { newToken, Pairing, sameToken } from './pairing'
import { phonePage } from './page'
import { qrDataUrl } from './qr'
import { remoteApps, runRemote } from './remote'

const SHARE_MS = 10 * 60_000 // QR ouvert : 10 min au plus
const MAX_MS = 2 * 60 * 60_000 // serveur : 2 h au plus, télécommande comprise
const TICK_MS = 5_000
const MAX_UPLOAD = 2 * 1024 ** 3 // 2 Go par fichier
const MAX_UPLOADS = 2 // envois simultanés
const MAX_BODY = 1024 // octets : commande de la télécommande

interface Share {
  server: Server
  host: string // ip:port, seul en-tête Host accepté (pas de rebinding DNS)
  token: string
  url: string
  qr: string
  started: number
  until: number // fin du partage de fichiers (QR ouvert)
  remote: boolean // option « Télécommande » du widget
  visits: number
  received: number
  uploads: number
  pairing: Pairing
  timer: ReturnType<typeof setInterval>
}

let share: Share | null = null
let starting: Promise<PhoneState> | null = null
let cancelled = false // QR fermé pendant le démarrage : le serveur ne doit pas rester ouvert
let lastError = ''

const sharing = (s: Share): boolean => Date.now() < s.until

export function phoneState(): PhoneState {
  const s = share
  return {
    on: s !== null,
    url: s?.url ?? '',
    qr: s?.qr ?? '',
    sharing: s ? sharing(s) : false,
    until: s?.until ?? 0,
    visits: s?.visits ?? 0,
    received: s?.received ?? 0,
    pairing: s?.remote ? s.pairing.pending() : 0,
    remotes: s?.remote ? s.pairing.active() : 0,
    error: lastError
  }
}

// QR affiché : démarre le serveur, ou rouvre le partage s'il tourne encore (télécommande).
export function phoneStart(remote: unknown): Promise<PhoneState> {
  const wanted = remote === true
  if (share) {
    share.until = Date.now() + SHARE_MS
    setRemote(share, wanted)
    return Promise.resolve(phoneState())
  }
  cancelled = false
  starting ??= start(wanted).finally(() => (starting = null))
  return starting
}

// Option « Télécommande » changée pendant que le serveur tourne : décochée = sessions coupées.
export function phoneRemote(remote: unknown): void {
  if (share) setRemote(share, remote === true)
}

function setRemote(s: Share, remote: boolean): void {
  if (!remote) s.pairing.clear()
  s.remote = remote
  check()
}

async function start(remote: boolean): Promise<PhoneState> {
  lastError = ''
  const network = await localNetwork()
  if (!network.ok) {
    lastError = network.error
    return phoneState()
  }
  const server = createServer((req, res) => {
    route(req, res).catch(() => reply(res, 500, 'Erreur'))
  })
  server.requestTimeout = 0 // gros envois en Wi-Fi : plus de 5 min possibles
  server.headersTimeout = 30_000
  // Windows peut afficher ici l'invite du pare-feu (« Autoriser l'accès ») pour Photon.
  const port = await new Promise<number | null>((resolve) => {
    server.once('error', () => resolve(null))
    server.listen({ port: 0, host: network.ip }, () => {
      const address = server.address()
      resolve(typeof address === 'object' && address ? address.port : null)
    })
  })
  if (port === null || cancelled) {
    server.close()
    if (port === null) lastError = 'Impossible d’ouvrir le partage sur ce réseau.'
    return phoneState()
  }
  server.on('error', () => phoneStop())
  const token = newToken()
  const host = `${network.ip}:${port}`
  const url = `http://${host}/${token}/`
  const now = Date.now()
  share = {
    server,
    host,
    token,
    url,
    qr: qrDataUrl(url),
    started: now,
    until: now + SHARE_MS,
    remote,
    visits: 0,
    received: 0,
    uploads: 0,
    pairing: new Pairing(),
    timer: setInterval(check, TICK_MS)
  }
  return phoneState()
}

// QR fermé : plus de fichiers ni d'appairage ; le serveur ne reste que pour une télécommande.
export function phoneClose(): void {
  if (!share) return void (cancelled = starting !== null)
  share.until = 0
  check()
}

export function phoneStop(): void {
  const s = share
  if (!s) return void (cancelled = starting !== null)
  share = null
  clearInterval(s.timer)
  s.pairing.clear()
  s.server.close()
  s.server.closeAllConnections() // envois en cours coupés : fichiers partiels supprimés
}

function check(): void {
  const s = share
  if (!s) return
  const alive = sharing(s) || s.uploads > 0 || (s.remote && s.pairing.active() > 0)
  if (!alive || Date.now() - s.started > MAX_MS) phoneStop()
}

// Code à 4 chiffres tapé dans Photon.
export function phonePair(code: unknown): boolean {
  const s = share
  if (!s?.remote || typeof code !== 'string' || !/^\d{4}$/.test(code)) return false
  return s.pairing.approve(code)
}

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY'
}

function reply(res: ServerResponse, status: number, body: string | object = ''): void {
  if (res.headersSent) return void res.destroy()
  const json = typeof body === 'object'
  res.writeHead(status, {
    ...BASE_HEADERS,
    'Content-Type': json ? 'application/json' : 'text/plain; charset=utf-8'
  })
  res.end(json ? JSON.stringify(body) : body)
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const s = share
  if (!s || req.headers.host !== s.host) return reply(res, 400)
  const { pathname } = new URL(req.url ?? '/', 'http://photon')
  const [, token = '', ...rest] = pathname.split('/')
  if (!sameToken(token, s.token)) return reply(res, 404)
  const path = rest.join('/')
  const get = req.method === 'GET'
  const post = req.method === 'POST'

  if (rest.length === 0) {
    res.writeHead(301, { ...BASE_HEADERS, Location: `/${token}/` })
    return void res.end()
  }
  if (path === '' && get) return page(s, res)
  if (path === 'api/files' && get) {
    if (!sharing(s)) return reply(res, 403, 'Partage fermé')
    const files = await shelfFiles()
    return reply(
      res,
      200,
      files.map(({ id, name, size }) => ({ id, name, size }))
    )
  }
  if (path.startsWith('files/') && get) return download(s, decodeURIComponent(path.slice(6)), res)
  if (path === 'upload' && post) return upload(s, req, res)
  if (path === 'api/pair' && post) {
    if (!s.remote || !sharing(s)) return reply(res, 403)
    const asked = s.pairing.request()
    return asked ? reply(res, 200, asked) : reply(res, 429)
  }
  if (path.startsWith('api/pair/') && get) {
    if (!s.remote) return reply(res, 403)
    return reply(res, 200, s.pairing.status(decodeURIComponent(path.slice(9))))
  }
  if (path === 'api/remote' && (get || post)) {
    const session = req.headers['x-photon-session']
    if (!s.remote || typeof session !== 'string' || !s.pairing.use(session)) return reply(res, 401)
    if (get) return reply(res, 200, { apps: remoteApps() })
    const command = parseAction(await readJson(req))
    if (!command) return reply(res, 400, { message: 'Action inconnue' })
    return reply(res, 200, { message: await runRemote(command) })
  }
  reply(res, 404)
}

function page(s: Share, res: ServerResponse): void {
  s.visits++
  const nonce = randomBytes(16).toString('base64')
  res.writeHead(200, {
    ...BASE_HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`
  })
  res.end(phonePage(nonce, s.remote))
}

async function download(s: Share, id: string, res: ServerResponse): Promise<void> {
  if (!sharing(s)) return reply(res, 403, 'Partage fermé')
  const entry = (await shelfFiles()).find((e) => e.id === id) // jamais un autre chemin
  if (!entry) return reply(res, 404, 'Fichier introuvable')
  const info = await fs.stat(entry.path).catch(() => null)
  if (!info?.isFile()) return reply(res, 404, 'Fichier introuvable')
  res.writeHead(200, {
    ...BASE_HEADERS,
    'Content-Type': 'application/octet-stream',
    'Content-Length': info.size,
    'Content-Disposition': attachment(entry.name)
  })
  await pipeline(createReadStream(entry.path), res).catch(() => res.destroy())
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let body = ''
  for await (const chunk of req) {
    body += String(chunk)
    if (body.length > MAX_BODY) return null
  }
  try {
    return JSON.parse(body)
  } catch {
    return null
  }
}

// Fichier du téléphone → Téléchargements\Photon, nom nettoyé, jamais d'écrasement, puis étagère.
async function upload(s: Share, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!sharing(s)) return reply(res, 403, 'Partage fermé dans Photon.')
  if (s.uploads >= MAX_UPLOADS) return reply(res, 429, 'Un envoi est déjà en cours.')
  const length = Number(req.headers['content-length'])
  if (!Number.isSafeInteger(length) || length < 0) return reply(res, 411, 'Taille inconnue.')
  if (length > MAX_UPLOAD) return reply(res, 413, 'Fichier trop gros (2 Go au plus).')
  s.uploads++ // réservé avant tout await : deux envois simultanés ne passent pas le contrôle ensemble
  try {
    await receive(s, req, res, length)
  } finally {
    s.uploads--
  }
}

async function receive(
  s: Share,
  req: IncomingMessage,
  res: ServerResponse,
  length: number
): Promise<void> {
  let raw = ''
  try {
    raw = decodeURIComponent(String(req.headers['x-file-name'] ?? ''))
  } catch {
    // nom mal encodé : « fichier »
  }
  const folder = join(app.getPath('downloads'), 'Photon')
  await fs.mkdir(folder, { recursive: true })
  const name = safeName(raw)
  let path = ''
  let file: fs.FileHandle | null = null
  for (let n = 1; n <= 999 && !file; n++) {
    path = join(folder, numbered(name, n))
    file = await fs.open(path, 'wx').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EEXIST') return null
      throw error
    })
  }
  if (!file) return reply(res, 409, 'Trop de fichiers du même nom.')
  let total = 0
  try {
    await pipeline(
      req,
      async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) {
          total += chunk.length
          if (total > length) throw new Error('trop long')
          yield chunk
        }
      },
      file.createWriteStream()
    )
    if (total !== length) throw new Error('envoi incomplet')
  } catch {
    await file.close().catch(() => undefined) // déjà fermé si l'écriture a fini
    await fs.rm(path, { force: true })
    return reply(res, 400, 'Envoi interrompu.')
  }
  s.received++
  await shelfAdd([path])
  reply(res, 200, 'ok')
}
