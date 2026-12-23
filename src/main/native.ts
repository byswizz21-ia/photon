// Outils natifs Windows : les .cs de ce dossier, compilés au build en un seul PhotonTools.exe
// (electron.vite.config.ts, src/main/host.cs). Un processus par outil (≈ 10 Mo, prêt en ≈ 0,1 s),
// puis quelques ms par commande. Une commande par ligne, une réponse par ligne.
// Chaque outil s'arrête tout seul à la fermeture de Photon (son entrée standard se ferme).
import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const STUCK_MS = 10_000 // outil bloqué : on le tue, la commande suivante le relance
const REST_MS = 60_000

// Installé : hors de app.asar (asarUnpack dans electron-builder.yml), Windows ne lance pas un exe
// rangé dans une archive.
const exe = (): string =>
  join(app.getAppPath(), 'out/tools/PhotonTools.exe').replace('app.asar', 'app.asar.unpacked')

interface Running {
  proc: ChildProcessWithoutNullStreams
  waiting: ((line: string | null) => void)[] // une réponse par ligne, dans l'ordre
}

// name : classe C# Photon.<name>.<name>, avec `public static string Run(string line)`.
// rest : outil sans état, utile de temps en temps ; arrêté après une minute sans commande, relancé
// à la suivante. Sinon gardé ouvert (écoute de Windows, barre cachée, réponse attendue tout de suite).
export function nativeTool(name: string, { rest = false } = {}) {
  let child: Running | null = null
  let idle: ReturnType<typeof setTimeout> | undefined
  let warned = false // exe absent ou bloqué (antivirus) : dit une fois, pas à chaque essai

  function unavailable(error: unknown): void {
    if (!warned) console.warn(`[photon] outil ${name} impossible à lancer : ${String(error)}`)
    warned = true
  }

  function helper(): Running {
    if (child) return child
    const proc = spawn(exe(), [name], { windowsHide: true })
    const running: Running = { proc, waiting: [] }
    const stop = (): void => {
      if (child === running) child = null
      for (const reply of running.waiting.splice(0)) reply(null)
    }
    proc.on('exit', stop)
    proc.on('error', (error) => {
      unavailable(error)
      stop()
    })
    proc.stdin.on('error', () => {}) // outil déjà fermé : la réponse arrive à null par stop()
    proc.stderr.resume() // vidé : un tampon d'erreurs plein bloquerait l'outil
    createInterface({ input: proc.stdout }).on('line', (line) => running.waiting.shift()?.(line))
    child = running
    return running
  }

  // Entrée fermée : l'outil finit proprement. Oublié tout de suite, la commande suivante en lance
  // un autre sans attendre sa fin.
  function relax(): void {
    clearTimeout(idle)
    if (!rest) return
    idle = setTimeout(() => {
      if (!child || child.waiting.length > 0) return
      child.proc.stdin.end()
      child = null
    }, REST_MS)
  }

  // Réponse brute, ou null si l'outil est indisponible ou plus lent que `wait` ms. Une commande
  // qui attend l'utilisateur (pipette) passe un `wait` plus long : l'outil n'est pas tué avant.
  // Une réponse en retard est quand même consommée : l'ordre des lignes reste juste.
  async function send(command: string, wait = STUCK_MS): Promise<string | null> {
    try {
      return await new Promise((resolve) => {
        const { proc, waiting } = helper()
        const late = setTimeout(() => resolve(null), wait)
        const stuck = setTimeout(() => proc.kill(), Math.max(wait, STUCK_MS)) // pipette : 35 s
        waiting.push((line) => {
          clearTimeout(late)
          clearTimeout(stuck)
          relax()
          resolve(line)
        })
        proc.stdin.write(`${command}\n`)
      })
    } catch (error) {
      unavailable(error) // spawn lève tout de suite pour certaines erreurs de Windows
      return null
    }
  }

  // Outil qui écoute Windows en continu (pop-ups système) : coupé quand la fonction l'est.
  const stop = (): void => void child?.proc.kill()

  // Lancé d'avance (commande vide, sans effet) : prêt quand la vraie arrive.
  return { send, start: (): void => void send(''), stop }
}
