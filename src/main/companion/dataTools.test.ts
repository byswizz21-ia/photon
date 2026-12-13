import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarEvent, CalendarFeed, GitRepo, WeatherFeed } from '../../shared/api'
import type { WidgetInstance } from '../../shared/model'
import { MAX_NOTES } from '../../shared/notebook'
import { MAX_TASKS } from '../../shared/todo'

const m = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  sharedWrite: vi.fn(),
  calendar: vi.fn<(url: unknown) => CalendarFeed | null>(() => null),
  weather: vi.fn<(city: unknown) => WeatherFeed | null>(() => null),
  gitStatus: vi.fn(async (): Promise<GitRepo[]> => []),
  data: {
    settings: { activeProfile: 'p1' },
    profile: { widgets: [] as WidgetInstance[] }
  }
}))

vi.mock('../shared', () => ({
  sharedLoad: async (key: string) => m.store.get(key) ?? null,
  sharedSave: async (key: string, value: unknown) => void m.store.set(key, value),
  sharedWrite: async (key: string, value: unknown) => {
    m.store.set(key, value)
    m.sharedWrite(key, value)
  }
}))
vi.mock('../notify', () => ({ notify: vi.fn() }))
vi.mock('../calendar', () => ({ calendar: m.calendar }))
vi.mock('../weather', () => ({ weather: m.weather }))
vi.mock('../git', () => ({ gitStatus: m.gitStatus }))
vi.mock('../data', () => ({ data: m.data }))

const {
  addNote,
  addTask,
  DATA_TOOLS,
  dayLabel,
  describeAgenda,
  describeRepos,
  describeWeather,
  gitFolders,
  localStamp,
  parseLocalDate,
  readWhen,
  skyLabel,
  upcomingEvents,
  widgetKey,
  widgetTexts
} = await import('./dataTools')

const MINUTE = 60_000
const NOW = new Date(2026, 11, 13, 10, 0).getTime() // samedi 13 décembre 2026, 10 h
const at = (day: number, hour: number, minute = 0): number =>
  new Date(2026, 11, day, hour, minute).getTime()

const widget = (type: string, settings: Record<string, unknown> = {}): WidgetInstance => ({
  id: `${type}-1`,
  type,
  x: 0,
  y: 0,
  w: 2,
  h: 2,
  settings
})

const run = async (name: string, args: Record<string, unknown>) => {
  const tool = DATA_TOOLS.find((t) => t.name === name)
  if (!tool) throw new Error(`outil absent : ${name}`)
  return tool.run(args, { approve: async () => true })
}

beforeEach(() => {
  m.store.clear()
  m.sharedWrite.mockClear()
  m.data.profile.widgets = []
  vi.useRealTimers()
})

describe('liste des outils', () => {
  it('sept outils, aucun réservé au mode Agent, schémas fermés', () => {
    expect(DATA_TOOLS.map((t) => t.name)).toEqual([
      'taches',
      'note',
      'rappel',
      'rappels',
      'agenda',
      'meteo',
      'depots'
    ])
    for (const tool of DATA_TOOLS) {
      expect(tool.agentOnly).toBe(false)
      expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false })
    }
  })
})

describe('widgetKey', () => {
  it('partagée, propre au profil, ou par défaut sans widget', () => {
    expect(widgetKey([widget('todo', { own: false })], 'todo', 'p1')).toEqual({
      key: 'todo',
      widget: true
    })
    expect(widgetKey([widget('todo', { own: true })], 'todo', 'p1')).toEqual({
      key: 'todo-p1',
      widget: true
    })
    expect(widgetKey([widget('notes')], 'todo', 'p1')).toEqual({ key: 'todo', widget: false })
  })
})

