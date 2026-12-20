// Barre (îlot en mode « barre », src/main/island.ts) : géométrie sur l'écran, widgets posés
// dedans (champ `bar` d'un widget du profil) et gestes reçus de sa fenêtre. Logique pure, testée.
import type { WidgetInstance } from './model'

export const BAR_HEIGHT = { min: 40, max: 80, default: 56 } // px
export const BAR_WIDTH = { min: 40, max: 640 } // px d'une capsule de widget
export const MAX_BAR = 16 // widgets dans la barre
// Place gardée sous (ou au-dessus de) la barre dans sa fenêtre : carte du survol, menu Ajouter.
export const BAR_ROOM = 320 // px
const MAX_SETTINGS = 200_000 // caractères JSON des réglages d'un widget

export type BarEdge = 'top' | 'bottom'

// Place d'un widget dans la barre : rang (de gauche à droite) et largeur de sa capsule.
export interface BarSlot {
  order: number
  width: number
  dock?: number // px dans le dock ; absent : largeur de son contenu
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const int = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.round(Math.min(max, Math.max(min, v)))
    : fallback

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const barWidth = (v: unknown, fallback = 160): number =>
  int(v, BAR_WIDTH.min, BAR_WIDTH.max, fallback)

// Champ `bar` lu sur disque. Absent ou abîmé : le widget n'est pas dans la barre.
export function parseBarSlot(v: unknown): BarSlot | null {
  if (!isRecord(v)) return null
  return {
    order: int(v.order, 0, 1000, 0),
    width: barWidth(v.width),
    ...(typeof v.dock === 'number' && { dock: barWidth(v.dock) })
  }
}

// Bande de la barre sur un écran : bord haut ou bas de `area` (écran entier ou zone utile).
export function barRect(area: Rect, edge: BarEdge, height: number): Rect {
  const h = Math.min(height, area.height)
  return {
    x: area.x,
    y: edge === 'top' ? area.y : area.y + area.height - h,
    width: area.width,
    height: h
  }
}

// Fenêtre de la barre : la bande, plus la place de la carte du côté de l'écran. gap : px laissés
// entre le bord et la bande (dock flottant), 0 pour la barre collée au bord.
export function barWindow(area: Rect, edge: BarEdge, height: number, gap = 0): Rect {
  const g = Math.min(Math.max(0, gap), area.height)
  const h = Math.min(height + BAR_ROOM, area.height - g)
  return {
    x: area.x,
    y: edge === 'top' ? area.y + g : area.y + area.height - h - g,
    width: area.width,
    height: h
  }
}

// Widgets de la barre, de gauche à droite.
export const barWidgets = <W extends Pick<WidgetInstance, 'bar'>>(widgets: W[]): W[] =>
  widgets.filter((w) => w.bar).sort((a, b) => a.bar!.order - b.bar!.order)

// Capsule dans un geste « layout » : largeurs dans la barre et dans le dock.
export type BarItem = { id: string; width: number; dock?: number }

// Gestes faits dans la barre, confiés à la fenêtre de Photon (seule à écrire le profil).
export type BarPatch =
  | { kind: 'add'; type: string; at: number; settings?: Record<string, unknown> }
  | { kind: 'layout'; items: BarItem[] } // ordre = ordre de la liste
  | { kind: 'remove'; id: string }
  | { kind: 'settings'; id: string; settings: Record<string, unknown> }

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200

function smallSettings(v: unknown): Record<string, unknown> | null {
  if (!isRecord(v)) return null
  try {
    return JSON.stringify(v).length <= MAX_SETTINGS ? v : null
  } catch {
    return null
  }
}

// Message de la fenêtre de la barre (non fiable) → geste valide, ou null.
export function parseBarPatch(raw: unknown): BarPatch | null {
  if (!isRecord(raw)) return null
  switch (raw.kind) {
    case 'add': {
      if (typeof raw.type !== 'string' || !/^[\w-]{1,64}$/.test(raw.type)) return null
      const settings = raw.settings === undefined ? undefined : smallSettings(raw.settings)
      if (settings === null) return null
      return {
        kind: 'add',
        type: raw.type,
        at: int(raw.at, 0, MAX_BAR, MAX_BAR),
        ...(settings && { settings })
      }
    }
    case 'layout': {
      if (!Array.isArray(raw.items) || raw.items.length > MAX_BAR) return null
      const items = raw.items.filter((i): i is Record<string, unknown> => isRecord(i) && isId(i.id))
      return {
        kind: 'layout',
        items: items.map((i) => ({
          id: i.id as string,
          width: barWidth(i.width),
          ...(typeof i.dock === 'number' && { dock: barWidth(i.dock) })
        }))
      }
    }
    case 'remove':
      return isId(raw.id) ? { kind: 'remove', id: raw.id } : null
    case 'settings': {
      const settings = smallSettings(raw.settings)
      return isId(raw.id) && settings ? { kind: 'settings', id: raw.id, settings } : null
    }
    default:
      return null
  }
}

// Applique un geste aux widgets du profil, en place. create : nouvelle instance de ce type (avec
// sa largeur dans `bar`), null si le type est inconnu. Renvoie true si quelque chose a changé.
export function applyBarPatch(
  widgets: WidgetInstance[],
  patch: BarPatch,
  create: (type: string, settings?: Record<string, unknown>) => WidgetInstance | null
): boolean {
  const inBar = barWidgets(widgets)
  const renumber = (list: WidgetInstance[]): void =>
    list.forEach((w, order) => (w.bar = { width: barWidth(undefined), ...w.bar, order }))
  switch (patch.kind) {
    case 'add': {
      if (inBar.length >= MAX_BAR) return false
      const widget = create(patch.type, patch.settings)
      if (!widget) return false
      widgets.push(widget)
      inBar.splice(Math.min(patch.at, inBar.length), 0, widget)
      renumber(inBar)
      return true
    }
    case 'layout': {
      const listed = patch.items
        .map((item) => ({ item, widget: inBar.find((w) => w.id === item.id) }))
        .filter((e): e is { item: BarItem; widget: WidgetInstance } => !!e.widget)
      for (const { item, widget } of listed)
        widget.bar = { order: 0, width: item.width, ...(item.dock && { dock: item.dock }) }
      const rest = inBar.filter((w) => !listed.some((e) => e.widget === w))
      renumber([...listed.map((e) => e.widget), ...rest])
      return listed.length > 0
    }
    case 'remove': {
      const index = widgets.findIndex((w) => w.id === patch.id && w.bar)
      if (index < 0) return false
      widgets.splice(index, 1)
      renumber(barWidgets(widgets))
      return true
    }
    case 'settings': {
      const widget = inBar.find((w) => w.id === patch.id)
      if (!widget) return false
      widget.settings = { ...widget.settings, ...patch.settings }
      return true
    }
  }
}
