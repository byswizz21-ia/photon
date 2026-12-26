import { beforeEach, expect, test, vi } from 'vitest'

const store = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('../shared', () => ({
  sharedPeek: () => store.value,
  sharedWrite: async (_key: string, value: unknown) => void (store.value = value)
}))

const { addFact, MAX_FACTS, MEMORY_TOOLS, memoryPrompt, parseFacts } = await import('./memory')

const run = (args: Record<string, unknown>) =>
  MEMORY_TOOLS[0]?.run(args, { approve: async () => true })

beforeEach(() => (store.value = null))

test('retenir puis oublier : gardé, donné dans les consignes, retiré', async () => {
  expect(memoryPrompt()).toBe('')
  await run({ action: 'retenir', texte: 'Il débute sur FL Studio' })
  await run({ action: 'retenir', texte: 'il debute sur fl studio' }) // déjà su
  await run({ action: 'retenir', texte: 'Il préfère le tutoiement' })
  expect(parseFacts(store.value)).toHaveLength(2)
  expect(memoryPrompt()).toContain('- Il débute sur FL Studio')
  expect(await run({ action: 'oublier', texte: 'il' })).toMatchObject({ error: true }) // plusieurs
  expect(await run({ action: 'oublier', texte: 'inconnu' })).toMatchObject({ error: true })
  await run({ action: 'oublier', texte: 'studio' })
  expect(parseFacts(store.value)).toEqual(['Il préfère le tutoiement'])
})

test('fichier abîmé ignoré, nombre et longueur bornés', () => {
  expect(parseFacts({ facts: ['a', 3, ' ', 'x'.repeat(500)] }).map((f) => f.length)).toEqual([
    1, 200
  ])
  expect(parseFacts('n’importe quoi')).toEqual([])
  const full = Array.from({ length: MAX_FACTS }, (_, i) => `fait ${i}`)
  expect(addFact(full, 'neuf')).toHaveLength(MAX_FACTS)
  expect(addFact(full, 'neuf').at(-1)).toBe('neuf')
})
