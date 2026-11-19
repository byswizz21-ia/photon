// Widget « Appel » : micro coupé ou non, apps qui l'utilisent (src/main/mic.ts). Logique pure.

export interface MicUser {
  name: string // « Discord », « Teams »…
  since: number // ms, début de l'utilisation
}

export interface CallState {
  muted: boolean | null // null : aucun micro, ou outil natif indisponible
  users: MicUser[] // apps qui utilisent le micro en ce moment, la plus ancienne d'abord
  shortcut: string | null // raccourci vraiment enregistré (le choisi peut être pris par une app)
}

// Raccourcis proposés pour couper le micro ; '' = aucun. Choisi pris : les suivants servent de repli.
export const MIC_SHORTCUTS = ['Ctrl+Alt+M', 'Ctrl+Shift+M', 'Super+Alt+M', 'Ctrl+Alt+K'] as const

// Clé du registre (ConsentStore\microphone) → nom lisible.
// Appli du Store : « Microsoft.WindowsCamera_8wekyb3d8bbwe » → « WindowsCamera ».
// Appli classique (NonPackaged) : « C:#Users#…#Discord.exe » → « Discord ».
export function micAppName(key: string, packaged: boolean): string {
  if (!packaged) {
    const file = key.split('#').pop() ?? key
    return file.replace(/\.exe$/i, '') || key
  }
  const id = key.split('_')[0] ?? key
  const parts = id.split('.')
  return (parts.length > 1 ? parts.slice(1).join(' ') : id) || key
}

// Durée d'un appel : « 4:05 », « 1:02:09 ».
export function callDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
