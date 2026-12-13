import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PortInfo, ProcessGroup, Temperatures } from '../../shared/api'
import type { WindowList, WinInfo } from '../windows'

const m = vi.hoisted(() => ({
  temp: '',
  clipText: '',
  writeText: vi.fn(),
  getSources: vi.fn<(options: unknown) => Promise<unknown[]>>(async () => []),
  isPrivate: vi.fn(async () => false),
  ports: vi.fn(async (): Promise<PortInfo[] | null> => []),
  processes: vi.fn(async (): Promise<ProcessGroup[] | null> => []),
  processNames: vi.fn(async (): Promise<Map<number, string> | null> => new Map()),
  closePids: vi.fn(async () => true),
  listWindows: vi.fn(async (): Promise<WindowList | null> => null),
  windowBeforeBubble: vi.fn((): string | null => null),
  cpuRam: vi.fn(async () => ({ cpu: 12.4, ramUsed: 8 * 2 ** 30, ramTotal: 16 * 2 ** 30 })),
  disks: vi.fn(async () => [{ mount: 'C:', total: 500 * 2 ** 30, free: 120 * 2 ** 30 }]),
  temperatures: vi.fn(async (): Promise<Temperatures> => ({
    cpu: null,
    gpu: null,
    gpuLoad: null,
    lhm: false
  }))
}))

const display = (id: number, scaleFactor = 1.5) => ({
  id,
  scaleFactor,
  size: { width: 2560, height: 1440 },
  bounds: { x: 0, y: 0, width: 2560, height: 1440 }
})

vi.mock('electron', () => ({
  app: { getPath: () => m.temp },
  clipboard: { readText: async () => m.clipText, writeText: m.writeText },
  desktopCapturer: { getSources: m.getSources },
  screen: {
    getDisplayMatching: () => display(7),
    getDisplayNearestPoint: () => display(9),
    getCursorScreenPoint: () => ({ x: 0, y: 0 })
  }
}))
vi.mock('../clipboard', () => ({ isPrivate: m.isPrivate }))
vi.mock('../ports', () => ({ ports: m.ports }))
vi.mock('../processes', () => ({
  closable: (name: string) => !['explorer', 'photon'].includes(name.toLowerCase()),
  closePids: m.closePids,
  processes: m.processes,
  processNames: m.processNames
}))
vi.mock('../system', () => ({ cpuRam: m.cpuRam, disks: m.disks }))
vi.mock('../temperatures', () => ({ temperatures: m.temperatures }))
vi.mock('../windows', () => ({ listWindows: m.listWindows }))
vi.mock('./window', () => ({ windowBeforeBubble: m.windowBeforeBubble }))

const {
  SYSTEM_TOOLS,
  captureSize,
  clipboardReply,
  describeSystem,
  describeTemperatures,
  findProcess,
  formatPorts,
  formatProcesses,
  isSelf,
  oldCaptures,
  pickSource,
  pickWindow,
  portHolders
} = await import('./systemTools')
const { REFUSED } = await import('./toolKit')

const run = (name: string, args: Record<string, unknown>, allow = true) => {
  const approve = vi.fn(async () => allow)
  const tool = SYSTEM_TOOLS.find((t) => t.name === name)
  if (!tool) throw new Error(`outil absent : ${name}`)
  return { approve, result: tool.run(args, { approve }) }
}

const win = (over: Partial<WinInfo>): WinInfo => ({
  handle: '100',
  pid: 1,
  title: 'Fenêtre',
  className: 'Chrome_WidgetWin_1',
  rect: { x: 0, y: 0, width: 1600, height: 900 },
  minimized: false,
  maximized: false,
  monitor: { x: 0, y: 0, width: 2560, height: 1440 },
  work: { x: 0, y: 0, width: 2560, height: 1400 },
  ...over
})

const port = (over: Partial<PortInfo>): PortInfo => ({
  port: 3000,
  pid: 10,
  name: 'node',
  local: true,
  closable: true,
  ...over
})

const image = (bytes = [1, 2, 3]) => ({
  isEmpty: () => false,
  toPNG: () => Buffer.from(bytes)
})

