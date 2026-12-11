// Mode debug : sous-menu « Debug » de la zone de notification qui simule ce qui est dur à
// provoquer à la main (pop-ups système, alertes Claude Code, micro coupé, activités de l'îlot).
// Présent en dev (npm run dev, npm run dev:test) ; dans l'app installée, seulement lancée avec --photon-debug.
import { app, BrowserWindow, shell, type MenuItemConstructorOptions } from 'electron'
import { defaultHud, hudActivity, type HudEvent, type PowerState } from '../shared/hud'
import type { HookEvent } from '../shared/bridge'
import { onHook } from './agents'
import { announce, withdraw } from './announce'
import { toggleGameBar } from './gamebar'
import { hideIslandActivity, showIslandActivity } from './island'
import { detachPlayer } from './islandActions'
import { simulateIslandMusic, stopIslandMusicSimulation } from './islandMusic'
import { notifyTest } from './notify'
import { simulateWave } from './wave' // --- wave ---
import { debugHideBar, debugPreview, debugShowBar, rescue } from './taskbar' // --- taskbar ---

// --- bar ---
import { BAR_HEIGHT, MAX_BAR } from '../shared/bar'
import type { IslandSettings, Settings } from '../shared/model'
import { data } from './data'
import { send } from './window'

// --- bar ---
type Update = (patch: Partial<Settings>) => void

// Barre : bascules de forme, bord et hauteur, widgets d'exemple, widget qui plante.
function barItems(update: Update): MenuItemConstructorOptions[] {
  const island = (patch: Partial<IslandSettings>): void =>
    update({ island: { ...data.settings.island, enabled: true, ...patch } })
  const add = (type: string, settings?: Record<string, unknown>): void =>
    send('photon:barPatch', { kind: 'add', type, at: MAX_BAR, ...(settings && { settings }) })
  const heights = [BAR_HEIGHT.min, BAR_HEIGHT.default, BAR_HEIGHT.max]
  return [
    {
      label: 'Barre : basculer îlot / barre',
      click: () => island({ layout: data.settings.island.layout === 'bar' ? 'island' : 'bar' })
    },
    {
      label: 'Barre : bord haut / bas',
      click: () => island({ edge: data.settings.island.edge === 'top' ? 'bottom' : 'top' })
    },
    {
      label: 'Barre : hauteur suivante (40, 56, 80 px)',
      click: () => {
        const next = heights.find((h) => h > data.settings.island.height) ?? heights[0]
        island({ height: next })
      }
    },
    {
      label: "Barre : ajouter des widgets d'exemple",
      click: () => {
        add('clock')
        add('weather', { city: 'Lyon' })
        add('spotify')
        add('system')
        add('volume')
      }
    },
    // Réglage lu par src/renderer/island/BarCapsule.svelte : l'erreur reste dans sa capsule.
    {
      label: 'Barre : ajouter un widget qui plante',
      click: () => add('network', { debugCrash: true })
    }
  ]
}

export const debugEnabled = (): boolean =>
  !app.isPackaged || process.argv.includes('--photon-debug')

// Pop-up système tel que hud.ts le montrerait (tous les pop-ups cochés).
function hud(event: HudEvent, previous: PowerState | null = null): void {
  const activity = hudActivity(event, defaultHud(), previous)
  if (activity && !showIslandActivity(activity)) console.warn('[debug] îlot désactivé ou caché')
}

const power = (ac: boolean, percent: number): PowerState => ({
  type: 'power',
  ac,
  percent,
  battery: true
})

// Activité dont la barre se remplit en 3 s (même id : mises à jour de la même carte).
function progress(): void {
  let step = 0
  const timer = setInterval(() => {
    step++
    showIslandActivity({
      id: 'debug-progress',
      kind: 'debug',
      title: 'Téléchargement',
      body: `${step * 10} %`,
      icon: '⬇',
      progress: step / 10
    })
    if (step === 10) clearInterval(timer)
  }, 300)
}

// Session Claude Code fictive : même chemin que les hooks reçus par POST /claude.
function claude(event: HookEvent['event'], type = '', message = ''): void {
  onHook({ session: 'debug-session', folder: 'ergo-app', event, type, message })
}

