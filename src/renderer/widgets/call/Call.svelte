<script lang="ts">
  // Gros bouton micro (couper / rétablir), et l'appel en cours : app qui utilise le micro et
  // minuteur. Lu toutes les 2 s, fenêtre visible seulement ; le minuteur avance chaque seconde.
  import MicrophoneIcon from 'phosphor-svelte/lib/MicrophoneIcon'
  import MicrophoneSlashIcon from 'phosphor-svelte/lib/MicrophoneSlashIcon'
  import { callDuration, type CallState } from '../../../shared/call'
  import { shortcutLabel } from '../../../shared/model'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { CallSettings } from './manifest'

  let { preview }: WidgetProps<CallSettings> = $props()

  let mic = $state<CallState>({ muted: null, users: [], shortcut: null })
  let busy = $state(false)
  let now = $state(Date.now())
  pollWhileVisible(async () => (mic = await window.photon.call()), 2_000)
  pollWhileVisible(() => (now = Date.now()), 1_000)

  const first = $derived(mic.users[0])

  async function toggle(): Promise<void> {
    if (mic.muted === null || busy || preview) return
    busy = true
    mic = (await window.photon.callMute(!mic.muted)) ?? mic
    busy = false
  }
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Appel</span>
    {#if mic.shortcut}
      <span class="w-hint">{shortcutLabel(mic.shortcut)}</span>
    {/if}
  </div>
  <div class="main">
    <button
      type="button"
      class="mic"
      class:muted={mic.muted}
      disabled={mic.muted === null || busy}
      aria-pressed={mic.muted === true}
      aria-label={mic.muted ? 'Rétablir le micro' : 'Couper le micro'}
      onclick={toggle}
    >
      {#if mic.muted}
        <MicrophoneSlashIcon size={22} weight="fill" aria-hidden="true" />
      {:else}
        <MicrophoneIcon size={22} weight="fill" aria-hidden="true" />
      {/if}
    </button>
    <div class="info">
      <span class="status">
        {mic.muted === null ? 'Aucun micro' : mic.muted ? 'Micro coupé' : 'Micro ouvert'}
      </span>
      {#if first}
        <span class="app">
          {first.name}{mic.users.length > 1 ? ` +${mic.users.length - 1}` : ''}
          · <span class="time">{callDuration(now - first.since)}</span>
        </span>
      {:else}
        <span class="app idle">Aucune app n’utilise le micro</span>
      {/if}
    </div>
  </div>
</div>

<style>
  .main {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
  }

  .mic {
    flex: none;
    width: 52px;
    height: 52px;
    display: grid;
    place-items: center;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--white-6);
    color: var(--text);
    cursor: pointer;
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  .mic:hover {
    background: var(--white-9);
  }

  .mic:active {
    transform: scale(0.94);
    transition-duration: var(--dur-press);
  }

  .mic.muted {
    border-color: var(--danger-border);
    background: var(--danger-surface-strong);
    color: var(--danger-text);
  }

  .mic:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .mic:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-offset);
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .status {
    font-size: var(--text-15);
    font-weight: var(--weight-medium);
  }

  .app {
    font-size: var(--text-13);
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .app.idle {
    color: var(--text-faint);
  }

  .time {
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
</style>
