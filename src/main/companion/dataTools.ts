// Outils de données du compagnon (V4) : to-do, notes, rappels, agenda, météo, dépôts Git.
// Aucun appel réseau : agenda et météo viennent des caches déjà en mémoire (calendar.ts,
// weather.ts) ; Git lit les dossiers locaux. To-do et notes sont écrits comme par leur widget
// (sharedWrite prévient l'interface, qui relit). N'importe que toolKit.ts côté compagnon.
import { randomUUID } from 'node:crypto'
import type {
  CalendarEvent,
  CalendarFeed,
  GitRepo,
  WeatherDay,
  WeatherFeed
} from '../../shared/api'
import type { WidgetInstance } from '../../shared/model'
import {
  BUDGET,
  MAX_NOTES,
  MAX_TITLE,
  parseNotebook,
  usedChars,
  type Notebook
} from '../../shared/notebook'
import { MAX_TASK_TEXT, MAX_TASKS, parseTodo, type TodoList } from '../../shared/todo'
import { calendar } from '../calendar'
import { data } from '../data'
import { gitStatus } from '../git'
import { sharedLoad, sharedWrite } from '../shared'
import { weather } from '../weather'
import { addMemo, cancelMemo, listMemos, MAX_MEMO_TEXT, MAX_MEMOS } from './memos'
import {
  ArgError,
  checkKeys,
  done,
  fail,
  guarded,
  readChoice,
  readNumber,
  readText,
  schema,
  type CompanionTool
} from './toolKit'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const MAX_NOTE_TEXT = 4000
const MAX_AHEAD = 366 * DAY // rappel : un an au plus
const MAX_DONE_LISTED = 20 // taches lister : dernières tâches faites montrées

// --- Logique pure ---

// Clé des données du widget dans le profil actif : todo, ou todo-<profil> si « propre au profil ».
// Sans widget : la clé partagée par défaut.
export function widgetKey(
  widgets: readonly WidgetInstance[],
  type: string,
  profile: string
): { key: string; widget: boolean } {
  const found = widgets.find((w) => w.type === type)
  if (!found) return { key: type, widget: false }
  return { key: found.settings['own'] === true ? `${type}-${profile}` : type, widget: true }
}

const pad = (n: number): string => String(n).padStart(2, '0')

// Date locale « 2026-12-13T18:30 ».
export const localStamp = (ms: number): string => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const clock = (ms: number): string => {
  const d = new Date(ms)
  return `${d.getHours()}:${pad(d.getMinutes())}`
}

const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

const startOfDay = (ms: number, offset = 0): number => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime()
}

// « aujourd'hui », « demain », sinon « samedi 20 décembre ».
export function dayLabel(ms: number, now: number): string {
  const day = startOfDay(ms)
  if (day === startOfDay(now)) return "aujourd'hui"
  if (day === startOfDay(now, 1)) return 'demain'
  return longDay.format(ms)
}

export const whenLabel = (ms: number, now: number): string => `${dayLabel(ms, now)} à ${clock(ms)}`

// « AAAA-MM-JJTHH:mm » (ou avec une espace) en heure locale ; date impossible : null.
export function parseLocalDate(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2})?$/.exec(text.trim())
  if (!m) return null
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number
  ]
  const d = new Date(year, month - 1, day, hour, minute)
  const same =
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day &&
    d.getHours() === hour &&
    d.getMinutes() === minute
  return same ? d.getTime() : null
}

