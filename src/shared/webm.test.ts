import { describe, expect, it } from 'vitest'
import { withDuration } from './webm'

// En-tête réel de MediaRecorder (Chromium), coupé après Info.
// Test lu par le typecheck web (pas de Buffer) : hex décodé à la main.
const HEAD = Uint8Array.from(
  (
    '1a45dfa39f4286810142f7810142f2810442f381084282847765626d42878104428581021853806701ffffffffffffff' +
    '1549a966992ad7b1830f42404d80864368726f6d655741864368726f6d651654ae6b'
  )
    .match(/../g)!
    .map((h) => parseInt(h, 16))
)

describe('withDuration', () => {
  it('ajoute Duration dans Info, en unités de TimecodeScale (ms ici)', () => {
    const fixed = withDuration(HEAD, 3500)!
    expect(fixed).not.toBeNull()
    const info = 0x30
    expect(fixed.resumeAt).toBe(info + 4 + 1 + 0x19)
    // taille sur 8 octets = 25 + 11
    expect([...fixed.head.subarray(info + 4, info + 12)]).toEqual([1, 0, 0, 0, 0, 0, 0, 36])
    const d = fixed.head.subarray(fixed.head.length - 11)
    expect([...d.subarray(0, 3)]).toEqual([0x44, 0x89, 0x88])
    expect(new DataView(d.buffer, d.byteOffset + 3, 8).getFloat64(0)).toBe(3500)
    // le début (EBML, Segment) est inchangé
    expect([...fixed.head.subarray(0, info)]).toEqual([...HEAD.subarray(0, info)])
  })

  it("ne touche pas un fichier qui a déjà une durée ou n'est pas un WebM", () => {
    const once = withDuration(HEAD, 1000)!
    const again = new Uint8Array([...once.head, ...HEAD.subarray(once.resumeAt)])
    expect(withDuration(again, 1000)).toBeNull()
    expect(withDuration(new Uint8Array(64), 1000)).toBeNull()
  })
})
