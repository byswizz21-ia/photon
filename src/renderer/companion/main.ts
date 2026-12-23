// Calque du compagnon (src/main/companion/window.ts) : un par écran, chargé une fois.
import { mount } from 'svelte'
import '../app.css'
import { capAnimations } from '../lib/frames'
import Companion from './Companion.svelte'

capAnimations()
mount(Companion, { target: document.getElementById('companion') as HTMLElement })
