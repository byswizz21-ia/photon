<script lang="ts">
  // Lecteur dans la barre (Spotify, Deezer, YT Music, SoundCloud) : pochette ronde, morceau, lecture
  // et pause. Clic sur la pochette : ouvre le service.
  import PauseIcon from 'phosphor-svelte/lib/PauseIcon'
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon'
  import MusicNotesIcon from 'phosphor-svelte/lib/MusicNotesIcon'
  import { untrack } from 'svelte'
  import { MUSIC_SERVICES, type MusicService } from '../../../shared/api'
  import BarLine from '../BarLine.svelte'
  import { MusicSource } from './source.svelte'

  let { service }: { service: MusicService } = $props()

  const source = new MusicSource(
    untrack(() => service),
    () => false // la barre ne prête pas son accent à Photon
  )
  const track = $derived(source.track)
</script>

<BarLine title={track ? `${track.title} · ${track.artist}` : MUSIC_SERVICES[service]}>
  <button
    type="button"
    class="art"
    aria-label="Ouvrir {MUSIC_SERVICES[service]}"
    onclick={() => source.open()}
  >
    {#if track?.artwork}<img src={track.artwork} alt="" />{:else}<MusicNotesIcon
        size={16}
        weight="fill"
        aria-hidden="true"
      />{/if}
  </button>
  <span class="names">
    {#if track}
      <span class="title">{track.title}</span>
      <span class="muted">{track.artist}</span>
    {:else}
      <span class="muted">{MUSIC_SERVICES[service]} · rien en cours</span>
    {/if}
  </span>
  {#if track}
    <button
      type="button"
      class="btn"
      aria-label={track.playing ? 'Pause' : 'Lecture'}
      onclick={() => void source.control('toggle')}
    >
      {#if track.playing}<PauseIcon size={14} weight="fill" />{:else}<PlayIcon
          size={14}
          weight="fill"
        />{/if}
    </button>
  {/if}
</BarLine>

<style>
  /* Pochette en disque, bord à bord de la capsule. */
  .art {
    flex: none;
    width: calc(var(--cap-h, 100cqh) - 10px); /* --cap-h : Bar.svelte */
    height: calc(var(--cap-h, 100cqh) - 10px);
    display: grid;
    place-items: center;
    margin-left: -9px;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--surface-control);
    cursor: pointer;
  }

  .art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .names {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.2;
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .names .muted {
    font-size: var(--text-12);
  }
</style>
