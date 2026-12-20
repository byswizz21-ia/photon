// Liste blanche de la télécommande : seules ces actions existent. Pas de commande libre, pas de
// chemin : une app se désigne par sa place dans le widget Lanceur.
export const REMOTE_ACTIONS = [
  'music:toggle',
  'music:previous',
  'music:next',
  'volume:down',
  'volume:up',
  'volume:mute',
  'mic:mute',
  'launch'
] as const

export type RemoteAction =
  { action: Exclude<(typeof REMOTE_ACTIONS)[number], 'launch'> } | { action: 'launch'; app: number }

export const MAX_APPS = 24

export function parseAction(raw: unknown): RemoteAction | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { action, app } = raw as Record<string, unknown>
  if (!(REMOTE_ACTIONS as readonly unknown[]).includes(action)) return null
  if (action !== 'launch') return { action } as RemoteAction
  return Number.isInteger(app) && (app as number) >= 0 && (app as number) < MAX_APPS
    ? { action, app: app as number }
    : null
}

// Apps des widgets Lanceur du profil, dans l'ordre, sans doublon (casse ignorée).
export function launcherApps(
  widgets: { type: string; settings: Record<string, unknown> }[]
): string[] {
  const apps: string[] = []
  for (const widget of widgets) {
    if (widget.type !== 'launcher' || !Array.isArray(widget.settings.apps)) continue
    for (const path of widget.settings.apps) {
      if (typeof path !== 'string' || !path) continue
      if (!apps.some((known) => known.toLowerCase() === path.toLowerCase())) apps.push(path)
    }
  }
  return apps.slice(0, MAX_APPS)
}

// « C:\…\Discord.lnk » → « Discord » (même règle que le widget Lanceur).
export const appName = (path: string): string => {
  const file =
    path
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop() ?? path
  return file.replace(/\.[^.]*$/, '') || file
}
