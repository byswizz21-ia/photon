import { describe, expect, test } from 'vitest'
import {
  defaultProfile,
  migrateProfile,
  parseProfile,
  parseSettings,
  parseTheme,
  PROFILE_VERSION
} from './model'

describe('parseProfile', () => {
  test('aller-retour JSON sans perte', () => {
    const profile = defaultProfile()
    expect(parseProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile)
  })

  test("profil d'une ancienne version : champs manquants complétés, widget inconnu et réglages gardés", () => {
    const old = {
      name: 'Jeux',
      widgets: [{ id: 'radar', type: 'radar', x: 2, y: 3, w: 4, h: 2, settings: { zone: 'eu' } }]
    }
    expect(parseProfile(old)).toEqual({
      version: PROFILE_VERSION,
      name: 'Jeux',
      createdAt: 0,
      theme: null,
      focus: false,
      auto: { apps: [], hours: null },
      widgets: old.widgets
    })
  })

  test('conversions : seules les étapes manquantes, dans l’ordre', () => {
    const steps = [
      (p: Record<string, unknown>) => ({ ...p, log: [...(p.log as string[]), '0→1'] }),
      (p: Record<string, unknown>) => ({ ...p, log: [...(p.log as string[]), '1→2'] })
    ]
    expect(migrateProfile({ log: [] }, steps)).toEqual({ log: ['0→1', '1→2'], version: 2 })
    expect(migrateProfile({ version: 1, log: [] }, steps)).toEqual({ log: ['1→2'], version: 2 })
    expect(migrateProfile({ version: 2, log: [] }, steps)).toEqual({ log: [], version: 2 })
  })

  test('1 → 2 : seule la première carte Notes garde l’ancienne note', () => {
    const note = (id: string, settings: Record<string, unknown>) => ({
      id,
      type: 'notes',
      x: 0,
      y: 0,
      w: 3,
      h: 3,
      settings
    })
    const profile = parseProfile({
      version: 1,
      widgets: [note('own', { own: true }), note('a', {}), note('b', { size: 'l' })]
    })
    expect(profile.widgets.map((w) => w.settings)).toEqual([
      { own: true },
      { note: 'main' },
      { size: 'l' }
    ])
  })

  test("profil d'une version plus récente : numéro et champs inconnus gardés", () => {
    const future = {
      version: PROFILE_VERSION + 3,
      name: 'Futur',
      layout: 'masonry',
      widgets: [{ id: 'clock', type: 'clock', x: 0, y: 0, w: 2, h: 2, locked: true, settings: {} }]
    }
    const profile = parseProfile(future)
    expect(profile).toMatchObject({
      version: PROFILE_VERSION + 3,
      layout: 'masonry',
      widgets: [{ id: 'clock', locked: true }]
    })
    // aller-retour : rien de perdu à la sauvegarde
    expect(parseProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile)
  })

  test('racine invalide : erreur (le store reprend alors le .bak)', () => {
    expect(() => parseProfile(null)).toThrow()
    expect(() => parseProfile([])).toThrow()
    expect(() => parseProfile({ name: 'Travail', widgets: 'clock' })).toThrow()
  })

  test('écarte les widgets invalides et les doublons, borne positions et tailles', () => {
    const profile = parseProfile({
      name: '',
      theme: '../evil',
      widgets: [
        { id: 'a', type: 'clock', x: -3, y: 2.6, w: 40, h: 0, settings: { seconds: true } },
        { id: 'a', type: 'disks', x: 0, y: 0, w: 2, h: 2 },
        { id: 'b', type: '../hack', x: 0, y: 0, w: 2, h: 2 },
        { type: 'clock' },
        'clock'
      ]
    })
    expect(profile).toEqual({
      version: PROFILE_VERSION,
      name: 'Principal',
      createdAt: 0,
      theme: null,
      focus: false,
      auto: { apps: [], hours: null },
      widgets: [{ id: 'a', type: 'clock', x: 0, y: 3, w: 12, h: 1, settings: { seconds: true } }]
    })
  })
})

test('réglages multi-écran : valeurs invalides → défaut', () => {
  const bounds = { x: 0, y: 0, width: 800, height: 600 }
  const s = parseSettings({
    screen: '../x',
    windowBoundsByScreens: { a: bounds, b: 'nope', c: { x: 'z' } }
  })
  expect(s.screen).toBe('mouse')
  expect(s.windowBoundsByScreens).toEqual({ a: bounds })
  expect(parseSettings({ screen: '2779098405' }).screen).toBe('2779098405')
})

