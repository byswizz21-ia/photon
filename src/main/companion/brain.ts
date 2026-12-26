// Cerveau du compagnon (design/compagnon/SPEC.md › Parole, Comportement) : bulle ouverte ou
// fermée, sa conversation avec Claude, son mode, le raccourci pour lui parler et la discrétion
// (Bavardage, annonce des notifications de Photon).
// La bulle appartient au processus principal ; le calque du corps l'affiche et fait des demandes.
import type {
  CompanionAnnounce,
  CompanionBubble,
  CompanionGuide,
  CompanionMode
} from '../../shared/api'
import type { CompanionChatter, CompanionSettings, Settings } from '../../shared/model'
import {
  answerApproval,
  ask,
  claudeSnapshot,
  newConversation,
  onClaudeChange,
  openRemark,
  openConversation,
  setMode,
  stopAnswer,
  warmClaude,
  type ClaudeSnapshot
} from '../claude'
import { data } from '../data'
import { quietState, type Quiet } from '../focus'
import { setAnnouncer, type NotifyOptions, type Source } from '../notify'
import { registerShortcut, unregisterShortcut } from '../shortcut'
import { isVisible, send as sendPhoton, showWindow } from '../window'
import { askShown, currentGuide, endGuide, nextStep, startGuide } from './guide'
import {
  bodyShown,
  focusBodyLayer,
  hasKeyboard,
  onBodyLayer,
  onClickAway,
  releaseFocus,
  sendBodyLayer,
  showBubble
} from './window'

const MAX_MESSAGES = 4 // derniers messages montrés dans la bulle
const MAX_TEXT = 8000
const MAX_ID = 200
// Jamais annoncées : musique (trop fréquente), arrêt du PC et test (toujours en carte).
const NOT_ANNOUNCED: readonly string[] = ['music', 'always', 'test']

// Ce que la discrétion surveille d'un état à l'autre.
export interface Watch {
  busy: boolean // le compagnon répond
  approval: string | null // id de l'action en attente d'accord
}

let open = false
let sent = '' // dernier état envoyé, en JSON : pas de renvoi identique toutes les 50 ms
let last: Watch = { busy: false, approval: null }
let shortcut: string | null = null // raccourci enregistré ('' : aucun) ; null : pas encore
let modeSetting: CompanionSettings['mode'] | null = null
// Notification annoncée dans la bulle, avec son action au clic ; effacée à la fermeture.
let announcement: (CompanionAnnounce & { onClick: () => void }) | null = null
// Phrase dite de lui-même affichée : à prévenir quand elle disparaît (lui a-t-on répondu ?).
let remarkEnd: ((answered: boolean) => void) | null = null

// --- Logique pure (testée) ---

export function bubbleState(
  isOpen: boolean,
  snap: ClaudeSnapshot,
  announce: CompanionAnnounce | null = null,
  guide: CompanionGuide | null = null
): CompanionBubble {
  return {
    open: isOpen,
    available: snap.available,
    busy: snap.running === 'companion',
    elsewhere: snap.running === 'photon',
    mode: snap.mode,
    approval: snap.running === 'companion' ? snap.approval : null,
    messages: snap.current.messages.slice(-MAX_MESSAGES),
    conversation: snap.current.id,
    announce: isOpen ? announce : null,
    guide: isOpen && !announce ? guide : null
  }
}

export const watchOf = (bubble: CompanionBubble): Watch => ({
  busy: bubble.busy,
  approval: bubble.approval?.id ?? null
})

// Bulle fermée : il parle de lui-même quand une action attend son accord ou qu'une réponse finit.
// Silencieux : seulement pour l'accord, sinon l'action resterait bloquée.
export function wantsToSpeak(
  before: Watch,
  after: Watch,
  isOpen: boolean,
  chatter: CompanionChatter
): boolean {
  if (isOpen) return false
  if (after.approval !== null && after.approval !== before.approval) return true
  return chatter === 'normal' && before.busy && !after.busy
}