describe('dates', () => {
  it('lit une date locale, refuse une date impossible', () => {
    expect(parseLocalDate('2026-12-13T18:30')).toBe(at(13, 18, 30))
    expect(parseLocalDate('2026-12-13 18:30')).toBe(at(13, 18, 30))
    expect(parseLocalDate('2026-02-30T10:00')).toBeNull()
    expect(parseLocalDate('13/12/2026 18h30')).toBeNull()
    expect(localStamp(at(13, 9, 5))).toBe('2026-12-13T09:05')
  })

  it('jour lisible', () => {
    expect(dayLabel(at(13, 18), NOW)).toBe("aujourd'hui")
    expect(dayLabel(at(14, 9), NOW)).toBe('demain')
    expect(dayLabel(at(16, 9), NOW)).toBe('mercredi 16 décembre')
  })

  it('quand ou dans_minutes, jamais les deux, jamais passé', () => {
    expect(readWhen({ dans_minutes: 20 }, NOW)).toBe(NOW + 20 * MINUTE)
    expect(readWhen({ quand: '2026-12-13T18:00' }, NOW)).toBe(at(13, 18))
    expect(() => readWhen({}, NOW)).toThrow('un seul des deux')
    expect(() => readWhen({ quand: '2026-12-13T18:00', dans_minutes: 5 }, NOW)).toThrow()
    expect(() => readWhen({ quand: '2026-12-13T09:00' }, NOW)).toThrow('déjà passée')
    expect(() => readWhen({ quand: 'demain' }, NOW)).toThrow('AAAA-MM-JJTHH:mm')
    expect(() => readWhen({ quand: '2028-12-13T09:00' }, NOW)).toThrow('un an')
    expect(() => readWhen({ dans_minutes: 0 }, NOW)).toThrow()
    expect(() => readWhen({ dans_minutes: 10_081 }, NOW)).toThrow()
  })
})

describe('to-do', () => {
  it('ajoute à la fin, sur une ligne ; liste pleine refusée', () => {
    const list = { tasks: [{ id: 'a', text: 'Pain', done: false }] }
    expect(addTask(list, ' Lait\n et  œufs ', 'b')?.tasks[1]).toEqual({
      id: 'b',
      text: 'Lait et œufs',
      done: false
    })
    const full = {
      tasks: Array.from({ length: MAX_TASKS }, (_, i) => ({ id: `${i}`, text: 't', done: false }))
    }
    expect(addTask(full, 'de trop', 'x')).toBeNull()
  })

  it('outil : ajouter puis lister puis cocher, dans la clé du widget', async () => {
    m.data.profile.widgets = [widget('todo', { own: true })]
    expect((await run('taches', { action: 'ajouter', texte: 'Appeler Léa' })).text).toBe(
      'Tâche ajoutée.'
    )
    expect(m.sharedWrite).toHaveBeenCalledWith('todo-p1', expect.anything())
    const listed = JSON.parse((await run('taches', { action: 'lister' })).text) as {
      a_faire: { id: string; texte: string }[]
    }
    expect(listed.a_faire).toHaveLength(1)
    const id = listed.a_faire[0]?.id ?? ''
    expect((await run('taches', { action: 'cocher', id })).text).toBe('Tâche cochée : Appeler Léa.')
    expect((await run('taches', { action: 'cocher', id })).text).toBe(
      'Cette tâche est déjà cochée.'
    )
    expect(m.store.get('todo-p1')).toEqual({ tasks: [{ id, text: 'Appeler Léa', done: true }] })
  })

  it('outil : paramètres invalides', async () => {
    expect(await run('taches', { action: 'lister', texte: 'x' })).toMatchObject({ error: true })
    expect(await run('taches', { action: 'ajouter' })).toMatchObject({ error: true })
    expect(await run('taches', { action: 'cocher', id: 'nope' })).toMatchObject({ error: true })
    expect(await run('taches', { action: 'effacer' })).toMatchObject({ error: true })
    expect(await run('taches', { action: 'ajouter', texte: 'x'.repeat(301) })).toMatchObject({
      error: true
    })
  })

  it('sans widget : clé par défaut, et le dire', async () => {
    const result = await run('taches', { action: 'ajouter', texte: 'Pain' })
    expect(result.text).toContain('Pas de widget To-do')
    expect(m.store.has('todo')).toBe(true)
  })
})

