import { mount } from 'svelte'
import App from './App.svelte'
import './app.css'
import { capAnimations } from './lib/frames'
import { app } from './state.svelte'

// Chargé une seule fois, au démarrage de Windows : ensuite la fenêtre est seulement affichée/cachée.
Object.assign(app, await window.photon.load())
capAnimations()
mount(App, { target: document.getElementById('app') as HTMLElement })
