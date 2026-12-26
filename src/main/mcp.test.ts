import { request } from 'node:http'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { CompanionTool } from './companion/tools'
import { agentOnlyTools, createMcpServer, mcpConfig, startMcp, stopMcp } from './mcp'

const echo: CompanionTool = {
  name: 'echo',
  description: 'Répète',
  inputSchema: { type: 'object', properties: { mot: { type: 'string' } } },
  agentOnly: false,
  run: (args) => Promise.resolve({ text: `écho ${String(args.mot)}` })
}
const photo: CompanionTool = {
  name: 'photo',
  description: 'Montre',
  inputSchema: { type: 'object' },
  agentOnly: false,
  run: () => Promise.resolve({ text: 'vue', image: { data: 'QUJD', mimeType: 'image/jpeg' } })
}
const ask: CompanionTool = {
  name: 'demande',
  description: 'Demande l’accord',
  inputSchema: { type: 'object' },
  agentOnly: true,
  run: async (_args, context) =>
    (await context.approve({ title: 'Faire', detail: 'quelque chose' }))
      ? { text: 'fait' }
      : { text: "L'utilisateur a refusé." }
}
const broken: CompanionTool = {
  name: 'casse',
  description: 'Plante',
  inputSchema: { type: 'object' },
  agentOnly: false,
  run: () => Promise.reject(new Error('boum'))
}

let allowed = true
const approve = vi.fn(() => Promise.resolve(true))
const server = createMcpServer({
  tools: [echo, ask, broken, photo],
  canCall: () => allowed,
  approve,
  version: '9.9.9'
})
let port = 0
let token = ''

beforeAll(async () => ({ port, token } = await server.start()))
afterAll(() => server.stop())

interface Answer {
  status: number
  body: string
  json: () => Record<string, unknown>
}

