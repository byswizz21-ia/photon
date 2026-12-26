// Mode prof du compagnon (SPEC › Mode prof) : un guide pas à pas affiché sur l'écran. Claude montre
// une étape (outil etape) : repères autour des vrais éléments, consigne dans la bulle. L'utilisateur
// la fait ; « Suivant », ou un clic au bon endroit, renvoie une capture neuve à Claude, qui
// vérifie puis montre la suite.
import { screen } from 'electron'
import type { CompanionGuide, GuideMark } from '../../shared/api'
import type { Bounds } from '../../shared/model'
import { ask, claudeSnapshot, noteStep, onClaudeChange } from '../claude'
import { leftClicked } from '../windows'
import { captureView, lastView, type Shot, type View } from './systemTools'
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
import { bodyShown } from './window'

const MAX_MARKS = 4
const MAX_STEPS = 30
const MAX_TITLE = 80
const MAX_LABEL = 40
const MAX_KEYS = 40
const MAX_STEP_TEXT = 400
const ADVANCES = ['clic', 'suivant'] as const
const CLICK_MS = 80 // lecture de la souris pendant une étape « clic » affichée
const CLICK_PAD = 6 // px de marge autour du repère
const SETTLE_MS = 700 // après le bon clic : le menu ou la fenêtre a le temps de s'ouvrir
const WAIT_MS = 15_000 // Suivant pendant que Claude finit : attente au plus
const POLL_MS = 50

// --- Logique pure (testée) ---

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

// Pixels de la capture → pixels Electron de l'écran virtuel.
export function toScreen(view: View, x: number, y: number): { x: number; y: number } {
  return {
    x: view.rect.x + (x * view.rect.width) / view.width,
    y: view.rect.y + (y * view.rect.height) / view.height
  }
}

function readMark(raw: unknown, view: View): GuideMark {
  if (!isObject(raw)) throw new ArgError('Chaque repère est un objet {x, y, largeur, hauteur}.')
  checkKeys(raw, ['x', 'y', 'largeur', 'hauteur', 'etiquette', 'vers'])
  const x = readNumber(raw, 'x', 0, view.width)
  const y = readNumber(raw, 'y', 0, view.height)
  const width = readNumber(raw, 'largeur', 1, view.width)
  const height = readNumber(raw, 'hauteur', 1, view.height)
  if (x === undefined || y === undefined || width === undefined || height === undefined)
    throw new ArgError('Un repère demande x, y, largeur et hauteur.')
  const from = toScreen(view, x, y)
  const end = toScreen(view, Math.min(x + width, view.width), Math.min(y + height, view.height))
  let to: GuideMark['to'] = null
  if (raw['vers'] !== undefined) {
    if (!isObject(raw['vers'])) throw new ArgError('« vers » est un point {x, y}.')
    const tx = readNumber(raw['vers'], 'x', 0, view.width)
    const ty = readNumber(raw['vers'], 'y', 0, view.height)
    if (tx === undefined || ty === undefined) throw new ArgError('« vers » demande x et y.')
    to = toScreen(view, tx, ty)
  }
  return {
    rect: { x: from.x, y: from.y, width: end.x - from.x, height: end.y - from.y },
    label: readText(raw, 'etiquette', MAX_LABEL) ?? '',
    to
  }
}

const readCount = (args: Record<string, unknown>, key: string): number => {
  const n = readNumber(args, key, 1, MAX_STEPS)
  if (n === undefined) throw new ArgError(`« ${key} » est obligatoire.`)
  return Math.round(n)
}

// Paramètres de etape → étape à afficher. view : dernière capture, dont viennent les repères.
export function readStep(
  args: Record<string, unknown>,
  view: View | null
): Omit<CompanionGuide, 'id' | 'checking'> {
  checkKeys(args, ['numero', 'total', 'titre', 'texte', 'message', 'reperes', 'touches', 'avance'])
  const title = readText(args, 'titre', MAX_TITLE)
  const text = readText(args, 'texte', MAX_STEP_TEXT)
  if (title === undefined || text === undefined)
    throw new ArgError('« titre » et « texte » sont obligatoires.')
  const raw = args['reperes'] ?? []
  if (!Array.isArray(raw) || raw.length > MAX_MARKS)
    throw new ArgError(`« reperes » : une liste de ${MAX_MARKS} repères au plus.`)
  if (raw.length > 0 && !view)
    throw new ArgError('Appelle d’abord capture (cible ecran) : les repères viennent de l’image.')
  const marks = view ? raw.map((mark) => readMark(mark, view)) : []
  const step = readCount(args, 'numero')
  return {
    step,
    total: Math.max(step, readCount(args, 'total')),
    title,
    text,
    note: readText(args, 'message', MAX_STEP_TEXT) ?? '',
    keys: (readText(args, 'touches', MAX_KEYS) ?? '')
      .split('+')
      .map((key) => key.trim())
      .filter(Boolean),
    marks,
    // Sans repère, aucun clic à reconnaître : bouton Suivant.
    click: marks.length > 0 && args['avance'] !== undefined && readAdvance(args) === 'clic'
  }
}

