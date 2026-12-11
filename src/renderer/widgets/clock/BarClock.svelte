<script lang="ts">
  // Horloge dans la barre : heure et date courte sur une ligne.
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { ClockSettings } from './manifest'

  let { settings }: WidgetProps<ClockSettings> = $props()

  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
  let now = $state(new Date())
  pollWhileVisible(() => (now = new Date()), 1_000)

  const time = $derived(
    now.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      ...(settings.seconds && { second: '2-digit' })
    })
  )
</script>

<BarLine>
  <span class="num">{time}</span>
  <span class="muted wide">{day.format(now)}</span>
</BarLine>
