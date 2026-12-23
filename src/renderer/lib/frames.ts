// Cadence des animations. Sur un écran à 240 Hz, chaque image d'une fenêtre transparente fait
// travailler le process GPU et le bureau de Windows : 60 (ou 30) images par seconde suffisent.
// - nextFrame : boucle dessinée en JS, sans réveiller la page entre deux images.
// - capAnimations : animations CSS infinies (titre qui défile, aurore, disque…), sinon jouées à la
//   fréquence de l'écran. Les transitions et animations courtes gardent toute leur fluidité.
const LEAD_MS = 4 // marge avant l'image visée : un minuteur en retard ne la rate pas
export const LOOP_FPS = 30

export const frameWait = (last: number, now: number, fps: number): number =>
  Math.max(0, last + 1000 / fps - now - LEAD_MS)

// Prochaine image, au plus tôt 1/fps après `last` (horloge de requestAnimationFrame, 0 : tout de
// suite). Renvoie l'annulation.
export function nextFrame(draw: (time: number) => void, last: number, fps: number): () => void {
  let raf = 0
  const wait = last > 0 ? frameWait(last, performance.now(), fps) : 0
  const ask = (): void => void (raf = requestAnimationFrame(draw))
  const timer = wait > 0 ? setTimeout(ask, wait) : undefined
  if (timer === undefined) ask()
  return () => {
    clearTimeout(timer)
    cancelAnimationFrame(raf)
  }
}

// Vitesse 0 plutôt que pause() : animation-play-state (classe .paused…) continue d'agir.
export function capAnimations(fps = LOOP_FPS): void {
  const loops = new Set<Animation>()
  let last = 0
  let cancel: (() => void) | null = null

  function step(time: number): void {
    cancel = null
    const dt = last ? Math.min(time - last, 250) : 0
    last = time
    for (const loop of loops) {
      const target = (loop.effect as KeyframeEffect | null)?.target
      if (loop.playState === 'idle' || !target?.isConnected) loops.delete(loop)
      else if (loop.playState === 'running') loop.currentTime = Number(loop.currentTime ?? 0) + dt
    }
    if (loops.size > 0) cancel = nextFrame(step, last, fps)
    else last = 0
  }

  document.addEventListener(
    'animationstart',
    (event) => {
      for (const loop of (event.target as Element).getAnimations({ subtree: true })) {
        if (loops.has(loop) || loop.effect?.getTiming().iterations !== Infinity) continue
        loop.playbackRate = 0
        loops.add(loop)
      }
      if (loops.size > 0) cancel ??= nextFrame(step, last, fps)
    },
    true
  )
}
