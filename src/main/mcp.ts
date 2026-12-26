// Serveur MCP local (SPEC › Actions) : donne les outils de Photon à Claude Code quand le compagnon
// répond. HTTP « streamable » réduit au strict nécessaire : POST JSON-RPC, réponses en JSON (pas
// de SSE), sans session. Écrit à la main avec node:http : aucune dépendance.
// Sécurité : 127.0.0.1 seulement, port libre, jeton tiré au hasard à chaque lancement de Photon et
// comparé en temps constant ; tout appel venu d'une page web (Origin) ou d'un autre Host est refusé.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { CompanionTool, ToolContext } from './companion/tools'

export const MCP_SERVER = 'photon' // nom dans --mcp-config : outils vus comme mcp__photon__<nom>
const MAX_BODY = 1024 * 1024 // 1 Mo
const DEFAULT_PROTOCOL = '2025-06-18'
const PROTOCOLS: readonly string[] = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']
const NOT_ANSWERING = 'Aucune réponse du compagnon en cours'

export interface McpOptions {
  tools: readonly CompanionTool[]
  canCall(tool: CompanionTool): boolean // false : appel refusé (le compagnon ne répond pas)
  approve: ToolContext['approve']
  version: string // version de Photon (serverInfo)
}

export interface McpServer {
  start(): Promise<{ port: number; token: string }>
  stop(): Promise<void>
}

type JsonRpcId = string | number | null
type Reply = { status: number; body?: unknown }

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const rpcResult = (id: JsonRpcId, result: unknown): Reply => ({
  status: 200,
  body: { jsonrpc: '2.0', id, result }
})
const rpcError = (id: JsonRpcId, code: number, message: string, status = 200): Reply => ({
  status,
  body: { jsonrpc: '2.0', id, error: { code, message } }
})

// Temps constant : on compare des empreintes de même longueur.
function sameToken(given: string, token: string): boolean {
  const digest = (s: string): Buffer => createHash('sha256').update(s).digest()
  return timingSafeEqual(digest(given), digest(token))
}

