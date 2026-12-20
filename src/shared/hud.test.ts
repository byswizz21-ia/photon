import { expect, test } from 'vitest'
import { defaultHud, hudActivity, parseHudEvents, type PowerState } from './hud'
import { parseSettings } from './model'

const all = defaultHud()
const power = (ac: boolean, percent: number, battery = true): PowerState => ({
  type: 'power',
  ac,
  percent,
  battery
})

test('réponse de l’outil : événements valides gardés, le reste ignoré', () => {
  expect(parseHudEvents(null)).toEqual([])
  expect(parseHudEvents('{"error":"x"}')).toEqual([])
  expect(parseHudEvents('pas du json')).toEqual([])
  expect(
    parseHudEvents(
      '[{"type":"volume","level":142,"muted":false},{"type":"lock","key":"shift","on":true},' +
        '{"type":"power","ac":true,"percent":-1,"battery":false},{"type":"brightness","level":40}]'
    )
  ).toEqual([
    { type: 'volume', level: 100, muted: false },
    { type: 'power', ac: true, percent: -1, battery: false },
    { type: 'brightness', level: 40 }
  ])
})

test('volume : même pilule mise à jour, son coupé sans barre', () => {
  const up = hudActivity({ type: 'volume', level: 42, muted: false }, all, null)
  expect(up).toMatchObject({ id: 'hud-volume', title: 'Volume', body: '42 %', progress: 0.42 })
  const muted = hudActivity({ type: 'volume', level: 42, muted: true }, all, null)
  expect(muted).toMatchObject({ id: 'hud-volume', kind: 'mute', title: 'Son coupé', progress: 0 })
  expect(
    hudActivity({ type: 'volume', level: 42, muted: false }, { ...all, volume: false }, null)
  ).toBeNull()
})

test('alimentation : rien au départ ni sans batterie, puis chargeur et seuils de batterie', () => {
  expect(hudActivity(power(false, 50), all, null)).toBeNull() // premier état : référence
  expect(hudActivity(power(true, 50), all, power(false, 50))).toMatchObject({ title: 'En charge' })
  expect(hudActivity(power(false, 50), all, power(true, 50))).toMatchObject({
    title: 'Sur batterie'
  })
  expect(hudActivity(power(false, 49), all, power(false, 50))).toBeNull()
  expect(hudActivity(power(false, 20), all, power(false, 21))).toMatchObject({
    title: 'Batterie faible'
  })
  expect(hudActivity(power(false, 19), all, power(false, 20))).toBeNull() // déjà signalé
  expect(hudActivity(power(false, 9), all, power(false, 11))).toMatchObject({ kind: 'battery-low' })
  expect(hudActivity(power(true, 9), all, power(true, 11))).toBeNull() // en charge
  expect(hudActivity(power(true, -1, false), all, power(false, -1, false))).toBeNull() // PC fixe
})

test('verrous et sortie audio', () => {
  expect(hudActivity({ type: 'lock', key: 'caps', on: true }, all, null)).toMatchObject({
    title: 'Verr. Maj',
    body: 'activé'
  })
  expect(hudActivity({ type: 'device', name: '' }, all, null)).toBeNull()
  expect(hudActivity({ type: 'device', name: 'Casque' }, all, null)).toMatchObject({
    body: 'Casque'
  })
})

test('réglages : pop-ups tous actifs par défaut, valeurs invalides remplacées', () => {
  expect(parseSettings({}).island.hud).toEqual(defaultHud())
  expect(parseSettings({ island: { hud: { volume: false, locks: 'non' } } }).island.hud).toEqual({
    ...defaultHud(),
    volume: false
  })
})
