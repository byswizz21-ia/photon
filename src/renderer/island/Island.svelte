<script lang="ts">
  // Îlot : pilule en haut de l'écran (heure, musique, minuteur, ou activité du moment). Au
  // survol, elle s'ouvre en carte (contrôles musique, minuteur, prochain événement) puis se
  // referme quand la souris part. Clic : ouvre Photon. Animations sur transform et opacity.
  import ArrowFatLinesUpIcon from 'phosphor-svelte/lib/ArrowFatLinesUpIcon'
  import BatteryMediumIcon from 'phosphor-svelte/lib/BatteryMediumIcon'
  import BatteryWarningIcon from 'phosphor-svelte/lib/BatteryWarningIcon'
  import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon'
  import HeadphonesIcon from 'phosphor-svelte/lib/HeadphonesIcon'
  import NumpadIcon from 'phosphor-svelte/lib/NumpadIcon'
  import PlugChargingIcon from 'phosphor-svelte/lib/PlugChargingIcon'
  import SpeakerHighIcon from 'phosphor-svelte/lib/SpeakerHighIcon'
  import SpeakerSlashIcon from 'phosphor-svelte/lib/SpeakerSlashIcon'
  import SunIcon from 'phosphor-svelte/lib/SunIcon'
  import HourglassIcon from 'phosphor-svelte/lib/HourglassIcon'
  import MonitorArrowUpIcon from 'phosphor-svelte/lib/MonitorArrowUpIcon'
  import MusicNotesIcon from 'phosphor-svelte/lib/MusicNotesIcon'
  import PauseIcon from 'phosphor-svelte/lib/PauseIcon'
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon'
  import SkipBackIcon from 'phosphor-svelte/lib/SkipBackIcon'
  import SkipForwardIcon from 'phosphor-svelte/lib/SkipForwardIcon'
  import TimerIcon from 'phosphor-svelte/lib/TimerIcon'
  import TrayArrowDownIcon from 'phosphor-svelte/lib/TrayArrowDownIcon'
  import type { IslandMusicCommand, IslandView } from '../../shared/island'
  import { fontStack } from '../theme/apply.svelte'
  import { glass } from './glass' // --- glass ---
  import IslandWave from './IslandWave.svelte' // --- wave ---
  // --- actions ---
  import CardActivity from './CardActivity.svelte'
  import DetachPlayer from './DetachPlayer.svelte'
  import DropZone from './DropZone.svelte'
  import IslandImage from './IslandImage.svelte'
  import WheelVolume from './WheelVolume.svelte'
  // --- music ---
  import IslandLyric from './IslandLyric.svelte'
  import { islandMusic } from './music.svelte'
  import Bar from './Bar.svelte' // --- bar ---
  import { barWidgets } from '../../shared/bar' // --- dock ---
  import { app } from '../state.svelte' // --- dock ---
  import IslandAurora from './IslandAurora.svelte' // --- aurora ---
  import DockDecor from './DockDecor.svelte' // --- dock ---
  import DockViz from './DockViz.svelte' // --- dock ---

  const MUSIC_TYPES = ['spotify', 'deezer', 'ytmusic', 'soundcloud'] // --- dock --- lecteurs
  const CLOSE_DELAY = 250 // ms : la carte ne se referme pas sur un bref écart de la souris
  const TUCK_DELAY = 1200 // ms : barre auto-masquée, elle rentre après ce délai hors d'elle
  const EDGE_PX = 3 // souris à moins de ça du bord de l'écran : la barre sort

  // Activités sans icône à elles : icône selon leur origine (pop-ups système, src/shared/hud.ts).
  const KIND_ICONS: Record<string, typeof SunIcon> = {
    volume: SpeakerHighIcon,
    mute: SpeakerSlashIcon,
    brightness: SunIcon,
    device: HeadphonesIcon,
    charging: PlugChargingIcon,
    battery: BatteryMediumIcon,
    'battery-low': BatteryWarningIcon,
    caps: ArrowFatLinesUpIcon,
    num: NumpadIcon,
    shelf: TrayArrowDownIcon, // fichiers déposés sur l'îlot
    desk: MonitorArrowUpIcon // lecteur posé sur le bureau
  }

  let view = $state.raw<IslandView | null>(null) // remplacé en entier à chaque envoi
  let now = $state(Date.now())
  let open = $state(false)
  let inside = false // souris sur la pilule ou la carte : la fenêtre capte les clics
  let closeTimer: ReturnType<typeof setTimeout> | undefined
  let dragging = $state(false) // fichiers glissés au-dessus : zone de dépôt à la place de la carte
  let revealed = $state(false) // --- bar --- barre auto-masquée sortie
  let tuckTimer: ReturnType<typeof setTimeout> | undefined

  window.island.onView((next) => (view = next))
  const live = islandMusic(() => view) // --- music --- teinte de la pochette, paroles
  window.island.onLook((look) => {
    const style = document.documentElement.style
    style.setProperty('--accent', look.accent)
    style.setProperty('--on-accent', look.onAccent)
    style.setProperty('--font-sans', fontStack(look.font))
    style.setProperty('--weight-shift', String(look.weight))
    style.setProperty('--font-scale', String(look.scale))
  })

  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

  const pomodoro = $derived(view && view.pomodoro.phase !== 'idle' ? view.pomodoro : null)
  const left = $derived(
    pomodoro ? (pomodoro.running ? Math.max(0, pomodoro.endsAt - now) : pomodoro.left) : 0
  )
  // Minuteur affiché : la seconde compte, sinon la minute suffit.
  const ticking = $derived(pomodoro?.running === true && (open || view?.show.timer === true))
  $effect(() => {
    const step = ticking ? 1000 : 60_000
    let timer: ReturnType<typeof setTimeout>
    const tick = (): void => {
      now = Date.now()
      timer = setTimeout(tick, step - (now % step) + 5)
    }
    tick()
    return () => clearTimeout(timer)
  })

  const clock = (ms: number): string => {
    const s = Math.ceil(ms / 1000)
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }
  const inDays = (days: number): string =>
    days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : `dans ${days} jours`

  const music = $derived(view?.music ?? null)
  // --- dock --- Barre ou dock : ce qu'un widget de la barre montre déjà, l'îlot ne le répète pas.
  // Musique : seules les paroles restent dans l'îlot ; rien à montrer : l'îlot s'efface.
  const inBar = $derived(
    view && view.layout !== 'island' ? barWidgets(app.profile.widgets).map((w) => w.type) : []
  )
  const covered = $derived({
    clock: inBar.includes('clock'),
    music: inBar.some((type) => MUSIC_TYPES.includes(type)),
    timer: inBar.includes('pomodoro')
  })
  const showMusic = $derived(
    view?.show.music === true && music?.playing === true && (!covered.music || live.line !== '')
  )
  const showTimer = $derived(
    view?.show.timer === true &&
      ((!covered.timer && pomodoro !== null) || (pomodoro === null && view.countdown !== null))
  )
  // Rien de coché (ou rien en cours) : l'heure, pour ne pas laisser une pilule vide.
  const showClock = $derived(
    !covered.clock && (view?.show.clock === true || (!showMusic && !showTimer))
  )
  // --- dock --- Musique dans l'îlot du dock (widget musique dans la barre, ou « Musique » cochée) :
  // Obsidienne : visualiseur, clic pour les paroles. Goutte et Horizon : l'îlot et le lecteur ne
  // font qu'une capsule (paroles, titre, pochette), le widget de la barre s'efface (dock.css).
  const look = $derived(view?.layout === 'dock' ? view.dockLook : null)
  const docked = $derived(
    look !== null && music?.playing === true && (view?.show.music === true || covered.music)
  )
  const vizOn = $derived(docked && look === 'obsidian')
  const merged = $derived(docked && look !== 'obsidian')
  let words = $state(false) // Obsidienne : paroles à la place du visualiseur
  const blank = $derived(
    view !== null &&
      !view.activity &&
      !view.image &&
      !showClock &&
      !showMusic &&
      !showTimer &&
      !docked
  )

  function nextLabel(start: number, allDay: boolean): string {
    const today = new Date(now).toDateString() === new Date(start).toDateString()
    if (allDay) return today ? "Aujourd'hui" : 'Demain'
    return `${today ? '' : 'Demain '}${time.format(start)}`
  }

  // --- bar --- barre ou dock : toute la bande capte la souris, seuls l'îlot et sa carte l'ouvrent.
  const bar = $derived(view !== null && view.layout !== 'island')

  // Zones vides de la fenêtre : la souris passe au travers (mouvements transmis par Electron).
  // --- taskbar --- : bande des apps (.tb) : la fenêtre capte les clics sans ouvrir la carte.
  function track(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null
    const strip = target?.closest('.tb') != null // bande des apps : capte sans ouvrir la carte
    const over = strip || target?.closest('.hit') != null
    setInside(over, !strip && (bar ? target?.closest('.pill, .card.hit') != null : over))
    autoHide(event.clientY, over)
  }

  // --- bar --- Auto-masquage : la souris qui touche le bord sort la barre ; loin d'elle (ni carte,
  // ni menu, ni rangement en cours), elle rentre après TUCK_DELAY.
  function autoHide(y: number | null, over = false): void {
    if (!bar || !view?.autoHide) return
    const bottom = view.edge === 'bottom'
    const atEdge = y !== null && (bottom ? y >= window.innerHeight - EDGE_PX : y <= EDGE_PX)
    if (atEdge) revealed = true
    if (!revealed) return
    const strip = document.querySelector('.strip')?.getBoundingClientRect()
    const near =
      y !== null && strip !== undefined && (bottom ? y >= strip.top - 16 : y <= strip.bottom + 16)
    const busy = open || dragging || document.querySelector('.strip.editing') !== null
    if (atEdge || near || over || busy) {
      clearTimeout(tuckTimer)
      tuckTimer = undefined
    } else if (tuckTimer === undefined) {
      tuckTimer = setTimeout(() => {
        tuckTimer = undefined
        if (!open && !inside) revealed = false
      }, TUCK_DELAY)
    }
  }

  function setInside(over: boolean, opens = over): void {
    if (opens) {
      clearTimeout(closeTimer)
      closeTimer = undefined
      open = true
    } else if (open && closeTimer === undefined) {
      closeTimer = setTimeout(() => {
        open = false
        closeTimer = undefined
      }, CLOSE_DELAY)
    }
    if (over === inside) return
    inside = over
    window.island.hover(over)
  }

  // Fenêtre cachée (plein écran, Photon ouvert) : tout repart fermé.
  function reset(): void {
    if (document.visibilityState !== 'hidden') return
    clearTimeout(closeTimer)
    closeTimer = undefined
    open = false
    inside = false
    revealed = false
  }

  function control(event: MouseEvent, command: IslandMusicCommand): void {
    event.stopPropagation()
    window.island.music(command)
  }
