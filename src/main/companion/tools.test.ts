import { beforeEach, describe, expect, it, vi } from 'vitest'
import { COMPANION_EMOTIONS, type PomodoroState } from '../../shared/api'
import type { ProfileInfo } from '../../shared/model'
import type { Command } from '../search/commands'
import type { OpenTarget } from '../search/search'
import type { WindowList, WinInfo } from '../windows'

const m = vi.hoisted(() => ({
  sendBodyLayer: vi.fn<(channel: string, payload: unknown) => boolean>(() => true),
  send: vi.fn(),
  listWindows: vi.fn(async (): Promise<WindowList | null> => null),
  processNames: vi.fn(async (): Promise<Map<number, string> | null> => null),
  findTarget: vi.fn<(text: string) => OpenTarget | null>(() => null),
  currentMusic: vi.fn(async (): Promise<string | null> => null),
  musicControl: vi.fn(async () => {}),
  pomodoroControl: vi.fn((): PomodoroState => ({
    phase: 'idle',
    running: false,
    endsAt: 0,
    left: 0,
    total: 0
  })),
  commands: [] as Command[],
  data: {
    settings: { activeProfile: 'a' },
    profiles: [] as ProfileInfo[]
  }
}))

vi.mock('electron', () => ({
  screen: { getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }] }
}))
// Historique du presse-papiers (fichiers, outil natif) : hors du test, seul isPrivate sert.
vi.mock('../clipboard', () => ({ isPrivate: async () => false }))
vi.mock('../data', () => ({ data: m.data }))
vi.mock('../music', () => ({ currentMusic: m.currentMusic, musicControl: m.musicControl }))
vi.mock('../pomodoro', () => ({ pomodoroControl: m.pomodoroControl }))
vi.mock('../processes', () => ({ processNames: m.processNames }))
vi.mock('../search/commands', () => ({ COMMANDS: m.commands, audioCommands: () => [] }))
vi.mock('../search/search', () => ({ findTarget: m.findTarget }))
vi.mock('../window', () => ({ send: m.send }))
vi.mock('../windows', () => ({ listWindows: m.listWindows }))
// Mode prof : testé dans guide.test.ts (il importe claude.ts).
vi.mock('./guide', () => ({ GUIDE_TOOLS: [] }))
vi.mock('./window', () => ({ sendBodyLayer: m.sendBodyLayer }))

const tools = await import('./tools')
const {
  COMPANION_TOOLS,
  EMOTION_NAMES,
  NOT_SHOWN,
  REFUSED,
  describePomodoro,
  findProfile,
  formatWindows,
  isExecutable,
  needsApproval,
  readArea,
  readPlace,
  toolByName,
  topCenter,
  usableCommands
} = tools

const run = (name: string, args: Record<string, unknown>, allow = true) => {
  const approve = vi.fn(async () => allow)
  const tool = toolByName(name)
  if (!tool) throw new Error(`outil absent : ${name}`)
  return { approve, result: tool.run(args, { approve }) }
}

const win = (over: Partial<WinInfo>): WinInfo => ({
  handle: '100',
  pid: 1,
  title: 'Fenêtre',
  className: 'Chrome_WidgetWin_1',
  rect: { x: 10.4, y: 20.6, width: 800, height: 600 },
  minimized: false,
  maximized: false,
  monitor: { x: 0, y: 0, width: 1920, height: 1080 },
  work: { x: 0, y: 0, width: 1920, height: 1040 },
  ...over
})

const profile = (id: string, name: string): ProfileInfo => ({
  id,
  name,
  focus: false,
  auto: { apps: [], hours: null }
})

const command = (over: Partial<Command>): Command => ({
  id: 'lock',
  title: 'Verrouiller le PC',
  keywords: '',
  confirm: false,
  ui: false,
  run: vi.fn(),
  ...over
})

