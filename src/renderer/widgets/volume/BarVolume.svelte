<script lang="ts">
  // Son dans la barre : volume de Windows ; clic sur le haut-parleur = muet, molette = ±2 %.
  import SpeakerHighIcon from 'phosphor-svelte/lib/SpeakerHighIcon'
  import SpeakerSlashIcon from 'phosphor-svelte/lib/SpeakerSlashIcon'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { VolumeSettings } from './manifest'
  import { Sound } from './sound.svelte'

  // Props déclarées pour le type du manifest, sans être lues.
  // eslint-disable-next-line no-empty-pattern
  let {}: WidgetProps<VolumeSettings> = $props()

  const sound = new Sound()
  pollWhileVisible(sound.read, 2_000)
  const muted = $derived(sound.audio?.muted === true)
</script>

<div class="wheel" onwheel={sound.wheel} role="group" aria-label="Volume">
  <BarLine title="Molette : volume">
    <button
      type="button"
      class="btn"
      aria-label={muted ? 'Rétablir le son' : 'Couper le son'}
      onclick={() => void sound.mute()}
    >
      {#if muted}<SpeakerSlashIcon size={16} weight="fill" />{:else}<SpeakerHighIcon
          size={16}
          weight="fill"
        />{/if}
    </button>
    <span class="num">{sound.audio ? `${sound.volume} %` : '—'}</span>
    <span class="gauge wide" style:--level="{muted ? 0 : sound.volume}%" aria-hidden="true"></span>
  </BarLine>
</div>

<style>
  .wheel {
    height: 100%;
  }

  .gauge {
    flex: 1;
    min-width: 24px;
    height: 4px;
    border-radius: var(--radius-pill);
    background: linear-gradient(
      90deg,
      var(--accent) var(--level),
      var(--surface-control) var(--level)
    );
  }
</style>
