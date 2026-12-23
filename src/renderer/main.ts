import { mount } from 'svelte'
import App from './App.svelte'
import './app.css'
import { LOOP_FPS, capAnimations } from './lib/frames'
import { app } from './state.svelte'

// Chargé une seule fois, au démarrage de Windows : ensuite la fenêtre est seulement affichée/cachée.
Object.assign(app, await window.photon.load())
// Photon caché : chaque boucle (disque, logo) finit son tour, puis plus rien ne bouge.
capAnimations(LOOP_FPS, () => !app.visible)
mount(App, { target: document.getElementById('app') as HTMLElement })
