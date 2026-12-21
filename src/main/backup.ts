// Boîtes « Enregistrer » et « Ouvrir » des fichiers de profil et de config (Réglages › Avancé).
import { app, dialog } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { withModal } from './window'

const MAX_BYTES = 5 * 1024 * 1024
const FILTERS = [{ name: 'Fichier Photon', extensions: ['json'] }]

// Caractères interdits par Windows dans un nom de fichier.
const fileName = (name: string): string => name.replace(/[<>:"/\\|?*]/g, '').trim() || 'profil'

// false : annulée ou écriture impossible.
export async function saveToFile(name: string, content: unknown): Promise<boolean> {
  const result = await withModal((parent) =>
    dialog.showSaveDialog(parent, {
      title: 'Exporter',
      defaultPath: join(app.getPath('documents'), `${fileName(name)}.json`),
      filters: FILTERS
    })
  )
  if (result.canceled || !result.filePath) return false
  return fs
    .writeFile(result.filePath, JSON.stringify(content, null, 2), 'utf8')
    .then(() => true)
    .catch(() => false)
}

// undefined : annulée ; null : fichier illisible (trop gros, pas du JSON).
export async function openFile(): Promise<unknown> {
  const result = await withModal((parent) =>
    dialog.showOpenDialog(parent, { title: 'Importer', properties: ['openFile'], filters: FILTERS })
  )
  const path = result.filePaths[0]
  if (result.canceled || !path) return undefined
  try {
    if ((await fs.stat(path)).size > MAX_BYTES) return null
    return JSON.parse(await fs.readFile(path, 'utf8')) as unknown
  } catch {
    return null
  }
}
