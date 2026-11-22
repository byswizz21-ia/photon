import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  preload: {
    build: {
      rollupOptions: {
        // player : préchargement des lecteurs de musique cachés (src/main/music.ts)
        // toast : fenêtre des notifications (src/main/toast.ts)
        input: {
          index: 'src/preload/index.ts',
          player: 'src/preload/player.ts',
          toast: 'src/preload/toast.ts'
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
          desk: 'src/renderer/desk.html'
        }
      }
    }
  }
})
