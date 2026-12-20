// Monde du compagnon (design/compagnon/SPEC.md › Le monde des fenêtres) : lit les fenêtres de
// Windows, en tire les plateformes visibles de chaque écran et envoie le monde aux calques.
import { screen } from 'electron'
import type { CompanionBody, CompanionScreen, CompanionWorld, Platform } from '../../shared/api'
import type { Bounds } from '../../shared/model'
import { listWindows, type WinInfo, type WindowList } from '../windows'

const NEAR = 2 // arrondis de la conversion en pixels Electron
const REST_MS = 250 // lecture au repos
const FAST_MS = 33 // fenêtre portée qui bouge : le compagnon la suit image par image
const FAST_FOR_MS = 400 // durée du rythme rapide après le dernier mouvement vu
// Endormi ou caché : lecture lente. Guette la fin du plein écran, la fenêtre portée qui bouge
// ou se ferme, et le curseur pour le réveil.
const IDLE_MS = 1000
const FIRST_WORLD_MS = 3000 // rien n'est envoyé avant la 1re lecture réussie, sauf après ce délai
// Outil en échec (Add-Type impossible…) : après FAILS échecs de suite pendant au moins
// FAILING_MS, un essai toutes les RETRY_MS jusqu'au prochain succès. Pas de PowerShell en boucle,
// et la compilation lente du premier lancement n'est pas prise pour une panne.
const FAILS = 5
const FAILING_MS = 10_000
const RETRY_MS = 30_000

type Span = [number, number]

// Plein écran (règle de screens.cs) : ni réduite ni agrandie, couvre tout son écran.
function isFullscreen(w: WinInfo): boolean {
  const { rect: r, monitor: m } = w
  return (
    !w.minimized &&
    !w.maximized &&
    r.x <= m.x + NEAR &&
    r.y <= m.y + NEAR &&
    r.x + r.width >= m.x + m.width - NEAR &&
    r.y + r.height >= m.y + m.height - NEAR
  )
}

const near = (a: Bounds, b: Bounds): boolean =>
  Math.abs(a.x - b.x) <= NEAR &&
  Math.abs(a.y - b.y) <= NEAR &&
  Math.abs(a.width - b.width) <= NEAR &&
  Math.abs(a.height - b.height) <= NEAR

// Écrans (ids Electron) occupés par une app en plein écran.
export function busyScreens(
  list: WindowList,
  screens: { id: number; bounds: Bounds }[]
): Set<number> {
  const busy = new Set<number>()
  for (const w of list.windows) {
    if (!isFullscreen(w)) continue
    const found = screens.find((s) => near(s.bounds, w.monitor))
    if (found) busy.add(found.id)
  }
  return busy
}

// Retire [a, b] de chaque segment.
function subtract(spans: Span[], a: number, b: number): Span[] {
  return spans.flatMap(([x1, x2]): Span[] => {
    if (b <= x1 || a >= x2) return [[x1, x2]]
    const rest: Span[] = []
    if (a > x1) rest.push([x1, a])
    if (b < x2) rest.push([b, x2])
    return rest
  })
}

// Parties visibles de [x1, x2] à la hauteur y : un rectangle de `above` qui contient le point
// (x, y) le couvre. Les segments plus courts que minWidth sont ignorés.
function visible(x1: number, x2: number, y: number, above: WinInfo[], minWidth: number): Span[] {
  let spans: Span[] = x2 - x1 >= minWidth ? [[x1, x2]] : []
  for (const { rect: r } of above) {
    if (r.y <= y && y < r.y + r.height) spans = subtract(spans, r.x, r.x + r.width)
  }
  return spans.filter(([a, b]) => b - a >= minWidth)
}

// Ids : `<handle>` pour le premier segment d'une fenêtre (de gauche à droite), `<handle>:<n>` pour
// les suivants ; `sol:<écran>` puis `sol:<écran>:<n>` pour le sol. Le n d'un segment peut changer
// d'une lecture à l'autre : le calque suit une fenêtre par `win` et `left`, pas par l'id.
const segmentId = (base: string, n: number): string => (n === 0 ? base : `${base}:${n}`)

// Fenêtre d'une plateforme d'après son id (null pour le sol).
export const windowOf = (id: string): string | null =>
  id.startsWith('sol:') ? null : (id.split(':')[0] ?? null)

