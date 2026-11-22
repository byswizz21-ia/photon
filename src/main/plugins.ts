// Widgets externes : dossiers %APPDATA%\Photon\plugins\<id>\ (manifest.json + index.html…),
// servis par photon-plugin://<id>/<fichier> à une iframe sandbox (sans allow-same-origin) de
// l'interface. Rien n'est servi hors du dossier du plugin, ni quand le réglage est coupé.
// CSP sans réseau : le plugin ne voit que ses fichiers et ce que Photon lui envoie (postMessage).
import { app, protocol, shell } from 'electron'
import { mkdir, readdir, readFile, realpath, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import {
  isPluginId,
  parsePluginManifest,
  PLUGIN_ENTRY,
  PLUGIN_SCHEME,
  type PluginInfo
} from '../shared/plugins'
import { data } from './data'

const MAX_FILE = 5 * 1024 * 1024
const MAX_MANIFEST = 64 * 1024
const MAX_PLUGINS = 50

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf'
}

// Aucune connexion (V1) : scripts, styles, images et polices du plugin seulement.
export const PLUGIN_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "form-action 'none'",
  "base-uri 'none'"
].join('; ')

export const pluginsDir = (): string => join(app.getPath('userData'), 'plugins')

// Chemin disque d'une adresse photon-plugin://<id>/<fichier>, confiné au dossier du plugin ;
// null si l'id, un segment ou l'extension ne vont pas. Les liens (jonctions) sont revérifiés
// au moment de servir (realpath).
export function pluginPath(root: string, url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== `${PLUGIN_SCHEME}:` || !isPluginId(parsed.hostname)) return null
  let segments: string[]
  try {
    segments = parsed.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return null // %E0 mal formé
  }
  if (segments.length === 0) segments = [PLUGIN_ENTRY]
  // Pas de .., de lecteur (C:), de flux NTFS (a:b), d'antislash, de fichier caché ni de NUL.
  if (segments.some((s) => !/^[\w][\w .-]{0,99}$/.test(s) || s.includes('..'))) return null
  if (!Object.hasOwn(TYPES, extname(segments.at(-1)!).slice(1).toLowerCase())) return null
  const base = resolve(root, parsed.hostname)
  const file = resolve(base, ...segments)
  return file.startsWith(base + sep) ? file : null
}

async function inside(file: string, root: string, id: string): Promise<boolean> {
  try {
    const [real, base] = await Promise.all([realpath(file), realpath(join(root, id))])
    return real.startsWith(base + sep)
  } catch {
    return false
  }
}

// À ajouter aux schémas privilégiés (src/main/background.ts, un seul appel permis par Electron).
export const PLUGIN_SCHEME_PRIVILEGES = {
  scheme: PLUGIN_SCHEME,
  privileges: { standard: true, secure: true }
} as const

export function servePlugins(): void {
  protocol.handle(PLUGIN_SCHEME, async (request) => {
    if (!data.settings.plugins) return new Response(null, { status: 403 })
    const root = pluginsDir()
    const file = pluginPath(root, request.url)
    if (!file || !(await inside(file, root, new URL(request.url).hostname))) {
      return new Response(null, { status: 404 })
    }
    try {
      if ((await stat(file)).size > MAX_FILE) return new Response(null, { status: 413 })
      const extension = extname(file).slice(1).toLowerCase()
      return new Response(new Uint8Array(await readFile(file)), {
        headers: {
          'Content-Type': TYPES[extension]!,
          'Content-Security-Policy': PLUGIN_CSP,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        }
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}

// Plugins installés et valides (manifest lisible, index.html présent). Réglage coupé : aucun.
export async function plugins(): Promise<PluginInfo[]> {
  if (!data.settings.plugins) return []
  const root = pluginsDir()
  let names: string[]
  try {
    names = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && isPluginId(entry.name))
      .map((entry) => entry.name)
      .slice(0, MAX_PLUGINS)
  } catch {
    return [] // dossier absent
  }
  const found = await Promise.all(
    names.map(async (id) => {
      try {
        const manifest = join(root, id, 'manifest.json')
        if ((await stat(manifest)).size > MAX_MANIFEST) return null
        await stat(join(root, id, PLUGIN_ENTRY))
        const raw: unknown = JSON.parse(await readFile(manifest, 'utf8'))
        const info = parsePluginManifest(id, raw)
        if (!info) console.warn(`[photon] plugin « ${id} » : manifest.json invalide`)
        return info
      } catch {
        console.warn(`[photon] plugin « ${id} » : manifest.json ou index.html illisible`)
        return null
      }
    })
  )
  return found.filter((info) => info !== null)
}

// Réglages → « Ouvrir le dossier des plugins » (créé au besoin).
export async function openPluginsDir(): Promise<void> {
  await mkdir(pluginsDir(), { recursive: true })
  await shell.openPath(pluginsDir())
}
