<script lang="ts">
  // Agenda dans la barre : prochain événement (agenda pris sur celui de la grille à l'ajout).
  import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon'
  import type { CalendarFeed } from '../../../shared/api'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { CalendarSettings } from './manifest'

  let { settings }: WidgetProps<CalendarSettings> = $props()

  let feed = $state.raw<CalendarFeed | null>()
  let now = $state(Date.now())
  pollWhileVisible(
    async () => {
      feed = settings.url ? await window.photon.calendar(settings.url) : undefined
      now = Date.now()
    },
    60_000,
    () => settings.url
  )

  const next = $derived(feed?.events.find((e) => e.end > now))
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
  const when = (start: number, allDay: boolean): string => {
    const today = new Date(now).toDateString() === new Date(start).toDateString()
    if (allDay) return today ? "Aujourd'hui" : day.format(start)
    return today ? time.format(start) : `${day.format(start)} ${time.format(start)}`
  }
</script>

<BarLine title={next?.title ?? feed?.error ?? undefined}>
  <CalendarDotsIcon size={18} weight="duotone" aria-hidden="true" />
  {#if !settings.url}
    <span class="muted">Agenda ?</span>
  {:else if next}
    <span class="num">{when(next.start, next.allDay)}</span>
    <span class="muted wide">{next.title}</span>
  {:else}
    <span class="muted">Rien de prévu</span>
  {/if}
</BarLine>
