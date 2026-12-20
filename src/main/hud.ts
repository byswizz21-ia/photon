// Pop-ups système dans l'Îlot : volume, son coupé, luminosité, sortie audio, chargeur, batterie
// faible, Verr. Maj / Verr. Num. L'outil natif hud.cs écoute Windows (rappels, pas de scrutation
// sauf l'état des deux verrous) ; ici une boucle attend ses événements (« next ») et les montre
// dans l'îlot. Actif seulement si l'îlot l'est et qu'au moins un pop-up est coché ; sinon l'outil
// est arrêté. Îlot caché (jeu en plein écran, Photon ouvert) : rien, Windows affiche les siens.
import { hudActivity, parseHudEvents, type PowerState } from '../shared/hud'
import { data } from './data'
import source from './hud.cs?raw'
import { showIslandActivity } from './island'
import { nativeTool } from './native'

const tool = nativeTool(source, 'Photon.Hud')
const WAIT_MS = 25_000 // attente d'un événement par tour (l'outil répond [] au bout)
const RETRY_MS = 5_000 // outil tombé : relancé après une pause

let running = false
let power: PowerState | null = null // dernier état de l'alimentation (référence)

const wanted = (): boolean => {
  const { enabled, hud } = data.settings.island
  return enabled && Object.values(hud).some(Boolean)
}

const delay = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

async function loop(): Promise<void> {
  running = true
  let started = false
  while (wanted()) {
    if (!started) started = (await tool.send('start')) !== null
    const reply = started ? await tool.send(`next ${WAIT_MS}`, WAIT_MS + 5_000) : null
    if (reply === null) {
      started = false // tué ou tombé : la commande suivante le relance
      await delay(RETRY_MS)
      continue
    }
    for (const event of parseHudEvents(reply)) {
      const activity = hudActivity(event, data.settings.island.hud, power)
      if (event.type === 'power') power = event
      if (activity) showIslandActivity(activity)
    }
  }
  tool.stop()
  power = null
  running = false
}

// Démarrage et réglages de l'îlot changés.
export function syncHud(): void {
  if (wanted() && !running) void loop()
  else if (!wanted()) tool.stop() // la boucle voit l'outil tomber et s'arrête
}
