import { describe, expect, it } from 'vitest'
import {
  applyHook,
  folderName,
  hookSettings,
  MAX_TILES,
  parseBridge,
  parseHook,
  parseNotifyRequest,
  parseTileRequest,
  parseTiles,
  rateLimiter,
  upsertTile,
  type HookEvent,
  type Tile
} from './bridge'

const TOKEN = 'a'.repeat(64)

describe('parseBridge', () => {
  it('désactivé par défaut, jeton et port invalides écartés', () => {
    expect(parseBridge(undefined)).toEqual({ enabled: false, port: 47615, token: '' })
    expect(parseBridge({ enabled: 'yes', port: 80, token: 'abc' })).toEqual({
      enabled: false,
      port: 47615,
      token: ''
    })
    expect(parseBridge({ enabled: true, port: 50000, token: TOKEN })).toEqual({
      enabled: true,
      port: 50000,
      token: TOKEN
    })
  })
})

describe('parseNotifyRequest', () => {
  it('exige un titre, coupe et nettoie', () => {
    expect(parseNotifyRequest({ body: 'x' })).toBeNull()
    expect(parseNotifyRequest('titre')).toBeNull()
    const n = parseNotifyRequest({
      title: 'Fini\n',
      body: 'a'.repeat(900),
      source: 'Backup',
      sticky: 1
    })
    expect(n).toEqual({ title: 'Backup · Fini', body: 'a'.repeat(500), sticky: false })
  })
})

describe('tuiles', () => {
  it('valide id et valeur, couleur optionnelle', () => {
    expect(parseTileRequest({ id: '../x', value: 1 }, 0)).toBeNull()
    expect(parseTileRequest({ id: 'a', value: '' }, 0)).toBeNull()
    expect(parseTileRequest({ id: 'ventes', value: 42, color: '#ABCDEF' }, 5)).toEqual({
      id: 'ventes',
      label: 'ventes',
      value: '42',
      color: '#abcdef',
      updatedAt: 5
    })
    expect(parseTileRequest({ id: 'a', value: 'x', color: 'red' }, 0)?.color).toBeNull()
  })

  it('remplace sur place, retire la plus ancienne au-delà de la limite', () => {
    const tile = (id: string, updatedAt: number): Tile => ({
      id,
      label: id,
      value: '1',
      color: null,
      updatedAt
    })
    const list = Array.from({ length: MAX_TILES }, (_, i) => tile(`t${i}`, i + 10))
    const updated = upsertTile(list, { ...tile('t3', 99), value: '2' })
    expect(updated[3]?.value).toBe('2')
    const grown = upsertTile(list, tile('new', 100))
    expect(grown).toHaveLength(MAX_TILES)
    expect(grown.some((t) => t.id === 't0')).toBe(false)
  })

  it('fichier : racine invalide refusée, tuiles invalides ignorées', () => {
    expect(() => parseTiles({})).toThrow()
    expect(parseTiles([{ id: 'a', value: 'x', updatedAt: 3 }, { id: '' }])).toHaveLength(1)
  })
})

describe('hooks Claude Code', () => {
  it('nom du dossier depuis WSL ou Windows', () => {
    expect(folderName('/mnt/c/Users/caca/ergo-app/')).toBe('ergo-app')
    expect(folderName('C:\\Users\\caca\\Projet')).toBe('Projet')
  })

  it('lit le JSON du hook', () => {
    expect(parseHook({ hook_event_name: 'PreToolUse', session_id: 's' })).toBeNull()
    expect(parseHook({ hook_event_name: 'Stop' })).toBeNull()
    expect(
      parseHook({
        hook_event_name: 'Notification',
        session_id: 's1',
        cwd: '/home/caca/osint',
        message: 'Claude needs your permission',
        notification_type: 'permission_prompt'
      })
    ).toEqual({
      session: 's1',
      folder: 'osint',
      event: 'Notification',
      type: 'permission_prompt',
      message: 'Claude needs your permission'
    })
  })

  const hook = (event: HookEvent['event'], type = ''): HookEvent => ({
    session: 's1',
    folder: 'osint',
    event,
    type,
    message: ''
  })

  it('états et alertes', () => {
    let r = applyHook([], hook('UserPromptSubmit'), 1)
    expect(r.alert).toBeNull()
    expect(r.sessions[0]?.state).toBe('working')
    r = applyHook(r.sessions, hook('Stop'), 2)
    expect(r.alert).toBe('osint a fini')
    expect(r.sessions[0]).toMatchObject({ state: 'done', since: 2 })
    // idle_prompt après Stop : pas de 2e alerte
    const idle = applyHook(r.sessions, hook('Notification', 'idle_prompt'), 3)
    expect(idle.alert).toBeNull()
    expect(idle.sessions[0]?.state).toBe('done')
    r = applyHook(r.sessions, hook('Notification', 'permission_prompt'), 4)
    expect(r.alert).toBe('osint attend ta réponse')
    expect(applyHook(r.sessions, hook('SessionEnd'), 5).sessions).toEqual([])
  })

  it('blocs de hooks : JSON valide, jeton et port présents', () => {
    for (const variant of ['wsl', 'windows'] as const) {
      const json = JSON.parse(hookSettings(47615, TOKEN, variant)) as {
        hooks: Record<string, { hooks: { command: string }[] }[]>
      }
      expect(Object.keys(json.hooks)).toEqual([
        'Notification',
        'Stop',
        'UserPromptSubmit',
        'SessionEnd'
      ])
      const command = json.hooks.Stop![0]!.hooks[0]!.command
      expect(command).toContain(TOKEN)
      expect(command).toContain('http://127.0.0.1:47615/claude')
    }
    const wsl = JSON.parse(hookSettings(47615, TOKEN, 'wsl')).hooks.Stop[0].hooks[0]
      .command as string
    expect(wsl.startsWith("powershell.exe -NoProfile -NonInteractive -Command '")).toBe(true)
    expect(wsl).toContain(`'"'"'Bearer ${TOKEN}'"'"'`)
  })
})

describe('rateLimiter', () => {
  it('fenêtre glissante', () => {
    const allow = rateLimiter(2, 1000)
    expect([allow(0), allow(10), allow(20)]).toEqual([true, true, false])
    expect(allow(1001)).toBe(true)
  })
})