describe('notes', () => {
  it('ajoute en tête ; carnet plein ou budget dépassé refusé', () => {
    const book = { notes: [{ id: 'a', title: '', text: 'vieux', updated: 1 }] }
    const next = addNote(book, { title: 'Idée', text: 'Un widget' }, 'b', NOW)
    expect(typeof next !== 'string' && next.notes.map((n) => n.id)).toEqual(['b', 'a'])
    const full = {
      notes: Array.from({ length: MAX_NOTES }, (_, i) => ({
        id: `${i}`,
        title: '',
        text: '',
        updated: 0
      }))
    }
    expect(addNote(full, { title: '', text: 'x' }, 'z', NOW)).toContain('plein')
    const heavy = { notes: [{ id: 'a', title: '', text: 'x'.repeat(599_999), updated: 0 }] }
    expect(addNote(heavy, { title: '', text: 'xy' }, 'z', NOW)).toContain('plein')
  })

  it('outil : écrit dans le carnet commun, reprend l’ancien format', async () => {
    m.store.set('notes', { text: 'ancienne note' })
    m.data.profile.widgets = [widget('notes')]
    const result = await run('note', { titre: 'Courses', texte: 'Pain, lait' })
    expect(result.text).toContain('Note ajoutée')
    const book = m.store.get('notes') as { notes: { title: string; text: string }[] }
    expect(book.notes.map((n) => n.text)).toEqual(['Pain, lait', 'ancienne note'])
    expect(m.sharedWrite).toHaveBeenCalledWith('notes', expect.anything())
    expect(await run('note', { titre: 'x' })).toMatchObject({ error: true })
  })
})