</script>

<svelte:document
  onmousemove={track}
  onmouseleave={() => {
    setInside(false)
    autoHide(null)
  }}
  onvisibilitychange={reset}
/>
<WheelVolume />

{#if view}
  <div
    class="stage"
    class:notch={view.shape === 'notch'}
    class:open={open && !dragging}
    class:still={view.still}
    class:tinted={live.tinted}
    class:docked={bar}
    class:tucked={bar && view.autoHide && !revealed && !view.activity && !dragging}
    class:dock={view.layout === 'dock'}
    class:playing={music?.playing === true}
    class:viz={vizOn}
    class:words
    class:merged
    class:blank
    data-look={view.layout === 'dock' ? view.dockLook : undefined}
    style:--dock-tint-user={view.dockGlass ? `linear-gradient(${view.dockGlass} 0 0)` : undefined}
    data-mode={view.mode}
    data-edge={view.edge}
    style:--bar-h="{view.height}px"
  >
    {#if bar && view.mode !== 'dot'}<Bar edge={view.edge} dock={view.layout === 'dock'} />{/if}
    {#if view.mode === 'dot'}
      <button type="button" class="dot hit" aria-label="Ouvrir Photon" onclick={window.island.open}
      ></button>
    {:else}
      <!-- Dock : pas d'onde qui bombe hors du verre, le décor est dans l'îlot (DockDecor). -->
      {#if view.layout !== 'dock'}
        <IslandWave notch={view.shape === 'notch'} edge={bar ? view.edge : 'top'} />
      {/if}
      <button
        type="button"
        class="pill hit glass-surface"
        use:glass
        aria-label={vizOn && !view.activity
          ? 'Visualiseur : afficher ou masquer les paroles'
          : undefined}
        onclick={vizOn && !view.activity ? () => (words = !words) : window.island.open}
      >
        <IslandAurora colors={live.palette} still={view.still} />
        {#if look === 'horizon' && music?.playing}<DockDecor still={view.still} />{/if}
        {#if vizOn && !view.activity}<DockViz
            still={view.still}
            playing={music?.playing === true}
            {words}
          />{/if}
        {#if view.activity}
          {@const a = view.activity}
          <span class="activity" data-kind={a.kind}>
            {#if a.icon.startsWith('data:image/')}
              <img src={a.icon} alt="" />
            {:else if a.icon}
              <span class="glyph" aria-hidden="true">{a.icon}</span>
            {:else if KIND_ICONS[a.kind]}
              {@const KindIcon = KIND_ICONS[a.kind]}
              <span class="kind" data-kind={a.kind}
                ><KindIcon size={16} weight="fill" aria-hidden="true" /></span
              >
            {/if}
            <span class="title">{a.title}</span>
            {#if a.body}<span class="muted">{a.body}</span>{/if}
          </span>
          {#if a.progress !== null}
            <span class="bar" style:transform="scaleX({a.progress})" aria-hidden="true"></span>
          {/if}
        {:else}
          {#if view.image}<IslandImage src={view.image} still={view.still} />{/if}
          {#if showClock && !docked}<span class="time">{time.format(now)}</span>{/if}
          {#if merged && music}
            {#if live.line}<span class="seg sung"
                ><IslandLyric text={live.line} still={view.still} /></span
              >{/if}
            <span class="now">
              <span class="meta">
                <span class="title">{music.title}</span>
                {#if music.artist}<span class="muted">{music.artist}</span>{/if}
              </span>
              <span class="cover">
                {#if view.cover}<img src={view.cover} alt="" />{:else}<MusicNotesIcon
                    size={16}
                    weight="fill"
                    aria-hidden="true"
                  />{/if}
              </span>
            </span>
          {:else if vizOn && music}
            <span class="seg sung lyr">
              {#if live.line}<IslandLyric text={live.line} still={view.still || !words} />{:else}
                <span class="title">{music.title}</span>
                {#if music.artist}<span class="muted">{music.artist}</span>{/if}
              {/if}
            </span>
          {:else if showMusic && music}
            <span class="seg" class:sung={live.line !== ''}>
              <MusicNotesIcon size={14} weight="fill" aria-hidden="true" />
              {#if live.line}<IslandLyric text={live.line} still={view.still} />{:else}
                <span class="title">{music.title}</span>
                {#if music.artist}<span class="muted">{music.artist}</span>{/if}
              {/if}
            </span>
          {/if}
          {#if showTimer}
            <span class="seg accent">
              {#if pomodoro}
                <TimerIcon size={14} weight="bold" aria-hidden="true" />
                <span class="num" class:paused={!pomodoro.running}>{clock(left)}</span>
              {:else if view.countdown}
                <HourglassIcon size={14} weight="bold" aria-hidden="true" />
                <span class="num">J-{view.countdown.days}</span>
              {/if}
            </span>
          {/if}
        {/if}
      </button>
    {/if}
    <DropZone
      bind:dragging
      onhover={(over) => setInside(over, !bar && over)}
      zone={bar ? '.pill, .drop' : '.hit'}
    />

    <!-- Carte du survol : toujours dans la page (pas de chargement), invisible fermée. -->
    <div
      class="card glass-surface"
      use:glass
      class:hit={open}
      aria-hidden={!open}
      onclick={window.island.open}
    >
      <div class="head">
        <span class="big">{time.format(now)}</span>
        <span class="muted">{day.format(now)}</span>
      </div>
      {#if view.activity}<CardActivity activity={view.activity} />{/if}
      {#if music}
        <div class="row music">
          <span class="text">
            <span class="title">{music.title}</span>
            <span class="muted">{music.artist}</span>
          </span>
          <span class="controls">
            <button
              type="button"
              aria-label="Précédent"
              onclick={(e) => control(e, 'previous')}
              tabindex="-1"
            >
              <SkipBackIcon size={16} weight="fill" />
            </button>
            <button
              type="button"
              class="main"
              aria-label={music.playing ? 'Pause' : 'Lecture'}
              onclick={(e) => control(e, 'toggle')}
              tabindex="-1"
            >
              {#if music.playing}<PauseIcon size={16} weight="fill" />{:else}<PlayIcon
                  size={16}
                  weight="fill"
                />{/if}
            </button>
            <button
              type="button"
              aria-label="Suivant"
              onclick={(e) => control(e, 'next')}
              tabindex="-1"
            >
              <SkipForwardIcon size={16} weight="fill" />
            </button>
          </span>
          <DetachPlayer />
        </div>
        {#if live.line}<IslandLyric text={live.line} still={view.still || !open} tint />{/if}
      {/if}
      {#if pomodoro}
        <div class="row">
          <TimerIcon size={16} weight="bold" aria-hidden="true" />
          <span class="text">
            {pomodoro.phase === 'focus' ? 'Concentration' : 'Pause'}{pomodoro.running
              ? ''
              : ' (en pause)'}
          </span>
          <span class="num accent">{clock(left)}</span>
        </div>
      {:else if view.countdown}
        <div class="row">
          <HourglassIcon size={16} weight="bold" aria-hidden="true" />
          <span class="text title">{view.countdown.title || 'Compte à rebours'}</span>
          <span class="accent">{inDays(view.countdown.days)}</span>
        </div>
      {/if}
      {#if view.next}
        <div class="row">
          <CalendarDotsIcon size={16} weight="bold" aria-hidden="true" />
          <span class="text title">{view.next.title}</span>
          <span class="muted">{nextLabel(view.next.start, view.next.allDay)}</span>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* Pilule et carte posées en haut au centre ; le reste de la fenêtre est vide et traversable. */
  .stage {
    position: fixed;
    inset: 0;
    display: flex;
    justify-content: center;
    pointer-events: none;
    transition: transform var(--dur-bar-reveal) var(--ease-out); /* sortie */
  }

  /* --- bar --- Barre auto-masquée : tout sort de la fenêtre, côté bord ; la souris traverse. */
  /* Rentrée plus lente que la sortie, départ et arrivée doux. */
  .stage.tucked {
    transition: transform var(--dur-bar-tuck) var(--ease-glide);
  }

  .stage.tucked[data-edge='bottom'] {
    transform: translateY(100%);
  }

  .stage.tucked[data-edge='top'] {
    transform: translateY(-100%);
  }

  .stage.still {
    transition: none;
  }

  /* Matière : .glass-surface (glass.css), posée sur la pilule et la carte. */
  .pill,
  .dot,
  .card {
    position: absolute;
    top: 0;
    pointer-events: auto;
    color: var(--text);
    cursor: pointer;
    transform-origin: top center;
    transition:
      transform var(--dur-spring) var(--ease-spring),
      opacity var(--dur-fade) var(--ease-out),
      border-color var(--dur-tint) var(--ease-out),
      box-shadow var(--dur-tint) var(--ease-out),
      background-color var(--dur-tint) var(--ease-out);
  }

  /* --- bar --- Îlot posé au centre de la barre ; carte et zone de dépôt du côté de l'écran. */
  .docked {
    --bar-pad: 6px;
  }

  .docked .pill,
  .docked > :global(.drop) {
    height: calc(var(--bar-h) - 2 * var(--bar-pad));
  }

  .docked .pill,
  .docked > :global(.wave),
  .docked > :global(.drop) {
    top: var(--bar-pad);
  }

  .docked .pill {
    z-index: 1;
  }

  .docked .card {
    top: calc(var(--bar-h) + 8px);
    z-index: 2;
  }

  .docked .dot {
    top: calc(var(--bar-h) / 2 - 6px);
  }

  .docked[data-edge='bottom'] .pill,
  .docked[data-edge='bottom'] > :global(.wave),
  .docked[data-edge='bottom'] > :global(.drop) {
    top: auto;
    bottom: var(--bar-pad);
    transform-origin: bottom center;
  }

  .docked[data-edge='bottom'] .card {
    top: auto;
    bottom: calc(var(--bar-h) + 8px);
    transform-origin: bottom center;
  }

  .docked[data-edge='bottom'] .dot {
    top: auto;
    bottom: calc(var(--bar-h) / 2 - 6px);
  }

  /* --- dock --- Rien que les widgets ne montrent déjà : pas d'îlot (sa case se referme). */
  .blank > .pill,
  .blank > :global(.wave) {
    display: none;
  }

  /* --- dock --- Îlot et carte glissés jusqu'à la case de l'îlot dans le dock (Bar.svelte). */
  .dock > .pill,
  .dock > .card,
  .dock > .dot,
  .dock > :global(.wave),
  .dock > :global(.drop) {
    translate: var(--dock-shift, 0) 0;
  }

  /* La carte s'ouvre à côté de l'îlot : il reste en place dans la barre. */
  .docked.open .pill,
  .docked.open > :global(.wave.on) {
    opacity: 1;
    transform: none;
  }

  /* --- music --- Lecture : verre, liseré et lueur aux couleurs de la pochette
     (variables posées par music.svelte.ts ; sans musique, l'accent du thème). */
  .tinted {
    --island-glass-fill: var(--island-glass-fill-tinted);
    --island-glass-edge: var(--island-glass-edge-tinted);
  }

  .tinted .pill,
  .tinted .card {
    box-shadow: var(--island-glass-rim), var(--island-glass-shadow), var(--glow-island);
  }

  /* Paroles au repos : plus de place que le titre, la pilule ne bouge pas d'une ligne à l'autre. */
  .seg.sung {
    max-width: 320px;
  }

  .tinted .seg :global(svg) {
    color: var(--island-tint);
  }

  .pill {
    max-width: 420px;
    height: var(--control-h-pill);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    font-size: var(--text-13);
    white-space: nowrap;
  }

  .dot {
    top: 4px;
    width: 12px;
    height: 12px;
    padding: 0;
    border: none;
    border-radius: var(--radius-pill);
    background: var(--island-glass-sheen), var(--island-tint, var(--accent));
    box-shadow: var(--island-glass-rim), var(--glow-dot); /* perle de verre */
  }

  /* Encoche : collée au bord haut, coins du haut droits. */
  .notch .pill {
    border-top: none;
    border-radius: 0 0 var(--radius-popover) var(--radius-popover);
  }

  .notch .card {
    border-top: none;
    border-radius: 0 0 var(--radius-popover) var(--radius-popover);
  }

  .notch .dot {
    top: 0;
    border-radius: 0 0 var(--radius-pill) var(--radius-pill);
  }

  .open .pill,
  .open .dot {
    opacity: 0;
    transform: scale(1.12, 1.4);
  }

  .card {
    width: 360px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 16px;
    border-radius: var(--radius-popover);
    opacity: 0;
    transform: scale(0.5, 0.18);
    pointer-events: none;
  }

  .open .card {
    opacity: 1;
    transform: none;
    pointer-events: auto;
  }

  .still .pill,
  .still .dot,
  .still .card {
    transition: none;
  }

  .head {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .big {
    font-size: var(--text-display-s);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-display);
    font-variant-numeric: tabular-nums;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    font-size: var(--text-13);
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .row > .text.title {
    display: block;
  }

  .title,
  .muted {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-weight: var(--weight-medium);
  }

  .muted {
    color: var(--text-muted);
  }

  .time,
  .num {
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }

  /* --- dock --- Capsule fusionnée de Goutte et Horizon : titre et pochette (looks : dock.css). */
  .now {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .now .meta {
    display: flex;
    flex-direction: column;
    max-width: 132px;
    line-height: 1.25;
  }

  .now .meta > * {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .now .muted {
    font-size: var(--text-12);
  }

  .now .cover {
    --size: 30px;
    flex: none;
    width: var(--size);
    height: var(--size);
    display: grid;
    place-items: center;
    overflow: hidden;
    background: var(--surface-control);
    box-shadow: var(--shadow-thumb);
  }

  .now .cover img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .seg {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 220px;
  }

  .accent {
    color: var(--island-tint, var(--accent));
  }

  .paused {
    opacity: 0.6;
  }

  .activity {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .activity img {
    width: 18px;
    height: 18px;
    border-radius: var(--radius-icon);
    object-fit: cover;
  }

  .glyph {
    font-size: var(--text-15);
  }

  .kind {
    display: flex;
    color: var(--island-tint, var(--accent));
  }

  .kind[data-kind='battery-low'] {
    color: var(--danger);
  }

  /* Progression : barre fine en bas de la pilule (transform seulement). */
  .bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: var(--island-tint, var(--accent));
    transform-origin: left center;
    transition: transform var(--dur-fast) var(--ease-out);
  }

  .controls {
    display: flex;
    gap: 4px;
  }

  .controls button {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    padding: 0;
    border: none;
    border-radius: var(--radius-pill);
    background: var(--island-glass-sheen), var(--surface-control);
    box-shadow: var(--island-glass-bead); /* perle de verre */
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  .controls button:hover {
    background: var(--island-glass-sheen), var(--surface-hover);
  }

  .controls button:active {
    transform: scale(var(--press-scale));
  }

  .controls .main {
    background: var(--island-glass-sheen), var(--island-tint, var(--accent));
    color: var(--island-ink, var(--on-accent));
  }
</style>