const readAdvance = (args: Record<string, unknown>): (typeof ADVANCES)[number] =>
  readChoice(args, 'avance', ADVANCES)

export const inMark = (marks: readonly GuideMark[], x: number, y: number): boolean =>
  marks.some(({ rect: r }: { rect: Bounds }) => {
    const dx = Math.max(r.x - x, 0, x - (r.x + r.width))
    const dy = Math.max(r.y - y, 0, y - (r.y + r.height))
    return Math.max(dx, dy) <= CLICK_PAD
  })

export const stepText = (g: Pick<CompanionGuide, 'step' | 'title' | 'text' | 'note'>): string =>
  `${g.note ? `${g.note}\n\n` : ''}**${g.step}. ${g.title}**\n\n${g.text}`

const about = (shot: Shot): string =>
  `Capture neuve de son écran jointe (${shot.view.width}×${shot.view.height} px)` +
  (shot.active ? `, fenêtre active : « ${shot.active} »` : '')

// --- État ---

let guide: CompanionGuide | null = null
let conversation = '' // celle du guide : une autre conversation le termine
let nextId = 1
let verifying = false // Claude regarde la capture de l'étape faite, rien de neuf montré encore
let answering = false // réponse du compagnon en cours au dernier changement
let clicks: ReturnType<typeof setInterval> | undefined
let changed: (shown: boolean) => void = () => {}

export const currentGuide = (): CompanionGuide | null => guide

// listener(true) : une étape vient d'être montrée (la bulle doit s'ouvrir).
export function startGuide(listener: (shown: boolean) => void): void {
  changed = listener
  onClaudeChange(follow)
}

function set(next: CompanionGuide | null, shown = false): void {
  guide = next
  clearInterval(clicks)
  if (next?.click && !next.checking) watchClicks(next)
  changed(shown)
}

export function endGuide(): void {
  verifying = false
  if (guide) set(null)
}

