// Barre des tâches de Photon (src/main/taskbar.ts) : réglage, tri des fenêtres ouvertes « comme
// la barre de Windows », regroupement par app, ordre épinglées puis ouvertes, place réservée.
// Logique pure, testée (src/shared/taskbar.test.ts).

export interface TaskbarSettings {
  replace: boolean // la barre de Windows est cachée, celle de Photon la remplace
  pinned: string[] // chemins .exe ou .lnk, dans l'ordre de la barre
}

export const defaultTaskbar = (): TaskbarSettings => ({ replace: false, pinned: [] })

export const MAX_PINNED = 30
export const RESCUE_SHORTCUT = 'Ctrl+Alt+Maj+R' // affiché ; accélérateur : src/main/taskbar.ts
// Chemin local absolu vers un .exe ou un .lnk (jamais réseau, jamais relatif).
const PINNABLE = /^[a-z]:\\[^<>"|?*\r\n]{1,255}\.(exe|lnk)$/i

export const isPinnable = (v: unknown): v is string => typeof v === 'string' && PINNABLE.test(v)

export function parseTaskbar(v: unknown): TaskbarSettings {
  const t = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {}
  const seen = new Set<string>()
  const pinned = (Array.isArray(t.pinned) ? t.pinned : [])
    .filter(isPinnable)
    .filter((p) => !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()))
    .slice(0, MAX_PINNED)
  return { replace: t.replace === true, pinned }
}

// Fenêtre visible et titrée, telle que l'outil natif la décrit (src/main/taskbar.cs).
export interface RawWindow {
  h: number // handle
  t: string // titre
  c: string // classe
  x: number // styles étendus
  o: boolean // a une fenêtre propriétaire (boîte de dialogue, palette…)
  k: boolean // masquée par Windows (« cloaked » : app d'un autre bureau, app Store suspendue)
  p: number // pid
  e: string // exe (chemin complet, '' si illisible)
  n: string // nom de l'app (description de l'exe)
}

export interface WindowList {
  fg: number // fenêtre au premier plan
  windows: RawWindow[] // ordre de Windows : la plus récemment active d'abord
}

export function parseWindowList(raw: string | null): WindowList | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null')
    if (typeof v !== 'object' || v === null || !Array.isArray((v as WindowList).windows))
      return null
    const list = v as WindowList
    return { fg: Number(list.fg) || 0, windows: list.windows.filter((w) => w && w.h > 0) }
  } catch {
    return null
  }
}

const WS_EX_TOOLWINDOW = 0x80
const WS_EX_APPWINDOW = 0x40000
const WS_EX_NOACTIVATE = 0x8000000
// Bureau et barres de Windows : jamais des apps.
const SHELL = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd'])

// Règle de la barre de Windows : visible, non masquée, et soit marquée « app », soit ni outil,
// ni sans activation, ni possédée par une autre fenêtre. Photon lui-même n'y est pas.
export function isTaskbarWindow(w: RawWindow, selfPid: number): boolean {
  if (w.p === selfPid || w.k || !w.t || SHELL.has(w.c)) return false
  if (w.x & WS_EX_APPWINDOW) return true
  return !w.o && (w.x & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)) === 0
}

export interface PinnedApp {
  path: string // .exe ou .lnk épinglé
  exe: string // exe lancé (cible du raccourci) ; '' : inconnu (raccourci d'app Store…)
}

export interface TaskbarWindow {
  hwnd: number
  title: string
}

export interface TaskbarApp {
  id: string // exe en minuscules (ou chemin épinglé si sa cible est inconnue)
  name: string
  path: string // à lancer : chemin épinglé, sinon l'exe
  icon: string // data URL, '' : initiale
  pinned: boolean
  active: boolean // une de ses fenêtres est au premier plan
  windows: TaskbarWindow[] // la plus récemment active d'abord
}

const baseName = (path: string): string =>
  (path.split('\\').pop() ?? path).replace(/\.(exe|lnk)$/i, '')

