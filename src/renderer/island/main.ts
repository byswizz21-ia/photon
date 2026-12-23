// Fenêtre de l'îlot (src/main/island.ts) : chargée une fois, ensuite seulement montrée ou cachée.
import { mount } from 'svelte'
import '../app.css'
import './glass.css' // --- glass ---
import './dock.css' // --- dock ---
import { startGlass } from './glass' // --- glass ---
import { capAnimations } from '../lib/frames'
import { app } from '../state.svelte'
import Island from './Island.svelte'

// --- bar --- état de Photon pour les widgets de la barre (ensuite : window.island.onState).
Object.assign(app, await window.photon.load())

startGlass()
capAnimations()
mount(Island, { target: document.getElementById('island') as HTMLElement })
