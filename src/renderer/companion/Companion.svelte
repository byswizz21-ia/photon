<script lang="ts">
  // Calque du compagnon sur un écran : petit canvas qui suit le corps (translate3d), boucle
  // d'images cadencée par frameRate, souris captée seulement sur le corps, le menu et la bulle.
  // Seul le calque propriétaire du corps anime et montre la bulle ; il passe le corps au voisin
  // quand il sort de son écran. V5 : casque et danse quand la musique de Photon joue (une seule
  // oreille, dans le calque du corps).
  import { prefersReducedMotion } from 'svelte/motion'
  import type {
    BodySnapshot,
    CompanionBubble,
    CompanionGesture,
    CompanionLayer,
    CompanionWear,
    CompanionWorld
  } from '../../shared/api'
  import { COMPANION_SIZES, type Bounds } from '../../shared/model'
  import {
    attend,
    createBody,
    drag,
    figure,
    frameRate,
    REST_FPS,
    gesture,
    grab,
    haloBox,
    hide,
    hitTest,
    listen,
    pet,
    release,
    report,
    setEmotion,
    sleep,
    snapshot,
    step,
    startTag,
    summon,
    tagged,
    type Body,
    type Emotion,
    type Fps
  } from './behavior'
  import { nextFrame } from '../lib/frames'
  import { fontStack } from '../theme/apply.svelte'
  import Bubble from './Bubble.svelte'
  import { bubbleEmotion, bubbleLimits, placeBubble, type BubbleSide } from './bubble'
  import { createDance, dance, danceRate, grooveBounds, type DanceEvents } from './dance'
  import { drawFigure } from './draw'
  import { readPalette } from './palette'
  import Guide from './Guide.svelte'
  import { guideAvoid, guideMarks } from './guide'
  import Halo from './Halo.svelte'
  import { pickHop } from './hop'
  import { createWardrobe, dress, outfitFor, outfitRate } from './outfit'
  import { startEar, type Ear, type EarSource } from './listen'
  import { createRhythm, hears } from './rhythm'
  import Menu, { type MenuAction } from './Menu.svelte'
  import type { CompanionMaterial, CompanionSkin } from '../../shared/model'
  import type { Figure, Palette } from './pose'
  import Shockwave from './Shockwave.svelte'
  import { TUNING } from './tuning'
  import { FX_REACH } from './fx'
  import { SKIN_REACH } from './skins'
  import { createToy, reactionTo, watchCursor } from './play'

  const START_SPAN = 5 // côté du canvas au départ, en diamètres
  const GROW = 64 // le canvas grandit par paliers (px), jamais rétréci d'une image à l'autre
  const HALO = 2.3 // rayon du halo en R (draw.ts)
  const Z_RIGHT = 1.8 // « z » du sommeil : débord à droite et en haut, en R
  const Z_UP = 2.5
  const STILL_PX = 0.08 // respiration : en dessous, l'image est la même à l'œil
  const OUTFIT = 2.6 // accessoire : débord depuis le centre, en R (il tombe d'en haut)
  const PAD = 2 // px : anticrénelage et trait de l'anneau
  const HIDE_MS = 3_600_000 // « Se cacher 1 h »
  const SLOW = 1.5 // image perdue : écart > 1,5 × l'intervalle à 60 images/s
  const LOG_MS = 10_000
  const CLICK_PX = 4 // appui sur le corps : au-delà, c'est un glisser
  const CLOSE_MS = 8000 // bulle fermée seule après une réponse (SPEC › Parole › Fermeture)
  const OWN_MS = 15_000 // phrase dite de lui-même : le temps de la voir et d'y répondre
  const AUTO_OPEN_MS = 1500 // ouverture juste après la fin d'une réponse : celle du main (Discrétion)

  let canvas: HTMLCanvasElement
  let stage: HTMLDivElement
  let ctx: CanvasRenderingContext2D | null = null

  let layer = $state.raw<CompanionLayer | null>(null)
  let world: CompanionWorld | null = null
  let size: number = COMPANION_SIZES.medium[1]
  let lookReduce = $state(false)
  let material: CompanionMaterial = 'glass' // matière du corps (réglage)
  let skin: CompanionSkin | null = null // forme du corps (réglage), null : pas encore reçue
  let wear: CompanionWear | null = null // lunettes ou béret selon l'app active
  const toy = createToy() // jeux de souris
  let reacting: Emotion | null = null // réaction à un mot doux, laissée finir
  let roam = false // se balade de lui-même (réglage)
  let palette: Palette = { accent: '', eyes: '', warn: '', error: '', z: '' }
  let font = ''
  let dpr = 1
  let box = { width: 0, height: 0 } // taille du canvas en px CSS

  let owned = false // ce calque a le corps (ou l'attend : monde pas encore reçu)
  let incoming: BodySnapshot | null = null
  let body: Body | null = null
  let sent: { state: string; perch: string | null } | null = null // dernier report envoyé

  let cancel: (() => void) | null = null // image demandée
  let rate: Fps = 0 // cadence décidée à l'image précédente
  let last = 0 // horloge de la dernière image
  let drawnSy = 0 // étirement vertical de la dernière image dessinée
  let dirty = false // à redessiner même à l'arrêt (look changé, corps arrivé)

  let mouse: { x: number; y: number; at: number } | null = null // curseur global, Date.now()
  let hovering = $state(false) // le calque capte les clics
  let overBody = $state(false) // curseur sur le corps (main ouverte)
  let overBubble = $state(false) // curseur sur la bulle (elle ne se ferme pas seule)
  let dragging = $state<number | null>(null) // pointerId du geste en cours (appui ou glisser)
  let press: { id: number; x: number; y: number } | null = null // appui pas encore glissé
  let menu = $state<{ x: number; y: number } | null>(null)
  let halo = $state<{ box: Bounds; id: number } | null>(null) // geste « montrer » en cours

  // V5 · musique : casque, danse, oreille (capture du son du PC, analysée ici, rien enregistré).
  let music = false // un lecteur de Photon joue (main : réglage groove compris)
  let mic = $state(false) // mode écoute : micro écouté en permanence (main : réglage mic)
  let ear: Ear | null = null
  let hearing = false // startEar en cours : jamais deux demandes à la fois
  let deaf: EarSource | null = null // source refusée : pas redemandée avant que tout s'arrête
  let rhythm = createRhythm() // mode écoute : le micro entend-il de la musique ?
  let heard = false // musique reconnue au micro : casque et danse comme pour celle de Photon
  let groove = createDance()
  const wardrobe = createWardrobe() // toque, loupe, bonnet
  let shock = $state<{ x: number; y: number; from: number; id: number } | null>(null) // drop

  // Bulle : état du processus principal, montrée ici seulement si ce calque a le corps.
  let bubble = $state.raw<CompanionBubble | null>(null)
  let shown = $state(false)
  let bubbleView = $state<ReturnType<typeof Bubble>>()
  let bubbleBox: { x: number; y: number; width: number; height: number } | null = null
  let side: BubbleSide | null = null
  let draft = $state('') // gardé quand la bulle se ferme
  let closing = $state(false) // réponse finie : fermeture dans 8 s si rien ne la retient
  let endedAt = 0
  // Mode prof : repères de l'étape, montrés avec la bulle, retirés pendant la vérification.
  const guide = $derived(shown && bubble?.guide && !bubble.guide.checking ? bubble.guide : null)
  const avoid = $derived(guide && layer ? guideAvoid(guideMarks(guide.marks, layer.area)) : [])
  const limits = $derived(
    bubbleLimits(layer?.area ?? { width: window.innerWidth, height: window.innerHeight })
  )

  let frames = 0 // métrique : images à 60/s et images perdues
  let lost = 0

  // Horloge commune aux calques (Date.now) : hiddenUntil passe d'un processus à l'autre.
  const clock = (): number => performance.timeOrigin + performance.now()
  const reduced = (): boolean => lookReduce || prefersReducedMotion.current

  $effect(() => {
    document.documentElement.toggleAttribute('data-reduce-motion', reduced())
  })

  // Mouvement réduit activé : l'oreille s'arrête tout de suite, même boucle arrêtée.
  $effect(() => {
    if (reduced()) syncEar()
  })

  // Fermeture seule : 8 s après la fin d'une réponse ou l'arrivée d'une annonce, souris hors de la
  // bulle et champ vide (une annonce cache le champ : il ne la retient pas).
  $effect(() => {
    if (!closing || !shown || overBubble || bubble?.approval || bubble?.guide) return
    if (!bubble?.announce && (draft.trim() || bubble?.busy)) return
    const timer = setTimeout(
      () => {
        closing = false
        window.companion.open(false)
      },
      bubble?.announce?.own ? OWN_MS : CLOSE_MS
    )
    return () => clearTimeout(timer)
  })

  $effect(() => {
    ctx = canvas.getContext('2d')
    readTokens()
    resetBox()
    const api = window.companion
    const offs = [
      api.onLayer((next) => (layer = next)),
      api.onWorld((next) => {
        // Rien n'a bougé : l'image suivante du repos suffit pour le lire.
        const still = JSON.stringify(next.platforms) === JSON.stringify(world?.platforms)
        world = next
        adopt()
        if (!still || !cancel) kick()
      }),
      api.onLook((look) => {
        const style = document.documentElement.style
        if (look.accent) style.setProperty('--accent', look.accent)
        if (look.onAccent) style.setProperty('--on-accent', look.onAccent)
        // Thème de Photon : arrondis, police, graisse et taille du texte de la bulle et du menu.
        if (look.radius !== undefined) style.setProperty('--radius', `${look.radius}px`)
        if (look.font !== undefined) style.setProperty('--font-sans', fontStack(look.font))
        if (look.weight !== undefined) style.setProperty('--weight-shift', String(look.weight))
        if (look.scale !== undefined) style.setProperty('--font-scale', String(look.scale))
        lookReduce = look.reduceMotion
        roam = look.roam
        material = look.material
        // Nouveau skin choisi : un salto pour le montrer.
        if (skin && skin !== look.skin && body?.state === 'perched' && !reduced())
          setEmotion(body, 'flip', clock())
        skin = look.skin
        wear = look.wear
        if (look.size !== size) {
          size = look.size
          resetBox()
        }
        readTokens()
        dirty = true
        kick()
      }),
      api.onHandoff((snap) => {
        stop()
        owned = true
        incoming = snap
        adopt()
      }),
      api.onLeave(stop),
      api.onBubble(receiveBubble),
      api.onSummon(() => {
        const at = pointer()
        if (!body || !at) return
        summon(body, at.x, at.y, clock())
        if (document.hasFocus()) bubbleView?.focusField() // bulle déjà ouverte : on écrit
        sync()
        kick()
      }),
      api.onGesture(act),
      api.onMusic((next) => {
        music = next.playing
        mic = next.mic
        if (!music && !mic) deaf = null
        syncEar()
        dirty = true // casque qui tombe ou s'envole, même endormi
        kick()
      })
    ]
    const timer = setInterval(logFrames, LOG_MS)
    return () => {
      offs.forEach((off) => off())
      clearInterval(timer)
      cancel?.()
      ear?.stop()
      ear = null
    }
  })

  // Couleurs et police par les tokens (accent du thème déjà posé sur la racine).
  function readTokens(): void {
    palette = readPalette(document.documentElement)
    font = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim()
  }

  function resetBox(): void {
    const side = Math.ceil((START_SPAN * size) / GROW) * GROW
    setBox(side, side)
  }

  function setBox(width: number, height: number): void {
    dpr = window.devicePixelRatio || 1
    box = { width, height }
    canvas.width = Math.ceil(width * dpr)
    canvas.height = Math.ceil(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
  }

  // Le corps arrive : créé dès qu'un monde est connu.
  function adopt(): void {
    if (!owned || body || !world) return
    body = createBody(incoming, world, size, clock(), reduced())
    incoming = null
    groove = createDance()
    sent = null
    last = 0
    rate = 60
    dirty = true
    if (bubble) {
      listen(body, bubble.open, clock())
      feel(null, bubble)
    }
    refreshBubble()
    sync()
    kick()
  }

  // Le corps n'est plus ici : plus d'image, plus de clics captés.
  function stop(): void {
    owned = false
    body = null
    incoming = null
    syncEar() // plus voulue : arrêtée
    shock = null
    cancel?.()
    cancel = null
    rate = 0
    ctx?.setTransform(1, 0, 0, 1, 0, 0)
    ctx?.clearRect(0, 0, canvas.width, canvas.height)
    dragging = null
    press = null
    menu = null
    refreshBubble()
    overBody = false
    setHover(false)
  }

  // Relance la boucle (monde, look, geste, corps arrivé) ; sans effet si elle tourne déjà, sauf au
  // ralenti du repos : l'image suivante est avancée.
  function kick(): void {
    if (!body || (cancel && rate !== REST_FPS)) return
    if (cancel) {
      cancel()
      rate = 30
      cancel = nextFrame(frame, last - performance.timeOrigin, rate)
    } else cancel = nextFrame(frame, 0, 60)
  }

  function frame(time: number): void {
    cancel = null
    if (!body || !world || !layer) return
    const now = performance.timeOrigin + time
    const gap = now - last
    if (rate === 60 && last > 0) {
      frames++
      if (gap > (SLOW * 1000) / 60) lost++
    }
    const before = body.state
    const dt = last > 0 ? Math.min(gap / 1000, 0.05) : 0
    step(body, {
      now,
      dt,
      world,
      pointer: pointer(),
      diameter: size,
      reduced: reduced(),
      roam: roam && !menu && !music && !heard && dragging === null
    })
    sync()
    if (leaves()) return
    if (menu && body.state === 'hidden') closeMenu()
    refreshBubble()
    if (shown) placeHere()
    syncEar()
    // Survol à jour même si c'est le corps qui part sous un curseur immobile.
    const at = pointer()
    if (!menu && dragging === null && at) hoverAt(at)
    // Endormi ou caché sans changement : calcul seul, aucune image.
    const rest = !dirty && rate === REST_FPS && frameRate(body, now) === REST_FPS
    const events = rate > 0 || body.state !== before || dirty ? paint(now, dt, rest) : null
    dirty = false
    last = now
    if (events) onDance(events)
    if (!body) return
    // Oreille ouverte, même sans danse (mode écoute, endormi) : 30 images/s au moins pour entendre.
    // Sans oreille (refusée, mouvement réduit) : cadence habituelle.
    rate = Math.max(
      frameRate(body, now),
      danceRate(groove),
      outfitRate(wardrobe),
      ear ? 30 : 0
    ) as Fps
    if (rate > 0) cancel = nextFrame(frame, time, rate)
  }

  // Dessin limité au canvas, posé sur la figure et calé sur les pixels de l'écran. rest : seule la
  // respiration bouge ; presque arrêtée en haut et en bas, elle ne redessine rien.
  function paint(now: number, dt: number, rest: boolean): DanceEvents | null {
    if (!body || !layer || !ctx) return null
    const fig = figure(body, now, size, reduced())
    if (rest && Math.abs(fig.pose.sy - drawnSy) * size < STILL_PX) return null
    drawnSy = fig.pose.sy
    const frame = ear ? ear.read(now) : null
    heard = frame !== null && ear?.source === 'mic' && hears(rhythm, frame, now)
    const live = music || heard
    const events = dance(groove, fig, {
      now,
      dt,
      frame: live ? frame : null,
      playing: live,
      perched: body.state === 'perched',
      asleep: body.state === 'asleep',
      quiet: shown,
      reduced: reduced()
    })
    const asleep = body.state === 'asleep'
    fig.outfit = dress(wardrobe, outfitFor(bubble, asleep, live, wear), dt, reduced())
    // Mode écoute sans musique reconnue : petites ondes qui suivent le niveau (il écoute).
    if (frame && ear?.source === 'mic' && !heard) fig.listening = frame.level
    const b = extent(fig)
    const width = b.x2 - b.x1
    const height = b.y2 - b.y1
    if (width > box.width || height > box.height)
      setBox(
        Math.max(box.width, Math.ceil(width / GROW) * GROW),
        Math.max(box.height, Math.ceil(height / GROW) * GROW)
      )
    const cx = (b.x1 + b.x2) / 2 - layer.area.x
    const cy = (b.y1 + b.y2) / 2 - layer.area.y
    const left = Math.round((cx - box.width / 2) * dpr) / dpr
    const top = Math.round((cy - box.height / 2) * dpr) / dpr
    canvas.style.transform = `translate3d(${left}px, ${top}px, 0)`
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // Coordonnées globales → canvas : la figure est dessinée telle quelle.
    const ox = layer.area.x + left
    const oy = layer.area.y + top
    ctx.setTransform(dpr, 0, 0, dpr, -ox * dpr, -oy * dpr)
    drawFigure(
      ctx,
      { ...fig, material, skin: skin ?? 'ball', t: reduced() ? 0 : now },
      palette,
      font
    )
    return events
  }

  // Drop : onde de choc depuis le centre du corps ; hop : saut en rythme vers une fenêtre voisine.
  function onDance(events: DanceEvents): void {
    if (!body || !layer || !world) return
    if (events.drop) {
      shock = {
        x: body.x - layer.area.x,
        y: body.y - size / 2 - layer.area.y,
        from: size,
        id: (shock?.id ?? 0) + 1
      }
    }
    if (events.hop) {
      const to = pickHop(world, body.x, body.y, size, layer.screen, Math.random)
      if (to && gesture(body, { kind: 'goto', x: to.x, y: to.y }, clock(), layer.screen)) sync()
    }
  }

  // Oreille voulue : corps ici et visible, musique, mouvement normal. Une seule à la fois ;
  // arrivée trop tard (plus voulue entre-temps) : arrêtée aussitôt.
  function wantEar(): boolean {
    return owned && body !== null && (music || mic) && !reduced() && body.state !== 'hidden'
  }

  // Musique de Photon : le son du PC (plus net) ; sinon le micro du mode écoute.
  const earSource = (): EarSource => (music ? 'system' : 'mic')

  function closeEar(): void {
    ear?.stop()
    ear = null
    heard = false
  }

  function syncEar(): void {
    if (!wantEar()) return closeEar()
    const source = earSource()
    if (ear && ear.source !== source) closeEar()
    if (ear || hearing || deaf === source) return
    hearing = true
    void startEar(source)
      .catch(() => null)
      .then((next) => {
        hearing = false
        if (!next) {
          deaf = source
          return
        }
        if (ear || !wantEar() || earSource() !== next.source) next.stop()
        else {
          ear = next
          rhythm = createRhythm()
          kick()
        }
      })
  }

  // Rectangle dessiné (coordonnées globales) : corps, halo, anneau, « z » et traînée.
  function extent(fig: Figure): { x1: number; y1: number; x2: number; y2: number } {
    const p = fig.pose
    const R = fig.radius * p.sc
    const cx = p.x
    const cy = p.y - R * p.sy
    const stretch = fig.stretch ? Math.max(fig.stretch.along, fig.stretch.across) : 1
    const ring = p.ringOp > 0.01 ? p.ring : 0
    const e = Math.max(HALO * p.haloScale, ring, Math.max(p.sx, p.sy) * stretch) * R + PAD
    let x1 = cx - e
    let x2 = cx + e
    let y1 = cy - e
    let y2 = cy + e
    const g = grooveBounds(fig) // aura, casque, notes
    if (g) {
      x1 = Math.min(x1, g.x1 - PAD)
      x2 = Math.max(x2, g.x2 + PAD)
      y1 = Math.min(y1, g.y1 - PAD)
      y2 = Math.max(y2, g.y2 + PAD)
    }
    if (skin && skin !== 'ball') {
      const far = SKIN_REACH * Math.max(p.sx, p.sy) * stretch * R
      x1 = Math.min(x1, cx - far)
      x2 = Math.max(x2, cx + far)
      y1 = Math.min(y1, cy - far)
      y2 = Math.max(y2, cy + far)
    }
    if (fig.outfit) {
      x1 = Math.min(x1, cx - OUTFIT * R)
      x2 = Math.max(x2, cx + OUTFIT * R)
      y1 = Math.min(y1, cy - OUTFIT * R)
    }
    if (fig.fx) {
      x1 = Math.min(x1, cx - FX_REACH * R)
      x2 = Math.max(x2, cx + FX_REACH * R)
      y1 = Math.min(y1, cy - FX_REACH * R)
      y2 = Math.max(y2, cy + FX_REACH * R)
    }
    if (fig.zzz !== null) {
      x2 = Math.max(x2, cx + Z_RIGHT * R + PAD)
      y1 = Math.min(y1, cy - (0.75 * p.sy + Z_UP) * R - PAD)
    }
    for (const dot of fig.trail) {
      const r = R * dot.s + PAD
      const y = dot.y - R * dot.sy
      x1 = Math.min(x1, dot.x - r)
      x2 = Math.max(x2, dot.x + r)
      y1 = Math.min(y1, y - r)
      y2 = Math.max(y2, y + r)
    }
    return { x1, y1, x2, y2 }
  }

  const contains = (area: CompanionLayer['area'], x: number, y: number): boolean =>
    x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height

  // Centre du corps sur un AUTRE écran : il passe au voisin (jamais pendant qu'on le porte).
  // Nulle part ailleurs : behavior le ramène.
  function leaves(): boolean {
    if (!body || !layer || !world || body.state === 'grabbed') return false
    const x = body.x
    const y = body.y - size / 2
    if (contains(layer.area, x, y)) return false
    const own = layer.screen
    if (!world.screens.some((s) => s.id !== own && contains(s.area, x, y))) return false
    window.companion.handoff(snapshot(body))
    stop()
    return true
  }

  // Fréquence de lecture des fenêtres : le processus principal suit l'état et la plateforme.
  function sync(): void {
    if (!body || (sent && sent.state === body.state && sent.perch === body.perch)) return
    sent = { state: body.state, perch: body.perch }
    window.companion.body(report(body))
  }

  // Curseur le plus récent : souris sur le calque, ou lu par le processus principal.
  function pointer(): { x: number; y: number } | null {
    if (mouse && (!world || mouse.at >= world.time)) return { x: mouse.x, y: mouse.y }
    return world?.cursor ?? null
  }

  // Le calque capte la souris : redemande la marque qui fait arriver le prochain appui de bouton
  // (windows.cs › Arm), consommée par le clic précédent.
  function rearm(): void {
    if (hovering) window.companion.hover(true)
  }

  // Corps ou bulle sous le curseur (coordonnées globales).
  function hoverAt(at: { x: number; y: number }): void {
    overBody = body !== null && hitTest(body, at.x, at.y, size)
    overBubble = inBubble(at)
    setHover(overBody || overBubble)
  }

  function inBubble(at: { x: number; y: number }): boolean {
    const b = bubbleBox
    if (!b || !layer) return false
    const x = at.x - layer.area.x
    const y = at.y - layer.area.y
    return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height
  }

  function setHover(inside: boolean): void {
    if (inside === hovering) return
    hovering = inside
    window.companion.hover(inside)
  }

  const globalOf = (event: MouseEvent): { x: number; y: number } => ({
    x: event.clientX + (layer?.area.x ?? 0),
    y: event.clientY + (layer?.area.y ?? 0)
  })

  // Mouvements transmis même quand le calque laisse passer les clics (forward).
  function track(event: MouseEvent): void {
    const at = globalOf(event)
    mouse = { ...at, at: Date.now() }
    if (menu || dragging !== null) return
    hoverAt(at)
    if (body && overBody) pet(body, at.x, clock())
    tease(at)
    if (body && body.state !== 'hidden' && !cancel) kick()
  }

  // Tours autour de lui, passage éclair : seulement posé, éveillé et pas déjà occupé.
  function tease(at: { x: number; y: number }): void {
    if (!body) return
    const now = clock()
    const emotion = watchCursor(toy, at, body.x, body.y - size / 2, size, now)
    if (!emotion || !free() || body.tag) return
    setEmotion(body, emotion, now)
    kick()
  }

  const free = (): boolean =>
    body !== null &&
    body.state === 'perched' &&
    !shown &&
    (body.emotion === 'neutral' || body.emotion === 'curious')

  // Molette sur lui : salto.
  function onWheel(): void {
    if (!body || !overBody || overBubble || reduced() || !free()) return
    setEmotion(body, 'flip', clock())
    kick()
  }

  // Souris sortie du calque (autre écran, barre des tâches) : position et menu oubliés.
  function onMouseLeave(): void {
    mouse = null
    overBubble = false
    if (menu) closeMenu()
  }

  function onPointerDown(event: PointerEvent): void {
    rearm()
    if (menu) {
      if (!(event.target instanceof Element && event.target.closest('.menu'))) closeMenu()
      return
    }
    if (event.target instanceof Element && event.target.closest('.bubble')) return // ses clics
    if (event.button !== 0 || !body) return
    const at = globalOf(event)
    if (!hitTest(body, at.x, at.y, size)) return
    if (tagged(body, clock())) return kick() // jeu du chat : touché
    // Attrapé seulement s'il glisse : un simple clic ouvre ou ferme la bulle.
    press = { id: event.pointerId, x: at.x, y: at.y }
    dragging = event.pointerId
    stage.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent): void {
    if (dragging !== event.pointerId || !body || !layer) return
    if (event.buttons === 0) return endDrag(event) // relâché sans pointerup
    const at = globalOf(event)
    mouse = { ...at, at: Date.now() }
    if (press) {
      if (Math.hypot(at.x - press.x, at.y - press.y) < CLICK_PX) return
      grab(body, press.x, press.y, clock())
      press = null
      sync()
    }
    drag(body, at.x, at.y, clock())
    // Porté hors de l'écran : lâché, il tombe puis passe au voisin par le chemin normal.
    if (!contains(layer.area, body.x, body.y - size / 2)) return endDrag(event)
    kick()
  }

  function onPointerUp(event: PointerEvent): void {
    rearm()
    const click = press !== null && press.id === event.pointerId
    endDrag(event)
    if (click) window.companion.open(!bubble?.open)
  }

  function endDrag(event: PointerEvent): void {
    if (dragging !== event.pointerId) return
    dragging = null
    const pressed = press !== null
    press = null
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId)
    if (body && !pressed) release(body, clock())
    sync()
    kick()
    track(event)
  }

  function onContextMenu(event: MouseEvent): void {
    event.preventDefault()
    if (menu || !body) return
    const at = globalOf(event)
    if (!hitTest(body, at.x, at.y, size)) return
    menu = { x: event.clientX, y: event.clientY }
    setHover(true) // tous les clics du calque, pour fermer le menu en cliquant ailleurs
  }

  function closeMenu(): void {
    menu = null
    setHover(false) // le prochain mouvement de souris dira s'il est encore sur le corps
  }

  function pick(action: MenuAction): void {
    const now = clock()
    if (action === 'sleep' || action === 'hide') {
      if (bubble?.open) window.companion.open(false) // il ne parle pas en dormant ni caché
      if (body && action === 'sleep') sleep(body, now)
      else if (body) hide(body, now + HIDE_MS, now)
    } else if (action === 'tag' || action === 'flip') {
      if (bubble?.open) window.companion.open(false)
      if (body && action === 'tag') {
        listen(body, false, now) // la bulle se ferme : le jeu commence sans attendre
        startTag(body, now)
      } else if (body) act({ kind: 'emotion', emotion: 'flip' })
    } else window.companion.menu(action)
    closeMenu()
    sync()
    kick()
  }

  // Échap : ferme le menu, sinon la bulle.
  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    if (menu) closeMenu()
    else if (shown) window.companion.open(false)
  }

  // Annonce nouvelle (V3) : elle arrive ou en remplace une autre.
  function freshAnnounce(prev: CompanionBubble | null, next: CompanionBubble): boolean {
    const before = prev?.announce
    const after = next.announce
    return !!after && (before?.title !== after.title || before?.body !== after.body)
  }

  // Nouvel état de la bulle (tous les calques le reçoivent ; seul celui du corps l'affiche).
  function receiveBubble(next: CompanionBubble): void {
    const prev = bubble
    bubble = next
    const now = Date.now()
    if (prev?.busy && !next.busy) {
      closing = true
      endedAt = now
    }
    // Annonce : se ferme seule comme une fin de réponse ; « Répondre » la garde ouverte.
    // Rouverte bien après la fin (clic, raccourci) : elle reste ouverte.
    if (freshAnnounce(prev, next)) closing = true
    else if (prev?.announce && !next.announce) closing = false
    else if ((next.busy && !next.announce) || (prev?.open && !next.open)) closing = false
    else if (!prev?.open && next.open && now - endedAt > AUTO_OPEN_MS) closing = false
    if (body) {
      listen(body, next.open, clock())
      feel(prev, next)
      const mark = next.guide?.id !== prev?.guide?.id ? next.guide?.marks[0] : undefined
      if (mark) attend(body, mark.rect, clock())
    }
    refreshBubble()
    sync()
    kick()
  }

  // Geste demandé par Claude (V2) : seul le calque du corps agit ; halo si la zone touche cet écran.
  function act(g: CompanionGesture): void {
    if (!body || !layer) return
    if (!gesture(body, g, clock(), layer.screen)) return // tenu à la souris
    if (g.kind === 'point') {
      const box = haloBox(g.rect, layer.area)
      if (box) halo = { box, id: (halo?.id ?? 0) + 1 }
    }
    sync()
    kick()
  }

  // Dernier message écrit par l'utilisateur, '' sans conversation.
  const lastAsked = (b: CompanionBubble | null): string =>
    b?.messages.findLast((m) => m.role === 'user')?.text ?? ''

  // Émotion qui suit la conversation (réfléchit, inquiet, content, erreur) ; surpris par une annonce.
  function feel(prev: CompanionBubble | null, next: CompanionBubble): void {
    if (!body || body.state === 'asleep' || body.state === 'hidden') return
    const fresh = next.announce?.own ? 'curious' : 'surprised'
    // Mot doux ou drôle : il réagit tout de suite, puis revient à ce qu'il faisait.
    const said = next.busy ? lastAsked(next) : ''
    const word = said && said !== lastAsked(prev) ? reactionTo(said) : null
    if (word) {
      reacting = word
      body.rest = next.busy ? 'thinking' : 'neutral'
      setEmotion(body, word, clock())
      return
    }
    const emotion = freshAnnounce(prev, next) ? fresh : bubbleEmotion(prev, next)
    if (!emotion) return
    const loops = emotion === 'thinking' || emotion === 'worried'
    body.rest = loops ? emotion : 'neutral'
    if (reacting && body.emotion === reacting && emotion !== 'error' && emotion !== 'worried')
      return
    reacting = null
    setEmotion(body, emotion, clock())
  }

  // Bulle montrée : ouverte, corps ici et visible.
  function refreshBubble(): void {
    shown = !!bubble?.open && body !== null && body.state !== 'hidden'
    if (shown) return
    bubbleBox = null
    side = null
    overBubble = false
  }

  // Place la bulle près du corps, calée sur les pixels de l'écran.
  function placeHere(): void {
    if (!shown || !bubbleView || !body || !layer) return
    const { width, height } = bubbleView.size()
    if (width === 0 || height === 0) return
    const r = size / 2
    const at = placeBubble({
      cx: body.x - layer.area.x,
      cy: body.y - r - layer.area.y,
      r,
      width,
      height,
      area: layer.area,
      prev: side,
      avoid
    })
    at.x = Math.round(at.x * dpr) / dpr
    at.y = Math.round(at.y * dpr) / dpr
    side = at.side
    bubbleBox = { x: at.x, y: at.y, width, height }
    bubbleView.place(at)
  }

  // Mesure du budget (SPEC › Mesure du processeur et des images perdues), en dev seulement.
  function logFrames(): void {
    if (import.meta.env.DEV && owned)
      console.log(`[compagnon] images : ${frames}, perdues : ${lost}`)
    frames = 0
    lost = 0
  }
