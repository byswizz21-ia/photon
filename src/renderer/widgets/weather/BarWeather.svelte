<script lang="ts">
  // Météo dans la barre : icône du temps, température, ville. Ville prise sur la Météo de la grille
  // à l'ajout (src/renderer/grid/barWidgets.ts).
  import CloudSunIcon from 'phosphor-svelte/lib/CloudSunIcon'
  import type { WeatherFeed } from '../../../shared/api'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import { describe } from './codes'
  import type { WeatherSettings } from './manifest'

  let { settings }: WidgetProps<WeatherSettings> = $props()

  let feed = $state.raw<WeatherFeed | null>()
  pollWhileVisible(
    async () => {
      if (settings.city) feed = await window.photon.weather(settings.city)
    },
    60_000,
    () => settings.city
  )
  const now = $derived(feed?.current ? describe(feed.current.code, feed.current.day) : null)
</script>

<BarLine title={now?.label ?? feed?.error ?? undefined}>
  {#if !settings.city}
    <CloudSunIcon size={20} weight="duotone" aria-hidden="true" />
    <span class="muted">Ville ?</span>
  {:else if feed?.current && now}
    <now.icon size={20} weight="duotone" aria-hidden="true" />
    <span class="num">{Math.round(feed.current.temperature)}°</span>
    <span class="muted wide">{feed.place || settings.city}</span>
  {:else}
    <CloudSunIcon size={20} weight="duotone" aria-hidden="true" />
    <span class="muted">—</span>
  {/if}
</BarLine>
