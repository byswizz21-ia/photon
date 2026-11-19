// Widget « Agents » : sessions Claude Code récentes, tenues à jour par leurs hooks (POST /claude).
// En mémoire seulement : un redémarrage de Photon repart d'une liste vide.
import { applyHook, type AgentSession, type HookEvent } from '../shared/bridge'
import { announce } from './announce'
import { send } from './window'

let sessions: AgentSession[] = []

export const agents = (): AgentSession[] => sessions

export function onHook(hook: HookEvent): void {
  const result = applyHook(sessions, hook, Date.now())
  sessions = result.sessions
  send('photon:agents', sessions)
  if (result.alert) {
    const body = sessions.find((s) => s.id === hook.session)?.message
    announce('agents', { title: result.alert, body: body || undefined })
  }
}

// Croix du widget : oublier une session.
export function forgetAgent(id: unknown): void {
  if (!sessions.some((s) => s.id === id)) return
  sessions = sessions.filter((s) => s.id !== id)
  send('photon:agents', sessions)
}