// Fin d'une réponse : Claude a répondu à la vérification sans montrer d'étape → guide fini (sa
// phrase s'affiche). En erreur : l'étape revient, on peut réessayer.
function follow(): void {
  const snap = claudeSnapshot('companion')
  const busy = snap.running === 'companion'
  const ended = answering && !busy
  answering = busy
  if (!guide) return
  if (snap.current.id !== conversation) return endGuide()
  if (!ended || !verifying) return
  verifying = false
  if (snap.current.messages.at(-1)?.error) set({ ...guide, checking: false })
  else endGuide()
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// Étape faite : les repères s'effacent, Claude reçoit une capture neuve. Claude finit parfois
// encore sa phrase d'avant : on l'attend.
export async function nextStep(clicked = false): Promise<void> {
  const step = guide
  if (!step || step.checking) return
  set({ ...step, checking: true })
  const same = (): boolean => guide?.id === step.id
  if (clicked) await pause(SETTLE_MS)
  for (let waited = 0; waited < WAIT_MS && claudeSnapshot('companion').running; waited += POLL_MS)
    await pause(POLL_MS)
  const shot = await captureView('ecran').catch(() => null)
  if (!same()) return
  const did = clicked ? 'il a cliqué dans le repère' : 'il a cliqué sur Suivant'
  const seen = shot
    ? `${about(shot)} : vérifie le résultat, puis etape ou fin_etapes.`
    : 'Capture impossible : demande-lui ce qu’il voit.'
  verifying = ask('Étape suivante', [], 'companion', {
    prompt: `(Étape ${step.step} : ${did}. ${seen})`,
    ...(shot ? { image: shot.image } : {})
  })
  if (!verifying && same()) set({ ...step, checking: false })
}

// Question posée avec l'écran joint : bouton « Montre-moi », ou pendant un guide.
export async function askShown(text: string): Promise<boolean> {
  const shot = await captureView('ecran').catch(() => null)
  const how = guide
    ? `Guide en cours, étape ${guide.step} : réponds dans message en redonnant etape.`
    : 'Mode prof : guide-le avec etape, sur son écran.'
  return ask(text, [], 'companion', {
    prompt: `${text}\n\n(${shot ? `${about(shot)}. ` : ''}${how})`,
    ...(shot ? { image: shot.image } : {})
  })
}

// Étape « clic » : le clic au bon endroit suffit, pas besoin de revenir à la bulle (qui fermerait
// le menu qu'on vient d'ouvrir). La première lecture efface un clic d'avant l'étape.
function watchClicks(step: CompanionGuide): void {
  let first = true
  let reading = false
  clicks = setInterval(() => {
    if (reading) return
    reading = true
    void leftClicked().then((clicked) => {
      reading = false
      const fresh = clicked && !first
      first = false
      if (!fresh || guide?.id !== step.id) return
      const at = screen.getCursorScreenPoint()
      if (inMark(step.marks, at.x, at.y)) void nextStep(true)
    })
  }, CLICK_MS)
}

// --- Outils ---

const px = (description: string) => ({ type: 'number', minimum: 0, description })

const etape: CompanionTool = {
  name: 'etape',
  description:
    'Mode prof : affiche une étape du guide sur l’écran de l’utilisateur (repères lumineux autour ' +
    'des éléments, consigne dans la bulle). Une seule action par étape. Remplace l’étape affichée. ' +
    'Ensuite, arrête-toi : une capture neuve te revient quand il l’a faite.',
  inputSchema: schema(
    {
      numero: { type: 'integer', minimum: 1, maximum: MAX_STEPS },
      total: {
        type: 'integer',
        minimum: 1,
        maximum: MAX_STEPS,
        description: 'nombre d’étapes prévu, ajustable en route'
      },
      titre: { type: 'string', maxLength: MAX_TITLE },
      texte: {
        type: 'string',
        maxLength: MAX_STEP_TEXT,
        description: 'une phrase, le geste exact'
      },
      message: {
        type: 'string',
        maxLength: MAX_STEP_TEXT,
        description: 'facultatif : réponse à sa question, ou ce qui n’a pas marché'
      },
      reperes: {
        type: 'array',
        maxItems: MAX_MARKS,
        description: 'éléments à entourer, en pixels de la dernière capture (le principal d’abord)',
        items: schema(
          {
            x: px('bord gauche'),
            y: px('bord haut'),
            largeur: { type: 'number', minimum: 1 },
            hauteur: { type: 'number', minimum: 1 },
            etiquette: {
              type: 'string',
              maxLength: MAX_LABEL,
              description: 'geste ou nom, ex. « Clic droit ici »'
            },
            vers: {
              ...schema({ x: px('abscisse'), y: px('ordonnée') }, ['x', 'y']),
              description: 'glisser-déposer : point d’arrivée de la flèche'
            }
          },
          ['x', 'y', 'largeur', 'hauteur']
        )
      },
      touches: {
        type: 'string',
        maxLength: MAX_KEYS,
        description: 'raccourci à faire, ex. « Ctrl+S »'
      },
      avance: {
        type: 'string',
        enum: [...ADVANCES],
        description: 'clic : un clic gauche dans un repère suffit ; suivant : il clique sur Suivant'
      }
    },
    ['numero', 'total', 'titre', 'texte']
  ),
  agentOnly: false,
  run: guarded(async (args) => {
    if (!bodyShown()) return fail('Je ne suis pas affiché en ce moment.')
    const step = readStep(args, lastView())
    verifying = false
    answering = true
    conversation = claudeSnapshot('companion').current.id
    noteStep(stepText(step))
    set({ ...step, id: nextId++, checking: false }, true)
    return done('Étape affichée. Arrête-toi là, sans rien écrire.')
  })
}

const finEtapes: CompanionTool = {
  name: 'fin_etapes',
  description: 'Mode prof : but atteint ou guide abandonné, retire les repères de l’écran.',
  inputSchema: schema({}),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, [])
    endGuide()
    return done('Guide terminé.')
  })
}

export const GUIDE_TOOLS: readonly CompanionTool[] = [etape, finEtapes]
