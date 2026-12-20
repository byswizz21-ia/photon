// npm run dev:test : lance Photon en dev sur un dossier de données à part (%TEMP%\photon-test),
// sans jamais toucher au vrai Photon ni à ses profils. Le profil « Test » contient les nouveaux
// widgets ; Îlot (en barre en bas, avec quelques widgets), point d'entrée local, notifications
// Windows, barre de jeu et plugins sont activés. Mode debug : clic droit sur l'icône de la zone de notification › Debug.
// Raccourcis : Ctrl+Alt+Espace (Photon), Ctrl+Shift+Espace (barre), pour ne pas voler ceux du
// vrai Photon. Barre de jeu : s'affiche quand le Bloc-notes est au premier plan.
// npm run dev:test -- --reset : repart d'un profil neuf. Autres options : passées à electron-vite.
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// PHOTON_TEST_NAME : autre dossier, pour lancer plusieurs instances de test en même temps.
const dir = join(tmpdir(), process.env.PHOTON_TEST_NAME || 'photon-test')
// Jeton fixe : les scripts de test peuvent appeler http://127.0.0.1:47616 sans le lire.
const TOKEN = 'de'.repeat(32)
const COLUMNS = 12

// [type, largeur, hauteur, réglages] : nouveaux widgets de la 1.6.0, puis ceux qui nourrissent l'îlot.
const WIDGETS = [
  ['agents', 4, 3],
  ['call', 3, 2],
  ['tiles', 4, 2],
  ['quick', 4, 3],
  ['record', 4, 3],
  ['shelf', 4, 4],
  ['winnotify', 4, 5],
  ['calculator', 3, 4],
  ['currency', 3, 3],
  ['airquality', 3, 2, { city: 'Lyon' }],
  ['sunmoon', 4, 2, { city: 'Lyon' }],
  ['progress', 3, 2],
  ['sites', 3, 3],
  ['uptime', 3, 3],
  ['plugin', 3, 2, { plugin: 'compteur', data: {} }],
  ['pomodoro', 3, 2],
  ['countdown', 3, 2],
  ['spotify', 6, 2]
]

// Widgets de la barre (îlot en mode barre) : [type, largeur en px, réglages].
const BAR_WIDGETS = [
  ['clock', 150],
  ['weather', 150, { city: 'Lyon' }],
  ['spotify', 230],
  ['system', 200],
  ['pomodoro', 130]
]

// Rangement simple de gauche à droite, ligne par ligne.
function layout() {
  let x = 0
  let y = 0
  let rowH = 0
  return WIDGETS.map(([type, w, h, settings = {}], i) => {
    if (x + w > COLUMNS) {
      x = 0
      y += rowH
      rowH = 0
    }
    const item = { id: `${type}${i}`, type, x, y, w, h, settings }
    x += w
    rowH = Math.max(rowH, h)
    return item
  })
}

function writeProfile() {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(join(dir, 'profiles'), { recursive: true })
  // Plugin d'exemple du dépôt, pour le widget « Widget externe »
  cpSync(
    fileURLToPath(new URL('../docs/plugin-exemple', import.meta.url)),
    join(dir, 'plugins', 'compteur'),
    {
      recursive: true
    }
  )
  const settings = {
    shortcut: 'Ctrl+Alt+Space',
    barShortcut: 'Ctrl+Shift+Space',
    mode: 'window',
    activeProfile: 'test',
    introSeen: true,
    island: {
      enabled: true,
      screen: 'primary',
      layout: 'dock',
      edge: 'bottom',
      offset: 12,
      taskbar: {
        replace: false,
        pinned: [
          'C:\\Windows\\explorer.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Windows\\System32\\notepad.exe'
        ]
      }
    },
    bridge: { enabled: true, port: 47616, token: TOKEN },
    windowsNotifications: { enabled: true, relay: [] },
    gameBar: { enabled: true, trigger: 'apps', apps: ['notepad.exe'] },
    plugins: true
  }
  const profile = {
    version: 2,
    name: 'Test',
    createdAt: 1,
    theme: null,
    focus: false,
    auto: { apps: [], hours: null },
    widgets: [
      ...layout(),
      ...BAR_WIDGETS.map(([type, width, settings = {}], order) => ({
        id: `bar-${type}`,
        type,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        settings,
        bar: { order, width }
      }))
    ]
  }
  writeFileSync(join(dir, 'settings.json'), JSON.stringify(settings, null, 2))
  writeFileSync(join(dir, 'profiles', 'test.json'), JSON.stringify(profile, null, 2))
  console.log(`[dev:test] profil de test créé dans ${dir}`)
}

if (process.argv.includes('--reset') || !existsSync(join(dir, 'settings.json'))) writeProfile()

// Autres options passées à electron-vite, ex. --remoteDebuggingPort 9622 pour piloter l'app.
const extra = process.argv.slice(2).filter((arg) => arg !== '--reset')
const command = [
  'npx electron-vite dev',
  ...extra,
  '--',
  `--user-data-dir=${dir}`,
  '--photon-debug'
]
const run = spawn(command.join(' '), { stdio: 'inherit', shell: true })
run.on('exit', (code) => process.exit(code ?? 0))
