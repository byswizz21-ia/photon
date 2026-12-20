// Données partagées entre profils (notes, to-do…), gardées par Photon dans data/<clé>.json.
// Un seul objet par clé dans l'interface : deux widgets de même clé restent synchronisés.
// À utiliser : const notes = shared('notes', parse) ; notes.value… ; notes.save() après un changement.
// Widget « propre au profil » (design doc) : $derived(shared(profileKey('notes', own), parse)).
import { app } from '../state.svelte'

const SAVE_DELAY = 400

export class Shared<T> {
  value: T = $state() as T
  ready = $state(false) // valeur lue sur le disque
  #timer: ReturnType<typeof setTimeout> | undefined
  readonly #parse: (raw: unknown) => T

  constructor(
    readonly key: string,
    parse: (raw: unknown) => T
  ) {
    this.#parse = parse
    this.value = parse(null)
    this.#load()
  }

  #load(): void {
    void window.photon.sharedLoad(this.key).then((raw) => {
      if (this.ready && this.#timer !== undefined) return // retapé pendant la relecture : il gagne
      this.value = this.#parse(raw)
      this.ready = true
    })
  }

  // Clé écrite par le processus principal (compagnon) : un changement local en attente est
  // écrit d'abord, puis on relit (la frappe de l'utilisateur gagne).
  reload(): void {
    this.flush()
    this.#load()
  }

  // Une écriture par rafale (frappe au clavier).
  save(): void {
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => this.flush(), SAVE_DELAY)
  }

  // Pas encore lu sur le disque : la valeur par défaut écraserait le fichier (habitudes, notes…).
  // Le changement fait trop tôt est perdu, remplacé par ce qui est lu.
  flush(): void {
    if (this.#timer === undefined) return
    clearTimeout(this.#timer)
    this.#timer = undefined
    if (!this.ready) return
    void window.photon.sharedSave(this.key, $state.snapshot(this.value))
  }

  // Enregistré par une autre fenêtre (widget épinglé sur le bureau, ou Photon) : repris, sauf
  // changement d'ici pas encore parti (il partira et gagnera).
  receive(raw: unknown): void {
    if (this.#timer !== undefined) return
    this.value = this.#parse(raw)
    this.ready = true
  }
}

// Registre interne, jamais affiché : pas besoin d'une Map réactive.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const stores = new Map<string, Shared<unknown>>()

let listening = false

export function shared<T>(key: string, parse: (raw: unknown) => T): Shared<T> {
  if (!listening) {
    listening = true
    window.photon.onSharedChanged((changed) => stores.get(changed)?.reload())
  }
  let store = stores.get(key)
  if (!store) {
    store = new Shared(key, parse)
    stores.set(key, store)
  }
  return store as Shared<T>
}

// Réglage « propre au profil » : clé suffixée par l'id du profil actif (data/notes-<id>.json).
export const profileKey = (key: string, own: boolean): string =>
  own ? `${key}-${app.settings.activeProfile}` : key

// Fermeture de Photon : écrit tout de suite ce qui attend.
export function flushShared(): void {
  for (const store of stores.values()) store.flush()
}

// --- Widgets sur le bureau ---
// À appeler une fois par fenêtre (App.svelte, desk/Desk.svelte).
export const syncShared = (): (() => void) =>
  window.photon.onShared(({ key, value }) => stores.get(key)?.receive(value))
