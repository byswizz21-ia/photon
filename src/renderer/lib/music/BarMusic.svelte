<script lang="ts">
  // Lecteur dans la barre et le dock (Spotify, Deezer, YT Music, SoundCloud), d'après le design
  // « Dock Photon » : pochette, titre qui défile s'il est long, artiste et progression fine ; au
  // survol, précédent / lecture / suivant prennent leur place. Clic sur la pochette : ouvre le
  // service. Anneau de progression autour de la pochette : look Goutte du dock ; halo qui bat avec
  // la musique (posé par island/DockViz.svelte), temps écoulé et tête de progression : look
  // Obsidienne (dock.css). Cachés ailleurs.
  import MusicNotesIcon from 'phosphor-svelte/lib/MusicNotesIcon'
  import PauseIcon from 'phosphor-svelte/lib/PauseIcon'
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon'
  import SkipBackIcon from 'phosphor-svelte/lib/SkipBackIcon'
  import SkipForwardIcon from 'phosphor-svelte/lib/SkipForwardIcon'
  import { untrack } from 'svelte'
  import { MUSIC_SERVICES, type MusicService } from '../../../shared/api'
  import BarLine from '../BarLine.svelte'
  import { MusicSource } from './source.svelte'

  let { service }: { service: MusicService } = $props()

  // ponytail: « long » au nombre de caractères, pas mesuré ; mesurer si des titres larges débordent.
  const LONG_TITLE = 22 // caractères : au-delà, le titre défile
  const RING = 2 * Math.PI * 17.75 // circonférence de l'anneau (rayon du SVG)

  const source = new MusicSource(
    untrack(() => service),
    () => false // la barre ne prête pas son accent à Photon
  )
  const track = $derived(source.track)
  const long = $derived((track?.title.length ?? 0) > LONG_TITLE)
  const progress = $derived(
    track && track.duration > 0 ? Math.min(1, Math.max(0, track.time / track.duration)) : 0
  )
  // La jauge glisse pour un saut (clic, autre morceau) ; une seconde de lecture (~1 px) se pose
  // d'un coup : un glissement permanent redessine la fenêtre à la fréquence de l'écran.
  const JUMP = 0.02
  let shown = 0
  const slide = $derived.by(() => {
    const far = Math.abs(progress - shown) > JUMP
    shown = progress
    return far ? undefined : 'none'
  })
  const clock = (seconds: number): string => {
    const s = Math.max(0, Math.floor(seconds))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }
</script>

