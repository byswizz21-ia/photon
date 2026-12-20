// Widget « Tuiles » : valeurs poussées par des scripts (POST /tile), gardées dans tiles.json.
import { app } from 'electron'
import { join } from 'node:path'
import { parseTiles, upsertTile, type Tile } from '../shared/bridge'
import { readJson, writeJson } from './store'
import { send } from './window'

const file = (): string => join(app.getPath('userData'), 'tiles.json')
let list: Tile[] = []

export async function loadTiles(): Promise<void> {
  list = await readJson(file(), parseTiles, () => [])
  send('photon:tiles', list) // l'interface a pu demander la liste avant la lecture
}

export const tiles = (): Tile[] => list

function update(next: Tile[]): void {
  list = next
  send('photon:tiles', list)
  void writeJson(file(), list, parseTiles)
}

export const setTile = (tile: Tile): void => update(upsertTile(list, tile))

// Croix du widget (mode édition) : seulement un id connu.
export function removeTile(id: unknown): void {
  if (list.some((t) => t.id === id)) update(list.filter((t) => t.id !== id))
}
