import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppEntry } from './apps'
import { calculate } from './calc'
import type { FileHit } from './files'
import { looksLikeSite, matchScore, usageBoost } from './rank'
import { findTarget } from './search'

const m = vi.hoisted(() => ({
  apps: [] as AppEntry[],
  files: [] as FileHit[],
  openExternal: vi.fn(async () => {}),
  launch: vi.fn(async () => true),
  launchStoreApp: vi.fn()
}))

vi.mock('electron', () => ({ app: {}, clipboard: {}, shell: { openExternal: m.openExternal } }))
vi.mock('../data', () => ({ data: {} }))
vi.mock('../store', () => ({}))
vi.mock('../system', () => ({ fileIcon: vi.fn(), launch: m.launch }))
vi.mock('./apps', () => ({
  launchStoreApp: m.launchStoreApp,
  listApps: () => m.apps,
  startApps: vi.fn()
}))
vi.mock('./commands', () => ({ COMMANDS: [], audioCommands: () => [] }))
vi.mock('./files', () => ({
  findFiles: () => m.files,
  recentFiles: () => [],
  startFiles: vi.fn()
}))

describe('calculate', () => {
  it('priorités, parenthèses, virgule et puissance', () => {
    expect(calculate('24*17')).toBe(408)
    expect(calculate('2+3*4')).toBe(14)
    expect(calculate('(3,5+1)/2')).toBe(2.25)
    expect(calculate('2^3^2')).toBe(512)
    expect(calculate('-2 × 3')).toBe(-6)
    expect(calculate('-2^2')).toBe(-4)
    expect(calculate('2^-1')).toBe(0.5)
    expect(calculate('3*-2')).toBe(-6)
  })

  it('pas un calcul : null', () => {
    expect(calculate('42')).toBeNull()
    expect(calculate('discord')).toBeNull()
    expect(calculate('2+')).toBeNull()
    expect(calculate('1/0')).toBeNull()
    expect(calculate('alert(1)+2')).toBeNull()
    expect(calculate('2026-11-02')).toBeNull()
    expect(calculate('02/11/2026')).toBeNull()
    expect(calculate('06-12-34-56-78')).toBeNull()
  })
})

describe('matchScore', () => {
  it('début > début de mot > initiales > milieu > lettres dans l ordre', () => {
    expect(matchScore('Discord', 'disc')).toBe(80)
    expect(matchScore('Microsoft Edge', 'edge')).toBe(65)
    expect(matchScore('Visual Studio Code', 'vsc')).toBe(60)
    expect(matchScore('Facture.pdf', 'ctur')).toBe(45)
    expect(matchScore('Discord', 'dscd', true)).toBe(20)
    expect(matchScore('Discord', 'dscd')).toBe(0)
  })

  it('ignore accents et majuscules', () => {
    expect(matchScore('Été 2026.jpg', 'ete')).toBe(80)
  })
})

describe('usageBoost', () => {
  it('fréquence plafonnée et récence', () => {
    const now = Date.now()
    expect(usageBoost(undefined, now)).toBe(0)
    expect(usageBoost({ count: 1, last: now }, now)).toBe(22)
    expect(usageBoost({ count: 1000, last: 0 }, now)).toBe(30)
  })
})

describe('looksLikeSite', () => {
  it('site ou nom de fichier', () => {
    expect(looksLikeSite('ytb.com')).toBe(true)
    expect(looksLikeSite('github.com/x')).toBe(true)
    expect(looksLikeSite('https://exemple.md')).toBe(true)
    expect(looksLikeSite('rapport.pdf')).toBe(false)
    expect(looksLikeSite('notes.md')).toBe(false)
    expect(looksLikeSite('discord')).toBe(false)
  })
})

describe('findTarget (outil ouvrir du compagnon)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.apps = []
    m.files = []
  })

  it('site : adresse en https', async () => {
    const target = findTarget(' youtube.com ')
    expect(target).toMatchObject({ kind: 'site', path: null })
    await target?.open()
    expect(m.openExternal).toHaveBeenCalledWith('https://youtube.com')
  })

  it('une app passe devant un fichier au même nom', async () => {
    m.apps = [{ name: 'Discord', path: 'C:\\Menu\\Discord.lnk', appId: null }]
    m.files = [{ path: 'C:\\u\\discord.txt', name: 'discord.txt', folder: false, score: 80 }]
    const target = findTarget('discord')
    expect(target).toMatchObject({ kind: 'app', title: 'Discord', path: 'C:\\Menu\\Discord.lnk' })
    await target?.open()
    expect(m.launch).toHaveBeenCalledWith('C:\\Menu\\Discord.lnk')
  })

  it('app du Store : sans chemin, lancée par son identifiant', async () => {
    m.apps = [{ name: 'Calculatrice', path: null, appId: 'Microsoft.Calc!App' }]
    const target = findTarget('calculatrice')
    expect(target).toMatchObject({ kind: 'app', path: null })
    await target?.open()
    expect(m.launchStoreApp).toHaveBeenCalledWith('Microsoft.Calc!App')
  })

  it('fichier et dossier du dossier utilisateur', () => {
    m.files = [{ path: 'C:\\u\\cv.pdf', name: 'cv.pdf', folder: false, score: 80 }]
    expect(findTarget('cv')).toMatchObject({ kind: 'file', path: 'C:\\u\\cv.pdf' })
    m.files = [{ path: 'C:\\u\\Cours', name: 'Cours', folder: true, score: 100 }]
    expect(findTarget('cours')).toMatchObject({ kind: 'folder' })
  })

  it('chemin complet d’un dossier qui existe', () => {
    expect(findTarget(process.cwd())).toMatchObject({ kind: 'folder', path: process.cwd() })
  })

  it('lettres éparpillées ou vide : rien', () => {
    m.apps = [{ name: 'Discord', path: 'C:\\Menu\\Discord.lnk', appId: null }]
    expect(findTarget('dscd')).toBeNull()
    expect(findTarget('   ')).toBeNull()
  })
})
