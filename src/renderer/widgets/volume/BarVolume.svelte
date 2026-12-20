<script lang="ts">
  // Son dans la barre : volume de Windows ; clic sur le haut-parleur = muet, molette = ±2 %,
  // clic sur le niveau = mélangeur (VolumeMixer) au-dessus de la barre (en dessous si elle est
  // en haut), fermé quand la souris s'en va.
  import SpeakerHighIcon from 'phosphor-svelte/lib/SpeakerHighIcon'
  import SpeakerSlashIcon from 'phosphor-svelte/lib/SpeakerSlashIcon'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { VolumeSettings } from './manifest'
  import { Sound } from './sound.svelte'
  import VolumeMixer from './VolumeMixer.svelte'

  // Props déclarées pour le type du manifest, sans être lues.
  // eslint-disable-next-line no-empty-pattern
  let {}: WidgetProps<VolumeSettings> = $props()

  const MIXER = { width: 560, height: 230 } // px
  const GAP = 10 // px entre la barre et le mélangeur
  const CLOSE_DELAY = 300 // ms : le temps de passer de la capsule au mélangeur

  const sound = new Sound()
  pollWhileVisible(sound.read, 2_000)
  const muted = $derived(sound.audio?.muted === true)

  let root = $state<HTMLElement>()
  let at = $state<{ left: number; top: number } | null>(null) // mélangeur ouvert : sa place
  let closeTimer: ReturnType<typeof setTimeout> | undefined

  function toggle(): void {
    if (at || !root) return void (at = null)
    const r = root.getBoundingClientRect()
    const below = r.top < innerHeight / 2 // barre en haut de l'écran
    at = {
      left: Math.min(
        Math.max(8, r.left + r.width / 2 - MIXER.width / 2),
        innerWidth - MIXER.width - 8
      ),
      top: below ? r.bottom + GAP : r.top - GAP - MIXER.height
    }
  }

  const keep = (): void => clearTimeout(closeTimer)
  function leave(): void {
    clearTimeout(closeTimer)
    if (at) closeTimer = setTimeout(() => (at = null), CLOSE_DELAY)
  }

  // Dans <body> : la capsule (overflow) ne le rogne pas.
  function portal(node: HTMLElement): { destroy: () => void } {
    document.body.appendChild(node)
    return { destroy: () => node.remove() }
  }
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (at = null)} />

<div
  class="wheel"
  bind:this={root}
  onwheel={sound.wheel}
  onmouseenter={keep}
  onmouseleave={leave}
  role="group"
  aria-label="Volume"
>
  <BarLine title="Clic : mélangeur · molette : volume">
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
    <button
      type="button"
      class="level"
      aria-label="Mélangeur de volume"
      aria-expanded={at !== null}
      onclick={toggle}
    >
      <span class="num">{sound.audio ? `${sound.volume} %` : '—'}</span>
      <span class="gauge wide" style:--level="{muted ? 0 : sound.volume}%" aria-hidden="true"
      ></span>
    </button>
  </BarLine>
</div>

{#if at && sound.audio}
  <!-- .tb : la fenêtre de l'îlot capte la souris ici sans ouvrir sa carte (Island.svelte). -->
  <div
    class="mixer tb"
    use:portal
    style:left="{at.left}px"
    style:top="{at.top}px"
    style:width="{MIXER.width}px"
    style:height="{MIXER.height}px"
    role="dialog"
    aria-label="Mélangeur de volume"
    tabindex="-1"
    onmouseenter={keep}
    onmouseleave={leave}
  >
    <VolumeMixer {sound} audio={sound.audio} />
  </div>
{/if}

<style>
  .wheel {
    height: 100%;
  }

  .level {
    flex: 1;
    min-width: 0;
    height: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    cursor: pointer;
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

  .mixer {
    position: fixed;
    z-index: 10;
    pointer-events: auto;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-menu);
    background: var(--island-bg, var(--menu-bg-solid));
    box-shadow: var(--shadow-menu);
    color: var(--text);
    animation: rise var(--dur-fast) var(--ease-out);
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
</style>
