<script lang="ts">
  // Un site par ligne : point vert ou rouge, nom, latence ou code d'erreur, 30 derniers tests en
  // barres. Cache de Photon relu toutes les 20 s : aucun appel réseau ici.
  // Mode édition : ajouter (Entrée), cadence, cloche d'alerte par site, retirer.
  import BellIcon from 'phosphor-svelte/lib/BellIcon'
  import BellSlashIcon from 'phosphor-svelte/lib/BellSlashIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { Feed, SiteStatus } from '../../../shared/api'
  import { EVERY_MIN, MAX_SITES, siteName, siteUrl } from '../../../shared/uptime'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { UptimeSettings, WatchedSite } from './manifest'

  let { settings, editing, save }: WidgetProps<UptimeSettings> = $props()

  let feed = $state.raw<Feed<SiteStatus> | null | undefined>()
  pollWhileVisible(async () => {
    feed = await window.photon.sites($state.snapshot(settings))
  }, 20_000)

  const sites = $derived(
    (Array.isArray(settings.sites) ? settings.sites : []).filter(
      (s): s is WatchedSite => typeof s?.url === 'string'
    )
  )
  const every = $derived(EVERY_MIN.includes(settings.every) ? settings.every : 5)
  const statusOf = (url: string): SiteStatus | undefined => {
    const clean = siteUrl(url)
    return feed?.items.find((s) => s.url === clean)
  }

  let draft = $state('')
  const draftUrl = $derived(siteUrl(draft))

  function add(): void {
    if (!draftUrl || sites.length >= MAX_SITES) return
    if (!sites.some((s) => siteUrl(s.url) === draftUrl))
      save({ ...settings, sites: [...sites, { url: draftUrl, alert: false }] })
    draft = ''
  }

  const update = (i: number, site: WatchedSite | null): void =>
    save({
      ...settings,
      sites: site ? sites.map((s, j) => (j === i ? site : s)) : sites.filter((_, j) => j !== i)
    })

  const since = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const detail = (s: SiteStatus | undefined): string =>
    !s
      ? '…'
      : s.last.up
        ? `${s.last.ms} ms`
        : s.last.status === null
          ? 'aucune réponse'
          : `code ${s.last.status}`
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Sites en ligne</span>
    {#if sites.length}<span class="w-hint"
        >{every === 1 ? 'chaque minute' : `toutes les ${every} min`}</span
      >{/if}
  </div>

  {#if editing}
    <div class="w-row" data-no-drag>
      <input
        class="w-input grow"
        class:bad={draft.trim() !== '' && !draftUrl}
        bind:value={draft}
        onkeydown={(e) => e.key === 'Enter' && add()}
        placeholder="exemple.fr"
        aria-label="Adresse à surveiller"
        maxlength="500"
        disabled={sites.length >= MAX_SITES}
      />
      <select
        class="w-input"
        aria-label="Cadence des tests"
        value={every}
        onchange={(e) => save({ ...settings, every: Number(e.currentTarget.value) })}
      >
        {#each EVERY_MIN as m (m)}<option value={m}>{m} min</option>{/each}
      </select>
    </div>
    {#if draft.trim() && !draftUrl}
      <p class="w-hint">Adresse http ou https seulement.</p>
    {/if}
  {/if}

  {#if !sites.length}
    <p class="w-message">
      {editing ? 'Ajoute une adresse ci-dessus.' : 'Ajoute un site à surveiller en mode édition.'}
    </p>
  {:else}
    <ul class="w-list">
      {#each sites as site, i (site.url)}
        {@const s = statusOf(site.url)}
        <li class="site">
          <span
            class="dot"
            class:up={s?.last.up === true}
            class:down={s?.last.up === false}
            aria-label={!s ? 'Pas encore testé' : s.last.up ? 'En ligne' : 'En panne'}
            role="img"
          ></span>
          <span class="info">
            <span class="name" title={site.url}>{siteName(site.url)}</span>
            <span class="detail" class:bad={s?.last.up === false}>
              {detail(s)}{s && !s.last.up ? ` · depuis ${since.format(s.since)}` : ''}
            </span>
          </span>
          {#if editing}
            <button
              type="button"
              class="w-icon"
              class:on={site.alert}
              aria-pressed={site.alert}
              aria-label={site.alert ? 'Ne plus prévenir' : 'Prévenir s’il tombe'}
              title={site.alert ? 'Alerte active' : 'Prévenir s’il tombe et quand il revient'}
              onclick={() => update(i, { ...site, alert: !site.alert })}
            >
              {#if site.alert}<BellIcon size={13} weight="fill" />{:else}<BellSlashIcon
                  size={13}
                />{/if}
            </button>
            <button
              type="button"
              class="w-icon"
              aria-label={`Retirer ${siteName(site.url)}`}
              onclick={() => update(i, null)}><XIcon size={12} aria-hidden="true" /></button
            >
          {:else if s}
            <span class="history" aria-hidden="true">
              {#each s.history as check (check.at)}
                <span class="tick" class:fail={!check.up}></span>
              {/each}
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .grow {
    flex: 1;
  }

  .w-input.bad {
    border-color: var(--danger-border);
  }

  .site {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    min-width: 0;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--white-20);
  }

  .dot.up {
    background: var(--accent-mint);
    box-shadow: 0 0 8px var(--accent-mint);
  }

  .dot.down {
    background: var(--danger);
    box-shadow: 0 0 8px var(--danger);
  }

  .info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name {
    font-size: var(--text-13);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail {
    font-size: var(--text-12);
    color: var(--text-faint);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .detail.bad {
    color: var(--danger-text);
  }

  .w-icon.on {
    color: var(--accent);
  }

  .history {
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 16px;
    max-width: 45%;
    justify-content: flex-end; /* place qui manque : les plus anciens sortent à gauche */
    overflow: hidden;
  }

  .tick {
    flex: none;
    width: 3px;
    height: 100%;
    border-radius: 1px;
    background: var(--accent-mint);
    opacity: 0.7;
  }

  .tick.fail {
    background: var(--danger);
    opacity: 1;
  }

  @container (max-width: 220px) {
    .history {
      display: none;
    }
  }
</style>