</script>

<svelte:document onmousemove={track} onmouseleave={onMouseLeave} />
<svelte:window onkeydown={onKeydown} />

<div
  class="stage"
  class:grab={overBody && !menu}
  class:grabbing={dragging !== null}
  bind:this={stage}
  role="presentation"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={endDrag}
  onlostpointercapture={endDrag}
  oncontextmenu={onContextMenu}
  onwheel={onWheel}
>
  {#if halo}
    {#key halo.id}
      <Halo
        box={halo.box}
        life={TUNING.gesture.lookMs}
        still={reduced()}
        onend={() => (halo = null)}
      />
    {/key}
  {/if}
  {#if guide && layer}
    {#key guide.id}
      <Guide {guide} area={layer.area} />
    {/key}
  {/if}
  {#if shock}
    {#key shock.id}
      <Shockwave x={shock.x} y={shock.y} from={shock.from} onend={() => (shock = null)} />
    {/key}
  {/if}
  <canvas bind:this={canvas}></canvas>
  {#if shown && bubble}
    <Bubble bind:this={bubbleView} bind:draft {bubble} {limits} onresize={placeHere} />
  {/if}
  {#if menu}
    <Menu
      x={menu.x}
      y={menu.y}
      photon={(bubble?.messages.length ?? 0) > 0}
      {mic}
      games={!reduced()}
      onpick={pick}
    />
  {/if}
</div>

<style>
  .stage {
    position: fixed;
    inset: 0;
    overflow: hidden;
  }

  .grab {
    cursor: grab;
  }

  .grabbing {
    cursor: grabbing;
  }

  canvas {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    will-change: transform;
  }
</style>
