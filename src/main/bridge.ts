// Point d'entrée local : petit serveur HTTP sur 127.0.0.1 pour que des scripts (et les hooks de
// Claude Code) parlent à Photon. Désactivé par défaut. Protections :
// - écoute 127.0.0.1 seulement, jamais le réseau ;
// - jeton aléatoire de 32 octets exigé (Authorization: Bearer), comparé en temps constant ;
// - toute requête avec un en-tête Origin est refusée (une page web visant localhost en envoie
//   toujours un) et l'en-tête Host doit être 127.0.0.1 ou localhost (rebinding DNS) ; pas de CORS ;
// - corps JSON de 16 Ko au plus, 30 requêtes par 10 s.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import {
  MAX_BODY_BYTES,
  parseHook,
  parseNotifyRequest,
  parseTileRequest,
  rateLimiter
} from '../shared/bridge'
import type { BridgeStatus } from '../shared/api'
import { onHook } from './agents'
import { announce } from './announce'
import { data, saveSettings } from './data'
import { setTile } from './tiles'

let server: Server | null = null
let running = '' // « port:jeton » du serveur ouvert
let status: BridgeStatus = { listening: false, error: null }
const allow = rateLimiter(30, 10_000)

export const bridgeStatus = (): BridgeStatus => status
export const newToken = (): string => randomBytes(32).toString('hex')

function reply(res: ServerResponse, code: number, body: Record<string, unknown>): void {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function authorized(req: IncomingMessage, token: string): boolean {
  const given = Buffer.from(req.headers.authorization ?? '')
  const expected = Buffer.from(`Bearer ${token}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

// Corps lu en entier, null au-delà de la limite (lecture interrompue).
function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES)
        resolve(null) // la suite est lue puis jetée
      else chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => resolve(null))
  })
}

async function handle(req: IncomingMessage, res: ServerResponse, port: number, token: string) {
  const host = req.headers.host ?? ''
  if (
    req.headers.origin !== undefined ||
    ![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)
  )
    return reply(res, 403, { error: 'refusé' })
  if (!allow(Date.now())) return reply(res, 429, { error: 'trop de requêtes' })
  if (!authorized(req, token)) return reply(res, 401, { error: 'jeton invalide' })
  if (req.method !== 'POST') return reply(res, 405, { error: 'POST seulement' })
  if (Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES)
    return reply(res, 413, { error: 'corps trop gros (16 Ko au plus)' })
  const text = await readBody(req)
  if (text === null) return reply(res, 413, { error: 'corps trop gros (16 Ko au plus)' })
  let body: unknown
  try {
    body = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) // BOM de PowerShell 5
  } catch {
    return reply(res, 400, { error: 'JSON invalide' })
  }
  switch (req.url) {
    case '/notify': {
      const n = parseNotifyRequest(body)
      if (!n) return reply(res, 400, { error: 'title manquant' })
      announce('bridge', { title: n.title, body: n.body || undefined, sticky: n.sticky })
      return reply(res, 200, { ok: true })
    }
    case '/tile': {
      const tile = parseTileRequest(body, Date.now())
      if (!tile) return reply(res, 400, { error: 'id (lettres, chiffres, - _ .) et value requis' })
      setTile(tile)
      return reply(res, 200, { ok: true })
    }
    case '/claude': {
      const hook = parseHook(body)
      if (!hook) return reply(res, 400, { error: 'JSON de hook Claude Code attendu' })
      onHook(hook)
      return reply(res, 200, { ok: true })
    }
    default:
      return reply(res, 404, { error: 'routes : /notify, /tile, /claude' })
  }
}

function stop(): void {
  server?.close()
  server?.closeAllConnections()
  server = null
  running = ''
  status = { listening: false, error: null }
}

// Au démarrage et à chaque changement du réglage : ouvre, ferme ou rouvre le serveur.
export async function syncBridge(): Promise<void> {
  let { bridge } = data.settings
  if (!bridge.token) {
    // Premier lancement : jeton créé une fois pour toutes (régénérable dans les réglages).
    await saveSettings({ bridge: { ...bridge, token: newToken() } })
    bridge = data.settings.bridge
  }
  const wanted = bridge.enabled ? `${bridge.port}:${bridge.token}` : ''
  if (wanted === running) return
  stop()
  if (!wanted) return
  const { port, token } = bridge
  const srv = createServer((req, res) => {
    handle(req, res, port, token).catch(() => reply(res, 500, { error: 'erreur interne' }))
  })
  srv.requestTimeout = 5_000
  srv.headersTimeout = 5_000
  srv.on('error', (error: NodeJS.ErrnoException) => {
    if (server !== srv) return
    console.warn(`[photon] point d'entrée local : ${error.message}`)
    status = {
      listening: false,
      error: error.code === 'EADDRINUSE' ? `Port ${port} déjà pris` : 'Ouverture impossible'
    }
  })
  srv.listen(port, '127.0.0.1', () => {
    if (server === srv) status = { listening: true, error: null }
  })
  server = srv
  running = wanted
}
