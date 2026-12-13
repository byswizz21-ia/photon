import { describe, expect, test } from 'vitest'
import type { ClaudeMessage, CompanionBubble } from '../../shared/api'
import {
  BUBBLE_WIDTH,
  GAP,
  MARGIN,
  TAIL_INSET,
  bubbleEmotion,
  bubbleLimits,
  placeBubble,
  type BubbleInput
} from './bubble'

const AREA = { width: 1920, height: 1040 }
const R = 20

const input = (cx: number, cy: number, o: Partial<BubbleInput> = {}): BubbleInput => ({
  cx,
  cy,
  r: R,
  width: 360,
  height: 200,
  area: AREA,
  prev: null,
  ...o
})

describe('bubbleLimits', () => {
  test('360 px de large et la moitié de la hauteur au plus', () => {
    expect(bubbleLimits(AREA)).toEqual({ width: BUBBLE_WIDTH, height: 520 })
  })

  test('écran étroit : la largeur suit, marges gardées', () => {
    expect(bubbleLimits({ width: 300, height: 600 }).width).toBe(300 - 2 * MARGIN)
  })
})

describe('placeBubble', () => {
  test('corps posé en bas : au-dessus, centrée, pointe sous le corps', () => {
    const p = placeBubble(input(960, 1000))
    expect(p.side).toBe('top')
    expect(p.x).toBe(960 - 180)
    expect(p.y + 200).toBe(1000 - R - GAP)
    expect(p.tail).toBe(180)
  })

  test('corps en haut de l’écran : en dessous', () => {
    const p = placeBubble(input(960, 60))
    expect(p.side).toBe('bottom')
    expect(p.y).toBe(60 + R + GAP)
  })

  test('le côté qui a le plus de place', () => {
    expect(placeBubble(input(960, 700)).side).toBe('top')
    expect(placeBubble(input(960, 300)).side).toBe('bottom')
  })

  test('près d’un bord : gardée dans l’écran, la pointe suit le corps', () => {
    const p = placeBubble(input(20, 1000))
    expect(p.x).toBe(MARGIN)
    expect(p.tail).toBe(TAIL_INSET) // le corps est plus à gauche que le coin : pointe bornée
    const q = placeBubble(input(1850, 1000))
    expect(q.x + 360).toBe(1920 - MARGIN)
    expect(q.tail).toBe(1850 - q.x)
  })

  test('ni au-dessus ni en dessous : sur le côté le plus large', () => {
    const area = { width: 1920, height: 400 }
    const p = placeBubble(input(300, 200, { area, height: 300 }))
    expect(p.side).toBe('right')
    expect(p.x).toBe(300 + R + GAP)
    expect(p.y).toBeGreaterThanOrEqual(MARGIN)
    expect(p.y + 300).toBeLessThanOrEqual(400 - MARGIN)
  })

  test('garde son côté tant qu’il convient (pas de saut pendant un vol)', () => {
    expect(placeBubble(input(960, 300, { prev: 'top' })).side).toBe('top')
    expect(placeBubble(input(960, 100, { prev: 'top' })).side).toBe('bottom')
  })

  test('rien ne suffit : reste dans la zone', () => {
    const area = { width: 400, height: 300 }
    const p = placeBubble(input(200, 150, { area, width: 360, height: 280 }))
    expect(p.x).toBeGreaterThanOrEqual(MARGIN)
    expect(p.y).toBeGreaterThanOrEqual(MARGIN)
  })
})

const user = (text: string): ClaudeMessage => ({ role: 'user', text })
const claude = (text: string, extra: Partial<ClaudeMessage> = {}): ClaudeMessage => ({
  role: 'assistant',
  text,
  ...extra
})

const bubble = (o: Partial<CompanionBubble> = {}): CompanionBubble => ({
  open: true,
  available: true,
  busy: false,
  elsewhere: false,
  mode: 'question',
  approval: null,
  messages: [],
  conversation: 'c1',
  ...o
})

describe('bubbleEmotion', () => {
  const asked = bubble({ busy: true, messages: [user('Salut'), claude('')] })
  const writing = bubble({ busy: true, messages: [user('Salut'), claude('Bonjour')] })

  test('réfléchit tant qu’aucun mot n’est arrivé', () => {
    expect(bubbleEmotion(bubble(), asked)).toBe('thinking')
    expect(bubbleEmotion(asked, writing)).toBe('neutral')
    expect(bubbleEmotion(writing, writing)).toBeNull()
  })

  test('action à valider : inquiet', () => {
    const approval = { id: 'a', title: 'Exécuter une commande', detail: 'dir' }
    expect(bubbleEmotion(writing, { ...writing, approval })).toBe('worried')
  })

  test('fin de réponse : content ; en erreur : erreur', () => {
    expect(bubbleEmotion(writing, bubble({ messages: writing.messages }))).toBe('happy')
    const failed = bubble({ messages: [user('Salut'), claude('', { error: 'Interrompue' })] })
    expect(bubbleEmotion(asked, failed)).toBe('error')
  })

  test('premier état reçu : seulement s’il réfléchit ou attend un accord', () => {
    expect(bubbleEmotion(null, bubble())).toBeNull()
    expect(bubbleEmotion(null, asked)).toBe('thinking')
  })

  test('autre conversation finie : rien de spécial', () => {
    expect(bubbleEmotion(writing, bubble({ conversation: 'c2' }))).toBe('neutral')
  })
})