test('intro : pas encore vue par défaut, seul true compte', () => {
  expect(parseSettings({}).introSeen).toBe(false)
  expect(parseSettings({ introSeen: 'oui' }).introSeen).toBe(false)
  expect(parseSettings({ introSeen: true }).introSeen).toBe(true)
})

test('rester ouvert : désactivé par défaut (anciens réglages), seul un booléen compte', () => {
  expect(parseSettings({}).pinned).toBe(false)
  expect(parseSettings({ pinned: 'oui' }).pinned).toBe(false)
  expect(parseSettings({ pinned: true }).pinned).toBe(true)
})

test('favoris : vides par défaut, noms valides gardés (même inconnus), doublons retirés', () => {
  expect(parseSettings({}).favorites).toEqual([])
  expect(parseSettings({ favorites: 'clock' }).favorites).toEqual([])
  expect(parseSettings({ favorites: ['clock', 'futur', 'clock', '../x', 4] }).favorites).toEqual([
    'clock',
    'futur'
  ])
})

test('sons : activés par défaut, volume borné, champ invalide → défaut', () => {
  expect(parseSettings({}).sound).toEqual({
    enabled: true,
    preset: 'wood',
    volume: 0.5,
    window: true,
    clicks: true,
    grid: true
  })
  expect(parseSettings({ sound: { enabled: false, volume: 3, clicks: 'non' } }).sound).toEqual({
    enabled: false,
    preset: 'wood',
    volume: 1,
    window: true,
    clicks: true,
    grid: true
  })
})

test('ambiance sonore : connue gardée, inconnue ou retirée → Bois', () => {
  expect(parseSettings({ sound: { preset: 'tactile' } }).sound.preset).toBe('tactile')
  expect(parseSettings({ sound: { preset: 'piano' } }).sound.preset).toBe('wood') // ambiance retirée
  expect(parseSettings({ sound: { preset: 'toString' } }).sound.preset).toBe('wood')
  expect(parseSettings({ sound: { preset: 4 } }).sound.preset).toBe('wood')
})

test("fond « Lumineux » conservé, type inconnu → fond d'écran", () => {
  expect(parseTheme({ background: { type: 'glow' } }).background).toEqual({ type: 'glow' })
  expect(parseTheme({ background: { type: 'nope' } }).background).toEqual({ type: 'wallpaper' })
})

test('police du thème : défaut si absente, nom sans guillemet, bornes', () => {
  expect(parseTheme({}).font).toEqual({ family: '', weight: 0, scale: 1 })
  expect(
    parseTheme({ font: { family: ' Inter ', weight: 1000, italic: true, scale: 0.1 } }).font
  ).toEqual({ family: 'Inter', weight: 300, scale: 0.8 })
  expect(parseTheme({ font: { family: 'x"; } body { color: red' } }).font.family).toBe('')
  expect(parseTheme({ font: { weight: 120 } }).font.weight).toBe(100)
})

test('teinte et taille du panneau : défaut sur un ancien thème, bornes', () => {
  expect(parseTheme({})).toMatchObject({ tint: '#090a0e', panelWidth: 0.7, fill: false })
  expect(parseTheme({ tint: '#ABCDEF', panelWidth: 3, fill: true })).toMatchObject({
    tint: '#ABCDEF',
    panelWidth: 1,
    fill: true
  })
  expect(parseTheme({ tint: 'red', panelWidth: 0.1, fill: 'oui' })).toMatchObject({
    tint: '#090a0e',
    panelWidth: 0.5,
    fill: false
  })
})

test('parseSettings : notifications activées par défaut, sources inconnues gardées', () => {
  expect(parseSettings({}).notifications).toEqual({ enabled: true, style: 'photon', sources: {} })
  expect(
    parseSettings({
      notifications: { enabled: false, sources: { music: false, futur: true, x: 1 } }
    }).notifications
  ).toEqual({ enabled: false, style: 'photon', sources: { music: false, futur: true } })
})

test('parseSettings : style des notifications, Photon sauf « windows » explicite', () => {
  const style = (v: unknown): unknown =>
    parseSettings({ notifications: { style: v } }).notifications.style
  expect(style('windows')).toBe('windows')
  expect(style('photon')).toBe('photon')
  expect(style('autre')).toBe('photon')
  expect(style(undefined)).toBe('photon')
})

