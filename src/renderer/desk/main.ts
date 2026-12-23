// Fenêtre d'un widget épinglé sur le bureau (src/main/desk.ts) : chargée une fois, elle affiche
// le widget que Windows lui confie, avec le même composant que dans Photon.
import { mount } from 'svelte'
import '../app.css'
import { capAnimations } from '../lib/frames'
import { app } from '../state.svelte'
import Desk from './Desk.svelte'

Object.assign(app, await window.photon.load(), { desk: true })
capAnimations()
mount(Desk, { target: document.getElementById('desk') as HTMLElement })
