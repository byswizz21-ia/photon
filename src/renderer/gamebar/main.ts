// Fenêtre de la barre de jeu (src/main/gamebar.ts) : créée quand la fonction est activée.
import { mount } from 'svelte'
import '../app.css'
import GameBar from './GameBar.svelte'

mount(GameBar, { target: document.getElementById('gamebar') as HTMLElement })