const fileTarget = (path: string, kind: OpenTarget['kind'] = 'file'): OpenTarget => ({
  kind,
  title: path.split('\\').pop() ?? path,
  path,
  open: vi.fn(async () => true)
})

beforeEach(() => {
  vi.clearAllMocks()
  m.sendBodyLayer.mockReturnValue(true)
  m.commands.length = 0
})

describe('liste des outils', () => {
  it('outils V2 puis V4, noms uniques, schémas objets fermés', () => {
    const names = COMPANION_TOOLS.map((t) => t.name)
    expect(names).toEqual([
      'fenetres',
      'aller_vers',
      'montrer',
      'emotion',
      'commande',
      'ouvrir',
      'musique',
      'pomodoro',
      'profil',
      'taches',
      'note',
      'rappel',
      'rappels',
      'agenda',
      'meteo',
      'depots',
      'capture',
      'presse_papier',
      'systeme',
      'processus',
      'temperatures',
      'ports',
      'fermer_processus',
      'fermer_port',
      'memoire'
    ])
    for (const tool of COMPANION_TOOLS) {
      expect(tool.inputSchema['type']).toBe('object')
      expect(tool.inputSchema['additionalProperties']).toBe(false)
      expect(tool.description.length).toBeGreaterThan(10)
    }
  })

  it('seuls commande, ouvrir et fermer_* sont réservés au mode Agent', () => {
    expect(COMPANION_TOOLS.filter((t) => t.agentOnly).map((t) => t.name)).toEqual([
      'commande',
      'ouvrir',
      'fermer_processus',
      'fermer_port'
    ])
  })

  it('paramètre inconnu : erreur, jamais d’exception', async () => {
    const { result } = run('emotion', { nom: 'content', pirate: 1 })
    expect(await result).toMatchObject({ error: true })
    expect((await result).text).toContain('pirate')
  })
})

describe('validation', () => {
  it('aller_vers : fenêtre ou x et y, pas les deux', () => {
    expect(readPlace({ fenetre: '123' })).toEqual({ window: '123' })
    expect(readPlace({ fenetre: 123 })).toEqual({ window: '123' })
    expect(readPlace({ x: 5, y: -3 })).toEqual({ x: 5, y: -3 })
    expect(() => readPlace({ fenetre: '123', x: 1, y: 2 })).toThrow()
    expect(() => readPlace({ x: 1 })).toThrow()
    expect(() => readPlace({ fenetre: 'abc' })).toThrow()
    expect(() => readPlace({ x: Number.NaN, y: 1 })).toThrow()
    expect(() => readPlace({ x: 1e9, y: 1 })).toThrow()
    expect(() => readPlace({ x: '1', y: 1 })).toThrow()
  })

  it('montrer : zone, ou petit carré autour d’un point', () => {
    expect(readArea({ x: 1, y: 2, largeur: 30, hauteur: 40 })).toEqual({
      rect: { x: 1, y: 2, width: 30, height: 40 }
    })
    expect(readArea({ x: 100, y: 100 })).toEqual({
      rect: { x: 60, y: 60, width: 80, height: 80 }
    })
    expect(() => readArea({ x: 1, y: 2, largeur: 30 })).toThrow()
    expect(() => readArea({ x: 1, y: 2, largeur: 0, hauteur: 5 })).toThrow()
    expect(() => readArea({ fenetre: '1', largeur: 5, hauteur: 5 })).toThrow()
  })
})

