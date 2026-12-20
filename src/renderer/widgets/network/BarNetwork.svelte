<script lang="ts">
  // Réseau dans la barre : débit reçu et envoyé.
  import ArrowDownIcon from 'phosphor-svelte/lib/ArrowDownIcon'
  import ArrowUpIcon from 'phosphor-svelte/lib/ArrowUpIcon'
  import type { NetworkRate } from '../../../shared/api'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { NetworkSettings } from './manifest'
  import { formatRate } from './rate'

  // Props déclarées pour le type du manifest, sans être lues.
  // eslint-disable-next-line no-empty-pattern
  let {}: WidgetProps<NetworkSettings> = $props()

  let rate = $state.raw<NetworkRate | null>(null)
  pollWhileVisible(async () => {
    rate = (await window.photon.network()) ?? rate
  }, 2_000)
</script>

<BarLine title="Débit reçu et envoyé">
  <ArrowDownIcon size={14} weight="bold" aria-label="Reçu" />
  <span class="num">{rate ? formatRate(rate.down) : '—'}</span>
  <ArrowUpIcon class="wide" size={14} weight="bold" aria-label="Envoyé" />
  <span class="num wide">{rate ? formatRate(rate.up) : '—'}</span>
</BarLine>
