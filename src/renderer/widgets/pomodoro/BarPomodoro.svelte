<script lang="ts">
  // Pomodoro dans la barre : temps restant, lecture et pause (même minuteur que partout).
  import PauseIcon from 'phosphor-svelte/lib/PauseIcon'
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon'
  import TimerIcon from 'phosphor-svelte/lib/TimerIcon'
  import type { PomodoroCommand, PomodoroState } from '../../../shared/api'
  import BarLine from '../../lib/BarLine.svelte'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { PomodoroSettings } from './manifest'

  let { settings }: WidgetProps<PomodoroSettings> = $props()

  let timer = $state.raw<PomodoroState>()
  let now = $state(Date.now())
  pollWhileVisible(async () => {
    timer = await window.photon.pomodoro()
    now = Date.now()
  }, 1_000)

  async function control(command: PomodoroCommand): Promise<void> {
    timer = await window.photon.pomodoroControl(command, settings.focus, settings.pause)
    now = Date.now()
  }

  const left = $derived(
    !timer || timer.phase === 'idle'
      ? settings.focus * 60_000
      : timer.running
        ? Math.max(0, timer.endsAt - now)
        : timer.left
  )
  const clock = (ms: number): string => {
    const s = Math.ceil(ms / 1000)
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }
</script>

<BarLine title={timer?.phase === 'pause' ? 'Pause' : 'Travail'}>
  <TimerIcon size={18} weight="duotone" aria-hidden="true" />
  <span class="num">{clock(left)}</span>
  <button
    type="button"
    class="btn"
    aria-label={timer?.running ? 'Pause' : 'Démarrer'}
    onclick={() => void control(timer?.running ? 'pause' : 'start')}
  >
    {#if timer?.running}<PauseIcon size={14} weight="fill" />{:else}<PlayIcon
        size={14}
        weight="fill"
      />{/if}
  </button>
</BarLine>