describe('fenetres', () => {
  it('JSON compact : écrans, fenêtres titrées, app par processus, 30 au plus', () => {
    const list: WindowList = {
      foreground: '100',
      windows: [
        win({ handle: '100', pid: 7 }),
        win({ handle: '101', title: '  ' }),
        win({ handle: '102', pid: 8, minimized: true }),
        ...Array.from({ length: 40 }, (_, i) => win({ handle: String(200 + i) }))
      ]
    }
    const json = JSON.parse(
      formatWindows(list, [{ x: 0, y: 0, width: 1920, height: 1080 }], new Map([[7, 'chrome']]))
    ) as { ecrans: unknown[]; fenetres: Record<string, unknown>[] }
    expect(json.ecrans).toEqual([{ x: 0, y: 0, largeur: 1920, hauteur: 1080 }])
    expect(json.fenetres).toHaveLength(30)
    expect(json.fenetres[0]).toEqual({
      id: '100',
      titre: 'Fenêtre',
      app: 'chrome',
      x: 10,
      y: 21,
      largeur: 800,
      hauteur: 600,
      active: true,
      reduite: false
    })
    expect(json.fenetres[1]).toMatchObject({ id: '102', app: 'Chrome_WidgetWin_1', reduite: true })
  })

  it('outil natif muet : erreur', async () => {
    expect(await run('fenetres', {}).result).toMatchObject({ error: true })
  })
})

describe('gestes', () => {
  it('aller_vers une fenêtre : milieu du bord haut', async () => {
    m.listWindows.mockResolvedValueOnce({
      foreground: null,
      windows: [win({ handle: '42', rect: { x: 100, y: 50, width: 400, height: 300 } })]
    })
    expect(await run('aller_vers', { fenetre: '42' }).result).toEqual({ text: "J'y vais." })
    expect(m.sendBodyLayer).toHaveBeenCalledWith('companion:gesture', {
      kind: 'goto',
      x: 300,
      y: 50
    })
    expect(topCenter({ x: 0, y: 0, width: 5, height: 5 })).toEqual({ x: 3, y: 0 })
  })

  it('fenêtre inconnue ou réduite : erreur, aucun geste', async () => {
    m.listWindows.mockResolvedValue({ foreground: null, windows: [win({ minimized: true })] })
    expect(await run('aller_vers', { fenetre: '9' }).result).toMatchObject({ error: true })
    expect(await run('montrer', { fenetre: '100' }).result).toMatchObject({ error: true })
    expect(m.sendBodyLayer).not.toHaveBeenCalled()
    m.listWindows.mockResolvedValue(null)
  })

  it('montrer une zone : geste point', async () => {
    await run('montrer', { x: 1, y: 2, largeur: 3, hauteur: 4 }).result
    expect(m.sendBodyLayer).toHaveBeenCalledWith('companion:gesture', {
      kind: 'point',
      rect: { x: 1, y: 2, width: 3, height: 4 }
    })
  })

  it('pas de corps affiché', async () => {
    m.sendBodyLayer.mockReturnValue(false)
    expect(await run('aller_vers', { x: 1, y: 1 }).result).toEqual({
      text: NOT_SHOWN,
      error: true
    })
  })

  it('émotions françaises → celles du Personnage, accents tolérés', async () => {
    for (const e of Object.values(EMOTION_NAMES)) expect(COMPANION_EMOTIONS).toContain(e)
    await run('emotion', { nom: 'Réfléchit' }).result
    expect(m.sendBodyLayer).toHaveBeenCalledWith('companion:gesture', {
      kind: 'emotion',
      emotion: 'thinking'
    })
    expect(await run('emotion', { nom: 'furieux' }).result).toMatchObject({ error: true })
  })
})

