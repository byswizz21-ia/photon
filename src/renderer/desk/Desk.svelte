<script lang="ts">
  // Widget épinglé sur le bureau : la carte du widget (WidgetFrame, comme dans Photon) et, au
  // survol, une poignée pour déplacer la fenêtre, un bouton pour désépingler et un coin pour la
  // redimensionner. Réglages changés ici : confiés à Photon, seul à écrire le profil.
  import DotsSixIcon from 'phosphor-svelte/lib/DotsSixIcon'
  import PushPinSlashIcon from 'phosphor-svelte/lib/PushPinSlashIcon'
  import type { DeskEvent } from '../../shared/api'
  import WidgetFrame from '../grid/WidgetFrame.svelte'
  import { syncShared } from '../lib/shared.svelte'
  import { app, receiveSettings, reducedMotion } from '../state.svelte'
  import { useTheme } from '../theme/apply.svelte'
  import { widgets } from '../widgets/registry'
  import type { WidgetSettings } from '../widgets/types'

  const SAVE_DELAY = 300 // ms : une écriture par rafale (frappe au clavier)

  let id = $state<string | null>(null)
  let pending: WidgetSettings | null = null // réglages changés ici, pas encore partis
  let timer: ReturnType<typeof setTimeout> | undefined

  useTheme()

  const widget = $derived(id ? app.profile.widgets.find((w) => w.id === id) : undefined)
  const manifest = $derived(
    widget && Object.hasOwn(widgets, widget.type) ? widgets[widget.type] : undefined
  )

  function flush(): void {
    clearTimeout(timer)
    timer = undefined
    if (pending) window.photon.deskSave(pending)
    pending = null
  }

  function save(settings: WidgetSettings): void {
    pending = $state.snapshot(settings) as WidgetSettings
    clearTimeout(timer)
    timer = setTimeout(flush, SAVE_DELAY)
  }

  // État envoyé par Windows après chaque enregistrement. Un changement d'ici pas encore parti
  // reste affiché (l'état reçu est plus ancien que lui).
  function receive({ id: next, state }: DeskEvent): void {
    if (next !== id) {
      // Autre widget confié à cette fenêtre : un reste de l'ancien ne doit pas partir sur lui.
      clearTimeout(timer)
      pending = null
    }
    const local = next === id ? pending : null
    Object.assign(app, state)
    const mine = local && app.profile.widgets.find((w) => w.id === next)
    if (mine) mine.settings = { ...mine.settings, ...local }
    id = next
  }

  // Les widgets ne lisent le système que fenêtre réellement à l'écran : Chromium passe la page
  // en « hidden » quand la fenêtre est cachée ou entièrement couverte.
  const seen = (): boolean => (app.visible = document.visibilityState === 'visible')

  $effect(() => {
    seen()
    let alive = true
    void window.photon.deskWidget().then((first) => alive && id === null && (id = first))
    const offDesk = window.photon.onDesk(receive)
    const offSettings = window.photon.onSettings(receiveSettings)
    const offShared = syncShared()
    document.addEventListener('visibilitychange', seen)
    return () => {
      alive = false
      flush()
      offDesk()
      offSettings()
      offShared()
      document.removeEventListener('visibilitychange', seen)
    }
  })

  $effect(() => {
    document.documentElement.toggleAttribute('data-reduce-motion', reducedMotion())
  })

  // Coin bas-droit : la fenêtre suit la souris, taille enregistrée au lâcher.
  let resizing: { x: number; y: number; width: number; height: number } | null = null
  let frame = 0

  function startResize(event: PointerEvent): void {
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    resizing = { x: event.screenX, y: event.screenY, width: innerWidth, height: innerHeight }
  }

  function resizeTo(event: PointerEvent, done: boolean): void {
    if (!resizing) return
    const width = resizing.width + event.screenX - resizing.x
    const height = resizing.height + event.screenY - resizing.y
    cancelAnimationFrame(frame)
    if (done) {
      resizing = null
      window.photon.deskResize(width, height, true)
    } else frame = requestAnimationFrame(() => window.photon.deskResize(width, height, false))
  }
</script>

<!-- Un fichier lâché hors d'un widget qui l'accepte ne fait rien (pas de navigation). -->
<svelte:window
  ondragover={(event) => event.preventDefault()}
  ondrop={(event) => event.preventDefault()}
/>

{#if widget && manifest}
  <div class="desk">
    <WidgetFrame {widget} {manifest} onsave={save} />
    <div class="tools">
      <span class="grip" title="Déplacer" aria-hidden="true">
        <DotsSixIcon size={16} weight="bold" />
      </span>
      <button
        type="button"
        class="tool"
        aria-label="Désépingler du bureau"
        title="Désépingler du bureau"
        onclick={() => window.photon.deskUnpin()}
      >
        <PushPinSlashIcon size={14} weight="bold" aria-hidden="true" />
      </button>
    </div>
    <span
      class="corner"
      role="separator"
      aria-label="Redimensionner"
      title="Redimensionner"
      onpointerdown={startResize}
      onpointermove={(event) => resizeTo(event, false)}
      onpointerup={(event) => resizeTo(event, true)}
      onpointercancel={(event) => resizeTo(event, true)}
    ></span>
  </div>
{/if}

<style>
  /* Fenêtre transparente : la carte flotte avec la place de son ombre autour. */
  .desk {
    position: relative;
    box-sizing: border-box;
    height: 100vh;
    padding: 6px;
  }

  /* Pas de flou acrylic derrière une fenêtre transparente : verre presque opaque, teinté du thème. */
  .desk :global(.card) {
    background: var(--glass-sheen), var(--menu-bg-solid);
  }

  .desk :global(.card:hover),
  .desk :global(.card:active) {
    transform: none; /* pas de soulèvement : il sortirait de la fenêtre */
  }

  /* Outils au survol : poignée de déplacement et bouton désépingler, en haut au centre. */
  .tools {
    position: absolute;
    top: 10px;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius-input);
    background: var(--surface-chip);
    opacity: 0;
    transform: translateX(-50%);
    transition: opacity var(--dur-hover) var(--ease-out);
    z-index: 2;
  }

  .desk:hover .tools,
  .tools:focus-within {
    opacity: 1;
  }

  .grip {
    display: grid;
    place-items: center;
    width: 32px;
    height: 24px;
    color: var(--text-muted);
    cursor: move;
    -webkit-app-region: drag; /* Windows déplace la fenêtre ; la position part au lâcher */
  }

  .tool {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-input);
    background: none;
    color: var(--text-muted);
    cursor: pointer;
  }

  .tool:hover {
    color: var(--accent);
  }

  .corner {
    position: absolute;
    right: 6px;
    bottom: 6px;
    width: 18px;
    height: 18px;
    border-right: 2px solid var(--accent);
    border-bottom: 2px solid var(--accent);
    border-bottom-right-radius: var(--radius);
    opacity: 0;
    cursor: nwse-resize;
    transition: opacity var(--dur-hover) var(--ease-out);
    z-index: 2;
  }

  .desk:hover .corner {
    opacity: 0.8;
  }
</style>