test('parseSettings : notifications Windows coupées par défaut, AUMID validés', () => {
  expect(parseSettings({}).windowsNotifications).toEqual({ enabled: false, relay: [] })
  expect(
    parseSettings({
      windowsNotifications: {
        enabled: true,
        relay: [
          'com.squirrel.Discord.Discord',
          'Pkg_8wekyb3d8bbwe!App',
          'a b',
          '"x',
          3,
          'Pkg_8wekyb3d8bbwe!App'
        ]
      }
    }).windowsNotifications
  ).toEqual({ enabled: true, relay: ['com.squirrel.Discord.Discord', 'Pkg_8wekyb3d8bbwe!App'] })
  expect(
    parseSettings({ windowsNotifications: { enabled: 'oui' } }).windowsNotifications.enabled
  ).toBe(false)
})

// --- Widgets sur le bureau et widgets externes ---
test('épinglé au bureau : absent par défaut, bornes, abîmé → retiré', () => {
  const widget = (desk: unknown): unknown =>
    parseProfile({
      widgets: [{ id: 'a', type: 'clock', x: 0, y: 0, w: 3, h: 2, settings: {}, desk }]
    }).widgets[0]
  expect(widget(undefined)).not.toHaveProperty('desk')
  expect(widget({ x: 10, y: 'a', width: 1, height: 2 })).not.toHaveProperty('desk')
  expect(widget({ x: -1920.4, y: 20, width: 300, height: 200 })).toMatchObject({
    desk: { x: -1920, y: 20, width: 300, height: 200 }
  })
  expect(widget({ x: 1e9, y: 0, width: 5, height: 1e6 })).toMatchObject({
    desk: { x: 100_000, y: 0, width: 120, height: 4000 }
  })
})

test('ancien profil sans « desk » : rien ne change, profil récent relu à l’identique', () => {
  const old = { widgets: [{ id: 'a', type: 'clock', x: 1, y: 2, w: 3, h: 2, settings: { z: 1 } }] }
  const profile = parseProfile(old)
  expect(profile.widgets[0]).toEqual(old.widgets[0])
  expect(parseProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile)
})

test('widgets externes : désactivés par défaut, seul true les active', () => {
  expect(parseSettings({}).plugins).toBe(false)
  expect(parseSettings({ plugins: 'yes' }).plugins).toBe(false)
  expect(parseSettings({ plugins: true }).plugins).toBe(true)
})

test("parseSettings : image de l'îlot, nom de copie seulement", () => {
  expect(parseSettings({}).island.image).toBe('')
  expect(parseSettings({ island: { image: 'avatar-3f2b9c1a.gif' } }).island.image).toBe(
    'avatar-3f2b9c1a.gif'
  )
  expect(parseSettings({ island: { image: '../secret.png' } }).island.image).toBe('')
  expect(parseSettings({ island: { image: 'C:\\x.png' } }).island.image).toBe('')
  expect(parseSettings({ island: { image: 'video.mp4' } }).island.image).toBe('')
})

// --- bar ---
test('îlot en barre : îlot seul par défaut, bord et hauteur bornés', () => {
  const old = parseSettings({ island: { enabled: true } }).island
  expect([old.layout, old.edge, old.height]).toEqual(['island', 'bottom', 56])
  const bar = parseSettings({ island: { layout: 'bar', edge: 'top', height: 500 } }).island
  expect([bar.layout, bar.edge, bar.height]).toEqual(['bar', 'top', 80])
  expect(parseSettings({ island: { layout: 'side', edge: 'left' } }).island).toMatchObject({
    layout: 'island',
    edge: 'bottom'
  })
  expect(parseSettings({ island: { layout: 'dock' } }).island.layout).toBe('dock')
  expect(parseSettings({ island: {} }).island.dockLook).toBe('obsidian')
  expect(parseSettings({ island: { dockLook: 'horizon' } }).island.dockLook).toBe('horizon')
  expect(parseSettings({ island: { dockLook: 'neon' } }).island.dockLook).toBe('obsidian')
  const glass = parseSettings({ island: { dockTint: '#102030', dockOpacity: 3 } }).island
  expect([glass.dockTint, glass.dockOpacity]).toEqual(['#102030', 1])
  expect(parseSettings({ island: { dockTint: 'red' } }).island.dockTint).toBe('')
})