export function debugMenu(update?: Update): MenuItemConstructorOptions[] {
  if (!debugEnabled()) return []
  const items: MenuItemConstructorOptions[] = [
    {
      label: 'Debug',
      submenu: [
        {
          label: 'Îlot',
          submenu: [
            {
              label: 'Activité simple (4 s)',
              click: () =>
                showIslandActivity({ kind: 'debug', title: 'Activité de test', icon: '🧪' })
            },
            { label: 'Barre de progression', click: progress },
            {
              label: 'Activité collante',
              click: () =>
                showIslandActivity({
                  id: 'debug-sticky',
                  kind: 'debug',
                  title: 'Reste affichée',
                  body: 'Debug › Îlot › Retirer',
                  sticky: true
                })
            },
            { label: 'Retirer la collante', click: () => hideIslandActivity('debug-sticky') },
            // --- wave ---
            { label: 'Onde : simuler la musique (10 s)', click: () => simulateWave() },
            { label: 'Onde : son réel du PC (10 s)', click: () => simulateWave(false) },
            // --- actions ---
            // Sans musique en cours : ce que fait le bouton « Poser sur le bureau » de la carte.
            {
              label: 'Poser le lecteur Spotify sur le bureau',
              click: () => detachPlayer('spotify')
            },
            { label: 'Poser le lecteur Deezer sur le bureau', click: () => detachPlayer('deezer') },
            // --- music ---
            {
              label: 'Musique : simuler un morceau (pochette + paroles)',
              click: simulateIslandMusic
            },
            { label: 'Musique : arrêter la simulation', click: stopIslandMusicSimulation },
            // --- bar ---
            ...(update ? barItems(update) : [])
          ]
        },
        // --- taskbar ---
        {
          label: 'Barre des tâches',
          submenu: [
            { label: 'Barre Windows : cacher 5 s puis rétablir', click: () => debugHideBar(5000) },
            { label: 'Barre Windows : rétablir maintenant', click: debugShowBar },
            { label: 'Raccourci de secours (Ctrl+Alt+Maj+R)', click: rescue },
            {
              label: "Apps dans l'îlot sans cacher la barre Windows (bascule)",
              click: debugPreview
            }
          ]
        },
        {
          label: 'Pop-ups système',
          submenu: [
            { label: 'Volume 40 %', click: () => hud({ type: 'volume', level: 40, muted: false }) },
            { label: 'Son coupé', click: () => hud({ type: 'volume', level: 40, muted: true }) },
            { label: 'Luminosité 70 %', click: () => hud({ type: 'brightness', level: 70 }) },
            {
              label: 'Sortie audio changée',
              click: () => hud({ type: 'device', name: 'Casque (Debug)' })
            },
            { label: 'Chargeur branché', click: () => hud(power(true, 55), power(false, 55)) },
            { label: 'Chargeur débranché', click: () => hud(power(false, 55), power(true, 55)) },
            { label: 'Batterie faible 10 %', click: () => hud(power(false, 10), power(false, 11)) },
            {
              label: 'Verr. Maj activé',
              click: () => hud({ type: 'lock', key: 'caps', on: true })
            },
            {
              label: 'Verr. Num désactivé',
              click: () => hud({ type: 'lock', key: 'num', on: false })
            }
          ]
        },
        {
          label: 'Claude Code',
          submenu: [
            { label: 'Session : au travail', click: () => claude('UserPromptSubmit') },
            {
              label: 'Session : demande un accord',
              click: () =>
                claude('Notification', 'permission_prompt', 'Claude veut lancer npm test')
            },
            { label: 'Session : a fini', click: () => claude('Stop') },
            { label: 'Session : fermée', click: () => claude('SessionEnd') }
          ]
        },
        {
          label: 'Annonces',
          submenu: [
            { label: 'Notification de test', click: notifyTest },
            {
              label: 'Message du point d’entrée',
              click: () => announce('bridge', { title: 'Script fini', body: 'build OK en 42 s' })
            },
            {
              label: 'Micro coupé (collant)',
              click: () =>
                announce('call', { title: 'Micro coupé', sticky: true, key: 'debug-mic' })
            },
            { label: 'Retirer « Micro coupé »', click: () => withdraw('debug-mic') }
          ]
        },
        {
          label: 'Barre de jeu : afficher / cacher (activée dans les réglages)',
          click: toggleGameBar
        },
        {
          label: 'Outils',
          submenu: [
            {
              label: 'Ouvrir le dossier de données',
              click: () => void shell.openPath(app.getPath('userData'))
            },
            {
              label: 'DevTools de toutes les fenêtres',
              click: () => {
                for (const win of BrowserWindow.getAllWindows())
                  if (!win.isDestroyed()) win.webContents.openDevTools({ mode: 'detach' })
              }
            }
          ]
        }
      ]
    },
    { type: 'separator' }
  ]
  // Aussi joignable par l'inspecteur du process principal (tests automatisés).
  Object.assign(globalThis, { photonDebug: items[0]?.submenu })
  return items
}
