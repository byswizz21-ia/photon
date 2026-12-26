import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeSource } from '../../shared/api'

const m = vi.hoisted(() => ({
  running: null as ClaudeSource | null,
  conversation: 'c1',
  error: undefined as string | undefined,
  clicked: false,
  cursor: { x: 0, y: 0 },
  shown: true,
  changed: (): void => {},
  ask: vi.fn<(...args: unknown[]) => boolean>(() => true),
  noteStep: vi.fn(),
  view: { rect: { x: 1920, y: -204, width: 2560, height: 1440 }, width: 1280, height: 720 }
}))
vi.mock('electron', () => ({ screen: { getCursorScreenPoint: () => m.cursor } }))
vi.mock('../claude', () => ({
  ask: m.ask,
  noteStep: m.noteStep,
  claudeSnapshot: () => ({
    running: m.running,
    current: { id: m.conversation, messages: [{ role: 'assistant', text: '', error: m.error }] }
  }),
  onClaudeChange: (listener: () => void) => (m.changed = listener)
}))
vi.mock('../windows', () => ({ leftClicked: async () => m.clicked }))
vi.mock('./window', () => ({ bodyShown: () => m.shown }))
vi.mock('./systemTools', () => ({
  lastView: () => m.view,
  captureView: async () => ({
    label: 'de l’écran',
    active: 'FL Studio',
    image: { data: 'QUJD', mimeType: 'image/jpeg' },
    view: m.view
  })
}))

const { askShown, currentGuide, endGuide, GUIDE_TOOLS, inMark, nextStep, readStep, startGuide } =
  await import('./guide')

const listener = vi.fn()
startGuide(listener)

const STEP = { numero: 1, total: 3, titre: 'Ouvre le mixeur', texte: 'Clique sur Mixer.' }
const call = (name: string, args: Record<string, unknown> = {}) =>
  GUIDE_TOOLS.find((t) => t.name === name)?.run(args, { approve: async () => true })
const turn = (running: ClaudeSource | null): void => {
  m.running = running
  m.changed()
}

beforeEach(() => {
  vi.useFakeTimers()
  endGuide()
  vi.clearAllMocks()
  Object.assign(m, { running: null, conversation: 'c1', error: undefined, clicked: false })
  m.shown = true
})

describe('readStep', () => {
  it('pixels de la capture → écran, y compris un écran décalé et réduit', () => {
    const step = readStep(
      {
        ...STEP,
        reperes: [
          { x: 100, y: 50, largeur: 40, hauteur: 20, etiquette: 'Ici', vers: { x: 640, y: 360 } }
        ],
        touches: 'Ctrl + S',
        avance: 'clic'
      },
      m.view
    )
    expect(step.marks[0]).toEqual({
      rect: { x: 2120, y: -104, width: 80, height: 40 },
      label: 'Ici',
      to: { x: 3200, y: 516 }
    })
    expect(step).toMatchObject({ step: 1, total: 3, keys: ['Ctrl', 'S'], click: true, note: '' })
  })

  it('refus clairs : hors de l’image, sans capture, paramètre inconnu', () => {
    const reperes = [{ x: 5000, y: 50, largeur: 40, hauteur: 20 }]
    expect(() => readStep({ ...STEP, reperes }, m.view)).toThrow('« x »')
    expect(() => readStep({ ...STEP, reperes }, null)).toThrow('capture')
    expect(() => readStep({ ...STEP, pirate: 1 }, m.view)).toThrow('Paramètre inconnu')
    expect(readStep({ ...STEP, avance: 'clic' }, m.view).click).toBe(false) // rien à cliquer
  })

  it('clic dans un repère, petite marge comprise', () => {
    const marks = [{ rect: { x: 10, y: 10, width: 20, height: 20 }, label: '', to: null }]
    expect(inMark(marks, 35, 20)).toBe(true)
    expect(inMark(marks, 40, 20)).toBe(false)
  })
})

describe('déroulé', () => {
  const show = async (args: Record<string, unknown> = {}): Promise<void> => {
    turn('companion')
    expect(await call('etape', { ...STEP, ...args })).not.toHaveProperty('error')
  }

  it('Suivant : attend la fin de la phrase, envoie une capture neuve, puis étape suivante', async () => {
    await show()
    expect(listener).toHaveBeenLastCalledWith(true)
    expect(m.noteStep).toHaveBeenCalledWith('**1. Ouvre le mixeur**\n\nClique sur Mixer.')
    const next = nextStep() // Claude répond encore
    expect(currentGuide()?.checking).toBe(true)
    await vi.advanceTimersByTimeAsync(200)
    expect(m.ask).not.toHaveBeenCalled()
    turn(null) // phrase finie : le guide reste
    expect(currentGuide()).not.toBeNull()
    await vi.advanceTimersByTimeAsync(100)
    await next
    expect(m.ask).toHaveBeenCalledWith(
      'Étape suivante',
      [],
      'companion',
      expect.objectContaining({ image: { data: 'QUJD', mimeType: 'image/jpeg' } })
    )
    await show({ numero: 2 })
    turn(null)
    expect(currentGuide()).toMatchObject({ step: 2, checking: false })
  })

  it('vérification sans nouvelle étape : fini ; en erreur : l’étape revient', async () => {
    await show()
    turn(null)
    await nextStep()
    turn('companion')
    m.error = 'Réseau'
    turn(null)
    expect(currentGuide()).toMatchObject({ step: 1, checking: false })
    m.error = undefined
    await nextStep()
    turn('companion')
    turn(null)
    expect(currentGuide()).toBeNull()
  })

  it('autre conversation, fin_etapes, compagnon caché', async () => {
    await show()
    m.conversation = 'c2'
    m.changed()
    expect(currentGuide()).toBeNull()
    await show()
    await call('fin_etapes')
    expect(currentGuide()).toBeNull()
    m.shown = false
    expect(await call('etape', STEP)).toMatchObject({ error: true })
  })

  it('étape « clic » : le bon clic avance tout seul, un clic ailleurs non', async () => {
    await show({ reperes: [{ x: 100, y: 50, largeur: 40, hauteur: 20 }], avance: 'clic' })
    turn(null)
    m.clicked = true
    m.cursor = { x: 0, y: 0 }
    await vi.advanceTimersByTimeAsync(400)
    expect(currentGuide()?.checking).toBe(false)
    m.cursor = { x: 2150, y: -90 }
    await vi.advanceTimersByTimeAsync(1200)
    expect(currentGuide()?.checking).toBe(true)
    expect(m.ask).toHaveBeenCalledOnce()
  })

  it('question avec l’écran joint', async () => {
    await askShown('Comment je mets un sample ?')
    expect(m.ask).toHaveBeenCalledWith(
      'Comment je mets un sample ?',
      [],
      'companion',
      expect.objectContaining({ prompt: expect.stringContaining('FL Studio') as string })
    )
  })
})
