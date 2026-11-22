<script lang="ts">
  // Tuiles : clic = bascule (Wi-Fi, Bluetooth, mode d'alimentation) ou page des Paramètres ;
  // clic droit = page des Paramètres. État relu à l'ouverture de Photon puis toutes les 5 s.
  import AirplaneIcon from 'phosphor-svelte/lib/AirplaneIcon'
  import BatteryChargingIcon from 'phosphor-svelte/lib/BatteryChargingIcon'
  import BellSlashIcon from 'phosphor-svelte/lib/BellSlashIcon'
  import BluetoothIcon from 'phosphor-svelte/lib/BluetoothIcon'
  import GaugeIcon from 'phosphor-svelte/lib/GaugeIcon'
  import MoonIcon from 'phosphor-svelte/lib/MoonIcon'
  import WifiHighIcon from 'phosphor-svelte/lib/WifiHighIcon'
  import type { Component } from 'svelte'
  import type { PowerMode, QuickPage, QuickState, RadioState } from '../../../shared/api'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { QuickSettings } from './manifest'

  // Aucun réglage : props déclarées pour le type seulement (voir System.svelte).
  let { preview }: WidgetProps<QuickSettings> = $props()

  let current = $state<QuickState | null>(null)
  let busy = $state(false)

  pollWhileVisible(async () => {
    if (!busy) current = await window.photon.quickState()
  }, 5_000)

  const NEXT_POWER: Record<PowerMode, Exclude<PowerMode, 'other'>> = {
    eco: 'balanced',
    balanced: 'perf',
    perf: 'eco',
    other: 'balanced'
  }
  const POWER_LABEL: Record<PowerMode, string> = {
    eco: 'Économie',
    balanced: 'Équilibré',
    perf: 'Performances',
    other: 'Personnalisé'
  }
  const radioLabel = (radio: RadioState | null | undefined): string =>
    radio === 'on' ? 'Activé' : radio === 'off' ? 'Désactivé' : 'Indisponible'
  const onOff = (value: boolean | null | undefined): string =>
    value === true ? 'Activée' : value === false ? 'Désactivée' : ''

  interface Tile {
    page: QuickPage
    name: string
    icon: Component
    status: string
    on: boolean
    run: (() => Promise<QuickState | null>) | null // null : ouvre les Paramètres
  }

  function radioTile(page: 'wifi' | 'bluetooth', name: string, icon: Component): Tile {
    const radio = current?.[page]
    const usable = radio === 'on' || radio === 'off'
    return {
      page,
      name,
      icon,
      status: radioLabel(radio),
      on: radio === 'on',
      run: usable ? () => window.photon.quickRadio(page, radio !== 'on') : null
    }
  }

  const tiles = $derived.by((): Tile[] => {
    const power = current?.power ?? null
    const list: Tile[] = [
      radioTile('wifi', 'Wi-Fi', WifiHighIcon),
      radioTile('bluetooth', 'Bluetooth', BluetoothIcon),
      {
        page: 'airplane',
        name: 'Mode avion',
        icon: AirplaneIcon,
        status: '',
        on: false,
        run: null
      },
      {
        page: 'night',
        name: 'Lumière nocturne',
        icon: MoonIcon,
        status: onOff(current?.night),
        on: current?.night === true,
        run: null
      },
      {
        page: 'power',
        name: 'Alimentation',
        icon: GaugeIcon,
        status: power ? POWER_LABEL[power] : '',
        on: power === 'perf',
        run: power ? () => window.photon.quickPower(NEXT_POWER[power]) : null
      },
      {
        page: 'dnd',
        name: 'Ne pas déranger',
        icon: BellSlashIcon,
        status: '',
        on: false,
        run: null
      }
    ]
    // Économiseur : seulement sur un PC à batterie.
    if (current?.saver != null) {
      list.splice(5, 0, {
        page: 'saver',
        name: 'Économiseur',
        icon: BatteryChargingIcon,
        status: onOff(current.saver),
        on: current.saver,
        run: null
      })
    }
    return list
  })

  async function press(tile: Tile): Promise<void> {
    if (preview || busy) return
    if (!tile.run) return window.photon.quickOpen(tile.page)
    busy = true
    try {
      current = (await tile.run()) ?? current
    } finally {
      busy = false
    }
  }

  function settings(event: MouseEvent, tile: Tile): void {
    event.preventDefault()
    if (!preview) window.photon.quickOpen(tile.page)
  }
</script>

<div class="w-body">
  <span class="w-label">Accès rapides</span>
  <div class="grid" data-no-drag>
    {#each tiles as tile (tile.page)}
      <button
        type="button"
        class="tile"
        class:on={tile.on}
        aria-pressed={tile.run ? tile.on : undefined}
        disabled={busy}
        title={tile.run ? 'Clic droit : Paramètres' : 'Ouvrir les Paramètres'}
        onclick={() => void press(tile)}
        oncontextmenu={(event) => settings(event, tile)}
      >
        <tile.icon size={18} weight={tile.on ? 'fill' : 'regular'} />
        <span class="name">{tile.name}</span>
        {#if tile.status}<span class="status">{tile.status}</span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    grid-auto-rows: minmax(56px, 1fr);
    gap: 6px;
    overflow-y: auto;
  }

  .tile {
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    padding: 8px 10px;
    border: 0;
    border-radius: var(--radius-input);
    background: var(--white-5);
    color: var(--text-muted);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: opacity var(--dur-fast) var(--ease-out);
  }

  .tile:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .tile.on {
    background: var(--surface-accent-soft);
    color: var(--accent);
  }

  .tile:disabled {
    opacity: 0.6;
    cursor: progress;
  }

  .name,
  .status {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name {
    font-size: var(--text-13);
  }

  .status {
    font-size: var(--text-12);
    color: var(--text-faint);
  }

  .tile:focus-visible {
    outline: var(--focus-ring);
    outline-offset: -2px;
  }
</style>