<BarLine title={track ? `${track.title} · ${track.artist}` : MUSIC_SERVICES[service]}>
  <span class="halo-clip" aria-hidden="true"><span class="halo"></span></span>
  <button
    type="button"
    class="art"
    class:paused={track !== null && !track.playing}
    aria-label="Ouvrir {MUSIC_SERVICES[service]}"
    onclick={() => source.open()}
  >
    <svg class="ring" viewBox="0 0 38 38" aria-hidden="true">
      <circle class="ring-track" cx="19" cy="19" r="17.75" />
      <circle
        class="ring-fill"
        cx="19"
        cy="19"
        r="17.75"
        stroke-dasharray="{progress * RING} {RING}"
        transform="rotate(-90 19 19)"
      />
    </svg>
    <span class="cover">
      {#if track?.artwork}<img src={track.artwork} alt="" />{:else}<MusicNotesIcon
          size={16}
          weight="fill"
          aria-hidden="true"
        />{/if}
    </span>
  </button>
  {#if track}
    <span class="box">
      <span class="meta">
        <span class="mq" class:run={long}>
          <span
            ><b>{track.title}</b>{#if long}<b aria-hidden="true">{track.title}</b>{/if}</span
          >
        </span>
        <span class="artist">{track.artist}</span>
        <span class="prog" aria-hidden="true"
          ><span style:transition={slide} style:transform="scaleX({progress})"></span><i
            class="hd"
            style:transition={slide}
            style:transform="translateX({progress * 100}%)"><i></i></i
          ></span
        >
      </span>
      <span class="tm">{clock(track.time)}</span>
      <span class="ctl">
        <button
          type="button"
          aria-label="Morceau précédent"
          onclick={() => source.control('previous')}
        >
          <SkipBackIcon size={16} weight="fill" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="pp"
          aria-label={track.playing ? 'Pause' : 'Lecture'}
          onclick={() => source.control('toggle')}
        >
          {#if track.playing}<PauseIcon
              size={19}
              weight="fill"
              aria-hidden="true"
            />{:else}<PlayIcon size={19} weight="fill" aria-hidden="true" />{/if}
        </button>
        <button type="button" aria-label="Morceau suivant" onclick={() => source.control('next')}>
          <SkipForwardIcon size={16} weight="fill" aria-hidden="true" />
        </button>
      </span>
    </span>
  {:else}
    <span class="muted">{MUSIC_SERVICES[service]} · rien en cours</span>
  {/if}
</BarLine>

<style>
  /* Pochette : carré arrondi, à la hauteur de la capsule (--cap-h : Bar.svelte). */
  .art {
    --size: var(--music-cover, calc(var(--cap-h, 100cqh) - 10px));
    position: relative;
    flex: none;
    width: var(--size);
    height: var(--size);
    display: grid;
    place-items: center;
    margin-left: -6px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }

  .cover {
    width: var(--music-cover-inner, 100%);
    height: var(--music-cover-inner, 100%);
    display: grid;
    place-items: center;
    overflow: hidden;
    border-radius: var(--music-cover-radius, var(--radius-menu-item));
    background: var(--surface-control);
    box-shadow: var(--shadow-thumb);
  }

  .cover img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* Anneau de progression : caché, sauf look Goutte du dock (dock.css). */
  .ring {
    position: absolute;
    inset: 0;
    display: var(--music-ring, none);
    width: 100%;
    height: 100%;
  }

  .ring circle {
    fill: none;
    stroke: var(--text);
    stroke-width: 2;
  }

  .ring-track {
    opacity: 0.28;
  }

  .ring-fill {
    stroke-linecap: round;
  }

  /* Texte et contrôles se partagent la même place : l'un s'efface quand l'autre arrive. */
  .box {
    position: relative;
    flex: 0 1 auto;
    width: 148px; /* largeur fixe : texte et contrôles sont posés par-dessus (absolus) */
    min-width: 0;
    height: var(--cap-h, 100cqh);
  }

  .meta,
  .ctl {
    position: absolute;
    inset: 0;
    transition:
      opacity var(--dur-hover) var(--ease-out),
      transform var(--dur-hover) var(--ease-out);
  }

  .meta {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    line-height: 1.2;
  }

  .ctl {
    display: flex;
    align-items: center;
    gap: 2px;
    opacity: 0;
    transform: translateY(5px);
  }

  .ctl button {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: none;
    cursor: pointer;
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  .ctl button:hover {
    background: var(--surface-hover);
  }

  .ctl button:active {
    transform: scale(var(--press-scale));
  }

  :global(.line):hover .meta,
  :global(.line):focus-within .meta {
    opacity: 0;
    transform: translateY(-5px);
  }

  :global(.line):hover .ctl,
  :global(.line):focus-within .ctl {
    opacity: 1;
    transform: none;
  }

  /* Titre : défile en boucle s'il est long (deux copies), fondu sur les bords. */
  .mq {
    display: block;
    overflow: hidden;
    mask: linear-gradient(90deg, #000 86%, transparent);
  }

  .mq > span {
    display: inline-flex;
  }

  .mq.run > span {
    animation: marquee var(--dur-marquee) linear infinite;
  }

  .mq b {
    font-weight: var(--weight-semibold);
    padding-right: 28px;
  }

  .artist {
    overflow: hidden;
    color: var(--text-muted);
    font-size: var(--text-12);
    font-weight: var(--weight-regular);
    text-overflow: ellipsis;
  }

  .prog {
    height: 2px;
    overflow: hidden;
    border-radius: 2px;
    background: color-mix(in srgb, var(--text) 20%, transparent);
  }

  /* Halo, temps et tête de progression : look Obsidienne du dock seulement (dock.css). */
  .halo-clip,
  .tm,
  .hd {
    display: none;
  }

  .prog span {
    display: block;
    height: 100%;
    background: var(--text);
    transform-origin: 0 50%;
    transition: transform var(--dur-fill) linear;
  }

  @keyframes marquee {
    0%,
    18% {
      transform: none;
    }
    82%,
    100% {
      transform: translateX(-50%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mq.run > span {
      animation: none;
    }
  }
</style>
