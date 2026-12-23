// Cadence des animations. Sur un écran à 240 Hz, chaque image d'une fenêtre transparente fait
// travailler le process GPU et le bureau de Windows : 60 (ou 30) images par seconde suffisent.
// - nextFrame : boucle dessinée en JS, sans réveiller la page entre deux images.
// - capAnimations : animations CSS infinies (titre qui défile, aurore, disque…), sinon jouées à la
//   fréquence de l'écran. Les transitions et animations courtes gardent toute leur fluidité.
// Un seul battement : les boucles d'une fenêtre dessinent sur la même grille d'horloge (les créneaux
// à 30 sont aussi des créneaux à 60), dans la même image. Décalées, elles en produiraient deux fois plus.
const LEAD_MS = 4 // marge avant l'image visée : un minuteur en retard ne la rate pas
const EARLY_MS = 1 // un minuteur en avance ne redonne pas le créneau qu'il vient de servir
const POLL_FPS = 2 // animations toutes en pause ou au repos : simple coup d'œil, rien n'est dessiné
export const LOOP_FPS = 30

// Prochain créneau de la grille, en ms.
export const slotAfter = (now: number, fps: number): number =>
  ((Math.floor(((now + LEAD_MS + EARLY_MS) * fps) / 1000) + 1) * 1000) / fps

type Draw = (time: number) => void
interface Beat {
  early: Set<Draw> // juste avant l'image : avancer une animation pendant l'image en redemanderait une
  draws: Set<Draw>
}
const beats = new Map<number, Beat>() // dessins en attente, par créneau

// Une boucle qui plante n'arrête pas les autres.
function play(draws: Set<Draw>, time: number): void {
  for (const draw of draws) {
    try {
      draw(time)
    } catch (error) {
      reportError(error)
    }
  }
}

// Une seule minuterie et une seule image pour tout le créneau. Fenêtre cachée : rien ne tourne,
// requestAnimationFrame attend son retour.
function serve(at: number, beat: Beat): void {
  if (document.hidden) return void requestAnimationFrame(() => serve(at, beat))
  beats.delete(at)
  play(beat.early, performance.now())
  if (beat.draws.size > 0) requestAnimationFrame((time) => play(beat.draws, time))
}

function join(draw: Draw, fps: number, phase: keyof Beat): () => void {
  const now = performance.now()
  const at = slotAfter(now, fps)
  let beat = beats.get(at)
  if (!beat) {
    const fresh: Beat = (beat = { early: new Set(), draws: new Set() })
    beats.set(at, fresh)
    setTimeout(() => serve(at, fresh), Math.max(0, at - LEAD_MS - now))
  }
  const set = beat[phase].add(draw)
  return () => void set.delete(draw)
}

// Prochaine image, au prochain créneau de la grille ; `last` à 0 (boucle qui démarre) : tout de
// suite. Renvoie l'annulation.
export function nextFrame(draw: Draw, last: number, fps: number): () => void {
  if (last > 0) return join(draw, fps, 'draws')
  const raf = requestAnimationFrame(draw)
  return () => cancelAnimationFrame(raf)
}

// Fin du tour en cours d'une boucle (délai compris), en ms.
export function turnEnd(time: number, delay: number, duration: number): number {
  return delay + Math.ceil((time - delay) / duration) * duration
}

// Vitesse 0 plutôt que pause() : animation-play-state (classe .paused…) continue d'agir.
// calm : plus rien à animer pour l'instant ; chaque boucle finit son tour, puis attend.
export function capAnimations(fps = LOOP_FPS, calm: () => boolean = () => false): void {
  const loops = new Set<Animation>()
  let last = 0
  let cancel: (() => void) | null = null

  function step(time: number): void {
    const dt = last ? Math.min(time - last, 100) : 0
    last = time
    const rest = loops.size > 0 && calm()
    // Tout lire, puis tout écrire : lire une animation après en avoir avancé une recalcule la page.
    const moves: [Animation, number][] = []
    for (const loop of loops) {
      const effect = loop.effect as KeyframeEffect | null
      if (!effect || loop.playState === 'idle' || !effect.target?.isConnected) {
        loops.delete(loop)
        continue
      }
      if (loop.playState !== 'running') continue
      const now = Number(loop.currentTime ?? 0)
      const { delay = 0, duration } = effect.getTiming()
      const turn = Number(duration)
      const end = rest && turn > 0 ? turnEnd(now, delay, turn) : Infinity
      if (now === end) continue
      moves.push([loop, Math.min(now + dt, end)])
    }
    for (const [loop, to] of moves) loop.currentTime = to
    cancel = loops.size > 0 ? join(step, moves.length > 0 ? fps : POLL_FPS, 'early') : null
    if (!cancel) last = 0
  }

  document.addEventListener(
    'animationstart',
    (event) => {
      const known = loops.size
      for (const loop of (event.target as Element).getAnimations({ subtree: true })) {
        if (loops.has(loop) || loop.effect?.getTiming().iterations !== Infinity) continue
        loop.playbackRate = 0
        loops.add(loop)
      }
      if (loops.size === known) return
      cancel?.() // peut-être en simple veille : la nouvelle boucle démarre au prochain créneau
      cancel = join(step, fps, 'early')
    },
    true
  )
}
