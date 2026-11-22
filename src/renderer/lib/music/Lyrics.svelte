<script lang="ts">
  // Paroles synchronisées d'un lecteur de musique (LRCLIB, src/main/lyrics.ts), communes à tous
  // les designs : ligne en cours au milieu, défilement doux (transform), fondu en haut et en bas.
  // Demandées quand le morceau change (jamais à l'ouverture de Photon). Rien n'est affiché si le
  // morceau n'a pas de paroles synchronisées ; lignes cachées si la place manque (moins de 3).
  import type { LyricLine, MusicTrack } from '../../../shared/api'
  import { app } from '../../state.svelte'

  let { track }: { track: MusicTrack } = $props()

  const LINE_H = 30 // px, hauteur d'une ligne
  const TICK_MS = 250 // avance de la position entre deux relectures du lecteur (1 s)

  // Une demande par morceau, la réponse d'un ancien est ignorée.
  let lyrics = $state.raw<LyricLine[] | null>(null)
  const key = $derived(`${track.artist}\n${track.title}\n${Math.round(track.duration)}`)
  $effect(() => {
    const [artist = '', title = '', duration = '0'] = key.split('\n')
    let alive = true
    lyrics = null
    void window.photon
      .musicLyrics(title, artist, Number(duration))
      .then((lines) => alive && (lyrics = lines))
    return () => {
      alive = false
    }
  })

  // Position estimée : celle lue (chaque seconde) + le temps écoulé depuis, pendant la lecture.
  let readAt = $state(performance.now())
  let now = $state(performance.now())
  $effect(() => {
    void track.time
    readAt = now = performance.now()
  })
  $effect(() => {
    if (!lyrics || !track.playing || !app.visible) return
    const timer = setInterval(() => (now = performance.now()), TICK_MS)
    return () => clearInterval(timer)
  })
  const position = $derived(
    track.time + (track.playing ? Math.min(1.5, Math.max(0, (now - readAt) / 1000)) : 0)
  )

  const line = $derived(lyrics ? lyrics.findLastIndex((l) => l.time <= position) : -1)
  let height = $state(0)
  const middle = $derived(Math.floor(height / LINE_H / 2))
</script>

{#if lyrics}
  <div
    class="lyrics"
    class:hidden={height < 3 * LINE_H}
    aria-label="Paroles"
    bind:clientHeight={height}
  >
    <div class="lines" style:transform="translateY({(middle - Math.max(line, 0)) * LINE_H}px)">
      {#each lyrics as l, i (i)}
        <p class:past={i < line} class:current={i === line}>{l.text}</p>
      {/each}
    </div>
  </div>
{/if}

<style>
  /* Prend la place libre du lecteur, 9 lignes au plus. */
  .lyrics {
    position: relative;
    flex: 1 1 0;
    min-height: 0;
    max-height: 270px;
    overflow: hidden;
    mask-image: linear-gradient(transparent, #000 24%, #000 68%, transparent);
  }

  .hidden {
    visibility: hidden;
  }

  .lines {
    transition: transform var(--dur-lyrics) var(--ease-spring);
  }

  .lines p {
    margin: 0;
    height: 30px;
    line-height: 30px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-16);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-title);
    color: var(--white);
    opacity: 0.36;
    transition: opacity var(--dur-fill) var(--ease-out);
  }

  .lines p.past {
    opacity: 0.18;
  }

  .lines p.current {
    opacity: 1;
    text-shadow: 0 0 18px var(--white-18);
  }
</style>
