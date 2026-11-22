<script lang="ts">
  // Gros bouton REC + minuteur, choix de la source (écran sous la souris par défaut, ou un
  // écran / une fenêtre en miniature), son du PC et micro, derniers enregistrements.
  import FolderOpenIcon from 'phosphor-svelte/lib/FolderOpenIcon'
  import MicrophoneIcon from 'phosphor-svelte/lib/MicrophoneIcon'
  import SpeakerHighIcon from 'phosphor-svelte/lib/SpeakerHighIcon'
  import type { RecordSource, RecordState } from '../../../shared/api'
  import { RECORD_SHORTCUTS } from '../../../shared/recorder'
  import { app } from '../../state.svelte'
  import type { WidgetProps } from '../types'
  import type { RecordSettings } from './manifest'

  let { settings, editing, save, preview }: WidgetProps<RecordSettings> = $props()

  let rec = $state<RecordState | null>(null)
  let source = $state<RecordSource | null>(null) // null : écran sous la souris
  let sources = $state.raw<RecordSource[] | null>(null) // liste ouverte
  let now = $state(Date.now())
  let listing = $state(false) // Windows met 1 à 4 s à lister les fenêtres

  $effect(() => {
    if (!app.visible) return
    void window.photon.recordState().then((s) => (rec = s))
    return window.photon.onRecord((s) => (rec = s))
  })

  // Minuteur, seulement pendant un enregistrement et Photon affiché.
  $effect(() => {
    if (!app.visible || rec?.status !== 'recording') return
    const timer = setInterval(() => (now = Date.now()), 500)
    return () => clearInterval(timer)
  })

  const busy = $derived(rec !== null && rec.status !== 'idle')

  function clock(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000))
    const mm = String(Math.floor(s / 60) % 60).padStart(2, '0')
    const ss = String(s % 60).padStart(2, '0')
    return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${mm}:${ss}`
  }

  const size = (bytes: number): string =>
    bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} Go` : `${Math.max(1, Math.round(bytes / 1e6))} Mo`

  const day = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  })

  async function toggle(): Promise<void> {
    if (preview) return
    rec = busy
      ? await window.photon.recordStop()
      : await window.photon.recordStart(source?.id ?? null, {
          sound: settings.sound,
          mic: settings.mic
        })
  }

  async function pickSource(): Promise<void> {
    if (sources || listing) return void (sources = null)
    listing = true
    sources = await window.photon.recordSources().finally(() => (listing = false))
  }

  function choose(next: RecordSource | null): void {
    source = next
    sources = null
  }
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Enregistrer</span>
    {#if rec?.shortcut}<span class="w-hint">{rec.shortcut}</span>{/if}
  </div>

  <div class="main" data-no-drag>
    <button
      type="button"
      class="rec"
      class:on={busy}
      aria-label={busy ? "Arrêter l'enregistrement" : "Démarrer l'enregistrement"}
      onclick={toggle}
    >
      <span class="dot" aria-hidden="true"></span>
    </button>
    <div class="text">
      {#if rec?.status === 'recording' && rec.since}
        <span class="time">{clock(now - rec.since)}</span>
        <span class="w-hint">{rec.source}</span>
      {:else if busy}
        <span class="w-hint">{rec?.status === 'stopping' ? 'Finalisation…' : 'Démarrage…'}</span>
      {:else}
        <button type="button" class="source" onclick={pickSource}>
          {listing ? 'Recherche des fenêtres…' : (source?.name ?? 'Écran sous la souris')}
        </button>
        <span class="w-row">
          <button
            type="button"
            class="w-chip"
            class:selected={settings.sound}
            aria-pressed={settings.sound}
            onclick={() => !preview && save({ ...settings, sound: !settings.sound })}
          >
            <SpeakerHighIcon size={12} aria-hidden="true" /> Son du PC
          </button>
          <button
            type="button"
            class="w-chip"
            class:selected={settings.mic}
            aria-pressed={settings.mic}
            onclick={() => !preview && save({ ...settings, mic: !settings.mic })}
          >
            <MicrophoneIcon size={12} aria-hidden="true" /> Micro
          </button>
        </span>
      {/if}
    </div>
  </div>

  {#if rec?.error && !busy}<p class="w-hint error">{rec.error}</p>{/if}

  {#if editing}
    <label class="w-field" data-no-drag>
      Raccourci global (démarrer / arrêter)
      <select
        class="w-input"
        value={settings.shortcut}
        onchange={(event) => save({ ...settings, shortcut: event.currentTarget.value })}
      >
        <option value="">Aucun</option>
        {#each RECORD_SHORTCUTS as accelerator (accelerator)}
          <option value={accelerator}>{accelerator}</option>
        {/each}
      </select>
    </label>
  {/if}

  {#if sources}
    <ul class="sources" data-no-drag>
      <li>
        <button type="button" class="tile" onclick={() => choose(null)}>
          <span class="name">Écran sous la souris</span>
        </button>
      </li>
      {#each sources as s (s.id)}
        <li>
          <button type="button" class="tile" title={s.name} onclick={() => choose(s)}>
            {#if s.thumb}<img src={s.thumb} alt="" />{/if}
            <span class="name">{s.name}</span>
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <div class="w-head">
      <span class="w-hint">Vidéos › Photon</span>
      <button
        type="button"
        class="w-icon"
        aria-label="Ouvrir le dossier"
        title="Ouvrir le dossier"
        data-no-drag
        onclick={() => !preview && window.photon.recordOpen(null)}
      >
        <FolderOpenIcon size={14} aria-hidden="true" />
      </button>
    </div>
    {#if rec?.recent.length}
      <ul class="w-list" data-no-drag>
        {#each rec.recent as r (r.path)}
          <li>
            <button
              type="button"
              class="row"
              title={r.name}
              onclick={() => !preview && window.photon.recordOpen(r.path)}
            >
              <span>{day.format(r.at)}</span>
              <span class="w-hint">{size(r.size)}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>

<style>
  .main {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .rec {
    flex: none;
    width: 52px;
    height: 52px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--white-5);
    cursor: pointer;
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  .rec:active {
    transform: scale(var(--press-scale));
    transition-duration: var(--dur-press);
  }

  .dot {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--danger);
    transition:
      transform var(--dur-spring) var(--ease-spring),
      border-radius var(--dur-spring) var(--ease-spring);
  }

  /* En cours : le rond devient un carré « stop » qui pulse doucement. */
  .rec.on {
    border-color: var(--danger-border);
    background: var(--danger-surface);
  }

  .rec.on .dot {
    border-radius: var(--radius-check);
    transform: scale(0.8);
    animation: pulse var(--dur-pulse) var(--ease-out) infinite alternate;
  }

  @keyframes pulse {
    to {
      opacity: 0.55;
    }
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .time {
    font-size: var(--text-display-s);
    font-weight: var(--weight-light);
    font-variant-numeric: tabular-nums;
    color: var(--danger-text);
  }

  .source {
    align-self: flex-start;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    font-size: var(--text-14);
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }

  .source::after {
    content: ' ▾';
    color: var(--text-faint);
  }

  .w-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .error {
    color: var(--danger-text);
  }

  .sources {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    grid-auto-rows: 78px;
    gap: 6px;
  }

  .tile {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-row);
    background: var(--white-4);
    overflow: hidden;
    cursor: pointer;
  }

  .tile:hover {
    border-color: var(--border-focus);
  }

  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .tile .name {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    padding: 3px 6px;
    background: var(--black-30);
    font-size: var(--text-11);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row {
    width: 100%;
    min-height: 30px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--radius-row);
    background: var(--white-4);
    font-size: var(--text-13);
    cursor: pointer;
  }

  .row:hover {
    background: var(--surface-hover);
  }
</style>