// Corps lu en entier, null au-delà de MAX_BODY.
function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY) {
        resolve(null)
        req.removeAllListeners('data')
        req.resume() // on laisse passer le reste sans le garder
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export function createMcpServer(options: McpOptions): McpServer {
  const token = randomBytes(32).toString('hex')
  let port = 0

  async function callTool(id: JsonRpcId, params: Record<string, unknown>): Promise<Reply> {
    const tool =
      typeof params.name === 'string'
        ? options.tools.find((t) => t.name === params.name)
        : undefined
    if (!tool) return rpcError(id, -32602, `Outil inconnu : ${String(params.name)}`)
    const text = (t: string, isError: boolean): Reply =>
      rpcResult(id, { content: [{ type: 'text', text: t }], isError })
    if (!options.canCall(tool)) return text(NOT_ANSWERING, true)
    const args = isObject(params.arguments) ? params.arguments : {}
    try {
      const result = await tool.run(args, { approve: options.approve })
      if (!result.image) return text(result.text, result.error === true)
      const image = { type: 'image', ...result.image }
      return rpcResult(id, { content: [image, { type: 'text', text: result.text }] })
    } catch (error) {
      // Un outil qui plante ne fait jamais tomber le serveur : Claude lit l'erreur.
      const reason = error instanceof Error ? error.message : String(error)
      return text(`Erreur de l'outil ${tool.name} : ${reason}`, true)
    }
  }

  async function handle(message: unknown): Promise<Reply> {
    if (!isObject(message) || typeof message.method !== 'string') {
      // Réponse du client à une de nos requêtes (nous n'en faisons pas) : rien à dire.
      if (isObject(message) && message.id !== undefined && !('method' in message)) {
        return { status: 202 }
      }
      return rpcError(null, -32600, 'Requête JSON-RPC invalide', 400)
    }
    if (message.id === undefined) return { status: 202 } // notification
    const id: JsonRpcId =
      typeof message.id === 'string' || typeof message.id === 'number' ? message.id : null
    const params = isObject(message.params) ? message.params : {}
    switch (message.method) {
      case 'initialize': {
        const asked = params.protocolVersion
        return rpcResult(id, {
          protocolVersion:
            typeof asked === 'string' && PROTOCOLS.includes(asked) ? asked : DEFAULT_PROTOCOL,
          capabilities: { tools: {} },
          serverInfo: { name: MCP_SERVER, version: options.version }
        })
      }
      case 'ping':
        return rpcResult(id, {})
      case 'tools/list':
        return rpcResult(id, {
          tools: options.tools.map(({ name, description, inputSchema }) => ({
            name,
            description,
            inputSchema
          }))
        })
      case 'tools/call':
        return callTool(id, params)
      default:
        return rpcError(id, -32601, `Méthode inconnue : ${message.method}`)
    }
  }

  // Refus d'abord (Origin, Host, chemin, jeton, méthode, taille), puis JSON-RPC.
  async function route(req: IncomingMessage): Promise<Reply> {
    if (req.headers.origin !== undefined) return { status: 403 } // page web : jamais
    if (req.headers.host !== `127.0.0.1:${port}`) return { status: 403 } // DNS rebinding
    if (req.url !== '/mcp') return { status: 404 }
    const auth = req.headers.authorization ?? ''
    if (!auth.startsWith('Bearer ') || !sameToken(auth.slice(7), token)) return { status: 401 }
    if (req.method !== 'POST') return { status: 405 } // GET (flux SSE) et DELETE : non gérés
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) return { status: 413 }
    const body = await readBody(req)
    if (body === null) return { status: 413 }
    let message: unknown
    try {
      message = JSON.parse(body)
    } catch {
      return rpcError(null, -32700, 'JSON invalide', 400)
    }
    return handle(message)
  }

  function respond(res: ServerResponse, { status, body }: Reply): void {
    if (res.writableEnded || res.destroyed) return // client parti (délai dépassé)
    if (status === 405) res.setHeader('Allow', 'POST')
    if (body === undefined) {
      res.writeHead(status).end()
      return
    }
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
  }

  const server = createServer((req, res) => {
    // Corps non lu (refus) : vidé quand même, sinon le client voit la connexion coupée.
    const finish = (reply: Reply): void => {
      req.resume()
      respond(res, reply)
    }
    route(req).then(finish, () => finish({ status: 400 }))
  })

  return {
    start: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => {
          server.off('error', reject)
          port = (server.address() as AddressInfo).port
          resolve({ port, token })
        })
      }),
    stop: () =>
      new Promise((resolve) => {
        if (!server.listening) return resolve()
        server.close(() => resolve())
        server.closeAllConnections()
      })
  }
}

// --- Serveur de Photon (un par lancement) ---

let running: {
  server: McpServer
  port: number
  token: string
  tools: readonly CompanionTool[]
} | null = null

export async function startMcp(options: McpOptions): Promise<void> {
  if (running) return
  const server = createMcpServer(options)
  try {
    const { port, token } = await server.start()
    running = { server, port, token, tools: options.tools }
  } catch (error) {
    // Sans serveur, le compagnon répond quand même, sans outils de Photon.
    console.error('[photon] serveur MCP :', error)
  }
}

export async function stopMcp(): Promise<void> {
  const was = running
  running = null
  await was?.server.stop()
}

// Chaîne JSON pour --mcp-config ; null si le serveur ne tourne pas.
export function mcpConfig(): string | null {
  if (!running) return null
  return JSON.stringify({
    mcpServers: {
      [MCP_SERVER]: {
        type: 'http',
        url: `http://127.0.0.1:${running.port}/mcp`,
        headers: { Authorization: `Bearer ${running.token}` }
      }
    }
  })
}

// Outils à masquer en mode Question (--disallowedTools), noms complets vus par Claude.
export function agentOnlyTools(): string[] {
  return (running?.tools ?? [])
    .filter((t) => t.agentOnly)
    .map((t) => `mcp__${MCP_SERVER}__${t.name}`)
}
