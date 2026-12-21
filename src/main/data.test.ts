import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'photon-data-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))

const {
  createProfile,
  data,
  deleteProfile,
  exportConfig,
  importConfig,
  importProfile,
  loadAll,
  saveProfile,
  saveSettings,
  switchProfile
} = await import('./data')

afterAll(() => rmSync(dir, { recursive: true, force: true }))

test('créer, renommer, basculer, supprimer un profil', async () => {
  await loadAll() // premier lancement : rien sur le disque
  expect(data.profiles).toMatchObject([{ id: 'default', name: 'Principal', focus: false }])
  await saveProfile(data.profile)

  expect(await createProfile('work')).toBe(true)
  const work = data.settings.activeProfile
  expect(data.profile.name).toBe('Travail')
  expect(data.profile.widgets.map((w) => w.type)).toContain('claude')

  await saveProfile({ ...data.profile, name: 'Boulot' })
  expect(data.profiles.map((p) => p.name)).toEqual(['Principal', 'Boulot'])
  expect(await createProfile('inconnu')).toBe(false)
  expect(await switchProfile('../settings')).toBe(false)

  expect(await switchProfile('default')).toBe(true)
  expect(data.profile.name).toBe('Principal')
  expect(await switchProfile(work)).toBe(true)
  expect(data.profile.name).toBe('Boulot')

  // Au redémarrage, la liste relue du disque garde l'ordre de création.
  await loadAll()
  expect(data.profiles.map((p) => p.name)).toEqual(['Principal', 'Boulot'])

  expect(await deleteProfile()).toBe(true)
  expect(data.settings.activeProfile).toBe('default')
  expect(data.profiles).toMatchObject([{ id: 'default', name: 'Principal', focus: false }])
  expect(readdirSync(join(dir, 'profiles'))).toContain(`${work}.json.deleted`)
  expect(await deleteProfile()).toBe(false) // jamais le dernier
})

test('modèle Focus : profil marqué focus', async () => {
  expect(await createProfile('focus')).toBe(true)
  expect(data.profile.focus).toBe(true)
  expect(data.profiles.at(-1)).toMatchObject({ name: 'Focus', focus: true })
})

test('importer un profil : ajouté sous un nouvel id, sans thème attaché', async () => {
  const before = data.profiles.length
  expect(await importProfile({ ...data.profile, name: 'Reçu', theme: 'ailleurs' })).toBe(true)
  expect(data.profiles).toHaveLength(before + 1)
  expect(data.profile).toMatchObject({ name: 'Reçu', theme: null })
  expect(await importProfile({ photon: 'config' })).toBe(false) // pas de widgets
  expect(await importProfile(null)).toBe(false)
})

test('exporter puis importer la config : tout revient, jeton local gardé', async () => {
  await saveSettings({ bridge: { enabled: false, port: 47615, token: 'a'.repeat(64) } })
  const config = await exportConfig()
  expect(config.settings.bridge.token).toBe('')
  expect(Object.keys(config.themes)).toContain('default')
  const names = data.profiles.map((p) => p.name)
  const active = data.settings.activeProfile

  await createProfile('blank') // sera remplacé par l'import
  const extra = data.settings.activeProfile
  const settings = await importConfig(JSON.parse(JSON.stringify(config)))
  expect(settings).toMatchObject({ activeProfile: active, bridge: { token: 'a'.repeat(64) } })
  await saveSettings(settings!)
  await loadAll()
  expect(data.profiles.map((p) => p.name)).toEqual(names)
  expect(readdirSync(join(dir, 'profiles'))).toContain(`${extra}.json.deleted`)

  expect(await importConfig({ photon: 'config', profiles: {} })).toBeNull()
  expect(await importConfig(data.profile)).toBeNull() // un profil n'est pas une config
})
