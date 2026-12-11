<script lang="ts">
  // Système dans la barre : charge CPU et RAM.
  import CpuIcon from 'phosphor-svelte/lib/CpuIcon'
  import type { CpuRam } from '../../../shared/api'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { SystemSettings } from './manifest'

  // Props déclarées pour le type du manifest, sans être lues.
  // eslint-disable-next-line no-empty-pattern
  let {}: WidgetProps<SystemSettings> = $props()

  let stats = $state.raw<CpuRam | null>(null)
  pollWhileVisible(async () => (stats = await window.photon.cpuRam()), 2_000)
  const ram = $derived(stats ? Math.round((100 * stats.ramUsed) / stats.ramTotal) : null)
</script>

<BarLine title="Processeur et mémoire">
  <CpuIcon size={18} weight="duotone" aria-hidden="true" />
  <span class="tag">CPU</span>
  <span class="num">{stats ? `${Math.round(stats.cpu)} %` : '—'}</span>
  <span class="tag wide">RAM</span>
  <span class="num wide">{ram === null ? '—' : `${ram} %`}</span>
</BarLine>