beforeEach(() => {
  vi.clearAllMocks()
  m.temp = mkdtempSync(join(tmpdir(), 'photon-capture-'))
  m.clipText = ''
  m.isPrivate.mockResolvedValue(false)
  m.windowBeforeBubble.mockReturnValue(null)
  m.closePids.mockResolvedValue(true)
})

describe('liste des outils', () => {
  it('huit outils, schémas fermés, seuls fermer_* réservés au mode Agent', () => {
    expect(SYSTEM_TOOLS.map((t) => t.name)).toEqual([
      'capture',
      'presse_papier',
      'systeme',
      'processus',
      'temperatures',
      'ports',
      'fermer_processus',
      'fermer_port'
    ])
    for (const tool of SYSTEM_TOOLS) {
      expect(tool.inputSchema['additionalProperties']).toBe(false)
      expect(tool.description.length).toBeGreaterThan(10)
    }
    expect(SYSTEM_TOOLS.filter((t) => t.agentOnly).map((t) => t.name)).toEqual([
      'fermer_processus',
      'fermer_port'
    ])
  })

  it('paramètre inconnu ou invalide : erreur, jamais d’exception', async () => {
    expect(await run('systeme', { x: 1 }).result).toMatchObject({ error: true })
    expect(await run('processus', { tri: 'disque' }).result).toMatchObject({ error: true })
    expect(await run('ports', { port: 3000.5 }).result).toMatchObject({ error: true })
    expect(await run('capture', { cible: 'tout' }).result).toMatchObject({ error: true })
  })
})

describe('capture : logique pure', () => {
  const list: WindowList = {
    foreground: '200',
    windows: [
      win({ handle: '300', title: '' }),
      win({ handle: '200', title: 'Premier plan' }),
      win({ handle: '100', title: 'Avant la bulle' })
    ]
  }

  it('fenêtre d’avant la bulle, sinon premier plan, sinon la plus haute avec un titre', () => {
    expect(pickWindow(list, '100')?.handle).toBe('100')
    expect(pickWindow(list, '999')?.handle).toBe('200')
    expect(pickWindow({ ...list, foreground: null }, null)?.handle).toBe('200')
    expect(pickWindow({ foreground: null, windows: [] }, null)).toBeNull()
  })

  it('taille réelle en pixels physiques, plus grand côté borné à 2000', () => {
    expect(captureSize(800, 600, 1.25)).toEqual({ width: 1000, height: 750 })
    expect(captureSize(2560, 1440, 1.5)).toEqual({ width: 2000, height: 1125 })
    expect(captureSize(0, 0, 1)).toEqual({ width: 1, height: 1 })
  })

  it('source par handle de fenêtre ou par display_id', () => {
    const sources = [
      { id: 'screen:0:0', display_id: '7' },
      { id: 'window:1000:0', display_id: '' },
      { id: 'window:100:0', display_id: '' }
    ]
    expect(pickSource(sources, { window: '100' })?.id).toBe('window:100:0')
    expect(pickSource(sources, { display: 7 })?.id).toBe('screen:0:0')
    expect(pickSource(sources, { window: '10' })).toBeNull()
  })

  it('garde les 10 captures les plus récentes, ignore les autres fichiers', () => {
    const names = Array.from({ length: 12 }, (_, i) => `ecran-${1000 + i}.png`)
    expect(oldCaptures([...names, 'notes.txt', 'ecran-x.png'])).toEqual([
      'ecran-1001.png',
      'ecran-1000.png'
    ])
  })
})