describe('commande', () => {
  it('ui et indisponibles exclues', () => {
    const list = usableCommands([
      command({ id: 'a' }),
      command({ id: 'b', ui: true }),
      command({ id: 'c', available: () => false }),
      command({ id: 'd', available: () => true })
    ])
    expect(list.map((c) => c.id)).toEqual(['a', 'd'])
  })

  it('sans confirm : lancée sans accord', async () => {
    const lock = command({})
    m.commands.push(lock)
    const { approve, result } = run('commande', { id: 'lock' })
    expect(await result).toMatchObject({ text: expect.stringContaining('Verrouiller') })
    expect(approve).not.toHaveBeenCalled()
    expect(lock.run).toHaveBeenCalled()
  })

  it('confirm : accord demandé ; refus → rien lancé, pas une erreur', async () => {
    const off = command({ id: 'shutdown', title: 'Éteindre le PC', confirm: true })
    m.commands.push(off)
    const refused = run('commande', { id: 'shutdown' }, false)
    expect(await refused.result).toEqual({ text: REFUSED })
    expect(refused.approve).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Éteindre le PC' })
    )
    expect(off.run).not.toHaveBeenCalled()
    await run('commande', { id: 'shutdown' }, true).result
    expect(off.run).toHaveBeenCalledOnce()
  })

  it('id inconnu ou ui : erreur', async () => {
    m.commands.push(command({ id: 'settings', ui: true }))
    expect(await run('commande', { id: 'settings' }).result).toMatchObject({ error: true })
    expect(await run('commande', { id: 42 }).result).toMatchObject({ error: true })
  })

  it('le schéma liste les ids lançables', () => {
    m.commands.push(command({ id: 'lock' }), command({ id: 'edit', ui: true }))
    const schema = toolByName('commande')?.inputSchema as {
      properties: { id: { enum: string[] } }
    }
    expect(schema.properties.id.enum).toEqual(['lock'])
  })
})

describe('ouvrir', () => {
  it('exécutables reconnus par l’extension', () => {
    for (const path of ['C:\\a\\setup.exe', 'x.BAT', 'y.cmd', 'z.ps1', 'w.vbs', 'i.msi', 'r.lnk'])
      expect(isExecutable(path)).toBe(true)
    for (const path of ['rapport.pdf', 'notes.md', 'photo.JPG', 'dossier', 'exe'])
      expect(isExecutable(path)).toBe(false)
  })

  it('accord : fichier exécutable seulement', () => {
    expect(needsApproval({ kind: 'file', path: 'C:\\x\\run.bat' })).toBe(true)
    expect(needsApproval({ kind: 'file', path: 'C:\\x\\cv.pdf' })).toBe(false)
    expect(needsApproval({ kind: 'app', path: 'C:\\Start Menu\\Discord.lnk' })).toBe(false)
    expect(needsApproval({ kind: 'app', path: null })).toBe(false)
    expect(needsApproval({ kind: 'folder', path: 'C:\\x.exe' })).toBe(false)
    expect(needsApproval({ kind: 'site', path: null })).toBe(false)
  })

  it('fichier ordinaire : ouvert sans accord', async () => {
    const target = fileTarget('C:\\docs\\cv.pdf')
    m.findTarget.mockReturnValueOnce(target)
    const { approve, result } = run('ouvrir', { cible: 'cv' })
    expect(await result).toEqual({ text: "J'ai ouvert le fichier cv.pdf." })
    expect(approve).not.toHaveBeenCalled()
    expect(target.open).toHaveBeenCalled()
  })

  it('exécutable refusé : pas ouvert', async () => {
    const target = fileTarget('C:\\dl\\setup.exe')
    m.findTarget.mockReturnValueOnce(target)
    const { approve, result } = run('ouvrir', { cible: 'setup' }, false)
    expect(await result).toEqual({ text: REFUSED })
    expect(approve).toHaveBeenCalledWith({ title: 'Lancer setup.exe', detail: 'C:\\dl\\setup.exe' })
    expect(target.open).not.toHaveBeenCalled()
  })

  it('exécutable accepté : ouvert', async () => {
    const target = fileTarget('C:\\dl\\setup.exe')
    m.findTarget.mockReturnValueOnce(target)
    expect(await run('ouvrir', { cible: 'setup' }, true).result).toMatchObject({ text: /ouvert/ })
    expect(target.open).toHaveBeenCalled()
  })

  it('rien trouvé, cible vide ou Windows qui refuse : erreur', async () => {
    expect(await run('ouvrir', { cible: 'zzz' }).result).toMatchObject({ error: true })
    expect(await run('ouvrir', { cible: '   ' }).result).toMatchObject({ error: true })
    expect(await run('ouvrir', {}).result).toMatchObject({ error: true })
    const target = { ...fileTarget('C:\\a.pdf'), open: vi.fn(async () => false) }
    m.findTarget.mockReturnValueOnce(target)
    expect(await run('ouvrir', { cible: 'a' }).result).toMatchObject({ error: true })
  })
})