// node:http plutôt que fetch : Host et Origin se règlent à la main.
function post(
  body: unknown,
  headers: Record<string, string> = {},
  method = 'POST',
  path = '/mcp'
): Promise<Answer> {
  const raw = typeof body === 'string' ? body : JSON.stringify(body)
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${token}`,
          ...headers
        }
      },
      (res) => {
        let text = ''
        res.on('data', (chunk) => (text += String(chunk)))
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body: text,
            json: () => JSON.parse(text) as Record<string, unknown>
          })
        )
      }
    )
    req.on('error', reject)
    req.end(method === 'POST' ? raw : undefined)
  })
}

const rpc = (method: string, params: unknown = {}, id: number | string = 1): Promise<Answer> =>
  post({ jsonrpc: '2.0', id, method, params })

test('refus : sans jeton, mauvais jeton, Origin, Host, méthode, chemin, taille', async () => {
  const init = { jsonrpc: '2.0', id: 1, method: 'ping' }
  expect((await post(init, { Authorization: '' })).status).toBe(401)
  expect((await post(init, { Authorization: `Bearer ${'0'.repeat(64)}` })).status).toBe(401)
  expect((await post(init, { Authorization: token })).status).toBe(401) // sans « Bearer »
  expect((await post(init, { Origin: 'https://exemple.fr' })).status).toBe(403)
  expect((await post(init, { Host: `localhost:${port}` })).status).toBe(403)
  expect((await post(init, { Host: `evil.fr:${port}` })).status).toBe(403)
  expect((await post(init, {}, 'GET')).status).toBe(405)
  expect((await post(init, {}, 'DELETE')).status).toBe(405)
  expect((await post(init, {}, 'POST', '/autre')).status).toBe(404)
  const huge = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', pad: 'x'.repeat(1_100_000) })
  expect((await post(huge)).status).toBe(413)
})

test('initialize : version du client si connue, sinon 2025-06-18', async () => {
  const known = (await rpc('initialize', { protocolVersion: '2025-03-26' })).json()
  expect(known.result).toEqual({
    protocolVersion: '2025-03-26',
    capabilities: { tools: {} },
    serverInfo: { name: 'photon', version: '9.9.9' }
  })
  const unknown = (await rpc('initialize', { protocolVersion: '1999-01-01' }, 'a')).json()
  expect(unknown.id).toBe('a')
  expect((unknown.result as { protocolVersion: string }).protocolVersion).toBe('2025-06-18')
  expect((await rpc('ping')).json().result).toEqual({})
})

test('notification et réponse du client : 202 sans corps', async () => {
  const note = await post({ jsonrpc: '2.0', method: 'notifications/initialized' })
  expect(note.status).toBe(202)
  expect(note.body).toBe('')
  expect((await post({ jsonrpc: '2.0', id: 4, result: {} })).status).toBe(202)
})

test('erreurs JSON-RPC : JSON invalide, méthode inconnue, requête invalide', async () => {
  const bad = await post('{pas du json')
  expect(bad.status).toBe(400)
  expect(bad.json().error).toMatchObject({ code: -32700 })
  expect((await rpc('resources/list')).json().error).toMatchObject({ code: -32601 })
  expect((await post([{ jsonrpc: '2.0', id: 1, method: 'ping' }])).json().error).toMatchObject({
    code: -32600
  })
})

test('tools/list : nom, description, schéma', async () => {
  const { tools } = (await rpc('tools/list')).json().result as { tools: unknown[] }
  expect(tools).toHaveLength(4)
  expect(tools[0]).toEqual({
    name: 'echo',
    description: 'Répète',
    inputSchema: echo.inputSchema
  })
})

test('tools/call : résultat, accord, outil inconnu, exception, appel hors réponse', async () => {
  const ok = (await rpc('tools/call', { name: 'echo', arguments: { mot: 'salut' } })).json()
  expect(ok.result).toEqual({ content: [{ type: 'text', text: 'écho salut' }], isError: false })

  approve.mockResolvedValueOnce(false)
  const refused = (await rpc('tools/call', { name: 'demande' })).json()
  expect(approve).toHaveBeenCalledWith({ title: 'Faire', detail: 'quelque chose' })
  expect(refused.result).toMatchObject({ content: [{ text: "L'utilisateur a refusé." }] })

  const unknown = (await rpc('tools/call', { name: 'inconnu' })).json()
  expect(unknown.error).toMatchObject({ code: -32602 })

  const crash = (await rpc('tools/call', { name: 'casse' })).json()
  expect(crash.result).toMatchObject({
    isError: true,
    content: [{ text: expect.stringContaining('boum') }]
  })

  allowed = false
  const closed = (await rpc('tools/call', { name: 'echo', arguments: { mot: 'x' } })).json()
  expect(closed.result).toEqual({
    content: [{ type: 'text', text: 'Aucune réponse du compagnon en cours' }],
    isError: true
  })
  allowed = true
})

test('startMcp : config pour --mcp-config, outils agentOnly, arrêt', async () => {
  expect(mcpConfig()).toBeNull()
  await startMcp({ tools: [echo, ask], canCall: () => true, approve, version: '1' })
  const config = JSON.parse(mcpConfig() ?? '{}') as {
    mcpServers: { photon: { type: string; url: string; headers: { Authorization: string } } }
  }
  expect(config.mcpServers.photon.type).toBe('http')
  expect(config.mcpServers.photon.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/)
  expect(config.mcpServers.photon.headers.Authorization).toMatch(/^Bearer [0-9a-f]{64}$/)
  expect(agentOnlyTools()).toEqual(['mcp__photon__demande'])
  await stopMcp()
  expect(mcpConfig()).toBeNull()
  expect(agentOnlyTools()).toEqual([])
})

test('tools/call : image rendue à Claude avec son texte', async () => {
  const answer = (await rpc('tools/call', { name: 'photo' })).json()
  expect(answer.result).toEqual({
    content: [
      { type: 'image', data: 'QUJD', mimeType: 'image/jpeg' },
      { type: 'text', text: 'vue' }
    ]
  })
})