describe('capture', () => {
  it('fenêtre d’avant la bulle : PNG écrit dans photon-claude, taille bornée', async () => {
    m.windowBeforeBubble.mockReturnValue('100')
    m.listWindows.mockResolvedValue({ foreground: null, windows: [win({ title: 'VS Code' })] })
    m.getSources.mockResolvedValue([{ id: 'window:100:0', display_id: '', thumbnail: image() }])
    const result = await run('capture', {}).result
    expect(result.error).toBeUndefined()
    expect(m.getSources).toHaveBeenCalledWith({
      types: ['window'],
      thumbnailSize: { width: 2000, height: 1125 }
    })
    const path = /: (.+\.png) \(lis-la avec Read\)/.exec(result.text)?.[1] ?? ''
    expect(result.text).toContain('VS Code')
    expect(path.startsWith(join(m.temp, 'photon-claude'))).toBe(true)
    expect([...readFileSync(path)]).toEqual([1, 2, 3])
  })

  it('fenêtre réduite ou introuvable : erreur claire', async () => {
    m.listWindows.mockResolvedValue({ foreground: '100', windows: [win({ minimized: true })] })
    expect((await run('capture', {}).result).text).toContain('réduite')
    m.listWindows.mockResolvedValue({ foreground: '100', windows: [win({})] })
    m.getSources.mockResolvedValue([])
    expect(await run('capture', { cible: 'fenetre' }).result).toMatchObject({ error: true })
  })

  it('écran de la fenêtre par display_id ; vieilles captures effacées', async () => {
    const dir = join(m.temp, 'photon-claude')
    await import('node:fs/promises').then((fs) => fs.mkdir(dir))
    for (let i = 0; i < 10; i++) writeFileSync(join(dir, `ecran-${i + 1}.png`), '')
    m.listWindows.mockResolvedValue({ foreground: '100', windows: [win({})] })
    m.getSources.mockResolvedValue([{ id: 'screen:1:0', display_id: '7', thumbnail: image() }])
    const result = await run('capture', { cible: 'Écran' }).result
    expect(result.error).toBeUndefined()
    expect(m.getSources).toHaveBeenCalledWith({
      types: ['screen'],
      thumbnailSize: { width: 2000, height: 1125 }
    })
    const files = readdirSync(dir)
    expect(files).toHaveLength(10)
    expect(files).not.toContain('ecran-1.png')
  })
})

describe('presse-papier', () => {
  it('texte rendu tel quel, coupé au-delà de 20 000 caractères (et dit), vide dit', () => {
    expect(clipboardReply('  bonjour')).toBe('  bonjour')
    expect(clipboardReply(' \n ')).toContain('pas de texte')
    const long = clipboardReply('a'.repeat(25_000))
    expect(long).toContain('20 000 premiers caractères sur 25 000')
    expect(long.endsWith('a'.repeat(20_000))).toBe(true)
  })

  it('lire : refuse un contenu privé sans le lire', async () => {
    m.clipText = 'motdepasse'
    m.isPrivate.mockResolvedValue(true)
    const result = await run('presse_papier', { action: 'lire' }).result
    expect(result.error).toBe(true)
    expect(result.text).not.toContain('motdepasse')
  })

  it('écrire : texte brut, 50 000 caractères au plus', async () => {
    const text = '  retrait\nligne 2\n'
    expect(await run('presse_papier', { action: 'ecrire', texte: text }).result).toMatchObject({
      text: expect.stringContaining('presse-papier')
    })
    expect(m.writeText).toHaveBeenCalledWith(text)
    const big = await run('presse_papier', { action: 'ecrire', texte: 'a'.repeat(50_001) }).result
    expect(big.error).toBe(true)
    expect(await run('presse_papier', { action: 'ecrire' }).result).toMatchObject({ error: true })
  })
})

