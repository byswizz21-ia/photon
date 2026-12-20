import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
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