// Épinglées d'abord (ordre du réglage), puis les apps ouvertes dans l'ordre où elles sont apparues
// (`order`, rendu à jour) : une app activée ne saute pas en tête, comme dans la barre de Windows.
export function groupApps(
  list: WindowList,
  pinned: PinnedApp[],
  selfPid: number,
  order: string[]
): { apps: Omit<TaskbarApp, 'icon'>[]; order: string[] } {
  const groups = new Map<string, Omit<TaskbarApp, 'icon'>>()
  for (const pin of pinned) {
    const id = (pin.exe || pin.path).toLowerCase()
    if (groups.has(id)) continue
    groups.set(id, {
      id,
      name: baseName(pin.path),
      path: pin.path,
      pinned: true,
      active: false,
      windows: []
    })
  }
  for (const w of list.windows) {
    if (!isTaskbarWindow(w, selfPid) || !w.e) continue
    const id = w.e.toLowerCase()
    let group = groups.get(id)
    if (!group) {
      group = {
        id,
        name: w.n || baseName(w.e),
        path: w.e,
        pinned: false,
        active: false,
        windows: []
      }
      groups.set(id, group)
    }
    group.windows.push({ hwnd: w.h, title: w.t })
    if (w.h === list.fg) group.active = true
  }
  const open = [...groups.values()].filter((g) => !g.pinned)
  const known = order.filter((id) => open.some((g) => g.id === id))
  const nextOrder = [...known, ...open.map((g) => g.id).filter((id) => !known.includes(id))]
  return {
    apps: [
      ...[...groups.values()].filter((g) => g.pinned),
      ...nextOrder.map((id) => groups.get(id)!)
    ],
    order: nextOrder
  }
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

// Zone de travail d'un écran quand la barre de Windows est cachée : l'écran entier, moins les
// barres de Photon collées à son bord haut ou bas (une barre qui flotte ne réserve rien).
export function workAreaWith(monitor: Box, bars: Box[], slack = 2): Box {
  let top = monitor.y
  let bottom = monitor.y + monitor.height
  for (const bar of bars) {
    const cx = bar.x + bar.width / 2
    const cy = bar.y + bar.height / 2
    if (cx < monitor.x || cx >= monitor.x + monitor.width) continue
    if (cy < monitor.y || cy >= monitor.y + monitor.height) continue
    if (bar.y <= monitor.y + slack) top = Math.max(top, bar.y + bar.height)
    else if (bar.y + bar.height >= monitor.y + monitor.height - slack)
      bottom = Math.min(bottom, bar.y)
  }
  if (bottom - top < monitor.height / 2) return { ...monitor } // barre absurde : rien de réservé
  return { x: monitor.x, y: top, width: monitor.width, height: bottom - top }
}

// --- Zone de notification (src/main/notifyArea.ts) ---

export interface TrayIcon {
  id: string // GUID de l'icône, sinon « fenêtre:numéro »
  tip: string // info-bulle (première ligne = nom de l'app)
  icon: string // data URL, '' : pas d'image
}

export interface RawTrayIcon {
  id: string
  tip: string
  icon: string // 32×32 BGRA prémultiplié, base64 (src/main/notifyArea.cs)
  hidden: boolean
  owner: number // fenêtre de l'app, numéro, message de rappel, version : de quoi cliquer
  uid: number
  cb: number
  v: number
}

const isUint = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0

// Réponse de « next » (non fiable) → icônes visibles, ou null si illisible.
export function parseTrayList(raw: string | null): RawTrayIcon[] | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null')
    if (!Array.isArray(v)) return null
    return v.filter(
      (i): i is RawTrayIcon =>
        typeof i === 'object' &&
        i !== null &&
        typeof i.id === 'string' &&
        typeof i.tip === 'string' &&
        typeof i.icon === 'string' &&
        Number.isSafeInteger(i.owner) &&
        isUint(i.uid) &&
        isUint(i.cb) &&
        isUint(i.v) &&
        i.hidden !== true
    )
  } catch {
    return null
  }
}
