// Fenêtre de l'îlot (src/main/island.ts) : chargée une fois, ensuite seulement montrée ou cachée.
import { mount } from 'svelte'
import '../app.css'
import './glass.css' // --- glass ---
import { startGlass } from './glass' // --- glass ---
import Island from './Island.svelte'

startGlass()
mount(Island, { target: document.getElementById('island') as HTMLElement })