// Échéance d'un rappel : « quand » ou « dans_minutes », jamais les deux, jamais passée.
export function readWhen(args: Record<string, unknown>, now: number): number {
  const when = readText(args, 'quand', 40)
  const minutes = readNumber(args, 'dans_minutes', 1, 10_080)
  if ((when === undefined) === (minutes === undefined))
    throw new ArgError('Donne « quand » ou « dans_minutes » (un seul des deux).')
  if (minutes !== undefined) return now + Math.round(minutes * MINUTE)
  const at = parseLocalDate(when ?? '')
  if (at === null)
    throw new ArgError('« quand » : date locale au format AAAA-MM-JJTHH:mm (ex. 2026-12-13T18:30).')
  if (at <= now) throw new ArgError(`Cette heure est déjà passée : il est ${localStamp(now)}.`)
  if (at - now > MAX_AHEAD) throw new ArgError('Un rappel se prévoit un an à l’avance au plus.')
  return at
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

// Tâche ajoutée à la fin, comme dans le widget. null : liste pleine.
export function addTask(list: TodoList, text: string, id: string): TodoList | null {
  if (list.tasks.length >= MAX_TASKS) return null
  return {
    tasks: [...list.tasks, { id, text: oneLine(text).slice(0, MAX_TASK_TEXT), done: false }]
  }
}

export function describeTasks(list: TodoList): string {
  if (list.tasks.length === 0) return 'La to-do est vide.'
  const todo = list.tasks.filter((t) => !t.done).map((t) => ({ id: t.id, texte: t.text }))
  const finished = list.tasks.filter((t) => t.done)
  return JSON.stringify({
    a_faire: todo,
    faites: finished.slice(-MAX_DONE_LISTED).map((t) => ({ id: t.id, texte: t.text })),
    total_faites: finished.length
  })
}

// Note ajoutée en tête du carnet, comme une carte qui s'en crée une. Erreur : texte pour Claude.
export function addNote(
  book: Notebook,
  note: { title: string; text: string },
  id: string,
  now: number
): Notebook | string {
  if (book.notes.length >= MAX_NOTES) return `Le carnet est plein (${MAX_NOTES} notes).`
  if (usedChars(book) + note.title.length + note.text.length > BUDGET)
    return 'Le carnet de notes est plein : supprime des notes avant.'
  return { notes: [{ id, title: note.title, text: note.text, updated: now }, ...book.notes] }
}

// Événements pas encore finis, d'ici la fin du jour `days` (1 : aujourd'hui), tous agendas mêlés.
export function upcomingEvents(
  feeds: readonly CalendarFeed[],
  now: number,
  days: number
): CalendarEvent[] {
  const until = startOfDay(now, days)
  const seen = new Set<string>()
  return feeds
    .flatMap((feed) => feed.events)
    .filter((e) => e.end > now && e.start < until)
    .filter((e) => {
      const key = `${e.start}:${e.title}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => a.start - b.start)
}

function eventHours(e: CalendarEvent, now: number): string {
  if (e.allDay) return 'toute la journée'
  if (e.start <= now) return `en cours, jusqu’à ${clock(e.end)}`
  return `${clock(e.start)} – ${clock(e.end)}`
}

export function describeAgenda(feeds: readonly CalendarFeed[], now: number, days: number): string {
  const notes: string[] = []
  if (feeds.some((f) => f.updatedAt === null && f.error === null))
    notes.push('Un agenda n’est pas encore lu (Photon le lit en fond).')
  if (feeds.some((f) => f.error !== null))
    notes.push('Un agenda n’a pas pu être relu : ses événements datent de la dernière lecture.')
  const events = upcomingEvents(feeds, now, days).map((e) => ({
    titre: e.title,
    jour: dayLabel(Math.max(e.start, startOfDay(now)), now),
    heure: eventHours(e, now),
    ...(e.location ? { lieu: e.location } : {})
  }))
  const period = days === 1 ? "aujourd'hui" : `sur ${days} jours`
  const list =
    events.length > 0 ? JSON.stringify({ evenements: events }) : `Rien à l'agenda ${period}.`
  return [list, ...notes].join(' ')
}

// Codes météo WMO : mêmes libellés que le widget (renderer/widgets/weather/codes.ts).
export function skyLabel(code: number): string {
  if (code === 0) return 'ciel dégagé'
  if (code <= 2) return 'peu nuageux'
  if (code === 3) return 'couvert'
  if (code <= 48) return 'brouillard'
  if (code <= 67 || (code >= 80 && code <= 82)) return 'pluie'
  if (code <= 77 || code === 85 || code === 86) return 'neige'
  return 'orage'
}

const deg = (v: number): string => `${Math.round(v)} °C`

function dayForecast(day: WeatherDay | undefined): string | undefined {
  if (!day) return undefined
  const rain = day.rain !== null ? `, risque de pluie ${Math.round(day.rain)} %` : ''
  return `${skyLabel(day.code)}, de ${deg(day.min)} à ${deg(day.max)}${rain}`
}

export function describeWeather(city: string, feed: WeatherFeed | null, now: number) {
  if (!feed || (feed.updatedAt === null && feed.error === null))
    return { ville: city, remarque: 'Météo pas encore lue (Photon la lit en fond).' }
  if (feed.updatedAt === null) return { ville: city, remarque: feed.error ?? 'Météo indisponible.' }
  const c = feed.current
  const key = (offset: number): string => localStamp(startOfDay(now, offset)).slice(0, 10)
  const extra = c
    ? [
        c.feels !== null ? `ressenti ${deg(c.feels)}` : '',
        c.wind !== null ? `vent ${Math.round(c.wind)} km/h` : ''
      ].filter(Boolean)
    : []
  return {
    ville: feed.place || city,
    ...(c
      ? { maintenant: [`${deg(c.temperature)}, ${skyLabel(c.code)}`, ...extra].join(', ') }
      : {}),
    aujourdhui: dayForecast(feed.days.find((d) => d.date === key(0))),
    demain: dayForecast(feed.days.find((d) => d.date === key(1))),
    ...(feed.error ? { remarque: `${feed.error} : météo de ${clock(feed.updatedAt)}.` } : {})
  }
}

export function describeRepos(repos: readonly GitRepo[]): string {
  return JSON.stringify(
    repos.map((r) =>
      r.error
        ? { nom: r.name, erreur: r.error }
        : {
            nom: r.name,
            branche: r.branch,
            fichiers_modifies: r.changed,
            nouveaux_fichiers: r.untracked,
            en_avance: r.ahead,
            en_retard: r.behind,
            ...(r.upstream ? {} : { remarque: 'branche sans dépôt distant suivi' })
          }
    )
  )
}

// Réglage texte des widgets d'un type (adresse d'agenda, ville…), sans doublon.
export function widgetTexts(
  widgets: readonly WidgetInstance[],
  type: string,
  key: string
): string[] {
  const values = widgets
    .filter((w) => w.type === type)
    .map((w) => w.settings[key])
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    .map((v) => v.trim())
  return [...new Set(values)]
}

export function gitFolders(widgets: readonly WidgetInstance[]): string[] {
  const folders = widgets
    .filter((w) => w.type === 'git')
    .flatMap((w) => {
      const list = w.settings['folders']
      return Array.isArray(list) ? list.filter((f): f is string => typeof f === 'string') : []
    })
  return [...new Set(folders)]
}

// --- Outils ---

const widgets = (): readonly WidgetInstance[] => data.profile.widgets

const TASK_ACTIONS = ['lister', 'ajouter', 'cocher'] as const
const MEMO_ACTIONS = ['lister', 'annuler'] as const

const taches: CompanionTool = {
  name: 'taches',
  description:
    'La to-do de Photon (widget To-do du profil actif). Quand l’utilisateur demande ce qu’il a à ' +
    'faire, d’ajouter une tâche (« note que je dois… », « ajoute à ma liste… ») ou d’en cocher ' +
    'une. action : lister, ajouter (texte), cocher (id rendu par lister).',
  inputSchema: schema(
    {
      action: { type: 'string', enum: TASK_ACTIONS },
      texte: { type: 'string', maxLength: MAX_TASK_TEXT, description: 'tâche à ajouter' },
      id: { type: 'string', description: 'id de la tâche à cocher (rendu par lister)' }
    },
    ['action']
  ),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['action', 'texte', 'id'])
    const action = readChoice(args, 'action', TASK_ACTIONS)
    const text = readText(args, 'texte', MAX_TASK_TEXT)
    const id = readText(args, 'id', 100)
    if (text !== undefined && action !== 'ajouter')
      return fail('« texte » va seulement avec ajouter.')
    if (id !== undefined && action !== 'cocher') return fail('« id » va seulement avec cocher.')
    const { key, widget } = widgetKey(widgets(), 'todo', data.settings.activeProfile)
    const list = parseTodo(await sharedLoad(key))
    const hint = widget ? '' : ' (Pas de widget To-do dans ce profil : ajoute-le pour la voir.)'
    if (action === 'lister') return done(describeTasks(list) + hint)
    if (action === 'ajouter') {
      if (text === undefined) return fail('« texte » est obligatoire pour ajouter.')
      const next = addTask(list, text, randomUUID())
      if (!next) return fail(`La to-do est pleine (${MAX_TASKS} tâches).`)
      await sharedWrite(key, next)
      return done(`Tâche ajoutée.${hint}`)
    }
    if (id === undefined) return fail('« id » est obligatoire pour cocher.')
    const task = list.tasks.find((t) => t.id === id)
    if (!task) return fail('Tâche introuvable : appelle taches avec lister pour avoir les ids.')
    if (task.done) return done('Cette tâche est déjà cochée.')
    await sharedWrite(key, {
      tasks: list.tasks.map((t) => (t.id === id ? { ...t, done: true } : t))
    })
    return done(`Tâche cochée : ${task.text}.`)
  })
}

