<script lang="ts">
  // Batteries dans la barre : l'appareil sans fil le plus vide (casque…).
  import BatteryHighIcon from 'phosphor-svelte/lib/BatteryHighIcon'
  import LightningIcon from 'phosphor-svelte/lib/LightningIcon'
  import type { Battery } from '../../../shared/api'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { BatteriesSettings } from './manifest'

  // Props déclarées pour le type du manifest, sans être lues.
  // eslint-disable-next-line no-empty-pattern
  let {}: WidgetProps<BatteriesSettings> = $props()

  let devices = $state.raw<Battery[] | null>(null)
  pollWhileVisible(async () => {
    devices = (await window.photon.batteries()) ?? devices
  }, 30_000)
  const lowest = $derived(
    devices?.filter((d) => d.level !== null).sort((a, b) => (a.level ?? 0) - (b.level ?? 0))[0]
  )
</script>

<BarLine title={lowest?.name ?? 'Aucun appareil reconnu'}>
  {#if lowest?.charging}<LightningIcon size={16} weight="fill" aria-label="En charge" />{:else}
    <BatteryHighIcon size={18} weight="duotone" aria-hidden="true" />{/if}
  <span class="num">{lowest ? `${lowest.level} %` : '—'}</span>
  {#if lowest}<span class="muted wide">{lowest.name}</span>{/if}
</BarLine>
