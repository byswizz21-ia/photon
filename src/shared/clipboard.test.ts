import { expect, test } from 'vitest'
import {
  addClip,
  clearClips,
  isLink,
  legacyPins,
  matchClip,
  MAX_IMAGES,
  MAX_ITEMS,
  MAX_PINS,
  orderClips,
  parseClipHistory,
  pinClip,
  type ClipItem
} from './clipboard'

const id = (n: number): string => n.toString(16).padStart(16, '0')
const text = (n: number, extra: Partial<ClipItem> = {}): ClipItem => ({
  id: id(n),
  kind: 'text',
  text: `texte ${n}`,
  files: [],
  at: n,
  pinnedAt: null,
  ...extra
})

test('lien seul, http ou https', () => {
  expect(isLink('https://exemple.fr/page?a=1')).toBe(true)
  expect(isLink('  http://exemple.fr  ')).toBe(true)
  expect(isLink('voir https://exemple.fr')).toBe(false)
  expect(isLink('javascript:alert(1)')).toBe(false)
  expect(isLink('file:///C:/Windows')).toBe(false)
  expect(isLink('https://')).toBe(false)
})

test('historique relu : éléments invalides ou en double écartés, fichier illisible refusé', () => {
  expect(() => parseClipHistory(null)).toThrow()
  expect(() => parseClipHistory({ version: 1 })).toThrow()
  const items = parseClipHistory({
    version: 1,
    items: [
      text(1),
      text(1),
      { ...text(2), id: '../../evil' },
      { ...text(3), kind: 'exe' },
      { ...text(4), text: '   ' },
      { id: id(5), kind: 'files', files: ['C:\\a.txt', 3], at: 5, pinnedAt: 9 },
      { id: id(6), kind: 'files', files: [], at: 6, pinnedAt: null },
      { id: id(7), kind: 'image', text: 'ignoré', at: 7 }
    ]
  })
  expect(items.map((i) => i.id)).toEqual([id(1), id(5), id(7)])
  expect(items[1]).toMatchObject({ files: ['C:\\a.txt'], pinnedAt: 9 })
  expect(items[2]).toMatchObject({ text: '', files: [], pinnedAt: null })
})

test('nouvelle copie en tête, une copie connue remonte et garde son épingle', () => {
  let items = [text(1), text(2, { pinnedAt: 50 })]
  items = addClip(items, text(3))
  expect(items.map((i) => i.id)).toEqual([id(3), id(1), id(2)])
  items = addClip(items, text(2, { at: 99 }))
  expect(items[0]).toMatchObject({ id: id(2), at: 99, pinnedAt: 50 })
  expect(items).toHaveLength(3)
})

test('limites : historique, images et épinglés', () => {
  let items: ClipItem[] = []
  for (let n = 1; n <= MAX_ITEMS + 10; n++) items = addClip(items, text(n))
  expect(items).toHaveLength(MAX_ITEMS)
  expect(items[0]?.id).toBe(id(MAX_ITEMS + 10))

  let images: ClipItem[] = []
  for (let n = 1; n <= MAX_IMAGES + 5; n++) images = addClip(images, text(n, { kind: 'image' }))
  expect(images).toHaveLength(MAX_IMAGES)

  let pins: ClipItem[] = []
  for (let n = 1; n <= MAX_PINS + 3; n++) {
    pins = addClip(pins, text(n))
    pins = pinClip(pins, id(n), true, n)
  }
  expect(pins).toHaveLength(MAX_PINS)
  expect(pins.some((i) => i.id === id(1))).toBe(false) // la plus ancienne épingle part
})

test('tout effacer garde les épinglés ; affichage : épinglés (le dernier d’abord) puis le reste', () => {
  const items = [text(1), text(2, { pinnedAt: 10 }), text(3), text(4, { pinnedAt: 20 })]
  expect(clearClips(items).map((i) => i.id)).toEqual([id(2), id(4)])
  expect(orderClips(items).map((i) => i.id)).toEqual([id(4), id(2), id(1), id(3)])
  expect(pinClip(items, id(4), false, 0)[3]?.pinnedAt).toBeNull()
})

test('recherche sans accents ni majuscules, dans les chemins aussi ; filtre par type', () => {
  const note = text(1, { text: 'Réunion de Lundi' })
  const files: ClipItem = { ...text(2), kind: 'files', text: '', files: ['C:\\Docs\\Facture.pdf'] }
  expect(matchClip(note, 'reunion', 'all')).toBe(true)
  expect(matchClip(note, 'LUNDI', 'text')).toBe(true)
  expect(matchClip(note, '', 'link')).toBe(false)
  expect(matchClip(files, 'facture', 'files')).toBe(true)
  expect(matchClip(files, 'facture', 'image')).toBe(false)
})

test('épingles de l’ancien widget reprises sans perte, dans le même ordre', () => {
  const idOf = (t: string): string => id(t.length)
  const items = legacyPins({ pins: ['abc', 'https://a.fr', 'abc', 42, '  '] }, idOf, 1000)
  expect(items.map((i) => [i.text, i.kind])).toEqual([
    ['abc', 'text'],
    ['https://a.fr', 'link']
  ])
  expect(orderClips(items).map((i) => i.text)).toEqual(['abc', 'https://a.fr'])
  expect(items.every((i) => i.pinnedAt !== null)).toBe(true)
  expect(legacyPins(null, idOf, 0)).toEqual([])
})