const note: CompanionTool = {
  name: 'note',
  description:
    'Ajoute une note au carnet du widget Notes. Quand l’utilisateur demande de noter, garder ou ' +
    'écrire quelque chose de plus long qu’une tâche (idée, résumé, liste…). titre facultatif.',
  inputSchema: schema(
    {
      titre: { type: 'string', maxLength: MAX_TITLE },
      texte: { type: 'string', maxLength: MAX_NOTE_TEXT }
    },
    ['texte']
  ),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['titre', 'texte'])
    const title = readText(args, 'titre', MAX_TITLE) ?? ''
    const text = readText(args, 'texte', MAX_NOTE_TEXT)
    if (text === undefined) return fail('« texte » est obligatoire.')
    // Le carnet est commun à tous les profils (l'ancien réglage « propre au profil » y est repris).
    const book = parseNotebook(await sharedLoad('notes'))
    const next = addNote(book, { title, text }, randomUUID(), Date.now())
    if (typeof next === 'string') return fail(next)
    await sharedWrite('notes', next)
    const widget = widgets().some((w) => w.type === 'notes')
    return done(
      widget
        ? 'Note ajoutée au carnet (liste du widget Notes).'
        : 'Note ajoutée au carnet. Pas de widget Notes dans ce profil : ajoute-le pour la lire.'
    )
  })
}