// Ce que regarde l'annonce d'une notification de Photon (SPEC › Discrétion).
export interface AnnounceCheck {
  settings: Pick<CompanionSettings, 'enabled' | 'chatter' | 'announce'>
  source: string
  actions: boolean // notification à boutons : cartes de Photon seulement
  body: boolean // corps affiché (ni caché, ni écran en plein écran)
  talking: boolean // bulle ouverte sur la conversation : on ne la coupe pas
  approval: boolean // une action attend son accord : la bulle est à elle
  photonVisible: boolean // Photon ouvert : sa carte suffit
  quiet: Quiet
}

export function shouldAnnounce(c: AnnounceCheck): boolean {
  const { enabled, chatter, announce } = c.settings
  if (!enabled || !announce || chatter !== 'normal') return false
  if (NOT_ANNOUNCED.includes(c.source) || c.actions) return false
  return c.body && !c.talking && !c.approval && !c.photonVisible && c.quiet === null
}

// Question tapée dans la bulle : texte non vide, 8000 caractères au plus.
export function parseText(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() !== '' && raw.length <= MAX_TEXT ? raw : null
}

export function parseMode(raw: unknown): CompanionMode | null {
  return raw === 'question' || raw === 'agent' || raw === 'bypass' ? raw : null
}

// --- Démarrage et réglages ---

export function startBrain(): void {
  registerChannels()
  onClaudeChange(push)
  startGuide(guideChanged)
  setAnnouncer(announce)
  applyBrain(data.settings)
}

// Réglages changés : mode de la bulle, raccourci (aucun ou compagnon désactivé : rendu à Windows).
export function applyBrain(settings: Settings): void {
  const { enabled, mode } = settings.companion
  if (mode !== modeSetting) {
    modeSetting = mode
    setMode(mode, 'companion')
  }
  const wanted = enabled ? settings.companion.shortcut : ''
  if (wanted !== shortcut) {
    shortcut = wanted
    if (wanted) registerShortcut('companion', wanted, [], summon)
    else unregisterShortcut('companion')
  }
  if (!enabled && open) setOpen(false, { restore: false })
  else push()
}

// --- Bulle ---

function push(): void {
  const shown = announcement && {
    title: announcement.title,
    body: announcement.body,
    ...(announcement.own ? { own: true } : {})
  }
  const bubble = bubbleState(open, claudeSnapshot('companion'), shown, currentGuide())
  const next = watchOf(bubble)
  // Réponse finie : la question suivante partira sans attendre (mémoire changée, réponse arrêtée).
  if (open && last.busy && !next.busy) setImmediate(() => warmClaude('companion'))
  const speak = wantsToSpeak(last, next, open, data.settings.companion.chatter)
  last = next
  const json = JSON.stringify(bubble)
  if (json !== sent) {
    sent = json
    showBubble(bubble)
  }
  if (speak) void speakUp()
}

// Jamais en plein écran ni en « Ne pas déranger ». Il ne prend pas le clavier : on clique la bulle.
async function speakUp(): Promise<void> {
  if ((await quietState()) !== null || open || !data.settings.companion.enabled) return
  openQuietly()
}

// Mode prof : une étape montrée ouvre la bulle, et l'app guidée reprend le clavier.
function guideChanged(shown: boolean): void {
  if (shown) {
    dropAnnouncement(false)
    open = true
    if (hasKeyboard()) releaseFocus(true)
  }
  push()
}

export const bubbleOpen = (): boolean => open

// Bulle ouverte sans prendre le clavier (comme speakUp) ; le brief du matin a déjà tout vérifié.
export function openQuietly(): void {
  if (open) return
  open = true
  push()
}

// Annonce retirée ; answered : on répond à la phrase qu'il a dite de lui-même.
function dropAnnouncement(answered: boolean): void {
  if (announcement?.own && answered) openRemark(announcement.body)
  announcement = null
  remarkEnd?.(answered)
  remarkEnd = null
}

// Il parle de lui-même (life.ts, qui a déjà tout vérifié), sans prendre le clavier.
export function remark(text: string, onEnd: (answered: boolean) => void): void {
  dropAnnouncement(false)
  announcement = { title: '', body: text, own: true, onClick: () => undefined }
  remarkEnd = onEnd
  open = true
  push()
}