test('widget dans la barre : champ gardé et borné, abîmé → retiré', () => {
  const widget = (bar: unknown): unknown =>
    parseProfile({
      widgets: [{ id: 'a', type: 'image', x: 0, y: 0, w: 3, h: 2, settings: {}, bar }]
    }).widgets[0]
  expect(widget(undefined)).not.toHaveProperty('bar')
  expect(widget('oui')).not.toHaveProperty('bar')
  expect(widget({ order: 1, width: 180 })).toMatchObject({ bar: { order: 1, width: 180 } })
  const profile = parseProfile({ widgets: [widget({ order: 0, width: 5000 })] })
  expect(profile.widgets[0]).toMatchObject({ bar: { order: 0, width: 640 } })
  expect(parseProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile)
})

// --- glass ---
test("parseSettings : verre de l'îlot, fond d'écran par défaut", () => {
  expect(parseSettings({}).island.glass).toBe('wallpaper')
  expect(parseSettings({ island: { glass: 'live' } }).island.glass).toBe('live')
  expect(parseSettings({ island: { glass: 'acrylic' } }).island.glass).toBe('wallpaper')
})

const companionDefaults = {
  enabled: true,
  size: 'medium',
  shortcut: 'Super+Alt+C',
  mode: 'question',
  chatter: 'normal',
  announce: false,
  brief: true,
  groove: true,
  mic: false,
  roam: true,
  material: 'glass',
  skin: 'ball',
  talk: 'sometimes'
}

test('compagnon : absent (réglages d’avant) → activé, moyen, Super+Alt+C, Question', () => {
  const d = companionDefaults
  expect(parseSettings({}).companion).toEqual(d)
  expect(parseSettings({ companion: { enabled: false, size: 'large' } }).companion).toEqual({
    ...d,
    enabled: false,
    size: 'large'
  })
  expect(
    parseSettings({ companion: { enabled: 'non', size: 'géant', shortcut: 'F1', mode: 'bypass' } })
      .companion
  ).toEqual(d)
})

test('compagnon : raccourci aucun, mode Agent, clés inconnues gardées', () => {
  expect(
    parseSettings({ companion: { shortcut: '', mode: 'agent', voix: 'douce' } }).companion
  ).toEqual({ ...companionDefaults, shortcut: '', mode: 'agent', voix: 'douce' })
})

test('compagnon : Bavardage et Annoncer (V3), absents ou invalides → normal, non', () => {
  const read = (companion: unknown): unknown => parseSettings({ companion }).companion
  expect(read({ chatter: 'silent', announce: true })).toEqual({
    ...companionDefaults,
    chatter: 'silent',
    announce: true
  })
  expect(read({ chatter: 'bavard', announce: 'oui' })).toEqual(companionDefaults)
  expect(read({ enabled: false })).toMatchObject({ chatter: 'normal', announce: false })
})

test('compagnon : brief du matin (V4), absent ou invalide → oui', () => {
  const read = (companion: unknown): unknown => parseSettings({ companion }).companion
  expect(read({ brief: false })).toEqual({ ...companionDefaults, brief: false })
  expect(read({ brief: 'non' })).toEqual(companionDefaults)
})

test('compagnon : balade, matière et parole spontanée (V7), absents ou invalides → défaut', () => {
  const read = (companion: unknown): unknown => parseSettings({ companion }).companion
  expect(read({ roam: false, talk: 'often' })).toEqual({
    ...companionDefaults,
    roam: false,
    talk: 'often'
  })
  expect(read({ material: 'candy' })).toEqual({ ...companionDefaults, material: 'candy' })
  expect(read({ skin: 'cat' })).toEqual({ ...companionDefaults, skin: 'cat' })
  expect(read({ roam: 1, material: 'bois', skin: 'toString', talk: 'tout le temps' })).toEqual(
    companionDefaults
  )
})

test('compagnon : danser sur la musique (V5), absent ou invalide → oui', () => {
  const read = (companion: unknown): unknown => parseSettings({ companion }).companion
  expect(read({ groove: false })).toEqual({ ...companionDefaults, groove: false })
  expect(read({ groove: 'non' })).toEqual(companionDefaults)
  expect(read({ brief: false })).toMatchObject({ groove: true })
  expect(read({ mic: true })).toEqual({ ...companionDefaults, mic: true })
  expect(read({ mic: 1 })).toEqual(companionDefaults)
})
