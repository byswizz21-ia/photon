// Recherche dans les réglages : accents et majuscules ignorés, chaque mot tapé doit commencer un
// mot du texte (« son » trouve « Sons », pas « Personnalisée »).
export const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const words = (text: string): string[] =>
  normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

export function matchesQuery(text: string, query: string): boolean {
  const wanted = words(query)
  if (wanted.length === 0) return true
  const have = words(text)
  return wanted.every((word) => have.some((h) => h.startsWith(word)))
}