// Notification de Photon (notify.ts) : il l'annonce dans sa bulle sans prendre le clavier ; une
// nouvelle remplace celle affichée. L'outil natif n'est interrogé que si le reste le permet, et
// tout est revu après l'attente.
export async function announce(
  source: Source,
  options: NotifyOptions,
  onClick: () => void
): Promise<boolean> {
  const check = (quiet: Quiet): boolean =>
    shouldAnnounce({
      settings: data.settings.companion,
      source,
      actions: (options.actions?.length ?? 0) > 0,
      body: bodyShown(),
      talking: open && announcement === null,
      approval: last.approval !== null,
      photonVisible: isVisible(),
      quiet
    })
  if (!check(null) || !check(await quietState())) {
    // Pas annoncée : il lève quand même les yeux.
    const emotion = source === 'pomodoro' ? 'happy' : 'surprised'
    if (source !== 'music' && bodyShown() && !open)
      sendBodyLayer('companion:gesture', { kind: 'emotion', emotion })
    return false
  }
  dropAnnouncement(false)
  announcement = { title: options.title, body: options.body ?? '', onClick }
  open = true
  push()
  return true
}

// focus : ouverture demandée par l'utilisateur, le calque prend le clavier (l'annonce laisse
// place à la saisie). restore : à la fermeture, le focus revient à la fenêtre d'avant.
function setOpen(next: boolean, how: { focus?: boolean; restore?: boolean } = {}): void {
  open = next
  if (!next || how.focus) dropAnnouncement(next)
  if (next && how.focus) focusBodyLayer()
  if (!next) releaseFocus(how.restore ?? true)
  else warmClaude('companion') // démarre pendant qu'il tape sa question
  push()
}

// Raccourci : il vient près du curseur, bulle ouverte et clavier pris ; un second appui la ferme.
function summon(): void {
  if (open && hasKeyboard()) return setOpen(false)
  if (!focusBodyLayer()) return // pas de corps affiché : démarrage, plein écran, désactivé
  dropAnnouncement(true) // on vient lui parler : la saisie remplace l'annonce
  setOpen(true)
  sendBodyLayer('companion:summon')
}

function registerChannels(): void {
  // Clic ailleurs : la bulle se ferme, sauf si une action attend ton accord ou si un guide est en
  // cours : on clique justement dans l'app (rouvrir : clic sur lui).
  onClickAway(() => {
    if (open && last.approval === null && !currentGuide()) setOpen(false, { restore: false })
  })
  onBodyLayer('companion:open', (want) => {
    if (want === true) setOpen(true, { focus: true })
    else if (want === false) setOpen(false)
  })
  onBodyLayer('companion:ask', (raw, show) => {
    const text = parseText(raw)
    if (!text) return
    // Refusé si une réponse est en cours : la bulle le dit.
    if (show === true || currentGuide()) void askShown(text)
    else ask(text, [], 'companion')
    if (!open) setOpen(true)
    else push()
  })
  onBodyLayer('companion:next', () => void nextStep())
  onBodyLayer('companion:guide-end', () => {
    endGuide()
    stopAnswer('companion')
  })
  onBodyLayer('companion:approve', (id, allow) => {
    if (typeof id === 'string' && id.length <= MAX_ID && typeof allow === 'boolean')
      answerApproval(id, allow)
  })
  onBodyLayer('companion:mode', (raw) => {
    const mode = parseMode(raw)
    if (!mode) return
    setMode(mode, 'companion') // pour la session : le réglage reste celui du lancement
    warmClaude('companion')
  })
  onBodyLayer('companion:stop', () => stopAnswer('companion'))
  // Clic sur la notification annoncée : son action (souvent ouvrir Photon), puis la bulle se ferme.
  onBodyLayer('companion:announce-click', () => {
    const shown = announcement
    if (!shown || !open) return
    dropAnnouncement(false)
    shown.onClick()
    setOpen(false, { restore: false })
  })
  onBodyLayer('companion:menu', (action) => {
    if (action === 'settings') void showWindow().then(() => sendPhoton('photon:openSettings'))
    else if (action === 'hush') setOpen(false, { restore: false })
    else if (action === 'talk') setOpen(true, { focus: true })
    else if (action === 'new') {
      newConversation('companion')
      setOpen(true, { focus: true })
    } else if (action === 'photon') {
      // Reprise dans la barre Claude ; Photon prend le focus, rien à rendre.
      openConversation(claudeSnapshot('companion').current.id, 'photon')
      setOpen(false, { restore: false })
      void showWindow()
    }
  })
}