describe('musique', () => {
  it('aucun service : erreur', async () => {
    expect(await run('musique', { action: 'suivant' }).result).toEqual({
      text: 'Aucune musique ouverte.',
      error: true
    })
  })

  it('action française → commande du lecteur', async () => {
    m.currentMusic.mockResolvedValue('deezer')
    await run('musique', { action: 'précédent' }).result
    expect(m.musicControl).toHaveBeenCalledWith('deezer', 'previous')
    await run('musique', { action: 'basculer' }).result
    expect(m.musicControl).toHaveBeenCalledWith('deezer', 'toggle')
    expect(await run('musique', { action: 'play' }).result).toMatchObject({ error: true })
    m.currentMusic.mockResolvedValue(null)
  })
})

describe('pomodoro', () => {
  it('actions et minutes', async () => {
    await run('pomodoro', { action: 'demarrer', minutes: 50 }).result
    expect(m.pomodoroControl).toHaveBeenLastCalledWith('start', 50)
    await run('pomodoro', { action: 'arrêter' }).result
    expect(m.pomodoroControl).toHaveBeenLastCalledWith('reset', undefined)
    expect(await run('pomodoro', { action: 'pause', minutes: 5 }).result).toMatchObject({
      error: true
    })
    expect(await run('pomodoro', { action: 'demarrer', minutes: 0 }).result).toMatchObject({
      error: true
    })
    expect(await run('pomodoro', { action: 'demarrer', minutes: 2.5 }).result).toMatchObject({
      error: true
    })
  })

  it('état lisible', () => {
    const now = 1_000_000
    expect(
      describePomodoro({ phase: 'idle', running: false, endsAt: 0, left: 0, total: 0 }, now)
    ).toBe('Pomodoro arrêté.')
    expect(
      describePomodoro(
        { phase: 'focus', running: true, endsAt: now + 24.5 * 60_000, left: 0, total: 0 },
        now
      )
    ).toBe('Pomodoro en cours (concentration) : encore 25 min.')
    expect(
      describePomodoro({ phase: 'pause', running: false, endsAt: 0, left: 60_000, total: 0 }, now)
    ).toBe('Pomodoro en pause (pause) : 1 min restantes.')
  })
})

describe('profil', () => {
  const profiles = [profile('a', 'Travail'), profile('b', 'Jeu'), profile('c', 'Été')]

  it('nom exact sans accents, sinon un seul début', () => {
    expect(findProfile(profiles, 'jeu')?.id).toBe('b')
    expect(findProfile(profiles, 'ete')?.id).toBe('c')
    expect(findProfile(profiles, 'Trav')?.id).toBe('a')
    expect(findProfile(profiles, 'x')).toBeNull()
    expect(findProfile([...profiles, profile('d', 'Jeux')], 'Je')).toBeNull()
  })

  it('liste, bascule par l’interface, déjà actif', async () => {
    m.data.profiles = profiles
    expect((await run('profil', {}).result).text).toBe('Profils : Travail (actif), Jeu, Été.')
    expect(await run('profil', { nom: 'jeu' }).result).toEqual({ text: 'Je passe au profil Jeu.' })
    expect(m.send).toHaveBeenCalledWith('photon:switchTo', 'b')
    m.send.mockClear()
    expect((await run('profil', { nom: 'travail' }).result).text).toContain('déjà actif')
    expect(await run('profil', { nom: 'Inconnu' }).result).toMatchObject({ error: true })
    expect(m.send).not.toHaveBeenCalled()
  })
})
