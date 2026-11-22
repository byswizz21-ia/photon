<script lang="ts">
  // Liste des sites épinglés : clic = le site s'ouvre dans le tiroir (Drawer.svelte). Mode
  // édition : ajouter un lien, retirer, version téléphone.
  import PlusIcon from 'phosphor-svelte/lib/PlusIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import { siteLabel, siteUrl } from '../../../shared/sites'
  import type { WidgetProps } from '../types'
  import Drawer from './Drawer.svelte'
  import type { SitesSettings } from './manifest'

  let { settings, editing, save, preview }: WidgetProps<SitesSettings> = $props()

  const MAX_SITES = 30

  let draft = $state('')
  let invalid = $state(false)
  let opened = $state<string | null>(null)

  function add(event: SubmitEvent): void {
    event.preventDefault()
    const url = siteUrl(draft)
    invalid = !url
    if (!url) return
    if (!settings.sites.includes(url) && settings.sites.length < MAX_SITES)
      save({ ...settings, sites: [...settings.sites, url] })
    draft = ''
  }

  const remove = (url: string): void =>
    save({ ...settings, sites: settings.sites.filter((s) => s !== url) })
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Sites</span>
    {#if settings.mobile}<span class="w-hint">Version téléphone</span>{/if}
  </div>

  {#if settings.sites.length}
    <ul class="w-list" data-no-drag>
      {#each settings.sites as url (url)}
        <li class="w-row">
          <button
            type="button"
            class="site"
            title={url}
            onclick={() => !preview && !editing && (opened = url)}
          >
            <span class="letter" aria-hidden="true">{siteLabel(url).charAt(0).toUpperCase()}</span>
            <span class="label">{siteLabel(url)}</span>
          </button>
          {#if editing}
            <button
              type="button"
              class="w-icon"
              aria-label="Retirer {siteLabel(url)}"
              onclick={() => remove(url)}
            >
              <XIcon size={12} aria-hidden="true" />
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if !editing}
    <p class="w-message">Aucun site. Passe en édition pour en épingler.</p>
  {/if}

  {#if editing}
    <form class="w-row" data-no-drag onsubmit={add}>
      <input
        class="w-input grow"
        placeholder="youtube.com"
        aria-label="Lien du site"
        aria-invalid={invalid}
        bind:value={draft}
        oninput={() => (invalid = false)}
      />
      <button type="submit" class="w-icon" aria-label="Épingler">
        <PlusIcon size={14} aria-hidden="true" />
      </button>
    </form>
    {#if invalid}<p class="w-hint">Lien http ou https seulement.</p>{/if}
    <label class="w-row w-hint" data-no-drag>
      <input
        type="checkbox"
        checked={settings.mobile}
        onchange={(event) => save({ ...settings, mobile: event.currentTarget.checked })}
      />
      Version téléphone
    </label>
  {/if}
</div>

{#if opened}
  <Drawer url={opened} mobile={settings.mobile} onclose={() => (opened = null)} />
{/if}

<style>
  .site {
    flex: 1;
    min-width: 0;
    min-height: 34px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--radius-row);
    background: var(--white-4);
    text-align: left;
    cursor: pointer;
  }

  .site:hover {
    background: var(--surface-hover);
  }

  .letter {
    flex: none;
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: var(--radius-icon);
    background: var(--surface-accent-soft);
    color: var(--accent);
    font-size: var(--text-12);
    font-weight: var(--weight-semibold);
  }

  .label {
    font-size: var(--text-13);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .grow {
    flex: 1;
  }

  [aria-invalid='true'] {
    border-color: var(--danger-border);
  }
</style>
