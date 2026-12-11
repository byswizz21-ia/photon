// Widget « Système » : charge CPU, RAM, GPU et températures, sans réglage.
import CpuIcon from 'phosphor-svelte/lib/CpuIcon'
import type { WidgetManifest } from '../types'
import System from './System.svelte'
import BarSystem from './BarSystem.svelte'

export type SystemSettings = Record<string, never>

const manifest: WidgetManifest<SystemSettings> = {
  name: 'Système',
  category: 'system',
  description: 'Charge CPU, RAM, GPU et températures.',
  icon: CpuIcon,
  size: { w: 3, h: 2, minW: 2, minH: 1 },
  defaults: {},
  component: System,
  bar: { width: 200, component: BarSystem } // capsule de la barre
}

export default manifest
