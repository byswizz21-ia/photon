// Débit lisible, en octets comme le Gestionnaire des tâches (1 Mo = 1000² octets).
export function formatRate(bytes: number): string {
  if (bytes < 1000) return `${Math.round(bytes)} o/s`
  if (bytes < 1000 ** 2) return `${Math.round(bytes / 1000)} Ko/s`
  return `${(bytes / 1000 ** 2).toFixed(1).replace('.', ',')} Mo/s`
}
