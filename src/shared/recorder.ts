// Enregistrement d'écran : règles partagées par Photon et la fenêtre cachée qui filme.

// Raccourcis proposés dans le widget (pas Ctrl+Maj+R : rechargement forcé des navigateurs,
// ni Win+Alt+R : enregistrement de la Xbox Game Bar).
export const RECORD_SHORTCUTS = ['Ctrl+Alt+R', 'Alt+F9', 'Ctrl+Shift+F9', 'Ctrl+Alt+F10'] as const

// Formats essayés dans l'ordre : VP9 (lu par Windows, navigateurs, VLC), puis H264, puis VP8.
export const RECORD_MIMES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=h264,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
] as const

export const chooseMime = (supported: (mime: string) => boolean): string =>
  RECORD_MIMES.find(supported) ?? ''

const pad = (n: number): string => String(n).padStart(2, '0')

// « Photon 2026-11-19 14-03-22.webm », « … (2).webm » si le nom est déjà pris.
export function recordingName(date: Date, copy = 1): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const time = `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
  return `Photon ${day} ${time}${copy > 1 ? ` (${copy})` : ''}.webm`
}
