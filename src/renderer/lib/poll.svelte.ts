// Lecture répétée pour les widgets : tout de suite à l'ouverture de Photon, puis toutes les
// `ms` millisecondes, et seulement fenêtre visible (rien ne tourne quand Photon est caché).
// À appeler pendant l'initialisation du composant (comme un $effect).
import type { Feed } from '../../shared/api'
import { app } from '../state.svelte'

// Widget épinglé sur le bureau : visible longtemps, donc lu moins souvent (une fois toutes les
// 10 s au plus), et seulement quand sa fenêtre est vraiment à l'écran (pas couverte).
export const DESK_POLL_MS = 10_000

// Première lecture d'un flux encore en cours côté Windows (widget ajouté, ville changée) :
// relue toutes les 2 s jusqu'à l'arrivée des données, au lieu d'attendre le tour suivant.
const PENDING_MS = 2_000

// Vrai si Photon n'a encore jamais lu ce flux (ni données ni erreur).
export const feedPending = (feed: Feed<unknown> | null | undefined): boolean =>
  !!feed && feed.updatedAt === null && feed.error === null

// `read` qui renvoie true : donnée pas encore prête, relue dans PENDING_MS.
// `deps` : réglages dont dépend la lecture ; s'ils changent, relue tout de suite.
export function pollWhileVisible(read: () => unknown, ms: number, deps?: () => unknown): void {
  $effect(() => {
    deps?.()
    if (!app.visible) return
    if (app.desk) ms = Math.max(ms, DESK_POLL_MS)
    // Lecture lente (lecteur réseau) : on saute les tours tant que la précédente n'a pas fini.
    let busy = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const run = (): void => {
      if (busy) return
      busy = true
      clearTimeout(retry)
      Promise.resolve()
        .then(read)
        .then((pending) => {
          if (pending === true) retry = setTimeout(run, PENDING_MS)
        })
        .catch((error: unknown) => console.error('[photon] lecture impossible', error))
        .finally(() => (busy = false))
    }
    run()
    const timer = setInterval(run, ms)
    return () => {
      clearInterval(timer)
      clearTimeout(retry)
    }
  })
}
