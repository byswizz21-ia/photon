// Fenêtre de l'îlot (src/main/island.ts) : chargée une fois, ensuite seulement montrée ou cachée.
import { mount } from 'svelte'
import '../app.css'
import { app } from '../state.svelte'
import Island from './Island.svelte'

// --- bar --- état de Photon pour les widgets de la barre (ensuite : window.island.onState).
Object.assign(app, await window.photon.load())

mount(Island, { target: document.getElementById('island') as HTMLElement })