// Plateformes visibles : bords du haut des fenêtres (de la plus haute à la plus basse), puis les
// sols. minWidth = 2 diamètres ; un bord doit aussi laisser un diamètre au-dessus de lui dans la
// zone de travail, sinon le corps sortirait de son calque (fenêtre collée en haut de l'écran).
export function platformsOf(
  list: WindowList,
  screens: CompanionScreen[],
  minWidth: number
): Platform[] {
  const free = screens.filter((s) => !s.busy)
  const shown = list.windows.filter((w) => !w.minimized)
  const platforms: Platform[] = []
  shown.forEach((w, i) => {
    if (w.maximized || isFullscreen(w)) return
    const { x, y, width } = w.rect
    const above = shown.slice(0, i)
    const parts = free
      .filter((s) => y >= s.area.y + minWidth / 2 && y < s.area.y + s.area.height)
      .flatMap((s) => {
        const x1 = Math.max(x, s.area.x)
        const x2 = Math.min(x + width, s.area.x + s.area.width)
        return visible(x1, x2, y, above, minWidth).map((span) => ({ span, screen: s.id }))
      })
      .sort((a, b) => a.span[0] - b.span[0])
    parts.forEach(({ span: [x1, x2], screen: id }, n) =>
      platforms.push({ id: segmentId(w.handle, n), win: w.handle, x1, x2, y, left: x, screen: id })
    )
  })
  // Sol : bas de la zone de travail. Seule une fenêtre qui passe sous la barre des tâches le
  // cache ; une fenêtre agrandie s'arrête pile au-dessus (repli GetWindowRect : un peu plus bas).
  const overFloor = shown.filter((w) => !w.maximized)
  for (const s of free) {
    const { x, y, width, height } = s.area
    visible(x, x + width, y + height, overFloor, minWidth).forEach(([x1, x2], n) =>
      platforms.push({
        id: segmentId(`sol:${s.id}`, n),
        win: null,
        x1,
        x2,
        y: y + height,
        left: x,
        screen: s.id
      })
    )
  }
  return platforms
}

export interface WorldLoop {
  setBody(body: CompanionBody): void // le calque signale l'état du corps : règle la fréquence
  refresh(): void // relit tout de suite, même endormi ou caché (écrans ou taille changés…)
  stop(): void
}

// Boucle de lecture : setTimeout enchaînés, jamais deux lectures en parallèle. Envoie un monde à
// chaque lecture, même inchangé : le curseur sert au réveil.
export function startWorld(
  send: (world: CompanionWorld) => void,
  diameter: () => number
): WorldLoop {
  const startedAt = Date.now()
  let body: CompanionBody | null = null
  let list: WindowList = { foreground: null, windows: [] }
  let ready = false // une lecture a réussi : le monde envoyé contient les fenêtres
  let fails = 0 // échecs de suite
  let failingSince = 0
  let perchKey: string | null = null // fenêtre portée et son rectangle à la lecture précédente
  let movedAt = -Infinity
  let timer: ReturnType<typeof setTimeout> | null = null
  let reading = false
  let again = false // refresh() pendant une lecture : relire juste après
  let stopped = false

  const idle = (b: CompanionBody | null): boolean => b?.state === 'asleep' || b?.state === 'hidden'
  const perchWindow = (b: CompanionBody | null): string | null =>
    b?.perch ? windowOf(b.perch) : null

  function screensNow(): CompanionScreen[] {
    const displays = screen.getAllDisplays()
    const busy = busyScreens(list, displays)
    return displays.map((d) => ({ id: d.id, area: { ...d.workArea }, busy: busy.has(d.id) }))
  }

  // La fenêtre portée a-t-elle bougé depuis la lecture précédente ?
  function trackPerch(now: number): void {
    const win = perchWindow(body)
    const w = win ? list.windows.find((x) => x.handle === win) : undefined
    const key = w ? `${w.handle} ${w.rect.x} ${w.rect.y} ${w.rect.width} ${w.rect.height}` : null
    if (key && perchKey && key !== perchKey) movedAt = now
    perchKey = key
  }

  function delay(now: number): number {
    if (fails >= FAILS && now - failingSince >= FAILING_MS) return RETRY_MS
    if (idle(body)) return IDLE_MS
    return now - movedAt < FAST_FOR_MS ? FAST_MS : REST_MS
  }

  function schedule(ms: number): void {
    if (stopped) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void tick(), ms)
  }

  async function read(): Promise<void> {
    reading = true
    let next: WindowList | null
    try {
      next = await listWindows()
    } finally {
      reading = false
    }
    const now = Date.now()
    if (next) {
      list = next
      ready = true
      fails = 0
    } else {
      // outil lent ou absent : on garde la dernière liste connue
      if (fails === 0) failingSince = now
      fails++
    }
    trackPerch(now)
  }

  async function tick(): Promise<void> {
    timer = null
    if (stopped) return
    try {
      await read()
      const now = Date.now()
      // Avant la 1re lecture, le compagnon apparaîtrait sur le sol et pas sur la fenêtre active.
      if (stopped || (!ready && now - startedAt < FIRST_WORLD_MS)) return
      const screens = screensNow()
      send({
        screens,
        platforms: platformsOf(list, screens, 2 * diameter()),
        active: list.foreground,
        cursor: screen.getCursorScreenPoint(),
        time: now
      })
    } catch (error) {
      console.error('[photon] monde du compagnon :', error)
    } finally {
      if (again) {
        again = false
        schedule(0)
      } else schedule(delay(Date.now()))
    }
  }

  // Vraie lecture tout de suite, même endormi, caché ou outil en panne.
  function refresh(): void {
    if (stopped) return
    if (reading) again = true
    else schedule(0)
  }

  schedule(0)
  return {
    setBody(next) {
      const wake = idle(body) && !idle(next)
      if (perchWindow(next) !== perchWindow(body)) perchKey = null // autre fenêtre : pas un mouvement
      body = next
      if (wake) refresh()
    },
    refresh,
    stop() {
      stopped = true
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}