describe('système, processus, températures, ports', () => {
  it('système en une ligne lisible', () => {
    const line = describeSystem({ cpu: 12.4, ramUsed: 8 * 2 ** 30, ramTotal: 16 * 2 ** 30 }, [
      { mount: 'C:', total: 500 * 2 ** 30, free: 120 * 2 ** 30 }
    ])
    expect(line).toBe(
      'CPU 12 % · RAM 8,0 Go sur 16,0 Go (50 %) · Disques : C: 120 Go libres sur 500 Go.'
    )
  })

  it('processus en JSON compact', () => {
    const group: ProcessGroup = {
      name: 'chrome',
      label: 'Google Chrome',
      count: 12,
      cpu: 7.25,
      memory: 1.5 * 2 ** 30,
      closable: true
    }
    expect(JSON.parse(formatProcesses([group, { ...group, name: 'x', label: 'x' }]))).toEqual([
      { nom: 'chrome', app: 'Google Chrome', nb: 12, cpu: 7.3, ram_mo: 1536, fermable: true },
      { nom: 'x', nb: 12, cpu: 7.3, ram_mo: 1536, fermable: true }
    ])
  })

  it('températures, ou pourquoi elles manquent', () => {
    expect(describeTemperatures({ cpu: 54.2, gpu: 48, gpuLoad: 12, lhm: true })).toBe(
      'CPU 54 °C. GPU 48 °C (charge 12 %).'
    )
    const none = describeTemperatures({ cpu: null, gpu: null, gpuLoad: null, lhm: false })
    expect(none).toContain('LibreHardwareMonitor')
    expect(none).toContain('GPU inconnue')
  })

  it('ports filtrés, local ou ouvert', () => {
    const list = [
      port({}),
      port({ port: 80, pid: 4, name: 'System', local: false, closable: false })
    ]
    expect(JSON.parse(formatPorts(list, 80))).toEqual([
      { port: 80, processus: 'System', pid: 4, reseau: 'ouvert', fermable: false }
    ])
    expect(formatPorts(list, 5000)).toContain('5000')
    expect(formatPorts([])).toBe('Aucun port en écoute.')
    expect(portHolders([port({}), port({}), port({ pid: 11 })], 3000).map((p) => p.pid)).toEqual([
      10, 11
    ])
  })

  it('processus par nom, sans majuscules ni .exe', () => {
    const names = new Map([
      [1, 'chrome'],
      [2, 'Code'],
      [3, 'chrome']
    ])
    expect(findProcess(names, 'Chrome.exe')).toEqual({ name: 'chrome', pids: [1, 3] })
    expect(findProcess(names, 'code')).toEqual({ name: 'Code', pids: [2] })
    expect(findProcess(names, 'firefox')).toBeNull()
  })
})

describe('fermer_processus', () => {
  it('processus protégé : refusé sans carte', async () => {
    m.processNames.mockResolvedValue(new Map([[5, 'explorer']]))
    const { approve, result } = run('fermer_processus', { nom: 'explorer' })
    expect(await result).toMatchObject({ error: true })
    expect(approve).not.toHaveBeenCalled()
    expect(m.closePids).not.toHaveBeenCalled()
  })

  it('accord refusé : rien fermé', async () => {
    m.processNames.mockResolvedValue(new Map([[1, 'chrome']]))
    const { approve, result } = run('fermer_processus', { nom: 'chrome' }, false)
    expect((await result).text).toBe(REFUSED)
    expect(approve).toHaveBeenCalledWith(expect.objectContaining({ title: 'Fermer chrome' }))
    expect(m.closePids).not.toHaveBeenCalled()
  })

  it('accord donné : pids relus puis fermés', async () => {
    m.processNames.mockResolvedValueOnce(new Map([[1, 'chrome']])).mockResolvedValueOnce(
      new Map([
        [1, 'chrome'],
        [2, 'chrome']
      ])
    )
    const { result } = run('fermer_processus', { nom: 'chrome' })
    expect((await result).error).toBeUndefined()
    expect(m.closePids).toHaveBeenCalledWith([1, 2], 'chrome')
  })
})

describe('fermer_port', () => {
  it('port tenu par un protégé ou libre : refusé sans carte', async () => {
    m.ports.mockResolvedValue([port({ port: 445, pid: 4, name: 'System', closable: false })])
    const locked = run('fermer_port', { port: 445 })
    expect(await locked.result).toMatchObject({ error: true })
    expect(locked.approve).not.toHaveBeenCalled()
    const free = run('fermer_port', { port: 3001 })
    expect((await free.result).text).toContain('3001')
    expect(m.closePids).not.toHaveBeenCalled()
  })

  it('accord refusé puis donné', async () => {
    m.ports.mockResolvedValue([port({})])
    const refused = run('fermer_port', { port: 3000 }, false)
    expect((await refused.result).text).toBe(REFUSED)
    expect(refused.approve).toHaveBeenCalledWith(expect.objectContaining({ title: 'Fermer node' }))
    expect(m.closePids).not.toHaveBeenCalled()
    const { result } = run('fermer_port', { port: 3000 })
    expect((await result).text).toContain('libre')
    expect(m.closePids).toHaveBeenCalledWith([10], 'node')
  })
})

describe('isSelf', () => {
  it('jamais Claude Code ni Photon lui-même', () => {
    expect(isSelf('claude')).toBe(true)
    expect(isSelf('Claude.exe')).toBe(true)
    expect(isSelf('chrome')).toBe(false)
  })
})
