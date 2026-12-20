// Widget « Notifications » : les notifications Windows des autres apps (Discord, mails,
// navigateur…), groupées par app. Lues sur le PC, gardées en mémoire (src/main/winnotify.ts).
import BellRingingIcon from 'phosphor-svelte/lib/BellRingingIcon'
import type { WidgetManifest } from '../types'
import WinNotify from './WinNotify.svelte'

export type WinNotifySettings = {
  hidden: string[] // AUMID des apps masquées dans ce widget
  alsoWindows: boolean // effacer retire aussi la notification du centre de Windows
}

const manifest: WidgetManifest<WinNotifySettings> = {
  name: 'Notifications',
  category: 'system',
  description: 'Les notifications Windows des autres apps, groupées par app.',
  icon: BellRingingIcon,
  size: { w: 4, h: 5, minW: 3, minH: 2 },
  defaults: { hidden: [], alsoWindows: false },
  component: WinNotify
}

export default manifest
