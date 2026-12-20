<script lang="ts">
  // Barre : bande de verre sur tout le bord de l'écran (ou dock : grande pilule flottante centrée,
  // apps à gauche de l'îlot, widgets à droite). À gauche la place de la barre des tâches,
  // au centre l'îlot (Island.svelte le pose par-dessus), à droite les widgets de Photon en
  // capsules d'une ligne. Crayon : mode édition (ranger en glissant, largeur à la poignée,
  // retirer, ajouter). Image glissée depuis l'Explorateur : nouveau widget Image à cet endroit.
  // La fenêtre de Photon reste seule à écrire le profil : les gestes lui sont confiés
  // (window.island.barPatch), puis l'état enregistré revient ici (window.island.onState).
  import { glass } from './glass'
  import type { TaskbarApp } from '../../shared/taskbar' // --- taskbar ---
  import AppsStrip from './AppsStrip.svelte' // --- taskbar ---
  import StartButton from './StartButton.svelte' // --- taskbar ---
  import TrayButton from './TrayButton.svelte' // --- taskbar ---
  import PhotonButton from './PhotonButton.svelte' // --- dock ---
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon'
  import PencilSimpleIcon from 'phosphor-svelte/lib/PencilSimpleIcon'
  import PlusIcon from 'phosphor-svelte/lib/PlusIcon'
  import { tick } from 'svelte'
  import { isImage, type AppState } from '../../shared/api'
  import {
    BAR_ROOM,
    MAX_BAR,
    barWidgets,
    barWidth,
    type BarEdge,
    type BarItem
  } from '../../shared/bar'
  import { syncShared } from '../lib/shared.svelte'
  import { app } from '../state.svelte'
  import { widgets } from '../widgets/registry'
  import type { WidgetSettings } from '../widgets/types'
  import BarAddMenu from './BarAddMenu.svelte'
  import BarCapsule from './BarCapsule.svelte'

  let { edge, dock = false }: { edge: BarEdge; dock?: boolean } = $props()

  // --- taskbar --- apps de la barre des tâches ; null : Photon ne remplace pas la barre de Windows.
  let taskbarApps = $state<TaskbarApp[] | null>(null)
  window.island.onTaskbar((apps) => (taskbarApps = apps))
  void window.island.taskbar().then((apps) => (taskbarApps ??= apps))

  const SAVE_DELAY = 300 // ms : une écriture par rafale de réglages
  const DROP_STALE_MS = 1000 // plus de dragover depuis 1 s : glisser annulé (Échap)

  type Item = BarItem

  let editing = $state(false)
  let adding = $state(false)
  let dropping = $state(false)
  let zone = $state<HTMLElement>()
  // Ordre et largeurs pendant un geste, et jusqu'au retour de l'état enregistré.
  let draft = $state<Item[] | null>(null)
  let drag = $state<{ id: string; shift: number } | null>(null)
  let grabOffset = 0 // px entre le bord gauche de la capsule saisie et la souris
  let resizing: { id: string; x: number; width: number } | null = null

  const saved = $derived(
    barWidgets(app.profile.widgets).filter((w) => Object.hasOwn(widgets, w.type))
  )
  const items = $derived(
    (
      draft ??
      saved.map((w) => ({
        id: w.id,
        width: w.bar?.width ?? barWidth(undefined),
        ...(w.bar?.dock && { dock: w.bar.dock })
      }))
    )
      .map((item) => ({ ...item, widget: saved.find((w) => w.id === item.id) }))
      .filter((item) => item.widget !== undefined)
  )
  const full = $derived(items.length >= MAX_BAR)

  // Largeur de l'îlot posé au centre (Island.svelte) : les widgets s'arrêtent juste avant.
  let pillWidth = $state(240)
  $effect(() => {
    const pill = document.querySelector<HTMLElement>('.stage > .pill')
    if (!pill) return
    const observer = new ResizeObserver(() => (pillWidth = pill.offsetWidth))
    observer.observe(pill)
    return () => observer.disconnect()
  })

  // --- dock --- Le dock prend la largeur de son contenu : l'îlot (Island.svelte, centré dans la
  // fenêtre) glisse de --dock-shift jusqu'à sa case. Toute la place change avec la largeur du dock.
  let strip = $state<HTMLElement>()
  let slot = $state<HTMLElement>()
  $effect(() => {
    if (!dock || !strip || !slot) return
    const root = document.documentElement
    const place = (): void => {
      const box = slot!.getBoundingClientRect()
      root.style.setProperty('--dock-shift', `${box.left + box.width / 2 - innerWidth / 2}px`)
    }
    const observer = new ResizeObserver(place)
    observer.observe(strip)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      root.style.removeProperty('--dock-shift')
    }
  })

  // --- Réglages changés dans un widget : confiés à Photon, une fois par rafale ---
  // Registre interne, jamais affiché : pas besoin d'une SvelteMap.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const pending = new Map<string, WidgetSettings>()
  let saveTimer: ReturnType<typeof setTimeout> | undefined

  function flush(): void {
    clearTimeout(saveTimer)
    for (const [id, settings] of pending) window.island.barPatch({ kind: 'settings', id, settings })
    pending.clear()
  }

  function saveSettings(id: string, settings: WidgetSettings): void {
    pending.set(id, $state.snapshot(settings) as WidgetSettings)
    clearTimeout(saveTimer)
    saveTimer = setTimeout(flush, SAVE_DELAY)
  }

  // État envoyé par Windows après chaque enregistrement ; un réglage d'ici pas encore parti
  // reste affiché (l'état reçu est plus ancien que lui).
  function receive(state: AppState): void {
    Object.assign(app, state)
    for (const [id, settings] of pending) {
      const widget = app.profile.widgets.find((w) => w.id === id)
      if (widget) widget.settings = { ...widget.settings, ...settings }
    }
    if (!drag && !resizing) draft = null
  }

  // Les widgets ne lisent le système que barre à l'écran (cachée sous un jeu en plein écran : rien).
  $effect(() => {
    const seen = (): boolean => (app.visible = document.visibilityState === 'visible')
    seen()
    document.addEventListener('visibilitychange', seen)
    const offState = window.island.onState(receive)
    const offShared = syncShared()
    return () => {
      flush()
      offState()
      offShared()
      document.removeEventListener('visibilitychange', seen)
    }
  })

  // --- Ranger, élargir, retirer, ajouter ---
  const current = (): Item[] =>
    items.map(({ id, width, dock }) => ({ id, width, ...(dock && { dock }) }))
  const capOf = (id: string): HTMLElement | null | undefined =>
    zone?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
  // Nombre de capsules dont le centre est à gauche de x : rang d'insertion.
  const rankAt = (x: number, list: Item[]): number =>
    list.filter((item) => {
      const box = capOf(item.id)?.getBoundingClientRect()
      return box !== undefined && box.left + box.width / 2 < x
    }).length

  function commit(): void {
    if (draft) window.island.barPatch({ kind: 'layout', items: $state.snapshot(draft) })
  }

  function grab(event: PointerEvent, id: string): void {
    if (event.button !== 0) return
    const el = event.currentTarget as HTMLElement
    el.setPointerCapture(event.pointerId)
    grabOffset = event.clientX - el.getBoundingClientRect().left
    draft = current()
    drag = { id, shift: 0 }
  }

  function startResize(event: PointerEvent, id: string): void {
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    draft = current()
    const item = draft.find((i) => i.id === id)
    // Dock : part de sa largeur à l'écran tant qu'elle suit son contenu.
    const width = dock ? (item?.dock ?? capOf(id)?.offsetWidth) : item?.width
    resizing = { id, x: event.clientX, width: width ?? 0 }
  }

  function move(event: PointerEvent): void {
    if (resizing && draft) {
      const { id, x, width } = resizing
      const next = barWidth(width - (event.clientX - x)) // poignée à gauche : vers la gauche = plus large
      const key = dock ? 'dock' : 'width'
      draft = draft.map((item) => (item.id === id ? { ...item, [key]: next } : item))
      return
    }
    if (!drag || !draft) return
    const id = drag.id
    const me = draft.find((i) => i.id === id)
    if (!me) return
    const others = draft.filter((i) => i.id !== id)
    const center = event.clientX - grabOffset + me.width / 2
    const next = [...others]
    next.splice(rankAt(center, others), 0, me)
    if (next.some((item, n) => item.id !== draft?.[n]?.id)) draft = next
    const x = event.clientX
    void tick().then(() => {
      const el = capOf(id)
      if (drag && el && zone)
        drag.shift = x - grabOffset - (zone.getBoundingClientRect().left + el.offsetLeft)
    })
  }

  function release(): void {
    if (!drag && !resizing) return
    drag = null
    resizing = null
    commit()
  }

  // Dock, double-clic sur la poignée : la capsule reprend la largeur de son contenu.
  function fitWidth(id: string): void {
    draft = current().map((i) => (i.id === id ? { id: i.id, width: i.width } : i))
    commit()
  }

  function remove(id: string): void {
    draft = current().filter((item) => item.id !== id)
    window.island.barPatch({ kind: 'remove', id })
  }

  function add(type: string): void {
    adding = false
    window.island.barPatch({ kind: 'add', type, at: items.length })
  }

  // --- Image glissée depuis l'Explorateur (sur la barre, hors de l'îlot qui garde l'Étagère) ---
  let dropTimer: ReturnType<typeof setTimeout> | undefined
  const onBar = (event: DragEvent): boolean =>
    event.target instanceof Element && event.target.closest('.pill, .drop') === null

  function dragOver(event: DragEvent): void {
    const files = event.dataTransfer?.types.includes('Files') ?? false
    dropping = files && onBar(event) && !full
    if (!dropping || !event.dataTransfer) return
    event.preventDefault() // dépôt accepté ici
    event.dataTransfer.dropEffect = 'copy'
    clearTimeout(dropTimer)
    dropTimer = setTimeout(() => (dropping = false), DROP_STALE_MS)
  }

  async function dropFiles(event: DragEvent): Promise<void> {
    if (!dropping) return
    event.preventDefault()
    dropping = false
    const at = rankAt(event.clientX, current())
    const paths = [...(event.dataTransfer?.files ?? [])]
      .map((file) => window.island.pathForFile(file))
      .filter((path) => path && isImage(path))
    for (const [n, path] of paths.entries()) {
      const image = await window.photon.importFile('image', path)
      if (image)
        window.island.barPatch({
          kind: 'add',
          type: 'image',
          at: at + n,
          settings: { image, fit: 'cover' }
        })
    }
  }
