// Réglages « à l'œil » du compagnon : tous les chiffres du comportement et de la physique.
// Points de départ repris de design/compagnon/SPEC.md et de companion.js (états 1.1 à 1.10).

import type { Key } from './springs'

export const TUNING = {
  // Chute (SPEC › Physique, planche 1.5 et 1.6)
  fall: {
    gravity: 2400, // px/s²
    bounce: 0.3, // vitesse gardée au rebond
    bounceMinSpeed: 160, // px/s : en dessous, plus de rebond
    contactFriction: 0.6, // vitesse X gardée à chaque contact
    groundFriction: 1600, // px/s² : freinage d'une glissade au sol
    slideMinSpeed: 30, // px/s : en dessous, la glissade s'arrête
    maxSpeed: 4000, // px/s
    substep: 1 / 240, // s
    impactSpeed: 2500, // écrasement = min(impactMax, vitesse / impactSpeed)
    impactMax: 0.3,
    impactWiden: 0.9, // élargissement = écrasement × impactWiden
    impactHalo: 0.3, // halo en plus à l'impact
    impactHaloMs: 150, // décroissance du halo d'impact
    wallBounce: 0.4, // vitesse gardée contre un bord d'écran
    lostMargin: 400, // px sous le dernier écran : il réapparaît
    eyeScale: 1.3 // yeux écarquillés pendant la chute
  },
  // Saut (planche 1.3)
  jump: {
    maxDistance: 600, // px : au-delà, il vole
    maxHeight: 160, // px : hauteur maximale de l'arc au-dessus du départ
    apex: 50, // px au-dessus du point le plus haut (départ ou cible)
    apexPerPx: 0.12, // px d'arc en plus par px de distance horizontale
    apexMin: 30, // px : arc minimal au-dessus de la cible, sinon vol
    prepMs: 140, // anticipation
    lean: 10, // degrés, penché dans le sens du saut
    landSquash: 0.26,
    prepSx: [
      [0, 1],
      [140, 1.18, 'out']
    ] as readonly Key[],
    prepSy: [
      [0, 1],
      [140, 0.78, 'out']
    ] as readonly Key[]
  },
  // Vol (planche 1.4, flightPath L107)
  flight: {
    speed: 900, // px/s en moyenne le long de la courbe (pic ≈ 1,57 × : sinus entrée-sortie)
    minS: 0.5,
    maxS: 3,
    lengthSteps: 24, // segments pour mesurer la longueur de la courbe
    arcMin: 80, // H = max(arcMin, |Δy| + arcPerDx × |Δx|)
    arcPerDx: 0.05,
    prepMs: 220, // décollage
    landSquash: 0.18,
    halo: 0.25, // halo en plus en vol
    haloScale: 1.15,
    prepSx: [
      [0, 1],
      [160, 1.14, 'out'],
      [220, 1.04, 'out']
    ] as readonly Key[],
    prepSy: [
      [0, 1],
      [160, 0.82, 'out'],
      [220, 0.96, 'out']
    ] as readonly Key[]
  },
  // Déplacement en mouvement réduit : disparaît, saute, réapparaît
  fade: {
    outMs: 150,
    holdMs: 150,
    inMs: 150,
    op: [
      [0, 1],
      [150, 0, 'out'],
      [300, 0],
      [450, 1, 'out']
    ] as readonly Key[]
  },
  // Accroché à sa fenêtre (planche 1.7, simDrag)
  anchor: {
    k: 180, // ressort mou : traîne, dépasse d'environ 20 %, vacille
    c: 12,
    tilt: 0.9, // degrés par px de retard
    tiltMax: 22,
    squash: 0.004, // élargissement par px de retard
    squashMax: 0.12,
    eyePerSpeed: 1 / 2000, // yeux agrandis selon la vitesse de la fenêtre
    eyeMax: 0.15,
    gazePerSpeed: 1 / 400, // regard X selon la vitesse de la fenêtre
    edgeMargin: 0.5, // × rayon : bord du segment encore tenable
    inset: 1, // × diamètre : marge quand il choisit un point d'arrivée
    glideMax: 1 // × diamètre : partie visible plus proche que ça, il glisse au lieu de sauter
  },
  // Déformation du corps (ressorts de la planche)
  shape: {
    k: 400,
    c: 22,
    tiltK: 300,
    tiltC: 20,
    restEps: 0.002, // écart sous lequel un ressort est au repos
    restSpeed: 0.05,
    anchorRestPx: 0.3 // px
  },
  // Attrapé (planche 1.6, simGrab)
  grab: {
    k: 260, // le centre suit le curseur, traîne derrière le geste
    c: 18,
    hang: 0.95, // × rayon : le centre pend sous le curseur
    sx: 0.94,
    sy: 1.08,
    tilt: 0.8, // degrés par px d'écart horizontal
    tiltMax: 25,
    eyeStart: 1.25, // yeux pendant les premières eyeStartMs
    eyeStartMs: 300,
    eye: 1.1,
    halo: 0.15, // halo en plus tenu (0,75)
    gestureMs: 80, // fenêtre de mesure de la vitesse du geste
    gestureGraceMs: 20, // relâché moins de 20 ms après le dernier mouvement : geste encore en cours
    keepMs: 400, // échantillons gardés
    throwMax: 2500, // px/s
    hitRadius: 1.3 // × rayon autour du centre
  },
  // Traînée et étirement de vitesse (planche TRAIL et VEL)
  speed: {
    trailMin: 450, // px/s
    trailFull: 1200,
    trailCount: 6,
    trailStepMs: 16,
    trailHistoryMs: 140,
    trailAlpha: 0.38,
    stretchMin: 30,
    stretchFull: 1400,
    stretchAlong: 0.22,
    stretchAcross: 0.13,
    lookMin: 30 // px/s : au-dessus, le regard suit la vitesse
  },
  // Endormi (SPEC : 2 min sans souris)
  sleep: {
    afterMs: 120_000,
    entryMs: 2900, // endormissement joué jusqu'à deux « z » visibles, puis image figée
    missedMs: 300_000, // endormi plus longtemps : il salue au réveil
    pointerPx: 2 // déplacement du curseur compté comme un mouvement
  },
  // Caché (planche 1.8)
  hide: {
    outMs: 220,
    scale: 0.6,
    eye: 0.2,
    inMs: 280,
    scaleInMs: 450,
    eyeInMs: 300
  },
  // Clignement (planche BLINK)
  blink: {
    firstMin: 800,
    firstSpread: 2500,
    minMs: 3000,
    spreadMs: 4000, // 3 à 7 s
    doubleChance: 0.2,
    doubleGapMs: 250,
    closeMs: 60,
    holdMs: 40,
    openMs: 90,
    closed: 0.1
  },
  // Regard (planche GAZE)
  gaze: {
    k: 120,
    c: 22,
    reach: 120, // px : regard plein au-delà
    idleAfterMs: 5000, // curseur immobile : regard libre
    idleMinMs: 1500,
    idleSpreadMs: 2500,
    idleX: 0.6,
    idleY: 0.5,
    max: 1.2,
    restSpeed: 0.3, // 1/s : regard arrêté (0,06 px par image à 15 images/s)
    grabUp: -0.9
  },
  // Passage d'une émotion à l'autre (fondu entre les deux surcouches)
  emotion: {
    blendLoopMs: 300,
    blendOnceMs: 120
  },
  // Gestes de Claude (V2) : montrer une zone
  gesture: {
    lookMs: 4000, // il regarde la zone, le halo reste autant
    haloPad: 6 // px : le halo déborde un peu de la zone
  },
  // Mode prof : étape montrée à l'écran
  guide: {
    away: 1.5, // écart à la zone montrée, en diamètres
    lookMs: 600_000 // il regarde la zone jusqu'à l'étape suivante (10 min au plus)
  },
  // Accessoires : tombent en ressort, s'envolent plus doucement
  outfit: {
    inK: 170,
    inC: 13,
    outK: 90,
    outC: 19,
    drop: 0.9, // × R : hauteur d'où il tombe
    gone: 0.02, // en dessous : absent
    max: 1.06
  },
  // Ombre et lueur au sol : pleines posé, éteintes à cette hauteur
  ground: {
    fade: 1.2, // × R
    dark: 0.5,
    glow: 0.34
  },
  // Vie libre : il se balade et s'occupe quand on ne se sert pas de lui
  roam: {
    minMs: 14_000, // entre deux occupations
    spreadMs: 26_000,
    clear: 4, // × diamètre : curseur plus près que ça, il ne bouge pas (on vient le chercher)
    speed: 52, // px/s
    stepPx: 26, // px par pas (dandinement)
    lift: 0.1, // × R : hauteur d'un pas
    waddle: 6, // degrés
    minPx: 50,
    spreadPx: 230,
    nearPx: 450, // fenêtre voisine au plus loin, d'un bord à l'autre
    lookMs: 1600
  },
  // Caresse : allers-retours du curseur sur lui
  pet: {
    turns: 4,
    withinMs: 1300,
    minPx: 3, // en dessous, ce n'est pas un aller-retour
    restMs: 2500, // entre deux réactions
    loveMs: 6500 // caressé encore avant ce délai : câlin
  },
  // Jeux de souris (play.ts)
  play: {
    gapMs: 400, // curseur perdu de vue plus longtemps : on repart de zéro
    circles: 3, // tours autour de lui avant le tournis
    circleMs: 5000,
    circleMax: 5, // × diamètre
    fast: 5, // px/ms : passage éclair
    near: 1, // × diamètre
    startleRestMs: 30_000
  },
  // Secoué à la souris, ou tombé de haut : tournis en se posant
  dizzy: {
    turns: 6,
    withinMs: 1500,
    minPx: 8,
    fallSpeed: 2000 // px/s
  },
  // Jeu du chat : il fuit le curseur, de moins en moins vite
  tag: {
    ms: 30_000,
    near: 2.6, // × diamètre : il s'enfuit
    reactMs: 110, // temps de réaction, plus tiredMs à chaque fuite
    tiredMs: 45,
    tries: 8 // places tirées au hasard, la plus loin du curseur gagne
  },
  // Mouvement réduit : échelles bornées
  reduced: {
    scale: 0.03 // 0,97 à 1,03
  },
  // Danse sur la musique (V5 « Il vibe ») : longueurs en R (rayon), angles en degrés
  groove: {
    // Intensité générale : ressort critique, tout fond en ≈ 0,6 s à l'arrêt
    fadeK: 95,
    fadeC: 19.5,
    quiet: 0.3, // bulle ouverte : danse à 30 %
    moodMs: 350, // fondu d'une humeur à l'autre (constante de temps)
    // Casque : tombe en ressort qui rebondit, s'envole plus doucement
    phonesInK: 170,
    phonesInC: 11,
    phonesOutK: 90,
    phonesOutC: 13,
    phonesDrop: 0.9, // × R : hauteur d'où il tombe
    phonesMax: 1.08, // rebond du casque borné (s'enfonce à peine dans la tête)
    phonesSquash: 1.6, // coup d'écrasement du corps quand le casque se pose
    // Rebond : hauteur suivie par un ressort raide (jamais de saut d'image)
    hopK: 3200,
    hopC: 113,
    // Écrasement (ressort de forme, gélatineux)
    squashK: 380,
    squashC: 14,
    squashWiden: 0.8, // élargissement = écrasement × squashWiden
    squashMax: 0.3,
    // Inclinaison : ressort qui suit la cible du battement
    tiltK: 260,
    tiltC: 17,
    // Calme : balancement lent sur 2 battements, yeux fermés
    calm: { sway: 7, breathe: 0.025, gaze: 0.25 },
    // Groove : rebond + penche alternée, yeux ^ ^
    groove: { hop: 0.36, tilt: 11, squash: 3, gaze: 0.45 },
    // Fou : headbang vif, gros sauts, plus de notes
    wild: { hop: 0.55, tilt: 17, squash: 3.8, gaze: 0.6, tiltK: 720, tiltC: 24 },
    // Chorégraphie : une figure tient quelques battements puis laisse place à une autre
    stepBeats: 8,
    stepMs: 260, // fondu entre deux figures (constante de temps)
    lostMs: 3000, // sans battement reconnu depuis : il n'invente plus le tempo
    accent: 0.25, // un battement sur quatre saute plus haut
    slideK: 210, // glissade de côté : ressort
    slideC: 21,
    shuffle: 0.6, // × R : pas chassé
    roll: 0.95, // × R : roule d'un côté à l'autre, sur 4 battements
    nod: 0.7, // écrasement en plus quand il hoche la tête
    nodDip: 0.9, // regard qui plonge sur le temps
    spinHop: 0.5, // × R : saut du tour sur lui-même
    // Halo qui pompe sur la basse
    haloBass: 0.45,
    haloScaleBass: 0.14,
    // Aura spectre
    auraSpin: 0.22, // rad/s
    auraSpinBass: 0.5, // rad/s en plus à pleine basse
    bandRise: 30, // 1/s : montée des barres vers la valeur lue
    bandFall: 6, // 1/s : descente
    auraRadius: 1.45, // × R
    barMin: 0.12, // × R
    barGain: 1.1, // × R à pleine bande
    barWidth: 0.09, // × R
    // Notes
    noteStrength: 0.6, // battement assez fort pour lancer une note
    noteLifeMs: 1600,
    noteRise: 3, // × R
    noteDrift: 0.6, // × R : dérive latérale
    noteWave: 0.2, // × R : ondulation
    noteSize: 0.6, // × R
    noteMax: 28,
    notesGroove: 1,
    notesWild: 2,
    notesCalmChance: 0.35, // calme : une note de temps en temps
    // Drop : grand saut + vrille
    dropHop: 0.8, // × R
    dropMs: 650,
    dropNotes: 8,
    dropFan: 70, // degrés : ouverture de la gerbe
    dropHalo: 0.6,
    dropStretch: 0.14,
    dropSquash: 3,
    // Saut vers une fenêtre voisine (humeur fou)
    hopEveryMs: 20_000,
    hopStrength: 0.8,
    hopChance: 0.3
  }
} as const
