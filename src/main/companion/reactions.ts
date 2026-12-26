// Réactions du compagnon à ce qui se passe dans Photon et sur le PC : tâche ou habitude cochée,
// image copiée, secteur branché. Juste une émotion, jamais une phrase, rien n'est envoyé.
import { powerMonitor } from 'electron'
import type { CompanionEmotion } from '../../shared/api'
import { parseTodo } from '../../shared/todo'
import { onClipImage } from '../clipboard'
import { bubbleOpen } from './brain'
import { bodyShown, sendBodyLayer } from './window'

export function react(emotion: CompanionEmotion): void {
  if (bodyShown() && !bubbleOpen()) sendBodyLayer('companion:gesture', { kind: 'emotion', emotion })
}

// Coché : content ; tout est coché : la fête.
export const reactChecked = (left = 1): void => react(left === 0 ? 'cheer' : 'happy')

const habitDays = (raw: unknown): number => {
  const habits = (raw as { habits?: unknown } | null)?.habits
  if (!Array.isArray(habits)) return 0
  return habits.reduce((n: number, h) => n + (Array.isArray(h?.days) ? h.days.length : 0), 0)
}

// Données d'un widget enregistrées (to-do, habitudes) : ce qui vient d'être coché ; null : rien.
export function checkedIn(key: string, before: unknown, after: unknown): CompanionEmotion | null {
  if (/^todo(-|$)/.test(key)) {
    const was = new Map(parseTodo(before).tasks.map((t) => [t.id, t.done]))
    const { tasks } = parseTodo(after)
    if (!tasks.some((t) => t.done && was.get(t.id) === false)) return null
    return tasks.every((t) => t.done) ? 'cheer' : 'happy'
  }
  if (/^habits(-|$)/.test(key)) return habitDays(after) > habitDays(before) ? 'cheer' : null
  return null
}

export function reactSaved(key: unknown, before: unknown, after: unknown): void {
  const emotion = typeof key === 'string' && before ? checkedIn(key, before, after) : null
  if (emotion) react(emotion)
}

export function startReactions(): void {
  onClipImage(() => react('happy'))
  powerMonitor.on('on-ac', () => react('happy'))
  powerMonitor.on('on-battery', () => react('surprised'))
}
