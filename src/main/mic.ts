// Micro de Windows : couper / rétablir (raccourci global, widget « Appel ») et apps qui
// l'utilisent en ce moment. Passe par l'outil natif du son (audio.cs).
import { micAppName, type CallState, type MicUser } from '../shared/call'
import { announce, withdraw } from './announce'
import { tool } from './audio'
import { registerShortcut } from './shortcut'

const KEY = 'mic-muted' // carte collante « Micro coupé »
let active: string | null = null // raccourci enregistré
let toggling: Promise<unknown> = Promise.resolve() // appuis traités l'un après l'autre

// '' : aucun raccourci. Pas de repli : un raccourci global pris en silence (Ctrl+Maj+M = micro de
// Teams, panneau Problèmes de VS Code…) volerait la touche à l'app ; les réglages disent qu'il est pris.
export function registerMicShortcut(preferred: string): void {
  active = registerShortcut('mic', preferred, [], () => {
    toggling = toggling.then(toggleMic, toggleMic)
  })
}

async function command(line: string): Promise<boolean | null> {
  try {
    const raw = JSON.parse((await tool.send(line)) ?? 'null') as { muted?: unknown } | null
    return typeof raw?.muted === 'boolean' ? raw.muted : null
  } catch {
    return null
  }
}

async function users(): Promise<MicUser[]> {
  try {
    const raw = JSON.parse((await tool.send('micuse')) ?? 'null') as { users?: unknown } | null
    if (!Array.isArray(raw?.users)) return []
    const byName = new Map<string, number>() // une ligne par app (plusieurs versions installées)
    for (const u of raw.users as { key?: unknown; packaged?: unknown; since?: unknown }[]) {
      if (typeof u.key !== 'string' || typeof u.since !== 'number') continue
      const name = micAppName(u.key, u.packaged === true)
      byName.set(name, Math.min(u.since, byName.get(name) ?? Infinity))
    }
    return [...byName].map(([name, since]) => ({ name, since })).sort((a, b) => a.since - b.since)
  } catch {
    return []
  }
}

export async function call(): Promise<CallState> {
  const [muted, list] = await Promise.all([command('mic'), users()])
  return { muted, users: list, shortcut: active }
}

// Indicateur : carte collante tant que le micro est coupé par Photon.
function show(muted: boolean): void {
  if (muted) {
    announce('call', {
      title: 'Micro coupé',
      body: 'Personne ne t’entend. Même raccourci pour le rétablir.',
      sticky: true,
      key: KEY
    })
  } else {
    withdraw(KEY)
    announce('call', { title: 'Micro rétabli' })
  }
}

export async function setMic(muted: unknown): Promise<CallState | null> {
  if (typeof muted !== 'boolean') return null
  const now = await command(`micmute ${muted ? 1 : 0}`)
  if (now !== null) show(now)
  return call()
}

// Raccourci et télécommande du téléphone. Renvoie le nouvel état ; null : aucun micro.
export async function toggleMic(): Promise<boolean | null> {
  const muted = await command('mic')
  if (muted === null) {
    announce('call', { title: 'Aucun micro trouvé' })
    return null
  }
  return (await setMic(!muted))?.muted ?? null
}
