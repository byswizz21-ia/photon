import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'electron-vite'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Outils natifs (src/main/*.cs, lancés par src/main/native.ts) → out/tools/PhotonTools.exe, avec le
// compilateur C# livré avec Windows (.NET Framework 4, ≈ 0,5 s). Rien à faire si aucun .cs n'a changé.
function nativeTools(): void {
  if (process.platform !== 'win32') return // build de vérification sous Linux : sans outils
  const folder = join(__dirname, 'src/main')
  const sources = readdirSync(folder).filter((name) => name.endsWith('.cs'))
  const exe = join(__dirname, 'out/tools/PhotonTools.exe')
  const newest = Math.max(
    ...[folder, ...sources.map((s) => join(folder, s))].map((p) => statSync(p).mtimeMs)
  )
  if (existsSync(exe)) {
    if (statSync(exe).mtimeMs > newest) return
    renameSync(exe, join(tmpdir(), `PhotonTools-${Date.now()}.exe`)) // peut-être lancé : déplacé (même disque), pas écrasé
  }
  mkdirSync(join(__dirname, 'out/tools'), { recursive: true })
  const csc = join(
    process.env['SystemRoot'] ?? 'C:\\Windows',
    'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
  )
  const options = ['/nologo', '/codepage:65001', '/target:winexe', '/platform:x64', '/optimize+']
  execFileSync(csc, [...options, `/out:${exe}`, ...sources], { cwd: folder, stdio: 'inherit' })
}

export default defineConfig({
  main: { plugins: [{ name: 'photon-native-tools', buildStart: nativeTools }] },
  preload: {
    build: {
      // Préchargements en sandbox : un fichier chacun, sans morceau partagé (island importe index).
      isolatedEntries: true,
      rollupOptions: {
        // player : préchargement des lecteurs de musique cachés (src/main/music.ts)
        // toast : fenêtre des notifications (src/main/toast.ts)
        // island : fenêtre de l'îlot (src/main/island.ts)
        // gamebar : barre de jeu (src/main/gamebar.ts)
        // companion : calques du compagnon (src/main/companion/window.ts)
        input: {
          index: 'src/preload/index.ts',
          player: 'src/preload/player.ts',
          toast: 'src/preload/toast.ts',
          island: 'src/preload/island.ts',
          gamebar: 'src/preload/gamebar.ts',
          recorder: 'src/preload/recorder.ts', // fenêtre cachée de l'enregistrement d'écran
          companion: 'src/preload/companion.ts'
        }
      }
    }
  },
  renderer: {
    plugins: [svelte()],
    build: {
      rollupOptions: {
        // desk : fenêtres des widgets épinglés sur le bureau (src/main/desk.ts)
        input: {
          index: 'src/renderer/index.html',
          toast: 'src/renderer/toast.html',
          island: 'src/renderer/island.html',
          gamebar: 'src/renderer/gamebar.html',
          recorder: 'src/renderer/recorder.html',
          desk: 'src/renderer/desk.html',
          companion: 'src/renderer/companion.html'
        }
      }
    }
  }
})
