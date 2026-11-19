// Fenêtre de l'îlot (src/main/island.ts) : chargée une fois, ensuite seulement montrée ou cachée.
import { mount } from 'svelte'
import '../app.css'
import Island from './Island.svelte'

mount(Island, { target: document.getElementById('island') as HTMLElement })
