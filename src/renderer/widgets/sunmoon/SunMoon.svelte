<script lang="ts">
  // Soleil à gauche (lever, coucher, durée du jour et écart avec la veille, heure dorée à venir),
  // lune à droite (dessin de la phase, nom, part éclairée, prochaine pleine lune). Calcul local,
  // relu chaque minute Photon ouvert. Heures dans le fuseau de la ville.
  import type { Feed, GeoPlace } from '../../../shared/api'
  import { feedPending, pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import { dayLength, moonIllumination, nextFullMoon, phaseName, sunDay } from './astro'
  import type { SunMoonSettings } from './manifest'

  let { settings, editing, save }: WidgetProps<SunMoonSettings> = $props()

  let feed = $state.raw<Feed<GeoPlace> | null | undefined>()
  let now = $state(Date.now())
  pollWhileVisible(
    async () => {
      feed = await window.photon.place($state.snapshot(settings))
      now = Date.now()
      return feedPending(feed)
    },
    60_000,
    () => settings.city
  )

  const place = $derived(feed?.items[0])

  // Fuseau de la ville ; inconnu ou refusé par Intl : celui du PC.
  const timeZone = $derived.by(() => {
    try {
      if (place?.timezone) new Intl.DateTimeFormat('fr-FR', { timeZone: place.timezone })
      return place?.timezone || undefined
    } catch {
      return undefined
    }
  })
  const clock = $derived(
    new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone })
  )
  const longDay = $derived(
    new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone })
  )
  const shortDay = $derived(
    new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone })
  )
  // Midi solaire approché du jour local de la ville, `offset` jours plus tard.
  const noonOf = (offset: number): number => {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone }).format(now) // « 2026-11-19 »
    const lng = place?.longitude ?? 0
    return Date.parse(`${date}T12:00:00Z`) + offset * 86_400_000 - (lng / 15) * 3_600_000
  }

  const sun = $derived(place ? sunDay(noonOf(0), place.latitude, place.longitude) : null)
  const delta = $derived.by(() => {
    if (!place || !sun) return 0
    const yesterday = sunDay(noonOf(-1), place.latitude, place.longitude)
    return Math.round((dayLength(sun) - dayLength(yesterday)) / 60_000)
  })
  const golden = $derived.by((): [number, number] | null => {
    if (!sun) return null
    if (sun.rise !== null && sun.goldenMorningEnd !== null && now < sun.goldenMorningEnd)
      return [sun.rise, sun.goldenMorningEnd]
    if (sun.goldenEvening !== null && sun.set !== null) return [sun.goldenEvening, sun.set]
    return null
  })
  const moon = $derived(moonIllumination(now))
  const fullMoon = $derived(nextFullMoon(now))

  const time = (ms: number | null): string => (ms === null ? '—' : clock.format(ms))
  const length = (ms: number): string => {
    const minutes = Math.round(ms / 60_000)
    return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
  }

  // Face éclairée : bord du disque puis terminateur (ellipse). Hémisphère sud : dessin inversé.
  const moonPath = $derived.by(() => {
    const p = moon.phase
    const r = 20
    const rx = Math.abs(Math.cos(2 * Math.PI * p)) * r
    const waxing = p < 0.5
    const crescent = Math.cos(2 * Math.PI * p) > 0
    const limb = waxing ? 1 : 0
    const term = waxing === crescent ? 0 : 1
    return `M24 4 A${r} ${r} 0 0 ${limb} 24 44 A${rx.toFixed(2)} ${r} 0 0 ${term} 24 4Z`
  })
  const south = $derived((place?.latitude ?? 0) < 0)
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">{place ? place.name : 'Soleil et lune'}</span>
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
  {:else if !place || !sun}
    <p class="w-message">
      {feed?.error ? 'Ville introuvable hors ligne.' : 'Recherche de la ville…'}
    </p>
  {:else}
    <div class="cols">
      <section class="sun" aria-label="Soleil">
        {#if sun.polar}
          <p class="big">{sun.polar === 'day' ? 'Soleil de minuit' : 'Nuit polaire'}</p>
        {:else}
          <p class="big">
            <span title="Lever">↑ {time(sun.rise)}</span>
            <span class="set" title="Coucher">↓ {time(sun.set)}</span>
          </p>
        {/if}
        <p class="line" title="Durée du jour, écart avec hier">
          {length(dayLength(sun))} de jour<span class="faint"
            >{delta ? ` · ${delta > 0 ? '+' : '−'}${Math.abs(delta)} min` : ''}</span
          >
        </p>
        {#if golden}
          <p class="line gold" title="Heure dorée : lumière douce, soleil à moins de 6°">
            Heure dorée {time(golden[0])}–{time(golden[1])}
          </p>
        {/if}
      </section>

      <section class="moon" aria-label="Lune">
        <svg viewBox="0 0 48 48" aria-hidden="true" class:south>
          <circle cx="24" cy="24" r="20" class="dark" />
          <path d={moonPath} class="lit" />
        </svg>
        <div class="moon-text">
          <p class="phase">{phaseName(moon.phase)}</p>
          <p class="faint">{Math.round(moon.fraction * 100)} % éclairée</p>
          <p class="faint full" title={`Prochaine pleine lune : ${longDay.format(fullMoon)}`}>
            Pleine lune le {shortDay.format(fullMoon).replace(/\./g, '')}
          </p>
        </div>
      </section>
    </div>
  {/if}
</div>

<style>
  p {
    margin: 0;
  }

  .cols {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    align-items: center;
    gap: 10px;
  }

  .sun,
  .moon-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .big {
    display: flex;
    flex-wrap: wrap;
    column-gap: 10px;
    font-size: clamp(16px, 8cqmin, 24px);
    font-weight: var(--weight-light);
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }

  .set {
    color: var(--text-muted);
  }

  .line {
    font-size: var(--text-13);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .faint {
    font-size: var(--text-12);
    color: var(--text-faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .phase {
    font-size: var(--text-13);
    line-height: 1.2;
  }

  .full {
    white-space: normal;
  }

  .gold {
    color: var(--sun-gold);
  }

  .moon {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  svg {
    flex: none;
    width: clamp(36px, 22cqmin, 56px);
    height: auto;
  }

  svg.south {
    transform: scaleX(-1);
  }

  .dark {
    fill: var(--white-8);
  }

  .lit {
    fill: var(--moon-light);
  }

  /* Carte étroite : soleil puis lune l'un sous l'autre, lune réduite au dessin et au nom. */
  @container (max-width: 300px) {
    .cols {
      grid-template-columns: 1fr;
      align-content: center;
    }

    .full,
    .phase {
      font-size: var(--text-13);
      line-height: 1.2;
    }

    .gold {
      display: none;
    }
  }
</style>