describe('rappels', () => {
  it('programme, liste, annule', async () => {
    vi.useFakeTimers({ now: NOW })
    const added = await run('rappel', { texte: 'Sortir le linge', dans_minutes: 30 })
    expect(added.text).toMatch(/^Rappel prévu aujourd'hui à 10:30 \(id [0-9a-f]{8}\)\.$/)
    const listed = JSON.parse((await run('rappels', { action: 'lister' })).text) as {
      id: string
      quand: string
    }[]
    expect(listed[0]).toMatchObject({ texte: 'Sortir le linge', quand: "aujourd'hui à 10:30" })
    const id = listed[0]?.id
    expect((await run('rappels', { action: 'annuler', id })).text).toBe(
      'Rappel annulé : Sortir le linge.'
    )
    expect((await run('rappels', { action: 'lister' })).text).toBe('Aucun rappel prévu.')
    expect(await run('rappels', { action: 'annuler', id })).toMatchObject({ error: true })
  })

  it('refuse une heure passée', async () => {
    vi.useFakeTimers({ now: NOW })
    const result = await run('rappel', { texte: 'Trop tard', quand: '2026-12-13T08:00' })
    expect(result).toMatchObject({ error: true })
    expect(result.text).toContain('2026-12-13T10:00')
  })
})

describe('agenda', () => {
  const event = (title: string, start: number, end: number, allDay = false): CalendarEvent => ({
    title,
    start,
    end,
    allDay,
    location: ''
  })
  const feed = (events: CalendarEvent[]): CalendarFeed => ({ events, updatedAt: NOW, error: null })

  it("aujourd'hui seulement par défaut, sans doublon, trié", () => {
    const a = feed([
      event('Réunion', at(13, 14), at(13, 15)),
      event('Demain', at(14, 9), at(14, 10))
    ])
    const b = feed([
      event('Réunion', at(13, 14), at(13, 15)),
      event('Café', at(13, 9, 30), at(13, 11))
    ])
    expect(upcomingEvents([a, b], NOW, 1).map((e) => e.title)).toEqual(['Café', 'Réunion'])
    expect(upcomingEvents([a, b], NOW, 2).map((e) => e.title)).toEqual([
      'Café',
      'Réunion',
      'Demain'
    ])
  })

  it('format lisible, en cours, journée entière', () => {
    const text = describeAgenda(
      [
        feed([
          event('Café', at(13, 9, 30), at(13, 11)),
          event('Congés', at(13, 0), at(14, 0), true),
          { ...event('Dentiste', at(14, 9), at(14, 9, 30)), location: 'Lyon' }
        ])
      ],
      NOW,
      2
    )
    expect(JSON.parse(text)).toEqual({
      evenements: [
        { titre: 'Congés', jour: "aujourd'hui", heure: 'toute la journée' },
        { titre: 'Café', jour: "aujourd'hui", heure: 'en cours, jusqu’à 11:00' },
        { titre: 'Dentiste', jour: 'demain', heure: '9:00 – 9:30', lieu: 'Lyon' }
      ]
    })
  })

  it('rien, ou agenda pas encore lu', () => {
    expect(describeAgenda([feed([])], NOW, 1)).toBe("Rien à l'agenda aujourd'hui.")
    expect(describeAgenda([{ events: [], updatedAt: null, error: null }], NOW, 3)).toBe(
      "Rien à l'agenda sur 3 jours. Un agenda n’est pas encore lu (Photon le lit en fond)."
    )
  })

  it('outil : sans widget, le dire ; sinon le cache seulement', async () => {
    expect((await run('agenda', {})).text).toContain('Aucun widget Agenda')
    m.data.profile.widgets = [widget('calendar', { url: 'https://a.ics' }), widget('calendar')]
    m.calendar.mockReturnValue(feed([]))
    expect((await run('agenda', { jours: 1 })).text).toBe("Rien à l'agenda aujourd'hui.")
    expect(m.calendar).toHaveBeenCalledTimes(1)
    expect(await run('agenda', { jours: 15 })).toMatchObject({ error: true })
  })
})

describe('météo', () => {
  const day = (date: string, code: number) => ({
    date,
    code,
    min: 2.4,
    max: 8.6,
    sunrise: null,
    sunset: null,
    uv: null,
    rain: 60
  })
  const feed: WeatherFeed = {
    place: 'Lyon',
    current: {
      temperature: 5.2,
      code: 3,
      day: true,
      feels: 2,
      humidity: null,
      wind: 12.4,
      windFrom: null,
      gusts: null,
      dewPoint: null
    },
    hours: [],
    days: [day('2026-12-13', 61), day('2026-12-14', 0)],
    updatedAt: NOW,
    error: null
  }

  it('libellés du ciel', () => {
    expect([0, 2, 3, 45, 63, 81, 73, 95].map(skyLabel)).toEqual([
      'ciel dégagé',
      'peu nuageux',
      'couvert',
      'brouillard',
      'pluie',
      'pluie',
      'neige',
      'orage'
    ])
  })

  it('maintenant, aujourd’hui, demain', () => {
    expect(describeWeather('lyon', feed, NOW)).toEqual({
      ville: 'Lyon',
      maintenant: '5 °C, couvert, ressenti 2 °C, vent 12 km/h',
      aujourdhui: 'pluie, de 2 °C à 9 °C, risque de pluie 60 %',
      demain: 'ciel dégagé, de 2 °C à 9 °C, risque de pluie 60 %'
    })
  })

  it('pas encore lue, hors ligne', () => {
    expect(describeWeather('Lyon', null, NOW).remarque).toContain('pas encore lue')
    expect(describeWeather('Lyon', { ...feed, error: 'Hors ligne' }, NOW).remarque).toBe(
      'Hors ligne : météo de 10:00.'
    )
  })

  it('outil : sans widget, le dire', async () => {
    expect((await run('meteo', {})).text).toContain('Aucun widget Météo')
    m.data.profile.widgets = [
      widget('weather', { city: 'Lyon' }),
      widget('weather', { city: 'Lyon' })
    ]
    m.weather.mockReturnValue(feed)
    expect(JSON.parse((await run('meteo', {})).text)).toHaveLength(1)
  })
})

describe('dépôts', () => {
  const repo = (over: Partial<GitRepo>): GitRepo => ({
    path: 'C:\\dev\\photon',
    name: 'photon',
    branch: 'main',
    upstream: true,
    ahead: 2,
    behind: 0,
    changed: 3,
    untracked: 1,
    commit: null,
    error: null,
    ...over
  })

  it('résumé par dépôt', () => {
    expect(
      JSON.parse(describeRepos([repo({}), repo({ name: 'x', error: 'Pas un dépôt Git' })]))
    ).toEqual([
      {
        nom: 'photon',
        branche: 'main',
        fichiers_modifies: 3,
        nouveaux_fichiers: 1,
        en_avance: 2,
        en_retard: 0
      },
      { nom: 'x', erreur: 'Pas un dépôt Git' }
    ])
  })

  it('dossiers des widgets, sans doublon', () => {
    const widgets = [
      widget('git', { folders: ['C:\\a', 'C:\\b', 3] }),
      widget('git', { folders: ['C:\\a'] }),
      widget('git', { folders: 'oups' })
    ]
    expect(gitFolders(widgets)).toEqual(['C:\\a', 'C:\\b'])
    expect(widgetTexts([widget('weather', { city: ' Lyon ' })], 'weather', 'city')).toEqual([
      'Lyon'
    ])
  })

  it('outil : sans widget, le dire', async () => {
    expect((await run('depots', {})).text).toContain('Aucun widget Projets Git')
    m.data.profile.widgets = [widget('git', { folders: ['C:\\dev\\photon'] })]
    m.gitStatus.mockResolvedValue([repo({})])
    expect(JSON.parse((await run('depots', {})).text)).toHaveLength(1)
    expect(m.gitStatus).toHaveBeenCalledWith(['C:\\dev\\photon'])
  })
})
