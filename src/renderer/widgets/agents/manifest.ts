// Widget « Agents » : sessions Claude Code récentes (hooks Notification et Stop relayés par le
// point d'entrée local) : laquelle attend ta réponse, laquelle a fini.
import RobotIcon from 'phosphor-svelte/lib/RobotIcon'
import type { WidgetManifest } from '../types'
import Agents from './Agents.svelte'

export type AgentsSettings = Record<string, never>

const manifest: WidgetManifest<AgentsSettings> = {
  name: 'Agents',
  category: 'dev',
  description: 'Tes sessions Claude Code : qui attend ta réponse, qui a fini.',
  icon: RobotIcon,
  size: { w: 4, h: 3, minW: 3, minH: 2 },
  defaults: {},
  component: Agents
}

export default manifest
