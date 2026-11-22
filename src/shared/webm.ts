// Durée d'un WebM de MediaRecorder : Chromium l'écrit en flux, sans durée (lecteurs sans barre de
// progression, ffprobe « N/A »). On ajoute l'élément Duration dans Info, en tête de fichier.

const INFO = [0x15, 0x49, 0xa9, 0x66]
const TIMECODE_SCALE = [0x2a, 0xd7, 0xb1]
const DURATION = [0x44, 0x89]

// Entier EBML de taille variable (vint) : longueur donnée par le premier bit à 1.
function vint(bytes: Uint8Array, at: number): { value: number; length: number } | null {
  const first = bytes[at]
  if (first === undefined || first === 0) return null
  const length = Math.clz32(first) - 23
  if (at + length > bytes.length) return null
  let value = first & (0xff >> length)
  for (let i = 1; i < length; i++) value = value * 256 + bytes[at + i]!
  return { value, length }
}

const find = (bytes: Uint8Array, id: number[], from: number, to: number): number => {
  for (let i = from; i <= to - id.length; i++) if (id.every((b, k) => bytes[i + k] === b)) return i
  return -1
}

// head : début du fichier (quelques Ko). Renvoie le nouvel en-tête et l'octet du fichier
// d'origine à partir duquel recopier la suite, ou null (déjà une durée, format inattendu).
export function withDuration(
  head: Uint8Array,
  ms: number
): { head: Uint8Array; resumeAt: number } | null {
  const start = find(head, INFO, 0, Math.min(head.length, 512))
  if (start < 0) return null
  const size = vint(head, start + INFO.length)
  if (!size) return null
  const body = start + INFO.length + size.length
  const end = body + size.value
  if (end > head.length || find(head, DURATION, body, end) >= 0) return null
  let scale = 1_000_000 // ns par unité de temps (défaut WebM : la milliseconde)
  const tc = find(head, TIMECODE_SCALE, body, end)
  if (tc >= 0) {
    const n = vint(head, tc + TIMECODE_SCALE.length)
    if (n && n.length === 1) {
      let v = 0
      for (let i = 0; i < n.value; i++) v = v * 256 + head[tc + 4 + i]!
      if (v > 0) scale = v
    }
  }
  const duration = new Uint8Array(11)
  duration.set([...DURATION, 0x88])
  new DataView(duration.buffer).setFloat64(3, (ms * 1_000_000) / scale)
  const newSize = size.value + duration.length
  const sizeBytes = new Uint8Array(8) // vint sur 8 octets : 0x01 puis 7 octets
  sizeBytes[0] = 0x01
  for (let i = 7, v = newSize; i >= 1; i--, v = Math.floor(v / 256)) sizeBytes[i] = v & 0xff
  const out = new Uint8Array(start + INFO.length + 8 + newSize)
  out.set(head.subarray(0, start + INFO.length))
  out.set(sizeBytes, start + INFO.length)
  out.set(head.subarray(body, end), start + INFO.length + 8)
  out.set(duration, start + INFO.length + 8 + size.value)
  return { head: out, resumeAt: end }
}
