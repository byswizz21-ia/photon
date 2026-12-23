// Fenêtre de l'îlot (src/main/island.ts) : chargée une fois, ensuite seulement montrée ou cachée.
import { mount } from 'svelte'
import '../app.css'
import './glass.css' // --- glass ---
import './dock.css' // --- dock ---
import { startGlass } from './glass' // --- glass ---
import { LOOP_FPS, capAnimations } from '../lib/frames'
import { app } from '../state.svelte'
import Island from './Island.svelte'

// --- bar --- état de Photon pour les widgets de la barre (ensuite : window.island.onState).
Object.assign(app, await window.photon.load())

startGlass()
// Toujours à l'écran : sans musique ni souris sur la barre, le logo et le titre finissent leur tour
// puis se reposent (chaque image recompose toute la fenêtre).
capAnimations(LOOP_FPS, () => !document.querySelector('.stage.playing, .strip:hover'))
mount(Island, { target: document.getElementById('island') as HTMLElement })