const rappel: CompanionTool = {
  name: 'rappel',
  description:
    'Programme un rappel : une notification « Rappel » à l’heure dite, même Photon caché. Quand ' +
    'l’utilisateur dit « rappelle-moi… ». Donne « quand » (date locale AAAA-MM-JJTHH:mm) ou ' +
    `« dans_minutes » (1 à 10080). ${MAX_MEMOS} rappels au plus.`,
  inputSchema: schema(
    {
      texte: { type: 'string', maxLength: MAX_MEMO_TEXT, description: 'ce qu’il faut rappeler' },
      quand: { type: 'string', description: 'date locale AAAA-MM-JJTHH:mm' },
      dans_minutes: { type: 'integer', minimum: 1, maximum: 10_080 }
    },
    ['texte']
  ),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['texte', 'quand', 'dans_minutes'])
    const text = readText(args, 'texte', MAX_MEMO_TEXT)
    if (text === undefined) return fail('« texte » est obligatoire.')
    const now = Date.now()
    const at = readWhen(args, now)
    const memo = await addMemo(oneLine(text), at)
    if (!memo) return fail(`Déjà ${MAX_MEMOS} rappels prévus : annules-en avec rappels.`)
    return done(`Rappel prévu ${whenLabel(at, now)} (id ${memo.id}).`)
  })
}

