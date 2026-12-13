// Cerveau du compagnon (design/compagnon/SPEC.md › Parole, Comportement) : bulle ouverte ou
// fermée, sa conversation avec Claude, son mode, le raccourci pour lui parler et la discrétion.
// La bulle appartient au processus principal ; le calque du corps l'affiche et fait des demandes.
import type { CompanionBubble, CompanionMode } from '../../shared/api'
import type { CompanionSettings, Settings } from '../../shared/model'
import {
  answerApproval,
  ask,
  claudeSnapshot,
  newConversation,
  onClaudeChange,
  openConversation,
  setMode,
  stopAnswer,
  type ClaudeSnapshot
} from '../claude'
import { data } from '../data'
import { quietState } from '../focus'
import { registerShortcut, unregisterShortcut } from '../shortcut'
import { send as sendPhoton, showWindow } from '../window'
import {
  focusBodyLayer,
  hasKeyboard,
  onBodyLayer,
  releaseFocus,
  sendBodyLayer,
  showBubble
} from './window'

const MAX_MESSAGES = 4 // derniers messages montrés dans la bulle
const MAX_TEXT = 8000
const MAX_ID = 200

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

// --- Logique pure (testée) ---

export function bubbleState(isOpen: boolean, snap: ClaudeSnapshot): CompanionBubble {
  return {
    open: isOpen,
    available: snap.available,
    busy: snap.running === 'companion',
    elsewhere: snap.running === 'photon',
    mode: snap.mode,
    approval: snap.running === 'companion' ? snap.approval : null,
    messages: snap.current.messages.slice(-MAX_MESSAGES),
    conversation: snap.current.id
  }
}

export const watchOf = (bubble: CompanionBubble): Watch => ({
  busy: bubble.busy,
  approval: bubble.approval?.id ?? null
})

// Bulle fermée : il parle de lui-même quand une action attend son accord ou qu'une réponse finit.
export function wantsToSpeak(before: Watch, after: Watch, isOpen: boolean): boolean {
  if (isOpen) return false
  if (after.approval !== null && after.approval !== before.approval) return true
  return before.busy && !after.busy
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
  const bubble = bubbleState(open, claudeSnapshot('companion'))
  const next = watchOf(bubble)
  const speak = wantsToSpeak(last, next, open)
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
  open = true
  push()
}

// focus : ouverture demandée par l'utilisateur, le calque prend le clavier. restore : à la
// fermeture, le focus revient à la fenêtre d'avant.
function setOpen(next: boolean, how: { focus?: boolean; restore?: boolean } = {}): void {
  open = next
  if (next && how.focus) focusBodyLayer()
  if (!next) releaseFocus(how.restore ?? true)
  push()
}

// Raccourci : il vient près du curseur, bulle ouverte et clavier pris ; un second appui la ferme.
function summon(): void {
  if (open && hasKeyboard()) return setOpen(false)
  if (!focusBodyLayer()) return // pas de corps affiché : démarrage, plein écran, désactivé
  setOpen(true)
  sendBodyLayer('companion:summon')
}

function registerChannels(): void {
  onBodyLayer('companion:open', (want) => {
    if (want === true) setOpen(true, { focus: true })
    else if (want === false) setOpen(false)
  })
  onBodyLayer('companion:ask', (raw) => {
    const text = parseText(raw)
    if (!text) return
    ask(text, [], 'companion') // refusé si une réponse est en cours : la bulle le dit
    if (!open) setOpen(true)
    else push()
  })
  onBodyLayer('companion:approve', (id, allow) => {
    if (typeof id === 'string' && id.length <= MAX_ID && typeof allow === 'boolean')
      answerApproval(id, allow)
  })
  onBodyLayer('companion:mode', (raw) => {
    const mode = parseMode(raw)
    if (mode) setMode(mode, 'companion') // pour la session : le réglage reste celui du lancement
  })
  onBodyLayer('companion:stop', () => stopAnswer('companion'))
  onBodyLayer('companion:menu', (action) => {
    if (action === 'settings') void showWindow().then(() => sendPhoton('photon:openSettings'))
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
