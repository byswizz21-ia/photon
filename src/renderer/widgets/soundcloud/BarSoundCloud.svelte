<script lang="ts">
  // SoundCloud dans la barre : lecteur compact commun (lib/music/BarMusic.svelte).
  import BarMusic from '../../lib/music/BarMusic.svelte'
  import type { MusicSettings } from '../../lib/MusicPlayer.svelte'
  import type { WidgetProps } from '../types'

  // Props déclarées pour le type du manifest, sans être lues.
  // eslint-disable-next-line no-empty-pattern
  let {}: WidgetProps<MusicSettings> = $props()
</script>

<BarMusic service="soundcloud" />