const rappels: CompanionTool = {
  name: 'rappels',
  description:
    'Les rappels programmés avec rappel. Quand l’utilisateur demande ses rappels ou d’en annuler ' +
    'un. action : lister, annuler (id rendu par lister).',
  inputSchema: schema(
    {
      action: { type: 'string', enum: MEMO_ACTIONS },
      id: { type: 'string', description: 'id du rappel à annuler (rendu par lister)' }
    },
    ['action']
  ),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['action', 'id'])
    const action = readChoice(args, 'action', MEMO_ACTIONS)
    const id = readText(args, 'id', 100)
    const now = Date.now()
    if (action === 'lister') {
      if (id !== undefined) return fail('« id » va seulement avec annuler.')
      const memos = await listMemos()
      if (memos.length === 0) return done('Aucun rappel prévu.')
      return done(
        JSON.stringify(memos.map((m) => ({ id: m.id, texte: m.text, quand: whenLabel(m.at, now) })))
      )
    }
    if (id === undefined) return fail('« id » est obligatoire pour annuler.')
    const removed = await cancelMemo(id)
    if (!removed)
      return fail('Rappel introuvable : appelle rappels avec lister pour avoir les ids.')
    return done(`Rappel annulé : ${removed.text}.`)
  })
}

const agenda: CompanionTool = {
  name: 'agenda',
  description:
    'Les prochains événements des agendas (widgets Agenda du profil actif). Quand l’utilisateur ' +
    'demande ce qu’il a aujourd’hui, demain ou cette semaine. jours : 1 (aujourd’hui, défaut) à 14.',
  inputSchema: schema({ jours: { type: 'integer', minimum: 1, maximum: 14 } }),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['jours'])
    const days = Math.round(readNumber(args, 'jours', 1, 14) ?? 1)
    const feeds = widgetTexts(widgets(), 'calendar', 'url')
      .map(calendar)
      .filter((f) => f !== null)
    if (feeds.length === 0) return done('Aucun widget Agenda configuré dans le profil actif.')
    return done(describeAgenda(feeds, Date.now(), days))
  })
}

const meteo: CompanionTool = {
  name: 'meteo',
  description:
    'La météo des villes des widgets Météo du profil actif : maintenant, aujourd’hui et demain. ' +
    'Quand l’utilisateur demande le temps qu’il fait ou s’il faut un parapluie.',
  inputSchema: schema({}),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, [])
    const cities = widgetTexts(widgets(), 'weather', 'city')
    if (cities.length === 0) return done('Aucun widget Météo avec une ville dans le profil actif.')
    const now = Date.now()
    return done(JSON.stringify(cities.map((city) => describeWeather(city, weather(city), now))))
  })
}

const depots: CompanionTool = {
  name: 'depots',
  description:
    'L’état Git des projets du widget Projets Git du profil actif : branche, fichiers modifiés, ' +
    'commits en avance (pas poussés) ou en retard (au dernier fetch). Quand l’utilisateur demande ' +
    'où en sont ses projets ou s’il a oublié de pousser.',
  inputSchema: schema({}),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, [])
    const folders = gitFolders(widgets())
    if (folders.length === 0)
      return done('Aucun widget Projets Git avec des dossiers dans le profil actif.')
    return done(describeRepos(await gitStatus(folders)))
  })
}

export const DATA_TOOLS: readonly CompanionTool[] = [
  taches,
  note,
  rappel,
  rappels,
  agenda,
  meteo,
  depots
]
