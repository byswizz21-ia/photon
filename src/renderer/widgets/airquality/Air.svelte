<script lang="ts">
  // Indice européen en grand, coloré selon son niveau, conseil court, pollens présents et, carte
  // plus grande, les polluants. Cache de Photon relu toutes les 5 min : aucun appel réseau ici.
  // Mode édition : ville (vide = celle du widget Météo).
  import type { AirQuality, Feed } from '../../../shared/api'
  import { feedPending, pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import { activePollens, aqiLevel, pollenLevel, POLLEN_NAMES } from './air'
  import type { AirSettings } from './manifest'

  let { settings, editing, save }: WidgetProps<AirSettings> = $props()

  let feed = $state.raw<Feed<AirQuality> | null | undefined>()
  pollWhileVisible(
    async () => {
      feed = await window.photon.airQuality($state.snapshot(settings))
      return feedPending(feed)
    },
    5 * 60_000,
    () => settings.city
  )

  const air = $derived(feed?.items[0])
  const level = $derived(air?.aqi != null ? aqiLevel(air.aqi) : null)
  const pollens = $derived(air ? activePollens(air.pollens) : [])
  const known = $derived(air ? Object.values(air.pollens).some((v) => v !== null) : false)
  const fmt = (v: number | null): string => (v === null ? '—' : String(Math.round(v)))
</script>

<div class="w-body" class:editing>
  <div class="w-head">
    <span class="w-label">Air{air?.place ? ` · ${air.place}` : ''}</span>
    {#if feed?.error}<span class="w-hint">{feed.error}</span>{/if}
  </div>

  {#if editing}
    <label class="w-field" data-no-drag>
      Ville
      <input
        class="w-input"
        value={settings.city}
        maxlength="80"
        placeholder="Celle du widget Météo"
        onchange={(e) => save({ ...settings, city: e.currentTarget.value.trim() })}
      />
    </label>
  {/if}

  {#if feed === null}
    <p class="w-message">Choisis une ville ici ou dans le widget Météo.</p>
  {:else if !air}
    <p class="w-message">{feed?.error ? 'Qualité de l’air indisponible.' : 'Mesure de l’air…'}</p>
  {:else}
    <div class="main">
      {#if level && air.aqi !== null}
        <p class="aqi" style:color="var(--level-{level.rank})">{Math.round(air.aqi)}</p>
        <div class="text">
          <p class="label" style:color="var(--level-{level.rank})">{level.label}</p>
          <p class="advice">{level.advice}</p>
        </div>
      {:else}
        <p class="w-hint">Indice indisponible pour cette ville.</p>
      {/if}
    </div>

    {#if pollens.length}
      <ul class="pollens" aria-label="Pollens">
        {#each pollens as p (p.id)}
          {@const l = pollenLevel(p.value)}
          <li title={`${Math.round(p.value)} grains/m³`}>
            <span class="dot" style:background="var(--level-{l.rank})"></span>
            {POLLEN_NAMES[p.id]} · {l.label.toLowerCase()}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="w-hint">{known ? 'Pas de pollen en ce moment.' : 'Pollens : Europe seulement.'}</p>
    {/if}

    <dl class="gases">
      <div>
        <dt>PM2,5</dt>
        <dd>{fmt(air.pm25)}</dd>
      </div>
      <div>
        <dt>PM10</dt>
        <dd>{fmt(air.pm10)}</dd>
      </div>
      <div>
        <dt>O₃</dt>
        <dd>{fmt(air.ozone)}</dd>
      </div>
      <div>
        <dt>NO₂</dt>
        <dd>{fmt(air.no2)}</dd>
      </div>
    </dl>
  {/if}
</div>

<style>
  /* Mode édition : la case grandit avec le champ Ville, la carte la fait défiler. */
  .w-body.editing {
    height: auto;
  }

  p {
    margin: 0;
  }

  .main {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .aqi {
    font-size: clamp(30px, 18cqmin, 52px);
    font-weight: var(--weight-light);
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .text {
    min-width: 0;
  }

  .label {
    font-size: var(--text-15);
  }

  .advice {
    font-size: var(--text-12);
    color: var(--text-muted);
  }

  .pollens {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    font-size: var(--text-12);
    color: var(--text-muted);
    overflow: hidden;
  }

  .pollens li {
    display: flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }

  .gases {
    margin: auto 0 0;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  .gases div {
    padding: 4px 6px;
    border-radius: var(--radius-row);
    background: var(--white-5);
  }

  dt {
    font-size: var(--text-11);
    color: var(--text-faint);
  }

  dd {
    margin: 0;
    font-size: var(--text-13);
    font-variant-numeric: tabular-nums;
  }

  @container (max-height: 150px) {
    .gases {
      display: none;
    }
  }

  @container (max-width: 240px) {
    .advice {
      display: none;
    }
  }
</style>
