// Accès rapides (widget Accès rapides) : Wi-Fi, Bluetooth, lumière nocturne, mode d'alimentation,
// économiseur de batterie. Lus et basculés par l'outil natif quick.cs (src/main/native.ts), sans
// droits administrateur ni réseau. Ce que Windows ne laisse pas régler (mode avion, lumière
// nocturne, Ne pas déranger…) ouvre la bonne page des Paramètres.
import { shell } from 'electron'
import type { PowerMode, QuickPage, QuickState, RadioState } from '../shared/api'
import { nativeTool } from './native'
import source from './quick.cs?raw'

const tool = nativeTool(source, 'Photon.Quick')

const PAGES: Record<QuickPage, string> = {
  wifi: 'ms-settings:network-wifi',
  bluetooth: 'ms-settings:bluetooth',
  airplane: 'ms-settings:network-airplanemode',
  night: 'ms-settings:nightlight',
  power: 'ms-settings:powersleep',
  saver: 'ms-settings:batterysaver',
  dnd: 'ms-settings:notifications'
}

const RADIO: RadioState[] = ['on', 'off', 'none']
const POWER: PowerMode[] = ['eco', 'balanced', 'perf', 'other']
const pick = <T extends string>(list: T[], value: unknown): T | null =>
  list.find((item) => item === value) ?? null
const bool = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null)

// Réponse de quick.cs ; null si illisible ou en erreur.
export function parseQuick(line: string | null): QuickState | null {
  try {
    const raw = JSON.parse(line ?? 'null') as Record<string, unknown> | null
    if (!raw || typeof raw !== 'object' || 'error' in raw) {
      if (raw) console.warn('[photon] accès rapides :', raw['error'])
      return null
    }
    return {
      wifi: pick(RADIO, raw['wifi']),
      bluetooth: pick(RADIO, raw['bluetooth']),
      night: bool(raw['night']),
      power: pick(POWER, raw['power']),
      saver: bool(raw['saver'])
    }
  } catch {
    return null
  }
}

export const quickState = async (): Promise<QuickState | null> =>
  parseQuick(await tool.send('state'))

export async function quickRadio(radio: unknown, on: unknown): Promise<QuickState | null> {
  if ((radio !== 'wifi' && radio !== 'bluetooth') || typeof on !== 'boolean') return quickState()
  return parseQuick(await tool.send(`radio ${radio} ${on ? 'on' : 'off'}`))
}

export async function quickPower(mode: unknown): Promise<QuickState | null> {
  if (mode !== 'eco' && mode !== 'balanced' && mode !== 'perf') return quickState()
  return parseQuick(await tool.send(`power ${mode}`))
}

// Page des Paramètres de Windows (liste fixe, rien d'autre ne peut être ouvert).
export function quickOpen(page: unknown): boolean {
  if (typeof page !== 'string' || !Object.hasOwn(PAGES, page)) return false
  void shell.openExternal(PAGES[page as QuickPage])
  return true
}