</script>

<svelte:window
  onpointermove={move}
  onpointerup={release}
  onpointercancel={release}
  onpointerdown={(event) => {
    if (adding && !(event.target as Element).closest('.add-menu, .add')) adding = false
  }}
/>

<div
  bind:this={strip}
  class="strip glass-surface hit"
  use:glass
  class:editing
  class:dropping
  class:dock
  data-edge={edge}
  style:--pill-w="{pillWidth}px"
  role="toolbar"
  aria-label="Barre de Photon"
  tabindex="-1"
  ondragover={dragOver}
  ondrop={dropFiles}
>
  <div class="start">
    {#if dock}
      <!-- --- dock --- Bouton Photon, puis apps épinglées et ouvertes. -->
      <PhotonButton />
      {#if taskbarApps}<AppsStrip apps={taskbarApps} below={edge === 'top'} />{/if}
      <span class="sep" aria-hidden="true"></span>
    {:else if taskbarApps}
      <!-- --- taskbar --- Démarrer et apps, quand Photon remplace la barre de Windows. -->
      <StartButton /><AppsStrip apps={taskbarApps} below={edge === 'top'} />
    {/if}
  </div>
  {#if dock}<div class="slot" bind:this={slot} aria-hidden="true"></div>{/if}
  <div class="right">
    <TrayButton below={edge === 'top'} />
    <div class="widgets" bind:this={zone}>
      {#each items as item (item.id)}
        {@const widget = item.widget!}
        <BarCapsule
          {widget}
          manifest={widgets[widget.type]!}
          width={dock ? item.dock : item.width}
          {editing}
          fit={dock}
          dragged={drag?.id === item.id}
          shift={drag?.id === item.id ? drag.shift : 0}
          onsave={(settings) => saveSettings(widget.id, settings)}
          ongrab={(event) => grab(event, widget.id)}
          onresize={(event) => startResize(event, widget.id)}
          onfit={() => fitWidth(widget.id)}
          onremove={() => remove(widget.id)}
        />
      {/each}
      {#if editing && items.length === 0 && !dropping}
        <span class="hint">Ajoute un widget ou glisse une image ici</span>
      {/if}
    </div>
    <div class="tools">
      {#if editing}
        <button
          type="button"
          class="tool add"
          class:on={adding}
          aria-label="Ajouter un widget"
          title={full ? `Barre pleine (${MAX_BAR} widgets)` : 'Ajouter un widget'}
          disabled={full}
          onclick={() => (adding = !adding)}
        >
          <PlusIcon size={16} weight="bold" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="tool on"
          aria-label="Terminer"
          title="Terminer"
          onclick={() => {
            editing = false
            adding = false
          }}
        >
          <CheckIcon size={16} weight="bold" aria-hidden="true" />
        </button>
      {:else}
        <button
          type="button"
          class="tool"
          aria-label="Modifier la barre"
          title="Modifier la barre"
          onclick={() => (editing = true)}
        >
          <PencilSimpleIcon size={16} weight="bold" aria-hidden="true" />
        </button>
      {/if}
    </div>
  </div>
</div>
{#if adding}
  <div class="spot" data-edge={edge} style:--room="{BAR_ROOM}px">
    <BarAddMenu onpick={add} />
  </div>
{/if}

<style>
  /* Matière : .glass-surface (glass.css) : ni bordure, ni fond, ni ombre ici. */
  .strip {
    --cap-h: calc(var(--bar-h) - 2 * var(--bar-pad));
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: var(--bar-h);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 var(--bar-pad);
    color: var(--text);
    font-size: var(--text-13);
    pointer-events: auto;
  }

  .strip[data-edge='bottom'] {
    top: auto;
    bottom: 0;
  }

  /* Widgets et outils : à la suite dans la barre, groupés à droite de l'îlot dans le dock. */
  .right {
    display: contents;
  }

  /* --- dock --- Pilule flottante centrée, à la largeur de son contenu : apps, case de l'îlot,
     widgets et outils. */
  .dock {
    left: 0;
    right: 0;
    width: max-content;
    max-width: calc(100% - 32px);
    margin-inline: auto;
    display: grid;
    grid-auto-flow: column;
    gap: 10px;
    padding: 0 calc(var(--bar-pad) * 2);
    border-radius: var(--radius-pill);
  }

  .slot {
    width: var(--pill-w);
  }

  .dock .right {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    height: 100%;
  }

  .dock .widgets {
    max-width: none;
    justify-content: flex-start;
  }

  .start {
    flex: 1;
    min-width: 0;
    height: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  /* À droite de l'îlot, sans jamais passer dessous. */
  .widgets {
    position: relative;
    max-width: calc(50% - var(--pill-w) / 2 - 96px); /* 96 px : outils au bout, marges, écarts */
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    overflow: clip;
    overflow-clip-margin: 8px; /* bouton « retirer » qui dépasse du coin */
  }

  .hint {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 14px;
    height: var(--cap-h);
    box-sizing: border-box;
    border: 1px dashed var(--glass-edge);
    border-radius: var(--radius-pill);
    color: var(--text-muted);
    white-space: nowrap;
  }

  /* Image glissée au-dessus : la bande s'entoure d'accent (sans rien déplacer sous la souris). */
  .dropping {
    outline: 1px dashed var(--accent);
    outline-offset: -4px;
  }

  .tools {
    display: flex;
    gap: 4px;
  }

  .tool {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: none;
    color: var(--text-muted);
    cursor: pointer;
    opacity: 0.6;
    transition:
      opacity var(--dur-hover) var(--ease-out),
      transform var(--dur-press) var(--ease-out);
  }

  .strip:hover .tool,
  .editing .tool {
    opacity: 1;
  }

  .tool:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .tool:active {
    transform: scale(var(--press-scale));
  }

  .tool.on {
    background: var(--accent);
    color: var(--on-accent);
  }

  .tool:disabled {
    opacity: 0.4;
    cursor: default;
  }

  /* Menu « Ajouter » : sous la barre en haut, au-dessus en bas, aligné à droite. */
  .spot {
    position: absolute;
    right: var(--bar-pad);
    top: calc(var(--bar-h) + 8px);
    pointer-events: auto;
  }

  .dock ~ .spot {
    right: auto;
    left: 50%;
    translate: -50% 0;
  }

  .spot[data-edge='bottom'] {
    top: auto;
    bottom: calc(var(--bar-h) + 8px);
  }
</style>
