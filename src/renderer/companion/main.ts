// Calque du compagnon (src/main/companion/window.ts) : un par écran, chargé une fois.
import { mount } from 'svelte'
import '../app.css'
import Companion from './Companion.svelte'

mount(Companion, { target: document.getElementById('companion') as HTMLElement })
