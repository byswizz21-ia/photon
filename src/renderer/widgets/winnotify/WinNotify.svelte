<script lang="ts">
  // Notifications Windows groupées par app. Clic : ouvre l'app ; × : efface de Photon (et de
  // Windows si l'option est cochée). Mode édition : apps masquées, apps relayées en cartes Photon.
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { Settings, WinNotifySettings as GlobalSettings } from '../../../shared/model'
  import {
    fallbackName,
    groupByApp,
    relativeTime,
    type WinApp,
    type WinNotifyState
  } from '../../../shared/winnotify'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import { app } from '../../state.svelte'
  import type { WidgetProps } from '../types'
  import type { WinNotifySettings } from './manifest'

  let { settings, editing, save, preview }: WidgetProps<WinNotifySettings> = $props()

  let feed = $state.raw<WinNotifyState | null>(null)
  let now = $state(Date.now())

  pollWhileVisible(async () => {
    now = Date.now()
    const next = await window.photon.winNotifications(feed?.version ?? -1)
    if (next) feed = next
  }, 2_000)

  const hidden = $derived(Array.isArray(settings.hidden) ? settings.hidden : [])
  const global = $derived(app.settings.windowsNotifications)
  const groups = $derived(groupByApp(feed?.items ?? [], hidden))
  const apps = $derived(new Map<string, WinApp>((feed?.apps ?? []).map((a) => [a.id, a])))
  const shown = $derived(groups.flatMap((g) => g.items.map((item) => item.id)))

  async function setGlobal(patch: Partial<GlobalSettings>): Promise<void> {
    if (preview) return
    const windowsNotifications = { ...$state.snapshot(app.settings.windowsNotifications), ...patch }
    try {
      app.settings = await window.photon.saveSettings({ windowsNotifications } as Partial<Settings>)
    } catch (error) {
      console.error('[photon] réglage non enregistré', error)
    }
  }

  const toggle = (list: string[], id: string, on: boolean): string[] =>
    on ? [...new Set([...list, id])] : list.filter((x) => x !== id)

  async function dismiss(ids: number[]): Promise<void> {
    if (preview || !ids.length) return
    await window.photon.winNotifyDismiss(ids, settings.alsoWindows === true)
    const next = await window.photon.winNotifications(-1)
    if (next) feed = next
  }

  // Apps connues : celles qui ont des notifications, plus celles déjà masquées ou relayées.
  const known = $derived(
    [...new Set([...apps.keys(), ...hidden, ...global.relay])].map((id) => ({
      id,
      name: apps.get(id)?.name ?? fallbackName(id)
    }))
  )
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Notifications</span>
    {#if shown.length && !editing}
      <button type="button" class="clear" onclick={() => dismiss(shown)}>Tout effacer</button>
    {/if}
  </div>

  {#if !global.enabled || feed?.status === 'off'}
    <p class="w-message">
      Les notifications de tes apps (Discord, mails, navigateur…) peuvent s'afficher ici. Elles sont
      lues sur ton PC et gardées en mémoire : rien ne quitte ton PC.
      <button
        type="button"
        class="action primary"
        disabled={preview}
        onclick={() => setGlobal({ enabled: true })}
      >
        Activer
      </button>
    </p>
  {:else if feed?.status === 'unavailable'}
    <p class="w-message">Windows ne laisse pas lire ses notifications sur ce PC.</p>
  {:else if editing}
    <div class="edit">
      <label class="check">
        <input
          type="checkbox"
          checked={settings.alsoWindows === true}
          onchange={(event) => save({ ...settings, alsoWindows: event.currentTarget.checked })}
        />
        <span>Effacer aussi dans le centre de notifications de Windows</span>
      </label>
      {#if known.length}
        <p class="w-hint">Par app : l'afficher ici, la relayer en carte de Photon.</p>
        <ul class="w-list">
          {#each known as entry (entry.id)}
            <li class="app-row">
              <span class="name">{entry.name}</span>
              <label class="check small">
                <input
                  type="checkbox"
                  checked={!hidden.includes(entry.id)}
                  onchange={(event) =>
                    save({
                      ...settings,
                      hidden: toggle(hidden, entry.id, !event.currentTarget.checked)
                    })}
                />
                <span>Afficher</span>
              </label>
              <label class="check small">
                <input
                  type="checkbox"
                  checked={global.relay.includes(entry.id)}
                  onchange={(event) =>
                    setGlobal({
                      relay: toggle(global.relay, entry.id, event.currentTarget.checked)
                    })}
                />
                <span>Relayer</span>
              </label>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="w-hint">Les apps apparaîtront ici à leur première notification.</p>
      {/if}
    </div>
  {:else if groups.length}
    <ul class="w-list groups">
      {#each groups as group (group.app)}
        {@const info = apps.get(group.app)}
        <li>
          <div class="app">
            {#if info?.icon}<img src={info.icon} alt="" />{/if}
            <span class="name">{info?.name ?? group.app}</span>
            <span class="count">{group.items.length}</span>
          </div>
          <ul class="items">
            {#each group.items as item (item.id)}
              <li class="item">
                <button
                  type="button"
                  class="open"
                  title="Ouvrir {info?.name ?? 'l’app'}"
                  onclick={() => !preview && window.photon.winNotifyOpen(item.id)}
                >
                  {#if item.image}<img class="art" src={item.image} alt="" />{/if}
                  <span class="text">
                    <span class="top">
                      <span class="title">{item.title || info?.name}</span>
                      <span class="time">{relativeTime(item.time, now)}</span>
                    </span>
                    {#if item.body}<span class="body">{item.body}</span>{/if}
                    {#if item.attribution}<span class="attr">{item.attribution}</span>{/if}
                  </span>
                </button>
                <button
                  type="button"
                  class="w-icon remove"
                  aria-label="Effacer"
                  title={settings.alsoWindows && item.removable
                    ? 'Effacer ici et dans Windows'
                    : 'Effacer de Photon'}
                  onclick={() => dismiss([item.id])}
                >
                  <XIcon size={12} />
                </button>
              </li>
            {/each}
          </ul>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="w-message">{feed ? 'Aucune notification.' : 'Lecture…'}</p>
  {/if}
</div>

<style>
  button {
    font: inherit;
  }

  .clear {
    padding: 0;
    border: 0;
    background: none;
    font-size: var(--text-12);
    color: var(--text-faint);
    cursor: pointer;
  }

  .clear:hover {
    color: var(--text);
  }

  .w-message {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .groups {
    gap: 10px;
    padding-right: 6px; /* compteur hors de la barre de défilement */
  }

  .app {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 2px;
    font-size: var(--text-12);
    color: var(--text-faint);
  }

  .app img {
    width: 16px;
    height: 16px;
  }

  .app .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .items {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .item {
    position: relative;
    display: flex;
    border-radius: var(--radius-row);
    background: var(--white-4);
  }

  .item:hover {
    background: var(--surface-hover);
  }

  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 8px;
    padding: 8px 10px;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .art {
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-icon);
    object-fit: cover;
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .top {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .title {
    flex: 1;
    min-width: 0;
    font-size: var(--text-13);
    color: var(--text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .time {
    flex: none;
    font-size: var(--text-11);
    color: var(--text-faint);
  }

  .body {
    font-size: var(--text-12);
    color: var(--text-muted);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: pre-line;
  }

  .attr {
    font-size: var(--text-11);
    color: var(--text-faint);
  }

  .remove {
    position: absolute;
    top: 4px;
    right: 4px;
    opacity: 0;
    background: var(--surface-chip);
  }

  .item:hover .remove,
  .remove:focus-visible {
    opacity: 1;
  }

  .item:hover .time {
    visibility: hidden;
  }

  .edit {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--text-13);
    color: var(--text-muted);
    cursor: pointer;
  }

  .check.small {
    flex: none;
    gap: 4px;
    font-size: var(--text-12);
  }

  .check input {
    accent-color: var(--accent);
  }

  .app-row {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: var(--text-13);
  }

  .app-row .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button:focus-visible {
    outline: var(--focus-ring);
    outline-offset: -2px;
  }
</style>
