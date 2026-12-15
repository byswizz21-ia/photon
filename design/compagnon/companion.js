/* Photon · compagnon de bureau. Moteur de la planche : rendu canvas 2D + animation procédurale.
   Chaque propriété animée est un transform (translation, échelle, rotation) ou l'opacité d'un calque.
   Les états (ST) sont des données : la fiche d'animation et l'animation jouée sortent des mêmes pistes. */
(function () {
  'use strict';
  const PC = {};
  const PI2 = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------- Courbes ---------- */
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const fx = (t) => ((ax * t + bx) * t + cx) * t;
    const fy = (t) => ((ay * t + by) * t + cy) * t;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0, hi = 1, t = x;
      for (let i = 0; i < 22; i++) {
        const v = fx(t);
        if (Math.abs(v - x) < 1e-5) break;
        if (v < x) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return fy(t);
    };
  }
  function springF(k, c) {
    const w = Math.sqrt(k), z = c / (2 * w);
    return (u, dur) => {
      if (u >= 1) return 1;
      const t = (u * dur) / 1000;
      if (z < 1) {
        const wd = w * Math.sqrt(1 - z * z);
        return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
      }
      return 1 - Math.exp(-w * t) * (1 + w * t);
    };
  }
  const EASES = {
    lin: { label: 'linéaire', def: 'linear', f: (u) => u },
    out: { label: 'sortie', def: 'cubic-bezier(0.2, 0.8, 0.2, 1) · --ease-out', f: bezier(0.2, 0.8, 0.2, 1) },
    glide: { label: 'glisse', def: 'cubic-bezier(0.65, 0, 0.35, 1) · --ease-glide', f: bezier(0.65, 0, 0.35, 1) },
    sine: { label: 'sinus', def: 'cubic-bezier(0.37, 0, 0.63, 1) · respiration, pulsations', f: bezier(0.37, 0, 0.63, 1) },
    fall: { label: 'gravité', def: 'cubic-bezier(0.55, 0.085, 0.68, 0.53) · accélère (chute libre)', f: bezier(0.55, 0.085, 0.68, 0.53) },
    rise: { label: 'freinage', def: 'cubic-bezier(0.25, 0.46, 0.45, 0.94) · décélère (montée)', f: bezier(0.25, 0.46, 0.45, 0.94) },
    step: { label: 'immédiat', def: 'la valeur change d’un coup à l’instant de la clé', f: (u) => (u >= 1 ? 1 : 0) },
    spring: { label: 'ressort', def: 'k 400 · c 22 · m 1 (ζ 0,55, dépassement ≈ 12 %, ≈ --ease-spring sur 450 ms)', f: springF(400, 22), spring: true },
    wobble: { label: 'ressort mou', def: 'k 180 · c 12 · m 1 (ζ 0,45, dépassement ≈ 20 %)', f: springF(180, 12), spring: true },
    soft: { label: 'ressort doux', def: 'k 120 · c 22 · m 1 (ζ 1, sans dépassement)', f: springF(120, 22), spring: true }
  };

  /* ---------- Couleurs ---------- */
  const INK = '#07080B';
  const WARN = '#FFB86B'; // --accent-orange
  const ERR = '#FF4D5E'; // --danger
  function hex(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const CCACHE = new Map();
  function palette(accent) {
    if (CCACHE.has(accent)) return CCACHE.get(accent);
    const a = hex(accent);
    const p = { c0: '#ffffff', c1: rgb(mix(a, [255, 255, 255], 0.65)), c2: rgb(a), c3: rgb(mix(a, [0, 0, 0], 0.28)), rgb: a.join(',') };
    CCACHE.set(accent, p);
    return p;
  }

  /* ---------- Scènes (px à l'échelle 1) ---------- */
  const SCENES = {
    one: { W: 440, H: 260, home: [200, 130], wins: [{ id: 'A', x: 110, y: 130, w: 220, h: 170, t: 'Documents' }] },
    worry: { W: 440, H: 260, home: [200, 130], wins: [{ id: 'A', x: 110, y: 130, w: 220, h: 170, t: 'Documents' }], mini: { x: 236, y: 52, w: 150, h: 34, t: 'Claude veut agir' } },
    two: { W: 440, H: 260, home: [130, 160], wins: [{ id: 'A', x: 30, y: 160, w: 180, h: 140, t: 'Documents' }, { id: 'B', x: 240, y: 100, w: 180, h: 200, t: 'rapport.pdf' }] },
    far: { W: 440, H: 260, home: [90, 200], wins: [{ id: 'A', x: 20, y: 200, w: 170, h: 100, t: 'Notes' }, { id: 'B', x: 270, y: 70, w: 160, h: 230, t: 'budget.xlsx' }] },
    fall: { W: 440, H: 260, home: [250, 80], wins: [{ id: 'B', x: 60, y: 200, w: 320, h: 100, t: 'Documents' }, { id: 'A', x: 150, y: 80, w: 200, h: 150, t: 'Lecteur' }] },
    grab: { W: 440, H: 260, home: [130, 170], wins: [{ id: 'A', x: 40, y: 170, w: 180, h: 130, t: 'Documents' }, { id: 'B', x: 250, y: 120, w: 170, h: 180, t: 'Notes' }] },
    drag: { W: 440, H: 260, home: [210, 130], wins: [{ id: 'A', x: 120, y: 130, w: 200, h: 170, t: 'Documents' }] },
    point: { W: 440, H: 260, home: [96, 180], wins: [{ id: 'A', x: 16, y: 180, w: 170, h: 120, t: 'Notes' }, { id: 'B', x: 196, y: 56, w: 228, h: 240, t: 'Paramètres', btn: { x: 304, y: 204, w: 96, h: 28, t: 'Exporter' } }] },
    goto: { W: 440, H: 260, home: [96, 196], wins: [{ id: 'C', x: 20, y: 48, w: 180, h: 110, t: 'Documents' }, { id: 'A', x: 16, y: 196, w: 180, h: 110, t: 'Notes' }, { id: 'B', x: 236, y: 96, w: 190, h: 200, t: 'budget.xlsx' }] },
    bubble: { W: 520, H: 400, home: [76, 336], wins: [{ id: 'A', x: 24, y: 336, w: 260, h: 100, t: 'Documents' }] },
    menu: { W: 440, H: 320, home: [80, 256], wins: [{ id: 'A', x: 24, y: 256, w: 260, h: 100, t: 'Documents' }] },
    hero: { W: 560, H: 320, home: [196, 168], wins: [{ id: 'B', x: 300, y: 64, w: 230, h: 280, t: 'rapport.pdf' }, { id: 'A', x: 52, y: 168, w: 300, h: 200, t: 'Documents' }] },
    mini: { W: 200, H: 140, home: [92, 92], wins: [{ id: 'A', x: 16, y: 92, w: 168, h: 80, t: 'Notes' }] },
    prev: { W: 318, H: 120, home: [110, 80], wins: [{ id: 'A', x: 30, y: 80, w: 258, h: 60, t: 'Documents' }] },
    sizes: { W: 440, H: 190, home: [0, 116], wins: [{ id: 'A', x: 16, y: 116, w: 408, h: 100, t: 'Documents' }] },
    anatomy: { W: 280, H: 280, home: [140, 220], wins: [], plain: true }
  };

  /* ---------- États ---------- */
  const ST = {};
  const ORDER = [];
  const def = (o) => { ST[o.id] = o; ORDER.push(o.id); return o; };
  function wave(period, a, b, total, start) {
    start = start || 0;
    const k = [[start, a]];
    const n = Math.round(total / (period / 2));
    for (let i = 1; i <= n; i++) k.push([start + (i * period) / 2, i % 2 ? b : a, 'sine']);
    return k;
  }
  // Trajectoire de vol : Bézier cubique, H = max(80, |Δy| + 0,05 |Δx|)
  function flightPath(dx, dy) {
    const H = Math.max(80, Math.abs(dy) + 0.05 * Math.abs(dx));
    return { p1: [Math.round(0.1 * dx), Math.round(-H)], p2: [Math.round(dx - 0.25 * dx), Math.round(dy - 0.45 * H)], p3: [dx, dy] };
  }
  const REDUCED_MOVE = 'Opacité 1 → 0 en 150 ms (sortie), saut de position, 0 → 1 en 150 ms (sortie). Ni traînée, ni étirement, ni rebond.';

  const BLINK = ['Clignement', 'Toutes les 3 000 à 7 000 ms (tirage uniforme). Ouverture des yeux 1 → 0,1 en 60 ms (sortie), tenue 40 ms, → 1 en 90 ms (sortie). Une fois sur cinq, second clignement 250 ms après.'];
  const GAZE = ['Regard', 'Vise le curseur : direction normalisée × min(1 ; distance / 120 px), lissée par le ressort doux. Décalage max des yeux : X ±0,16 R, Y ±0,13 R. Curseur immobile 5 s : cible libre (±0,6) toutes les 1 500 à 4 000 ms.'];
  const PIVOT = ['Pivot', 'Bas-centre : le bas du corps reste collé au bord (centre Y = bord − R × échelle Y).'];
  const TRAIL = ['Traînée', 'Automatique au-delà de 450 px/s, pleine à 1 200 px/s : 6 échos du corps toutes les 16 ms, échelle 0,9 → 0,48, opacité 0,38 → 0,05 (× force). Pas d’yeux sur les échos.'];
  const VEL = ['Étirement de vitesse', 'Dans l’axe de la vitesse : +22 % à 1 400 px/s (linéaire), −13 % en travers. Les yeux restent droits.'];

  def({
    id: 'pose', sec: 'corps', n: '1.1', name: 'Posé', trig: 'État par défaut : sur le bord haut de la fenêtre active', scene: 'one', mode: 'loop', dur: 4000,
    tracks: { sy: wave(4000, 0.97, 1.03, 4000), sx: wave(4000, 1.015, 0.985, 4000), halo: [[0, 0.6]] },
    proc: { gaze: 'cursor' },
    phases: [[0, 2000, 'Inspiration'], [2000, 4000, 'Expiration']],
    params: [BLINK, GAZE, PIVOT]
  });

  def({
    id: 'sommeil', sec: 'corps', n: '1.2', name: 'Endormi', trig: '10 min sans activité, ou menu › Dormir', scene: 'one', mode: 'loop', dur: 6100, loop: [900, 6100],
    tracks: {
      eyeOpen: [[0, 1], [500, 0, 'glide']],
      eyeLine: [[0, 0], [300, 0], [600, 1, 'out']],
      gy: [[0, 0], [600, 0.3, 'glide']],
      sy: [[0, 1], [900, 0.86, 'glide'], [3500, 0.89, 'sine'], [6100, 0.86, 'sine']],
      sx: [[0, 1], [900, 1.1, 'glide'], [3500, 1.08, 'sine'], [6100, 1.1, 'sine']],
      halo: [[0, 0.6], [900, 0.2, 'glide'], [3500, 0.28, 'sine'], [6100, 0.2, 'sine']]
    },
    proc: { zzz: true, blink: false },
    phases: [[0, 900, 'Endormissement'], [900, 6100, 'Sommeil (boucle)']],
    params: [
      ['« z »', 'Un toutes les 1 500 ms à partir de 1 000 ms. Vie 2 600 ms : monte de 34 px (sortie), dérive de +10 px en X, échelle 0,7 → 1,2, opacité 0 → 0,85 (0–15 %) puis → 0 (60–100 %). Satoshi 600, 0,55 R ; un sur deux à 80 %.'],
      ['Réveil', 'Inverse de l’endormissement en 400 ms (sortie), puis un clignement. Déclenché par un clic, le raccourci ou une notification annoncée.'],
      PIVOT
    ]
  });

  const JUMP = { x: 200, y: -60 };
  def({
    id: 'saut', sec: 'corps', n: '1.3', name: 'Saut', trig: 'Changement de fenêtre active, cible à moins de 600 px', scene: 'two', mode: 'once', dur: 1100,
    tracks: {
      x: [[0, 0], [140, 0], [600, JUMP.x, 'lin']],
      y: [[0, 0], [140, 0], [390, -110, 'rise'], [600, JUMP.y, 'fall']],
      sy: [[0, 1], [140, 0.78, 'out'], [230, 1.16, 'out'], [390, 1, 'sine'], [570, 1.1, 'sine'], [640, 0.74, 'out'], [1100, 1, 'spring']],
      sx: [[0, 1], [140, 1.18, 'out'], [230, 0.88, 'out'], [390, 1, 'sine'], [570, 0.92, 'sine'], [640, 1.24, 'out'], [1100, 1, 'spring']],
      rot: [[0, 0], [140, 0], [230, 10, 'out'], [390, 0, 'sine'], [570, -8, 'sine'], [640, 0, 'out']],
      eyeOpen: [[0, 1], [600, 1], [640, 0.55, 'out'], [760, 1, 'out']],
      gx: [[0, 0], [100, 1, 'out'], [600, 0.6, 'sine'], [900, 0, 'glide']],
      gy: [[0, 0], [100, -0.6, 'out'], [390, 0.2, 'sine'], [600, 0.4, 'sine'], [900, 0, 'glide']],
      halo: [[0, 0.6], [640, 0.6], [700, 0.9, 'out'], [1100, 0.6, 'out']]
    },
    phases: [[0, 140, 'Anticipation'], [140, 600, 'Saut'], [600, 1100, 'Réception']],
    rm: { dur: 600, tracks: { op: [[0, 1], [150, 0, 'out'], [300, 0], [450, 1, 'out']], x: [[0, 0], [150, 0], [151, JUMP.x, 'step']], y: [[0, 0], [150, 0], [151, JUMP.y, 'step']] }, phases: [[0, 150, 'Fondu'], [150, 300, 'Caché'], [300, 450, 'Fondu']] },
    params: [
      ['Arc', 'X linéaire de départ à cible en 460 ms ; Y monte jusqu’à 50 px au-dessus du point le plus haut (freinage) puis redescend (gravité). Rotation = penché dans le sens du saut.'],
      ['Réception', 'Écrasement en 40 ms, retour au ressort ; halo +0,3 pendant l’impact.'],
      TRAIL, PIVOT
    ]
  });

  const VOL = flightPath(270, -130);
  def({
    id: 'vol', sec: 'corps', n: '1.4', name: 'Vol', trig: 'Cible à 600 px ou plus, ou geste « Aller vers »', scene: 'far', mode: 'once', dur: 1560,
    path: VOL,
    tracks: {
      u: [[0, 0], [220, 0], [1100, 1, 'glide']],
      sy: [[0, 1], [160, 0.82, 'out'], [260, 1.06, 'out'], [1100, 1, 'sine'], [1160, 0.82, 'out'], [1560, 1, 'spring']],
      sx: [[0, 1], [160, 1.14, 'out'], [260, 0.96, 'out'], [1100, 1, 'sine'], [1160, 1.14, 'out'], [1560, 1, 'spring']],
      gx: [[0, 0], [120, 1, 'out'], [1100, 0.3, 'sine'], [1400, 0, 'glide']],
      gy: [[0, 0], [120, -0.8, 'out'], [1100, 0.2, 'sine'], [1400, 0, 'glide']],
      halo: [[0, 0.6], [260, 0.85, 'out'], [1100, 0.85], [1300, 0.6, 'out']],
      haloScale: [[0, 1], [260, 1.15, 'out'], [1100, 1.15], [1300, 1, 'out']]
    },
    proc: { vel: true },
    phases: [[0, 220, 'Décollage'], [220, 1100, 'Vol'], [1100, 1560, 'Arrivée']],
    rm: { dur: 800, path: null, tracks: { op: [[0, 1], [150, 0, 'out'], [330, 0], [480, 1, 'out']], x: [[0, 0], [150, 0], [151, 270, 'step']], y: [[0, 0], [150, 0], [151, -130, 'step']] }, phases: [[0, 150, 'Fondu'], [150, 330, 'Caché'], [330, 480, 'Fondu']] },
    params: [
      ['Trajectoire', `Bézier cubique depuis le départ : P1 (${VOL.p1.join(' ; ')}), P2 (${VOL.p2.join(' ; ')}), P3 = cible (${VOL.p3.join(' ; ')}). Règle : H = max(80 ; |Δy| + 0,05 |Δx|), P1 = (0,1 Δx ; −H), P2 = (0,75 Δx ; Δy − 0,45 H).`],
      ['Durée du vol', '400 + 1,6 × distance en ligne droite, bornée à 700–1 400 ms (ici 880 ms). Progression sur la courbe : glisse.'],
      VEL, TRAIL
    ]
  });

  def({
    id: 'chute', sec: 'corps', n: '1.5', name: 'Chute', trig: 'Sa fenêtre se ferme ou se réduit sous lui', scene: 'fall', mode: 'once', dur: 1500,
    tracks: {
      'w:A.op': [[0, 1], [300, 1], [460, 0, 'out']],
      'w:A.sc': [[0, 1], [300, 1], [460, 0.96, 'out']],
      y: [[0, 0], [400, 0], [713, 120, 'fall'], [807, 109, 'rise'], [901, 120, 'fall']],
      sy: [[0, 1], [400, 1.04, 'out'], [700, 1.2, 'fall'], [740, 0.7, 'out'], [807, 1.08, 'rise'], [901, 1.05, 'fall'], [930, 0.9, 'out'], [1300, 1, 'spring']],
      sx: [[0, 1], [400, 0.98, 'out'], [700, 0.86, 'fall'], [740, 1.28, 'out'], [807, 0.95, 'rise'], [901, 0.97, 'fall'], [930, 1.08, 'out'], [1300, 1, 'spring']],
      eyeScale: [[0, 1], [300, 1], [380, 1.3, 'out'], [900, 1.3], [1150, 1, 'out']],
      eyeOpen: [[0, 1], [713, 1], [740, 0.4, 'out'], [860, 1, 'out']],
      gy: [[0, 0], [300, 0], [380, 0.8, 'out'], [1150, 0, 'glide']],
      halo: [[0, 0.6], [740, 0.6], [780, 0.9, 'out'], [1200, 0.6, 'out']]
    },
    phases: [[0, 400, 'Fenêtre fermée'], [400, 713, 'Chute'], [713, 901, 'Rebond'], [901, 1500, 'Stabilisation']],
    rm: { dur: 1100, tracks: { op: [[0, 1], [400, 1], [550, 0, 'out'], [700, 0], [850, 1, 'out']], y: [[0, 0], [550, 0], [551, 120, 'step']] }, phases: [[0, 400, 'Fenêtre fermée'], [400, 550, 'Fondu'], [550, 700, 'Caché'], [700, 850, 'Fondu']] },
    params: [
      ['Physique', 'Gravité 2 450 px/s² (120 px en 313 ms). Rebond unique : vitesse × 0,3 → 11 px de haut, 94 ms de montée, 94 ms de descente. Sous 160 px/s, pas de second rebond.'],
      ['Support', 'Il tombe sur la première fenêtre en dessous ; s’il n’y en a pas, sur la barre des tâches.'],
      TRAIL, PIVOT
    ]
  });

  def({
    id: 'attrape', sec: 'corps', n: '1.6', name: 'Attrapé', trig: 'Clic maintenu sur lui puis glisser ; relâché ou lancé', scene: 'grab', mode: 'once', dur: 3800, pause: 800, sim: 'grab',
    hint: 'Attrape-le à la souris et lance-le',
    tracks: {
      'c:x': [[0, 300], [500, 132, 'glide'], [800, 132], [1700, 180, 'glide'], [2000, 150, 'glide'], [2150, 250, 'rise'], [2500, 280, 'out'], [3800, 280]],
      'c:y': [[0, 250], [500, 132, 'glide'], [800, 132], [1700, 60, 'glide'], [2000, 80, 'glide'], [2150, 40, 'rise'], [2500, 30, 'out'], [3800, 30]],
      'c:grab': [[0, 0], [600, 1, 'step'], [2150, 1], [2151, 0, 'step']],
      'c:op': [[0, 0], [150, 1, 'out'], [3200, 1], [3500, 0, 'out']]
    },
    phases: [[0, 600, 'Approche'], [600, 2150, 'Tenu'], [2150, 2800, 'Lancé'], [2800, 3800, 'Posé']],
    params: [
      ['Prise', 'Point de prise = haut du corps : le centre pend 0,95 R sous le curseur. Yeux × 1,25 pendant 300 ms (sortie), puis × 1,1 tant qu’il est tenu ; halo 0,75.'],
      ['Suivi', 'Le centre suit le curseur par ressort k 260 · c 18 · m 1 : il traîne derrière le geste.'],
      ['Pendu', 'Échelle Y 1,08, X 0,94 tant qu’il est tenu (ressort k 400 · c 22).'],
      ['Inclinaison', '0,8° par px d’écart horizontal entre curseur et centre, bornée à ±25° (ressort k 300 · c 20).'],
      VEL,
      ['Lâcher', 'Garde la vitesse du ressort : au-delà de 800 px/s c’est un lancer. Gravité 2 600 px/s², rebond 0,3 sur le haut des fenêtres et la barre des tâches, vitesse X × 0,6 à chaque contact.'],
      ['Impact', 'Écrasement = min(0,3 ; vitesse / 2 500), retour au ressort k 400 · c 22.'],
      ['Mouvement réduit', 'Suit le curseur sans retard ni déformation ; au lâcher : fondu 150 ms, réapparaît posé sur la fenêtre en dessous, fondu 150 ms.']
    ]
  });

  def({
    id: 'accroche', sec: 'corps', n: '1.7', name: 'Accroché', trig: 'On déplace la fenêtre sur laquelle il est posé', scene: 'drag', mode: 'once', dur: 4800, pause: 600, sim: 'drag',
    tracks: {
      'w:A.dx': [[0, 0], [400, 0], [1200, 100, 'glide'], [1700, 100], [2500, -80, 'glide'], [3000, -80], [3800, 0, 'glide'], [4800, 0]],
      'w:A.dy': [[0, 0], [400, 0], [1200, -12, 'glide'], [1700, -12], [2500, 10, 'glide'], [3000, 10], [3800, 0, 'glide']],
      'c:op': [[0, 0], [200, 1, 'out'], [4100, 1], [4400, 0, 'out']]
    },
    phases: [[0, 400, 'Posé'], [400, 1200, 'Déplacement'], [1200, 1700, 'Arrêt'], [1700, 2500, 'Déplacement'], [2500, 3000, 'Arrêt'], [3000, 3800, 'Retour'], [3800, 4800, 'Stabilisation']],
    params: [
      ['Ancre', 'Point fixe sur le bord haut de la fenêtre (ici gauche + 90 px). Y suit le bord sans retard.'],
      ['Suivi X', 'Ressort mou k 180 · c 12 · m 1 vers l’ancre : il traîne derrière, dépasse d’environ 20 % à l’arrêt, vacille puis revient.'],
      ['Inclinaison', '−0,9° par px de retard, bornée à ±22°, pivot au point de contact (le haut reste en arrière).'],
      ['Écrasement', 'Échelle X = 1 + 0,004 × |retard| (max 1,12), échelle Y = 1 / échelle X.'],
      ['Yeux', 'Échelle 1 + min(0,15 ; vitesse de la fenêtre / 2 000) ; regard X = vitesse / 400 (±1), lissé sur 120 ms.'],
      ['Mouvement réduit', 'Reste exactement sur l’ancre, sans inclinaison ni déformation.']
    ]
  });

  def({
    id: 'cache', sec: 'corps', n: '1.8', name: 'Caché', trig: 'Un jeu ou une vidéo passe en plein écran ; menu › Se cacher 1 h', scene: 'one', mode: 'once', dur: 3200,
    tracks: {
      'fs:op': [[0, 0], [560, 0], [760, 1, 'out'], [2400, 1], [2600, 0, 'out']],
      op: [[0, 1], [600, 1], [820, 0, 'out'], [2600, 0], [2880, 1, 'out']],
      sc: [[0, 1], [600, 1], [820, 0.6, 'out'], [2600, 0.6], [3050, 1, 'spring']],
      eyeOpen: [[0, 1], [600, 1], [760, 0.2, 'out'], [2600, 0.2], [2900, 1, 'out']]
    },
    phases: [[0, 600, 'Posé'], [600, 820, 'Disparition'], [820, 2600, 'Caché'], [2600, 3050, 'Réapparition']],
    params: [
      ['Disparition', 'Se replie sur son centre : échelle 1 → 0,6 et opacité 1 → 0 en 220 ms (sortie), yeux qui se ferment. Rien ne bouge pendant qu’il est caché.'],
      ['Réapparition', 'Quand le plein écran se termine, ou au bout d’une heure : opacité 0 → 1 en 280 ms (sortie), échelle 0,6 → 1 au ressort.'],
      ['Mouvement réduit', 'Opacité seule, échelle fixe.']
    ]
  });

  const PT = flightPath(172, 58);
  def({
    id: 'montrer', sec: 'corps', n: '1.9', name: 'Montrer', trig: 'Geste IA : Claude désigne une zone de l’écran', scene: 'point', mode: 'once', dur: 3800,
    path: PT,
    tracks: {
      u: [[0, 0], [200, 0], [900, 1, 'glide']],
      x: [[0, 0], [1000, 0], [1150, 4, 'out'], [1350, 0, 'spring'], [1800, 0], [1950, 4, 'out'], [2150, 0, 'spring']],
      y: [[0, 0], [900, 0], [1500, -3, 'sine'], [2100, 0, 'sine'], [2700, -3, 'sine'], [3300, 0, 'sine']],
      sy: [[0, 1], [120, 0.84, 'out'], [220, 1.04, 'out'], [900, 1, 'sine'], [1000, 1], [1150, 0.9, 'out'], [1350, 1, 'spring'], [1800, 1], [1950, 0.9, 'out'], [2150, 1, 'spring']],
      sx: [[0, 1], [120, 1.12, 'out'], [220, 0.97, 'out'], [900, 1, 'sine'], [1000, 1], [1150, 1.14, 'out'], [1350, 1, 'spring'], [1800, 1], [1950, 1.14, 'out'], [2150, 1, 'spring']],
      gx: [[0, 0], [150, 1, 'out']],
      gy: [[0, 0], [150, -0.5, 'out'], [900, 0, 'glide']],
      halo: [[0, 0.6], [220, 0.85, 'out'], [900, 0.85], [1100, 0.7, 'out']],
      'z:op': [[0, 0], [900, 0], [1100, 1, 'out'], [1500, 0.65, 'sine'], [1900, 1, 'sine'], [2300, 0.65, 'sine'], [2700, 1, 'sine'], [3500, 1], [3800, 0, 'out']],
      'z:sc': [[0, 1.08], [900, 1.08], [1350, 1, 'spring']]
    },
    proc: { vel: true },
    phases: [[0, 200, 'Décollage'], [200, 900, 'Vol'], [900, 1200, 'Arrivée'], [1200, 3800, 'Désigne']],
    rm: { path: null, tracks: { op: [[0, 1], [150, 0, 'out'], [300, 0], [450, 1, 'out']], x: [[0, 0], [150, 0], [151, 172, 'step']], y: [[0, 0], [150, 0], [151, 58, 'step']] } },
    params: [
      ['Position', 'En vol stationnaire à 12 px du bord de la zone, côté le plus libre, centré sur sa hauteur. Flotte de 3 px (sinus, 1 200 ms).'],
      ['Désigne', 'Deux poussées vers la zone : étirement X 1,14 / Y 0,9 et +4 px vers elle en 150 ms (sortie), retour au ressort, à 800 ms d’écart.'],
      ['Halo de zone', 'Contour 2 px accent + lueur 16 px, rayon 14 px, marge 6 px autour de la zone, fond accent 8 %. Apparition 200 ms (sortie), échelle 1,08 → 1 au ressort, puis pulsation 0,65–1 (sinus, 800 ms).'],
      ['Trajectoire', `Même règle que Vol : P1 (${PT.p1.join(' ; ')}), P2 (${PT.p2.join(' ; ')}), P3 (${PT.p3.join(' ; ')}).`],
      VEL, TRAIL, ['Mouvement réduit', REDUCED_MOVE + ' Halo de zone en opacité seule.']
    ]
  });

  const GT = flightPath(234, -100);
  def({
    id: 'allerVers', sec: 'corps', n: '1.10', name: 'Aller vers', trig: 'Geste IA : Claude cible une fenêtre précise', scene: 'goto', mode: 'once', dur: 1800,
    path: GT,
    tracks: {
      'w:B.hl': [[0, 0], [150, 1, 'out'], [1260, 1], [1700, 0, 'out']],
      u: [[0, 0], [450, 0], [1260, 1, 'glide']],
      sy: [[0, 1], [300, 1], [450, 0.82, 'out'], [540, 1.05, 'out'], [1260, 1, 'sine'], [1320, 0.82, 'out'], [1720, 1, 'spring']],
      sx: [[0, 1], [300, 1], [450, 1.14, 'out'], [540, 0.97, 'out'], [1260, 1, 'sine'], [1320, 1.14, 'out'], [1720, 1, 'spring']],
      gx: [[0, 0], [150, 1, 'out'], [1260, 0.3, 'sine'], [1500, 0, 'glide']],
      gy: [[0, 0], [150, -0.7, 'out'], [1260, 0.2, 'sine'], [1500, 0, 'glide']],
      halo: [[0, 0.6], [540, 0.85, 'out'], [1260, 0.85], [1460, 0.6, 'out']],
      haloScale: [[0, 1], [540, 1.15, 'out'], [1260, 1.15], [1460, 1, 'out']]
    },
    proc: { vel: true },
    phases: [[0, 300, 'Repère la cible'], [300, 450, 'Anticipation'], [450, 1260, 'Vol'], [1260, 1800, 'Arrivée']],
    rm: { path: null, tracks: { op: [[0, 1], [300, 1], [450, 0, 'out'], [600, 0], [750, 1, 'out']], x: [[0, 0], [450, 0], [451, 234, 'step']], y: [[0, 0], [450, 0], [451, -100, 'step']] } },
    params: [
      ['Cible', 'La fenêtre visée prend un liseré accent de 2 px avec une lueur de 14 px, 150 ms (sortie) avant le départ ; il disparaît 440 ms après l’arrivée.'],
      ['Regard', 'Les yeux vont vers la cible 300 ms avant le décollage.'],
      ['Trajectoire', `Règle de Vol : P1 (${GT.p1.join(' ; ')}), P2 (${GT.p2.join(' ; ')}), P3 (${GT.p3.join(' ; ')}), 810 ms. Moins de 600 px : il saute (1.3) au lieu de voler.`],
      VEL, TRAIL, ['Mouvement réduit', REDUCED_MOVE]
    ]
  });

  /* Émotions : combinables avec Posé, scène « one ». */
  def({
    id: 'neutre', sec: 'emo', n: '2.1', name: 'Neutre', trig: 'Par défaut, combinée avec Posé', scene: 'one', mode: 'loop', dur: 4000,
    tracks: { sy: wave(4000, 0.97, 1.03, 4000), sx: wave(4000, 1.015, 0.985, 4000), halo: [[0, 0.6]], haloScale: [[0, 1]] },
    proc: { gaze: 'cursor' },
    phases: [[0, 4000, 'Halo stable']],
    params: [
      ['Halo', 'Intensité 0,6 et échelle 1, fixes.'],
      ['Combinaison', 'Une émotion ne remplace que les propriétés qu’elle anime ; respiration, clignement et regard continuent selon Posé. Retour à Neutre : 300 ms (sortie) sur chaque propriété.']
    ]
  });

  def({
    id: 'content', sec: 'emo', n: '2.2', name: 'Content', trig: 'Action réussie, tâche terminée', scene: 'one', mode: 'once', dur: 1500,
    tracks: {
      y: [[0, 0], [100, 0], [340, -16, 'rise'], [580, 0, 'fall']],
      sy: [[0, 1], [100, 0.86, 'out'], [220, 1.14, 'out'], [380, 1.04, 'sine'], [560, 1.08, 'sine'], [610, 0.9, 'out'], [1000, 1, 'spring']],
      sx: [[0, 1], [100, 1.12, 'out'], [220, 0.9, 'out'], [380, 0.98, 'sine'], [560, 0.94, 'sine'], [610, 1.08, 'out'], [1000, 1, 'spring']],
      eyeArc: [[0, 0], [80, 0], [200, 1, 'out'], [1200, 1], [1350, 0, 'out']],
      halo: [[0, 0.6], [220, 1, 'out'], [1220, 1], [1500, 0.6, 'out']],
      haloScale: [[0, 1], [220, 1.25, 'out'], [1220, 1.25], [1500, 1, 'out']]
    },
    phases: [[0, 100, 'Élan'], [100, 610, 'Petit saut'], [610, 1220, 'Yeux en arc, halo fort'], [1220, 1500, 'Retour']],
    params: [['Yeux', 'Les yeux ouverts s’effacent pendant que les arcs (∩, trait 0,085 R) apparaissent : fondu croisé de 120 ms.'], ['Mouvement réduit', 'Pas de saut : yeux en arc et halo seulement.']]
  });

  def({
    id: 'reflechit', sec: 'emo', n: '2.3', name: 'Réfléchit', trig: 'Claude prépare sa réponse, jusqu’au premier mot', scene: 'one', mode: 'loop', dur: 4800,
    tracks: {
      spin: [[0, 0], [4800, 720, 'lin']],
      spark: [[0, 1]],
      gx: [[0, 0.7], [2200, 0.7], [2400, -0.7, 'glide'], [4600, -0.7], [4800, 0.7, 'glide']],
      gy: [[0, -0.9]],
      halo: wave(1200, 0.5, 0.8, 4800),
      haloScale: wave(1200, 1, 1.1, 4800),
      sy: wave(1200, 1, 1.02, 4800)
    },
    phases: [[0, 2400, 'Regard à droite'], [2400, 4800, 'Regard à gauche']],
    params: [
      ['Rotation', 'Il tourne sur lui-même : le reflet du corps fait un tour en 2 400 ms (linéaire) et une étincelle suit sur une orbite de 1,45 R avec 50° de traînée. Les yeux ne tournent pas.'],
      ['Pulsation', 'Période 1 200 ms, comme le point « Claude réfléchit » (--dur-pulse).'],
      ['Entrée, sortie', 'Étincelle 0 → 1 en 200 ms (sortie) ; à la sortie → 0 en 150 ms, le reflet revient à 0° par le plus court en 300 ms (sortie).'],
      ['Mouvement réduit', 'Pas de rotation : étincelle fixe en haut, pulsation du halo seule.']
    ]
  });

  def({
    id: 'surpris', sec: 'emo', n: '2.4', name: 'Surpris', trig: 'Clic soudain, notification importante, fenêtre fermée', scene: 'one', mode: 'once', dur: 1100,
    tracks: {
      sy: [[0, 1], [70, 0.82, 'out'], [220, 1.2, 'out'], [800, 1, 'spring']],
      sx: [[0, 1], [70, 1.12, 'out'], [220, 1.16, 'out'], [800, 1, 'spring']],
      eyeScale: [[0, 1], [70, 1], [160, 1.35, 'out'], [650, 1.35], [900, 1, 'out']],
      eyeOpen: [[0, 1], [60, 0.6, 'out'], [160, 1, 'out']],
      gy: [[0, 0], [160, -0.3, 'out'], [900, 0, 'glide']],
      ring: [[0, 1], [70, 1], [450, 2.4, 'out']],
      ringOp: [[0, 0], [70, 0], [71, 0.9, 'step'], [450, 0, 'out']],
      halo: [[0, 0.6], [120, 1, 'out'], [600, 0.6, 'out']]
    },
    phases: [[0, 70, 'Écrasement'], [70, 220, 'Gonfle'], [220, 1100, 'Retour']],
    params: [['Éclair', 'Anneau de 1,5 px accent autour du corps : échelle 1 → 2,4 et opacité 0,9 → 0 en 380 ms (sortie).'], ['Mouvement réduit', 'Échelle bornée à 1,03 ; éclair en opacité seule ; yeux agrandis conservés.']]
  });

  def({
    id: 'inquiet', sec: 'emo', n: '2.5', name: 'Inquiet', trig: 'Une action attend ton accord (mode Agent)', scene: 'worry', mode: 'loop', dur: 1900, loop: [300, 1900],
    tracks: {
      warn: [[0, 0], [300, 0.85, 'out']],
      x: [[0, 0], [300, 0], [340, 1.2, 'lin'], [380, -1.2, 'lin'], [420, 1, 'lin'], [460, -1, 'lin'], [500, 0.6, 'lin'], [540, 0, 'lin'], [1900, 0]],
      gx: [[0, 0], [200, 0.85, 'out']],
      gy: [[0, 0], [200, -0.75, 'out']],
      sy: [[0, 1], [300, 0.96, 'out'], [700, 0.99, 'sine'], [1100, 0.96, 'sine'], [1500, 0.99, 'sine'], [1900, 0.96, 'sine']],
      sx: [[0, 1], [300, 1.02, 'out'], [700, 1.005, 'sine'], [1100, 1.02, 'sine'], [1500, 1.005, 'sine'], [1900, 1.02, 'sine']],
      halo: [[0, 0.6], [300, 0.7, 'out']]
    },
    phases: [[0, 300, 'Entrée'], [300, 540, 'Tremblement'], [540, 1900, 'Attente (boucle)']],
    params: [
      ['Teinte', 'Calque orange #FFB86B par-dessus le corps et le halo, opacité 0,85 (en dessous, le mélange avec un accent bleu vire au gris). Sortie : 0,85 → 0 en 300 ms (sortie).'],
      ['Regard', 'Vers la bulle (haut-droite ici). Le tremblement revient toutes les 1 600 ms tant que l’action attend.'],
      ['Mouvement réduit', 'Pas de tremblement : teinte et regard seulement.']
    ]
  });

  def({
    id: 'erreur', sec: 'emo', n: '2.6', name: 'Erreur', trig: 'Commande échouée, Claude indisponible', scene: 'one', mode: 'once', dur: 1800,
    tracks: {
      y: [[0, 0], [110, -6, 'rise'], [260, 0, 'fall']],
      sy: [[0, 1], [110, 1.06, 'out'], [250, 1.04, 'fall'], [290, 0.7, 'out'], [1300, 0.78, 'sine'], [1700, 1, 'spring']],
      sx: [[0, 1], [110, 0.96, 'out'], [250, 0.98, 'fall'], [290, 1.26, 'out'], [1300, 1.2, 'sine'], [1700, 1, 'spring']],
      eyeCross: [[0, 0], [260, 0], [290, 1, 'step'], [1290, 1], [1400, 0, 'out']],
      err: [[0, 0], [260, 0], [380, 0.85, 'out'], [1290, 0.85], [1700, 0, 'out']],
      halo: [[0, 0.6], [290, 0.35, 'out'], [1290, 0.35], [1700, 0.6, 'out']],
      gy: [[0, 0], [290, 0.3, 'out'], [1500, 0, 'glide']]
    },
    phases: [[0, 290, 'Retombe'], [290, 1290, 'Aplati, yeux en croix'], [1290, 1800, 'Retour']],
    params: [['Teinte', 'Calque rouge #FF4D5E (--danger), opacité 0,85, sur le corps et le halo.'], ['Yeux', 'Croix de 0,24 R, trait 0,085 R, pendant 1 000 ms.'], ['Mouvement réduit', 'Pas de rebond ni d’aplatissement : croix, teinte et halo seulement.']]
  });

  /* Bulle : scène « bubble », le compagnon garde son état de base (base) avec sa propre horloge. */
  const TO_BUBBLE = [0.75, -0.85];
  const COMMON_BUBBLE = ['Placement', 'Du côté qui a le plus de place : à droite si le compagnon est dans la moitié gauche de l’écran, sinon à gauche ; au-dessus s’il reste la hauteur + 16 px, sinon en dessous. Écart 10 px ; la pointe (18 × 10 px) vise le centre du compagnon, à 14 px minimum d’un coin.'];
  def({
    id: 'b-ecoute', sec: 'bulle', n: '3.1', name: 'Écoute', trig: 'Clic sur le compagnon, raccourci, ou menu › Parler', scene: 'bubble', bubble: 'ecoute', base: 'pose', gaze: TO_BUBBLE, mode: 'loop', dur: 1060,
    tracks: { 'd:caret.op': [[0, 1], [530, 1], [531, 0, 'step'], [1060, 0]] },
    phases: [[0, 530, 'Curseur visible'], [530, 1060, 'Curseur caché']],
    params: [
      ['Verre', 'Flou 24 px, saturation 1,7 ; fond rgb(20 22 29 / 0,6) + reflet en biais ; liseré clair en haut (inset 0 1px 0 blanc 24 %) ; bord 1 px blanc 13 % ; coins 14 px ; 340 px de large (360 max). Fenêtre transparente : Chromium ne floute pas le bureau derrière, prévoir le repli rgb(20 22 29 / 0,94) des notifications.'],
      COMMON_BUBBLE,
      ['Champ', 'Vide, focus à l’ouverture, curseur clignotant 530 / 530 ms. Entrée envoie, Échap replie la bulle (3.6).'],
      ['Compagnon', 'Posé (1.1), regard fixé sur le champ (X +0,75 ; Y −0,85).']
    ]
  });
  def({
    id: 'b-reflechit', sec: 'bulle', n: '3.2', name: 'Réfléchit', trig: 'Question envoyée, avant le premier mot de la réponse', scene: 'bubble', bubble: 'reflechit', base: 'reflechit', mode: 'loop', dur: 4800,
    tracks: {
      'd:s1.op': [[0, 1], [2200, 1], [2400, 0, 'out'], [4600, 0], [4800, 1, 'out']],
      'd:s2.op': [[0, 0], [2200, 0], [2400, 1, 'out'], [4600, 1], [4800, 0, 'out']],
      'd:dot.op': wave(2400, 0.35, 1, 4800),
      'd:dot.sc': wave(2400, 0.8, 1, 4800)
    },
    phases: [[0, 2400, 'Lecture'], [2400, 4800, 'Commande']],
    params: [
      ['Statut', 'Texte 13 px gris clair précédé d’un point accent de 7 px (lueur 8 px) qui pulse en 1 200 ms. Changement de statut : fondu croisé 200 ms (sortie).'],
      ['Compagnon', 'Émotion Réfléchit (2.3) en boucle.']
    ]
  });
  const ANSWER = [
    { kind: 'p', text: 'Tu peux récupérer environ 18 Go sur C: :' },
    { kind: 'li', text: 'Vide la corbeille (6,2 Go).' },
    { kind: 'li', text: 'Lance `cleanmgr` pour les fichiers temporaires.' },
    { kind: 'li', text: 'Déplace `Téléchargements` sur D:.' }
  ];
  let wi = 0;
  const ANSWER_BLOCKS = ANSWER.map((b) => {
    const words = [];
    b.text.split(' ').forEach((tok) => {
      const code = /^`.*`[.,:]?$/.test(tok);
      const m = tok.match(/^`(.*)`([.,:]?)$/);
      words.push({ t: code ? m[1] : tok, tail: code ? m[2] : '', code, i: wi++ });
    });
    return { kind: b.kind, isP: b.kind === 'p', isLi: b.kind === 'li', first: words[0].i, words };
  });
  const NW = wi;
  const W0 = 300, WSTEP = 60, WEND = W0 + NW * WSTEP;
  def({
    id: 'b-parle', sec: 'bulle', n: '3.3', name: 'Parle', trig: 'Premier mot de la réponse reçu', scene: 'bubble', bubble: 'parle', base: 'pose', gaze: TO_BUBBLE, mode: 'loop', dur: WEND + 2800,
    words: { start: W0, step: WSTEP, n: NW },
    tracks: {
      'd:link.op': [[0, 0], [WEND, 0], [WEND + 200, 1, 'out'], [WEND + 2600, 1], [WEND + 2800, 0, 'out']],
      'd:answer.op': [[0, 1], [WEND + 2600, 1], [WEND + 2800, 0, 'out']]
    },
    phases: [[0, W0, 'Attente'], [W0, WEND, 'Mot par mot'], [WEND, WEND + 2800, 'Réponse complète']],
    params: [
      ['Mots', `Mot n : opacité 0 → 1 et translateY 3 → 0 px en 120 ms (sortie), à partir de ${W0} + n × ${WSTEP} ms (au rythme du flux réel). Markdown simple : paragraphe, liste, code en ligne (fond blanc 8 %, coins 6 px).`],
      ['Parole', 'Pas de bouche : le halo du compagnon monte de +0,18 à chaque mot et retombe en 120 ms (exponentiel).'],
      ['Lien', '« Ouvrir dans Photon » (12 px, accent) apparaît 200 ms après le dernier mot ; il ouvre la conversation dans le widget Claude.'],
      ['Compagnon', 'Posé (1.1), regard sur la réponse.']
    ]
  });
  def({
    id: 'b-valid', sec: 'bulle', n: '3.4', name: 'Validation', trig: 'Mode Agent : Claude veut lancer une action', scene: 'bubble', bubble: 'valid', base: 'inquiet', mode: 'loop', dur: 1900, loop: [300, 1900], hint: 'Essaie Accepter ou Refuser',
    tracks: {},
    phases: [[0, 300, 'Entrée'], [300, 1900, 'Attente (boucle)']],
    params: [
      ['Carte', 'En-tête « Claude veut agir » (11 px accent, majuscules) et compteur « 1 sur 2 » quand plusieurs actions attendent. Titre 14 px semi-gras. Détail complet de la commande en monospace 11 px, bloc défilant au-delà de 8 lignes. Rien n’est accepté par défaut.'],
      ['Réponse', 'Accepter → Content (2.2) puis action suivante ; Refuser → Neutre (2.1). Échap = Refuser.'],
      ['Compagnon', 'Émotion Inquiet (2.5) tant que la carte est ouverte, regard sur la bulle.']
    ]
  });
  def({
    id: 'b-erreur', sec: 'bulle', n: '3.5', name: 'Erreur', trig: 'La commande ou la réponse échoue', scene: 'bubble', bubble: 'erreur', base: 'erreur', mode: 'once', dur: 1800,
    tracks: {},
    phases: [[0, 290, 'Retombe'], [290, 1290, 'Yeux en croix'], [1290, 1800, 'Retour']],
    params: [['Message', 'Une phrase, sans excuse ni point d’exclamation, en rose #FF9AA8 (--danger-text), avec « Réessayer ».'], ['Compagnon', 'Émotion Erreur (2.6), une fois.']]
  });
  def({
    id: 'b-ferme', sec: 'bulle', n: '3.6', name: 'Fermeture', trig: 'Échap, clic ailleurs, ou 20 s sans activité', scene: 'bubble', bubble: 'ferme', base: 'pose', gaze: TO_BUBBLE, mode: 'loop', dur: 3600,
    tracks: {
      'd:bubble.op': [[0, 0], [120, 1, 'out'], [1800, 1], [1980, 0, 'out'], [3600, 0]],
      'd:bubble.sc': [[0, 0.6], [450, 1, 'spring'], [1800, 1], [1980, 0.2, 'out'], [3600, 0.2]],
      sy: [[0, 1], [1800, 1], [1900, 0.92, 'out'], [2250, 1, 'spring']],
      sx: [[0, 1], [1800, 1], [1900, 1.06, 'out'], [2250, 1, 'spring']],
      halo: [[0, 0.6], [1980, 0.6], [2050, 0.85, 'out'], [2400, 0.6, 'out']]
    },
    phases: [[0, 450, 'Ouverture'], [450, 1800, 'Ouverte'], [1800, 1980, 'Repli'], [1980, 3600, 'Fermée']],
    params: [
      ['Origine', 'transform-origin = pointe de la bulle : elle sort du compagnon et s’y replie.'],
      ['Compagnon', 'Absorbe la bulle : petit écrasement (Y 0,92) et halo +0,25 au moment où elle disparaît.'],
      ['Mouvement réduit', 'Fondu seul, sans échelle.']
    ]
  });

  /* Autres écrans */
  def({
    id: 'menu', sec: 'autres', n: '4.1', name: 'Menu du clic droit', trig: 'Clic droit sur le compagnon', scene: 'menu', base: 'pose', gaze: [0.8, -0.6], mode: 'once', autoReplay: false, dur: 180, hint: 'Essaie Dormir ou Se cacher 1 h',
    tracks: {
      'd:menu.op': [[0, 0], [180, 1, 'out']],
      'd:menu.ty': [[0, 8], [180, 0, 'out']],
      'd:menu.sc': [[0, 0.98], [180, 1, 'out']],
      'c:x': [[0, 90]], 'c:y': [[0, 240]], 'c:op': [[0, 1]]
    },
    phases: [[0, 180, 'Ouverture']],
    params: [
      ['Position', 'Coin du menu au curseur ; retourné vers le haut ou la gauche s’il manque de place. Fermeture : opacité → 0 en 120 ms.'],
      ['Verre', 'Recette des menus de Photon : flou 24 px, saturation 1,7, coins 14 px, lignes de 40 px, icônes duotone accent 20 px.'],
      ['Actions', 'Parler → bulle Écoute (3.1). Nouvelle conversation → Écoute, fil vide. Dormir → Endormi (1.2). Se cacher 1 h → Caché (1.8). Réglages → Réglages › Compagnon.']
    ]
  });

  /* ---------- Échantillonnage ---------- */
  const BASE = { x: 0, y: 0, sx: 1, sy: 1, rot: 0, sc: 1, op: 1, eyeOpen: 1, gx: 0, gy: 0, eyeScale: 1, eyeArc: 0, eyeLine: 0, eyeCross: 0, halo: 0.6, haloScale: 1, warn: 0, err: 0, ring: 1, ringOp: 0, spin: 0, spark: 0, u: 0, piv: 0 };
  function sampleTrack(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const k = keys[i];
      if (t < k[0]) {
        const p = keys[i - 1], d = k[0] - p[0];
        const u = d > 0 ? (t - p[0]) / d : 1;
        const e = EASES[k[2] || 'lin'] || EASES.lin;
        return p[1] + (k[1] - p[1]) * e.f(u, d);
      }
    }
    return keys[keys.length - 1][1];
  }
  function bez3(path, u) {
    const a = [0, 0], b = path.p1, c = path.p2, d = path.p3, v = 1 - u;
    return [0, 1].map((i) => v * v * v * a[i] + 3 * v * v * u * b[i] + 3 * v * u * u * c[i] + u * u * u * d[i]);
  }
  function cellTime(d, el) {
    if (d.mode === 'loop') {
      const a = d.loop ? d.loop[0] : 0, b = d.loop ? d.loop[1] : d.dur;
      if (el < b) return { t: el, cyc: 0 };
      const n = Math.floor((el - b) / (b - a));
      return { t: a + (el - b) - n * (b - a), cyc: 0 };
    }
    if (d.autoReplay === false) return { t: Math.min(el, d.dur), cyc: 0 };
    const cycle = d.dur + (d.pause == null ? 1400 : d.pause);
    const n = Math.floor(el / cycle);
    return { t: Math.min(el - n * cycle, d.dur), cyc: n };
  }
  const RC = new Map();
  function reducedDef(d) {
    if (!d) return d;
    if (RC.has(d.id)) return RC.get(d.id);
    const rm = d.rm || {};
    const own = rm.tracks || {};
    const drop = new Set(['rot', 'spin', 'ring', 'u', 'd:bubble.sc', 'd:menu.sc', 'd:menu.ty', 'z:sc']);
    const src = Object.assign({}, d.tracks, own);
    const tracks = {};
    for (const k in src) {
      if (!(k in own)) {
        if (drop.has(k)) continue;
        if ((k === 'x' || k === 'y') && (d.sec === 'emo' || rm.path === null)) continue;
      }
      let keys = src[k].map((kk) => [kk[0], kk[1], kk[2]]);
      if (k === 'sx' || k === 'sy' || k === 'sc') keys = keys.map((kk) => [kk[0], 1 + clamp(kk[1] - 1, -0.03, 0.03), kk[2]]);
      if (k === 'haloScale') keys = keys.map((kk) => [kk[0], 1 + clamp(kk[1] - 1, -0.06, 0.06), kk[2]]);
      keys = keys.map((kk) => [kk[0], kk[1], kk[2] && EASES[kk[2]] && EASES[kk[2]].spring ? 'out' : kk[2]]);
      tracks[k] = keys;
    }
    const r = Object.assign({}, d, rm, {
      tracks,
      path: 'path' in rm ? rm.path : d.path,
      proc: Object.assign({}, d.proc, { trail: false, vel: false }),
      phases: rm.phases || d.phases,
      reduced: true
    });
    RC.set(d.id, r);
    return r;
  }
  const rv = (d, reduced) => (reduced ? reducedDef(d) : d);

  /* ---------- Dessin ---------- */
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
  }
  const WALL = new Map();
  function wall(W, H, theme, dpr) {
    const key = W + 'x' + H + theme + dpr;
    if (WALL.has(key)) return WALL.get(key);
    const c = document.createElement('canvas');
    c.width = W * dpr; c.height = H * dpr;
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    const g = x.createLinearGradient(0, 0, W * 0.6, H * 1.4);
    if (theme === 'light') { g.addColorStop(0, '#e7eef5'); g.addColorStop(0.55, '#d2dce7'); g.addColorStop(1, '#ddd7ef'); }
    else { g.addColorStop(0, '#1d4a63'); g.addColorStop(0.55, '#0e1a2c'); g.addColorStop(1, '#241a55'); } // --scene-from / -mid / -to
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const r = x.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, W * 0.6);
    r.addColorStop(0, theme === 'light' ? 'rgba(255,255,255,0.55)' : 'rgba(124,196,255,0.10)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = r; x.fillRect(0, 0, W, H);
    WALL.set(key, c);
    return c;
  }
  const WIN = {
    dark: { title: '#202124', body: '#17181b', edge: 'rgba(255,255,255,0.09)', text: 'rgba(255,255,255,0.86)', glyph: 'rgba(255,255,255,0.78)', shadow: 'rgba(0,0,0,0.5)', icon: 'rgba(255,255,255,0.2)', btn: 'rgba(255,255,255,0.08)', z: '#f3f4f6' },
    light: { title: '#eceef2', body: '#f9fafb', edge: 'rgba(0,0,0,0.12)', text: '#1b1c1f', glyph: 'rgba(0,0,0,0.72)', shadow: 'rgba(20,30,50,0.22)', icon: 'rgba(0,0,0,0.16)', btn: 'rgba(0,0,0,0.06)', z: '#2b3242' }
  };
  const SEGOE = '"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif';
  function drawWindow(ctx, w, a, pal, accent) {
    if (a.op <= 0.002) return;
    ctx.save();
    ctx.globalAlpha = a.op;
    const ox = w.x + w.w / 2, oy = w.y + 60;
    ctx.translate(ox + a.dx, oy + a.dy); ctx.scale(a.sc, a.sc); ctx.translate(-ox, -oy);
    ctx.shadowColor = pal.shadow; ctx.shadowBlur = 28; ctx.shadowOffsetY = 10;
    rr(ctx, w.x, w.y, w.w, w.h, 8); ctx.fillStyle = pal.body; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.save(); rr(ctx, w.x, w.y, w.w, w.h, 8); ctx.clip(); ctx.fillStyle = pal.title; ctx.fillRect(w.x, w.y, w.w, 32); ctx.restore();
    rr(ctx, w.x + 12, w.y + 10, 12, 12, 3); ctx.fillStyle = pal.icon; ctx.fill();
    ctx.font = '12px ' + SEGOE; ctx.textBaseline = 'middle'; ctx.fillStyle = pal.text;
    ctx.fillText(w.t, w.x + 32, w.y + 16.5);
    const tw = ctx.measureText(w.t).width;
    const room = w.w - 32 - tw - 10;
    const n = clamp(Math.floor(room / 42), 1, 3);
    ctx.strokeStyle = pal.glyph; ctx.lineWidth = 1;
    const R = w.x + w.w, cy = w.y + 16;
    for (let i = 0; i < n; i++) {
      const cx = R - 23 - i * 42;
      ctx.beginPath();
      if (i === 0) { ctx.moveTo(cx - 4.5, cy - 4.5); ctx.lineTo(cx + 4.5, cy + 4.5); ctx.moveTo(cx + 4.5, cy - 4.5); ctx.lineTo(cx - 4.5, cy + 4.5); }
      else if (i === 1) { rr(ctx, cx - 4.5, cy - 4.5, 9, 9, 1.5); }
      else { ctx.moveTo(cx - 5, cy + 0.5); ctx.lineTo(cx + 5, cy + 0.5); }
      ctx.stroke();
    }
    rr(ctx, w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1, 8); ctx.strokeStyle = pal.edge; ctx.stroke();
    if (w.btn) {
      const b = w.btn;
      rr(ctx, b.x, b.y, b.w, b.h, 4); ctx.fillStyle = pal.btn; ctx.fill(); ctx.strokeStyle = pal.edge; ctx.stroke();
      ctx.fillStyle = pal.text; ctx.textAlign = 'center'; ctx.fillText(b.t, b.x + b.w / 2, b.y + b.h / 2 + 0.5); ctx.textAlign = 'left';
    }
    if (a.hl > 0.01) {
      ctx.globalAlpha = a.op * a.hl;
      ctx.shadowColor = accent; ctx.shadowBlur = 14;
      rr(ctx, w.x - 1, w.y - 1, w.w + 2, w.h + 2, 9); ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }
  function glow(ctx, x, y, r, rgbS, a) {
    if (a <= 0.004 || r <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgbS},${0.7 * a})`);
    g.addColorStop(0.36, `rgba(${rgbS},${0.22 * a})`);
    g.addColorStop(0.68, `rgba(${rgbS},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function bodyFill(ctx, R, hx, hy, c) {
    const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 1.78 * R);
    g.addColorStop(0, c.c0); g.addColorStop(0.14, c.c1); g.addColorStop(0.48, c.c2); g.addColorStop(1, c.c3);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, PI2); ctx.fill();
  }
  function drawCompanion(ctx, ag, accent, pal) {
    const p = ag.p, R = ag.R * p.sc;
    if (p.op <= 0.003 || R <= 0.5) return;
    const col = palette(accent);
    const cx = p.x, cy = p.y - R * p.sy;
    const tw = clamp(p.warn, 0, 1), te = clamp(p.err, 0, 1);
    ctx.save();
    if (ag.trail) for (const e of ag.trail) {
      ctx.globalAlpha = p.op * e.a; ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(e.x, e.y - R * e.sy, R * e.s, 0, PI2); ctx.fill();
    }
    ctx.globalAlpha = p.op;
    const hr = R * 2.3 * p.haloScale;
    glow(ctx, cx, cy, hr, col.rgb, p.halo * (1 - 0.75 * Math.max(tw, te)));
    if (tw > 0) glow(ctx, cx, cy, hr, palette(WARN).rgb, p.halo * tw);
    if (te > 0) glow(ctx, cx, cy, hr, palette(ERR).rgb, p.halo * te);
    if (p.ringOp > 0.01) {
      ctx.globalAlpha = p.op * p.ringOp; ctx.strokeStyle = accent; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, R * p.ring, 0, PI2); ctx.stroke();
      ctx.globalAlpha = p.op;
    }
    const rot = (p.rot * Math.PI) / 180;
    ctx.save();
    ctx.translate(cx, cy);
    if (ag.vs) { ctx.rotate(ag.vs.a); ctx.scale(ag.vs.al, ag.vs.cr); ctx.rotate(-ag.vs.a); }
    if (p.piv) { ctx.translate(0, R * p.sy); ctx.rotate(rot); ctx.translate(0, -R * p.sy); } else ctx.rotate(rot);
    ctx.scale(p.sx, p.sy);
    const sp = (p.spin * Math.PI) / 180, cs = Math.cos(sp), sn = Math.sin(sp);
    const hx = cs * (-0.24 * R) - sn * (-0.28 * R), hy = sn * (-0.24 * R) + cs * (-0.28 * R);
    bodyFill(ctx, R, hx, hy, col);
    if (tw > 0) { ctx.globalAlpha = p.op * tw; bodyFill(ctx, R, hx, hy, palette(WARN)); }
    if (te > 0) { ctx.globalAlpha = p.op * te; bodyFill(ctx, R, hx, hy, palette(ERR)); }
    ctx.restore();
    ctx.globalAlpha = p.op;
    // Étincelle en orbite (Réfléchit)
    if (p.spark > 0.01) {
      const a0 = sp - Math.PI / 2, orb = 1.45 * R;
      for (let i = 7; i >= 0; i--) {
        const a = a0 - i * 0.11;
        ctx.globalAlpha = p.op * p.spark * (i === 0 ? 1 : 0.55 * (1 - i / 8));
        ctx.fillStyle = i === 0 ? col.c1 : accent;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * orb, cy + Math.sin(a) * orb, Math.max(0.8, 0.12 * R * (i === 0 ? 1 : 0.75 - i * 0.06)), 0, PI2); ctx.fill();
      }
      ctx.globalAlpha = p.op;
    }
    // Yeux : position suit le corps (échelle, inclinaison), forme toujours droite
    const S = p.eyeScale;
    const ew = 0.25 * R * S * (0.55 + 0.45 * p.sx), eh = 0.4 * R * S * (0.55 + 0.45 * p.sy);
    const gx = p.gx * 0.16 * R, gy = p.gy * 0.13 * R;
    const aArc = clamp(p.eyeArc, 0, 1), aLine = clamp(p.eyeLine, 0, 1), aCross = clamp(p.eyeCross, 0, 1);
    const aOpen = clamp(1 - aArc - aLine - aCross, 0, 1);
    const lw = Math.max(1.1, 0.085 * R * Math.sqrt(S));
    ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineWidth = lw;
    for (const side of [-1, 1]) {
      let ex = side * 0.31 * R * p.sx, ey = -0.04 * R * p.sy;
      if (p.piv) { const oy = ey - R * p.sy; const nx = Math.cos(rot) * ex - Math.sin(rot) * oy; const ny = Math.sin(rot) * ex + Math.cos(rot) * oy; ex = nx; ey = ny + R * p.sy; }
      else if (rot) { const nx = Math.cos(rot) * ex - Math.sin(rot) * ey; const ny = Math.sin(rot) * ex + Math.cos(rot) * ey; ex = nx; ey = ny; }
      ex += cx + gx; ey += cy + gy;
      if (aOpen > 0.01) {
        ctx.globalAlpha = p.op * aOpen;
        const h = Math.max(lw * 0.9, eh * clamp(p.eyeOpen, 0, 1));
        rr(ctx, ex - ew / 2, ey - h / 2, ew, h, Math.min(ew, h) / 2); ctx.fill();
      }
      if (aArc > 0.01) { ctx.globalAlpha = p.op * aArc; ctx.beginPath(); ctx.arc(ex, ey + 0.08 * R, 0.13 * R * S, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
      if (aLine > 0.01) { ctx.globalAlpha = p.op * aLine; ctx.beginPath(); ctx.arc(ex, ey - 0.08 * R, 0.12 * R, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke(); }
      if (aCross > 0.01) {
        ctx.globalAlpha = p.op * aCross; const c = 0.12 * R;
        ctx.beginPath(); ctx.moveTo(ex - c, ey - c); ctx.lineTo(ex + c, ey + c); ctx.moveTo(ex + c, ey - c); ctx.lineTo(ex - c, ey + c); ctx.stroke();
      }
    }
    // « z » du sommeil
    if (ag.zzz != null) {
      const t = ag.zzz, k = R / 20;
      for (let i = Math.max(0, Math.floor((t - 3600) / 1500)); ; i++) {
        const t0 = 1000 + i * 1500;
        if (t0 > t) break;
        const q = (t - t0) / 2600;
        if (q > 1 || q < 0) continue;
        const o = (q < 0.15 ? q / 0.15 : q > 0.6 ? 1 - (q - 0.6) / 0.4 : 1) * 0.85;
        const s = (0.7 + 0.5 * q) * 0.55 * R * (i % 2 ? 0.8 : 1);
        ctx.globalAlpha = p.op * o; ctx.fillStyle = pal.z;
        ctx.font = `600 ${s.toFixed(1)}px Satoshi, system-ui, sans-serif`;
        ctx.fillText('z', cx + 0.55 * R + 10 * k * q, cy - 0.75 * R * p.sy - 34 * k * EASES.out.f(q));
      }
    }
    ctx.restore();
  }
  function groundLight(ctx, ag, rects, accent, theme) {
    const p = ag.p, R = ag.R * p.sc;
    if (p.op < 0.02) return;
    let best = null, bd = 1e9;
    for (const r of rects) {
      if (r.op < 0.5 || p.x < r.x + 2 || p.x > r.x + r.w - 2) continue;
      const d = r.y - p.y;
      if (d < -3 || d > 60) continue;
      if (d < bd) { bd = d; best = r; }
    }
    if (!best) return;
    const L = clamp(1 - Math.max(0, bd) / 50, 0, 1) * p.op;
    if (L < 0.01) return;
    const c = palette(accent).rgb;
    ctx.save();
    rr(ctx, best.x, best.y, best.w, best.h, 8); ctx.clip();
    ctx.translate(p.x, best.y); ctx.scale(1, 0.38);
    const rad = 1.8 * R;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
    g.addColorStop(0, `rgba(${c},${(theme === 'light' ? 0.6 : 0.5) * Math.min(1, p.halo + 0.2) * L})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.fillRect(-rad, -rad, rad * 2, rad * 2);
    if (theme === 'light') {
      const s = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      s.addColorStop(0, `rgba(20,30,50,${0.22 * L})`); s.addColorStop(1, 'rgba(20,30,50,0)');
      ctx.fillStyle = s; ctx.fillRect(-R, -R, R * 2, R * 2);
    }
    ctx.restore();
  }
  function drawCursor(ctx, c) {
    if (!c || c.op <= 0.01) return;
    ctx.save(); ctx.globalAlpha = c.op; ctx.translate(c.x, c.y);
    const s = c.grab ? 0.9 : 1; ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 16); ctx.lineTo(4.2, 12.3); ctx.lineTo(6.9, 18.4); ctx.lineTo(9.4, 17.3); ctx.lineTo(6.8, 11.4); ctx.lineTo(12, 11.4); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.restore();
  }
  function drawMini(ctx, m, accent) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
    rr(ctx, m.x, m.y, m.w, m.h, 14); ctx.fillStyle = 'rgba(20,22,29,0.9)'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath(); ctx.moveTo(m.x + 12, m.y + m.h - 1); ctx.lineTo(m.x + 30, m.y + m.h - 1); ctx.lineTo(m.x + 6, m.y + m.h + 9); ctx.closePath(); ctx.fill();
    rr(ctx, m.x + 0.5, m.y + 0.5, m.w - 1, m.h - 1, 14); ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(m.x + 16, m.y + m.h / 2, 3.5, 0, PI2); ctx.fill();
    ctx.font = '500 12px Satoshi, system-ui, sans-serif'; ctx.fillStyle = '#f3f4f6'; ctx.textBaseline = 'middle';
    ctx.fillText(m.t, m.x + 28, m.y + m.h / 2 + 0.5);
    ctx.restore();
  }
  function drawZone(ctx, b, op, sc, accent) {
    if (op <= 0.01) return;
    const x = b.x - 6, y = b.y - 6, w = b.w + 12, h = b.h + 12, c = palette(accent).rgb;
    ctx.save(); ctx.globalAlpha = op;
    ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-(x + w / 2), -(y + h / 2));
    rr(ctx, x, y, w, h, 14); ctx.fillStyle = `rgba(${c},0.08)`; ctx.fill();
    ctx.shadowColor = accent; ctx.shadowBlur = 16; ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
  function drawFull(ctx, W, H, op) {
    if (op <= 0.01) return;
    ctx.save(); ctx.globalAlpha = op; ctx.fillStyle = '#050608'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.font = '500 13px Satoshi, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Jeu en plein écran', W / 2, H / 2); ctx.restore();
  }

  /* ---------- Procédural ---------- */
  function blinkCurve(e) {
    if (e < 0 || e > 190) return 1;
    if (e < 60) return 1 - 0.9 * EASES.out.f(e / 60);
    if (e < 100) return 0.1;
    return 0.1 + 0.9 * EASES.out.f((e - 100) / 90);
  }
  function blinkF(b, now) {
    if (!b.next) b.next = now + 800 + Math.random() * 2500;
    if (now >= b.next) { b.t0 = now; b.dbl = Math.random() < 0.2; b.next = now + 3000 + Math.random() * 4000; }
    const e = now - (b.t0 || -1e9);
    let f = blinkCurve(e);
    if (b.dbl) f = Math.min(f, blinkCurve(e - 250));
    return f;
  }
  const pointer = { x: -1e5, y: -1e5, t: -1e9 };
  function gazeTarget(rt, ag, now, rect) {
    if (ag.fixed) return ag.fixed;
    const g = ag.gz;
    if (rect && now - pointer.t < 5000) {
      const sx = rect.width / rt.W, sy = rect.height / rt.H;
      const ex = rect.left + ag.p.x * sx, ey = rect.top + (ag.p.y - ag.R) * sy;
      const dx = (pointer.x - ex) / sx, dy = (pointer.y - ey) / sy, d = Math.hypot(dx, dy) || 1;
      const m = Math.min(1, d / 120);
      return [(dx / d) * m, (dy / d) * m];
    }
    if (!g.idleNext || now > g.idleNext) { g.idle = [(Math.random() * 2 - 1) * 0.6, (Math.random() * 2 - 1) * 0.5]; g.idleNext = now + 1500 + Math.random() * 2500; }
    return g.idle;
  }
  function gazeStep(g, tg, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.016)), h = dt / n;
    for (let i = 0; i < n; i++) {
      g.vx += (120 * (tg[0] - g.x) - 22 * g.vx) * h; g.x += g.vx * h;
      g.vy += (120 * (tg[1] - g.y) - 22 * g.vy) * h; g.y += g.vy * h;
    }
  }

  /* ---------- Simulations (Attrapé, Accroché) ---------- */
  function surfaceBelow(scene, x, from, to, W, H) {
    let best = null;
    for (const w of scene.wins) {
      if (x < w.x + 6 || x > w.x + w.w - 6) continue;
      if (from <= w.y + 0.5 && to >= w.y && (best == null || w.y < best)) best = w.y;
    }
    const floor = H - 3;
    if (best == null && to >= floor) best = floor;
    return best;
  }
  function landingBelow(scene, x, y, H) {
    let best = H - 3;
    for (const w of scene.wins) if (x >= w.x + 6 && x <= w.x + w.w - 6 && w.y >= y - 1 && w.y < best) best = w.y;
    return best;
  }
  function simGrab(rt, d, T, dt, R, reduced, scene, sv, now) {
    const W = scene.W, H = scene.H;
    if (!rt.s) rt.s = { bx: scene.home[0], by: scene.home[1] - R, vx: 0, vy: 0, sx: 1, sy: 1, vsx: 0, vsy: 0, rot: 0, vr: 0, mode: 'rest', ht: 0, eS: 1, op: 1, ft: 0 };
    const s = rt.s, u = rt.user;
    let cx, cy, grab, cop;
    if (u.active) { cx = u.x; cy = u.y; grab = 1; cop = 0; }
    else if (u.owned) { cx = s.bx; cy = s.by; grab = 0; cop = 0; }
    else { cx = sv['c:x']; cy = sv['c:y']; grab = sv['c:grab'] > 0.5 ? 1 : 0; cop = sv['c:op']; }
    sv.cursor = { x: cx, y: cy, op: cop, grab };
    if (grab && !s.held) { s.held = true; s.ht = 0; s.mode = 'held'; }
    if (!grab && s.held) {
      s.held = false;
      if (reduced) { s.mode = 'fadeout'; s.ft = 0; } else s.mode = 'air';
    }
    if (s.held) s.ht += dt;
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (let i = 0; i < n; i++) {
      if (s.mode === 'held') {
        const tx = cx, ty = cy + 0.95 * R;
        if (reduced) { s.bx = tx; s.by = ty; s.vx = 0; s.vy = 0; }
        else {
          s.vx += (260 * (tx - s.bx) - 18 * s.vx) * h; s.vy += (260 * (ty - s.by) - 18 * s.vy) * h;
          s.bx += s.vx * h; s.by += s.vy * h;
        }
      } else if (s.mode === 'air') {
        s.vy += 2600 * h;
        const prev = s.by + R;
        s.bx += s.vx * h; s.by += s.vy * h;
        if (s.bx < R) { s.bx = R; s.vx = Math.abs(s.vx) * 0.4; }
        if (s.bx > W - R) { s.bx = W - R; s.vx = -Math.abs(s.vx) * 0.4; }
        if (s.by < R) { s.by = R; s.vy = Math.abs(s.vy) * 0.3; }
        if (s.vy > 0) {
          const top = surfaceBelow(scene, s.bx, prev, s.by + R, W, H);
          if (top != null) {
            const v = s.vy, amt = Math.min(0.3, v / 2500);
            s.by = top - R; s.vx *= 0.6;
            s.sy = 1 - amt; s.sx = 1 + amt * 0.9; s.vsx = 0; s.vsy = 0;
            if (v > 160) s.vy = -v * 0.3; else { s.vy = 0; s.vx = 0; s.mode = 'rest'; }
          }
        }
      } else if (s.mode === 'fadeout') {
        s.ft += h; s.op = 1 - clamp(s.ft / 0.15, 0, 1);
        if (s.ft >= 0.15) { s.by = landingBelow(scene, s.bx, s.by + R, H) - R; s.mode = 'fadein'; s.ft = 0; }
      } else if (s.mode === 'fadein') {
        s.ft += h; s.op = clamp(s.ft / 0.15, 0, 1);
        if (s.ft >= 0.15) { s.mode = 'rest'; s.op = 1; }
      }
      const held = s.mode === 'held';
      if (reduced) { s.sx = 1; s.sy = 1; s.rot = 0; }
      else {
        const tsy = held ? 1.08 : 1, tsx = held ? 0.94 : 1;
        s.vsy += (400 * (tsy - s.sy) - 22 * s.vsy) * h; s.sy += s.vsy * h;
        s.vsx += (400 * (tsx - s.sx) - 22 * s.vsx) * h; s.sx += s.vsx * h;
        const tr = held ? clamp((cx - s.bx) * 0.8, -25, 25) : 0;
        s.vr += (300 * (tr - s.rot) - 20 * s.vr) * h; s.rot += s.vr * h;
      }
    }
    const held = s.mode === 'held';
    const te = held ? (s.ht < 0.3 ? 1.25 : 1.1) : 1;
    s.eS += (te - s.eS) * Math.min(1, dt / 0.08);
    const p = Object.assign({}, BASE, { x: s.bx, y: held ? s.by + R * s.sy : s.by + R, sx: s.sx, sy: s.sy, rot: s.rot, eyeScale: s.eS, op: s.op, halo: held ? 0.75 : 0.6 });
    let fixed = null;
    if (held) fixed = [clamp((cx - s.bx) / 30, -1, 1), -0.9];
    else if (s.mode === 'air') { const sp = Math.hypot(s.vx, s.vy) || 1; fixed = [s.vx / sp, s.vy / sp]; }
    const speed = Math.hypot(s.vx, s.vy);
    let vs = null;
    if (!reduced && (held || s.mode === 'air') && speed > 30) { const k = clamp(speed / 1400, 0, 1); vs = { a: Math.atan2(s.vy, s.vx), al: 1 + 0.22 * k, cr: 1 - 0.13 * k }; }
    return { p, fixed, vs, speed };
  }
  function simDrag(rt, d, T, dt, R, reduced, scene, sv) {
    const A = scene.wins[0];
    const dx = sv['w:A.dx'] || 0, dy = sv['w:A.dy'] || 0;
    const ax = A.x + 90 + dx, top = A.y + dy;
    if (!rt.s) rt.s = { x: ax, vx: 0, pax: ax, eS: 1, gx: 0 };
    const s = rt.s;
    const wv = dt > 0 ? (ax - s.pax) / dt : 0;
    s.pax = ax;
    if (reduced) { s.x = ax; s.vx = 0; }
    else {
      const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
      for (let i = 0; i < n; i++) { s.vx += (180 * (ax - s.x) - 12 * s.vx) * h; s.x += s.vx * h; }
    }
    const lag = ax - s.x;
    const sx = reduced ? 1 : 1 + Math.min(0.12, Math.abs(lag) * 0.004);
    s.eS += (1 + Math.min(0.15, Math.abs(wv) / 2000) - s.eS) * Math.min(1, dt / 0.12);
    s.gx += (clamp(wv / 400, -1, 1) - s.gx) * Math.min(1, dt / 0.12);
    sv.cursor = { x: A.x + dx + 150, y: top + 17, op: sv['c:op'] || 0, grab: 1 };
    const p = Object.assign({}, BASE, { x: s.x, y: top, rot: reduced ? 0 : clamp(-lag * 0.9, -22, 22), piv: 1, sx, sy: 1 / sx, eyeScale: s.eS });
    return { p, fixed: [s.gx, -0.2] };
  }

  /* ---------- Exécution ---------- */
  const RT = new Map();
  let root = null, getOpts = () => ({ accent: '#7CC4FF', R: 20, theme: 'dark', reduced: false }), raf = 0, lastScan = 0, io = null;
  const onMove = (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = performance.now(); };

  function stageXY(rt, e) {
    const r = rt.el.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * rt.W, ((e.clientY - r.top) / r.height) * rt.H];
  }
  function makeRT(el) {
    const rt = {
      el, id: el.dataset.cell, sid: el.dataset.state || el.dataset.cell, ctx: el.getContext('2d'), start: performance.now(), last: 0,
      visible: false, W: 0, H: 0, dpr: 0, s: null, cyc: -1, hist: [], ov: null, offA: 1,
      user: { active: false, owned: false, x: 0, y: 0 }, agents: [], root: el.closest('[data-cellroot]')
    };
    el.addEventListener('pointerdown', (e) => {
      const d = ST[rt.sid];
      if (!d || d.sim !== 'grab' || !rt.s) return;
      const [x, y] = stageXY(rt, e);
      if (Math.hypot(x - rt.s.bx, y - rt.s.by) > rt.R * 1.6) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      rt.user.active = true; rt.user.owned = true; rt.user.x = x; rt.user.y = y;
    });
    el.addEventListener('pointermove', (e) => {
      const d = ST[rt.sid];
      if (!d || d.sim !== 'grab') return;
      const [x, y] = stageXY(rt, e);
      if (rt.user.active) { rt.user.x = x; rt.user.y = y; }
      const over = rt.s && Math.hypot(x - rt.s.bx, y - rt.s.by) < (rt.R || 20) * 1.6;
      el.style.cursor = rt.user.active ? 'grabbing' : over ? 'grab' : '';
    });
    const up = () => { if (rt.user.active) { rt.user.active = false; el.style.cursor = ''; } };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    io && io.observe(el);
    return rt;
  }
  function refreshDom(rt) {
    rt.root = rt.el.closest('[data-cellroot]');
    rt.dom = {};
    rt.words = [];
    if (!rt.root) return;
    rt.root.querySelectorAll('[data-d]').forEach((n) => (rt.dom[n.dataset.d] = n));
    rt.root.querySelectorAll('[data-w]').forEach((n) => { const i = +n.dataset.w; (rt.words[i] = rt.words[i] || []).push(n); });
    rt.ph = rt.root.querySelector('[data-ph]');
    rt.pt = rt.root.querySelector('[data-pt]');
  }
  function scan() {
    if (!root) return;
    for (const [el] of RT) if (!el.isConnected) { RT.delete(el); io && io.unobserve(el); }
    root.querySelectorAll('canvas[data-cell]').forEach((el) => { if (!RT.has(el)) RT.set(el, makeRT(el)); });
    for (const rt of RT.values()) { rt.sid = rt.el.dataset.state || rt.el.dataset.cell; refreshDom(rt); }
  }

  function poseAt(rt, d, elMs, reduced) {
    const nowMs = rt.start + elMs;
    const T = cellTime(d, elMs);
    let cdef = d, ct = T.t;
    if (rt.ov && nowMs >= rt.ov.t0) {
      cdef = rv(ST[rt.ov.sid], reduced);
      const oe = nowMs - rt.ov.t0;
      ct = cdef.mode === 'loop' ? cellTime(cdef, oe).t : Math.min(oe, cdef.dur);
    } else if (d.base) {
      cdef = rv(ST[d.base], reduced);
      ct = cellTime(cdef, elMs).t;
    }
    const p = Object.assign({}, BASE);
    for (const k in cdef.tracks) if (k.indexOf(':') < 0) p[k] = sampleTrack(cdef.tracks[k], ct);
    if (cdef !== d && !(rt.ov && nowMs >= rt.ov.t0)) for (const k in d.tracks) if (k.indexOf(':') < 0) p[k] = sampleTrack(d.tracks[k], T.t);
    if (cdef.path) { const q = bez3(cdef.path, p.u); p.x += q[0]; p.y += q[1]; }
    p._def = cdef; p._t = ct;
    return p;
  }
  function hasGazeTracks(d) { return !!(d.tracks && (d.tracks.gx || d.tracks.gy)); }

  function frame(now) {
    const O = getOpts();
    // Lectures de mise en page d'abord, écritures ensuite (pas de mise en page forcée par case).
    for (const rt of RT.values()) if (rt.visible) rt.rect = rt.el.getBoundingClientRect();
    for (const rt of RT.values()) {
      if (!rt.visible) { rt.last = now; continue; }
      const dt = Math.min(0.05, Math.max(0, (now - (rt.last || now)) / 1000));
      rt.last = now;
      try { renderRT(rt, now, dt, O); } catch (err) { if (!rt.err) { rt.err = 1; console.warn('[compagnon]', rt.id, err); } }
    }
  }

  function renderRT(rt, now, dt, O) {
    const el = rt.el, ds = el.dataset;
    const d0 = ST[rt.sid];
    if (!d0) return;
    const reduced = ds.reduced != null && ds.reduced !== '' ? ds.reduced === '1' : O.reduced;
    const d = rv(d0, reduced);
    const scene = SCENES[ds.scene || d.scene];
    const theme = ds.theme || O.theme, accent = ds.accent || O.accent;
    const pal = WIN[theme] || WIN.dark;
    let R = ds.size ? +ds.size / 2 : O.R;
    if (scene === SCENES.anatomy) R = 80;
    rt.R = R;
    const W = scene.W, H = scene.H, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (rt.W !== W || rt.H !== H || rt.dpr !== dpr) {
      rt.W = W; rt.H = H; rt.dpr = dpr;
      el.width = W * dpr; el.height = H * dpr;
      if (!el.style.width) el.style.width = W + 'px';
    }
    if (rt.ov && now > rt.ov.until) rt.ov = null;
    let elMs = now - rt.start;
    if (d.sim && rt.user.owned) { rt.start += dt * 1000; elMs = now - rt.start; }
    const T = cellTime(d, elMs);
    if (T.cyc !== rt.cyc) { rt.cyc = T.cyc; rt.s = null; rt.hist.length = 0; }
    const sv = {};
    for (const k in d.tracks) if (k.indexOf(':') > 0 && k.slice(0, 2) !== 'd:') sv[k] = sampleTrack(d.tracks[k], T.t);

    // Agents (compagnons dessinés)
    const agents = [];
    if (d.sim) {
      const r = d.sim === 'grab' ? simGrab(rt, d, T, dt, R, reduced, scene, sv, now) : simDrag(rt, d, T, dt, R, reduced, scene, sv);
      r.p.x += 0; agents.push({ p: r.p, R, fixed: r.fixed, vs: r.vs, key: 0, speed: r.speed || 0, sim: true });
    } else if (ds.special === 'sizes') {
      [16, 20, 28].forEach((r, i) => {
        const p = poseAt(rt, d, elMs + i * 900, reduced);
        p.x += [73, 220, 367][i]; p.y += scene.home[1];
        agents.push({ p, R: r, key: i });
      });
    } else {
      const p = poseAt(rt, d, elMs, reduced);
      const cdef = p._def;
      p.x += scene.home[0]; p.y += scene.home[1];
      const ag = { p, R, key: 0, cdef };
      if (!(hasGazeTracks(cdef) || (d !== cdef && hasGazeTracks(d)))) ag.fixed = d.gaze || null; else ag.trackGaze = true;
      const proc = Object.assign({ trail: !reduced, vel: false }, cdef.proc, reduced ? { trail: false, vel: false } : {});
      if (proc.trail || proc.vel) {
        const p1 = poseAt(rt, d, elMs - 16, reduced);
        const vx = (p.x - scene.home[0] - p1.x) / 0.016, vy = (p.y - scene.home[1] - p1.y) / 0.016;
        const sp = Math.hypot(vx, vy);
        if (sp < 4000) {
          ag.speed = sp;
          if (proc.vel && sp > 30) { const k = clamp(sp / 1400, 0, 1); ag.vs = { a: Math.atan2(vy, vx), al: 1 + 0.22 * k, cr: 1 - 0.13 * k }; }
          const st = clamp((sp - 450) / 750, 0, 1);
          if (proc.trail && st > 0) {
            ag.trail = [];
            for (let k = 6; k >= 1; k--) {
              const q = poseAt(rt, d, elMs - 16 * k, reduced);
              ag.trail.push({ x: q.x + scene.home[0], y: q.y + scene.home[1], sy: q.sy, s: 0.9 - k * 0.07, a: st * 0.38 * (1 - k / 7) });
            }
          }
        }
      }
      if (proc.zzz) ag.zzz = rt.ov ? now - rt.ov.t0 : elMs;
      if (d.words && !reduced) {
        const w = d.words, t = T.t;
        if (t >= w.start && t < w.start + w.n * w.step + 200) {
          const tw = w.start + Math.min(w.n - 1, Math.floor((t - w.start) / w.step)) * w.step;
          p.halo += 0.18 * Math.exp(-(t - tw) / 120);
        }
      }
      agents.push(ag);
    }
    // Trail pour les simulations : historique réel
    if (d.sim && !reduced) {
      const ag = agents[0];
      rt.hist.push({ x: ag.p.x, y: ag.p.y, sy: ag.p.sy, t: now });
      while (rt.hist.length && now - rt.hist[0].t > 140) rt.hist.shift();
      const st = clamp(((ag.speed || 0) - 450) / 750, 0, 1);
      if (st > 0) {
        ag.trail = [];
        for (let k = 6; k >= 1; k--) {
          const target = now - 16 * k;
          let best = null;
          for (const h of rt.hist) if (!best || Math.abs(h.t - target) < Math.abs(best.t - target)) best = h;
          if (best) ag.trail.push({ x: best.x, y: best.y, sy: best.sy, s: 0.9 - k * 0.07, a: st * 0.38 * (1 - k / 7) });
        }
      }
    }
    // Clignement, regard, désactivation
    const rect = rt.rect;
    rt.agents.length = Math.max(rt.agents.length, agents.length);
    agents.forEach((ag, i) => {
      const st = (rt.agents[i] = rt.agents[i] || { b: {}, gz: { x: 0, y: 0, vx: 0, vy: 0 } });
      const p = ag.p;
      const procBlink = !(ag.cdef && ag.cdef.proc && ag.cdef.proc.blink === false);
      if (procBlink && p.eyeArc + p.eyeLine + p.eyeCross < 0.3) p.eyeOpen *= blinkF(st.b, now);
      if (ag.trackGaze) { st.gz.x = p.gx; st.gz.y = p.gy; st.gz.vx = 0; st.gz.vy = 0; }
      else {
        ag.gz = st.gz;
        gazeStep(st.gz, gazeTarget(rt, ag, now, rect), dt);
        p.gx = clamp(st.gz.x, -1.2, 1.2); p.gy = clamp(st.gz.y, -1.2, 1.2);
      }
    });
    const off = ds.off === '1';
    rt.offA += ((off ? 0 : 1) - rt.offA) * Math.min(1, dt / 0.08);
    if (rt.offA < 0.999) agents.forEach((ag) => { ag.p.op *= rt.offA; ag.p.sc *= 0.6 + 0.4 * rt.offA; });

    // DOM : bulle, mots, curseur de saisie, frise
    if (rt.root) {
      const dv = {};
      for (const k in d0.tracks) {
        if (k.slice(0, 2) !== 'd:') continue;
        const [name, prop] = k.slice(2).split('.');
        dv[name] = dv[name] || {};
        if (d.tracks[k]) dv[name][prop] = sampleTrack(d.tracks[k], T.t);
      }
      for (const name in dv) {
        const n = rt.dom && rt.dom[name];
        if (!n) continue;
        const v = dv[name];
        n.style.opacity = v.op == null ? '' : v.op.toFixed(3);
        n.style.transform = v.sc == null && v.ty == null ? '' : `translateY(${(v.ty || 0).toFixed(2)}px) scale(${(v.sc == null ? 1 : v.sc).toFixed(4)})`;
      }
      if (d.words && rt.words) {
        for (let i = 0; i < rt.words.length; i++) {
          const ns = rt.words[i];
          if (!ns) continue;
          const q = clamp((T.t - (d.words.start + i * d.words.step)) / 120, 0, 1), e = EASES.out.f(q);
          for (const n of ns) {
            n.style.opacity = e.toFixed(3);
            n.style.transform = reduced ? '' : `translateY(${((1 - e) * 3).toFixed(2)}px)`;
          }
        }
      }
      if (rt.ph) rt.ph.style.transform = `scaleX(${clamp(T.t / d.dur, 0, 1).toFixed(4)})`;
      if (rt.pt) {
        const txt = d.sim && rt.user.owned ? 'à la main' : nf.format(Math.round(T.t)) + ' ms';
        if (rt.pt.textContent !== txt) rt.pt.textContent = txt;
      }
    }

    // Dessin
    const ctx = rt.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (scene.plain) { ctx.fillStyle = '#0b0d12'; ctx.fillRect(0, 0, W, H); }
    else ctx.drawImage(wall(W, H, theme, dpr), 0, 0, W, H);
    const rects = [];
    for (const w of scene.wins) {
      const a = { op: pick(sv, 'w:' + w.id + '.op', 1), sc: pick(sv, 'w:' + w.id + '.sc', 1), dx: pick(sv, 'w:' + w.id + '.dx', 0), dy: pick(sv, 'w:' + w.id + '.dy', 0), hl: pick(sv, 'w:' + w.id + '.hl', 0) };
      drawWindow(ctx, w, a, pal, accent);
      rects.push({ x: w.x + a.dx, y: w.y + a.dy, w: w.w, h: w.h, op: a.sc > 0.985 ? a.op : 0 });
    }
    if (scene.mini) drawMini(ctx, scene.mini, accent);
    if (sv['z:op'] != null) { const b = scene.wins.find((w) => w.btn); if (b) drawZone(ctx, b.btn, sv['z:op'], sv['z:sc'] == null ? 1 : sv['z:sc'], accent); }
    if (sv['fs:op'] != null) drawFull(ctx, W, H, sv['fs:op']);
    for (const ag of agents) { groundLight(ctx, ag, rects, accent, theme); drawCompanion(ctx, ag, accent, pal); }
    if (sv.cursor) drawCursor(ctx, sv.cursor);
    else if (sv['c:x'] != null) drawCursor(ctx, { x: sv['c:x'], y: sv['c:y'], op: pick(sv, 'c:op', 1), grab: 0 });
  }
  const pick = (o, k, dflt) => (o[k] == null ? dflt : o[k]);

  PC.mount = function (el, opts) {
    root = el;
    if (opts) getOpts = opts;
    if (!io) io = new IntersectionObserver((es) => es.forEach((en) => { const rt = RT.get(en.target); if (rt) rt.visible = en.isIntersecting; }), { rootMargin: '160px' });
    window.addEventListener('pointermove', onMove, { passive: true });
    scan();
    cancelAnimationFrame(raf);
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (now - lastScan > 500) { scan(); lastScan = now; }
      frame(now);
    };
    raf = requestAnimationFrame(loop);
  };
  PC.unmount = function () {
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onMove);
    for (const [el] of RT) io && io.unobserve(el);
    RT.clear();
  };
  PC.replay = function (id) {
    const now = performance.now();
    for (const rt of RT.values()) if (rt.id === id || (id && rt.id.indexOf(id + ':') === 0)) {
      rt.start = now; rt.s = null; rt.cyc = -1; rt.hist.length = 0; rt.ov = null; rt.user.owned = false; rt.user.active = false;
    }
  };
  PC.trigger = function (id, sid, ms) {
    const now = performance.now();
    for (const rt of RT.values()) if (rt.id === id) rt.ov = { sid, t0: now, until: now + ms };
  };

  /* ---------- Fiche ---------- */
  const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
  const LABELS = {
    x: ['Position X', 'px'], y: ['Position Y', 'px'], u: ['Progression sur la trajectoire', '0…1'], sx: ['Échelle X', ''], sy: ['Échelle Y', ''], sc: ['Échelle globale', ''],
    rot: ['Rotation', '°'], op: ['Opacité', ''], eyeOpen: ['Yeux · ouverture', '0…1'], gx: ['Regard X', '−1…1'], gy: ['Regard Y', '−1…1'], eyeScale: ['Yeux · échelle', ''],
    eyeArc: ['Yeux en arc · opacité', ''], eyeLine: ['Yeux fermés · opacité', ''], eyeCross: ['Yeux en croix · opacité', ''], halo: ['Halo · intensité', 'opacité'], haloScale: ['Halo · échelle', ''],
    warn: ['Teinte orange · opacité', ''], err: ['Teinte rouge · opacité', ''], ring: ['Éclair · échelle', ''], ringOp: ['Éclair · opacité', ''], spin: ['Reflet · rotation', '°'], spark: ['Étincelle · opacité', ''],
    'd:caret.op': ['Curseur de saisie · opacité', ''], 'd:s1.op': ['Statut « Lecture » · opacité', ''], 'd:s2.op': ['Statut « Commande » · opacité', ''], 'd:dot.op': ['Point de statut · opacité', ''], 'd:dot.sc': ['Point de statut · échelle', ''],
    'd:link.op': ['Lien · opacité', ''], 'd:answer.op': ['Réponse · opacité', ''], 'd:bubble.op': ['Bulle · opacité', ''], 'd:bubble.sc': ['Bulle · échelle', ''],
    'd:menu.op': ['Menu · opacité', ''], 'd:menu.ty': ['Menu · translateY', 'px'], 'd:menu.sc': ['Menu · échelle', ''],
    'z:op': ['Halo de zone · opacité', ''], 'z:sc': ['Halo de zone · échelle', ''], 'w:B.hl': ['Liseré de la fenêtre cible · opacité', ''],
    'w:A.op': ['Fenêtre · opacité', ''], 'w:A.sc': ['Fenêtre · échelle', ''], 'w:A.dx': ['Fenêtre · décalage X', 'px'], 'w:A.dy': ['Fenêtre · décalage Y', 'px'],
    'c:x': ['Curseur X', 'px'], 'c:y': ['Curseur Y', 'px'], 'c:grab': ['Bouton maintenu', '0/1'], 'c:op': ['Curseur · opacité', ''], 'fs:op': ['Jeu plein écran · opacité', '']
  };
  const ORDER_K = ['x', 'y', 'u', 'sx', 'sy', 'sc', 'rot', 'op', 'eyeOpen', 'gx', 'gy', 'eyeScale', 'eyeArc', 'eyeLine', 'eyeCross', 'halo', 'haloScale', 'warn', 'err', 'ring', 'ringOp', 'spin', 'spark'];
  const isDemo = (k) => /^(c:|fs:)/.test(k) || /^w:\w+\.(op|sc|dx|dy)$/.test(k);
  const SIGNED = /^(x|y|gx|gy|rot)$|\.(dx|dy|ty)$/;
  function fmtV(k, v) {
    if (Math.abs(v) < 1e-9) v = 0;
    let s = nf.format(v).replace('-', '−');
    if (SIGNED.test(k) && v > 0) s = '+' + s;
    return s;
  }
  function rowsOf(d, keys) {
    return keys.map((k) => {
      const lab = LABELS[k] || [k, ''];
      return {
        key: k, label: lab[0], unit: lab[1],
        text: d.tracks[k].map((kk, i) => (i ? '→' + (EASES[kk[2] || 'lin'] || EASES.lin).label + ' ' : '') + nf.format(Math.round(kk[0])) + ' : ' + fmtV(k, kk[1])).join('   ')
      };
    });
  }
  PC.fiche = function (id, reduced) {
    const d0 = ST[id];
    if (!d0) return null;
    const d = rv(d0, reduced);
    const ks = Object.keys(d.tracks);
    const comp = ks.filter((k) => k.indexOf(':') < 0).sort((a, b) => ORDER_K.indexOf(a) - ORDER_K.indexOf(b));
    const feat = ks.filter((k) => k.indexOf(':') > 0 && !isDemo(k));
    const demo = ks.filter(isDemo);
    const dur = d.dur;
    let modeLabel;
    if (d.sim) modeLabel = `Simulation · démo ${nf.format(dur)} ms`;
    else if (d.mode === 'loop' && d.loop && d.loop[0] > 0) modeLabel = `Entrée ${nf.format(d.loop[0])} ms, puis boucle ${nf.format(d.loop[1] - d.loop[0])} ms`;
    else if (d.mode === 'loop') modeLabel = `Boucle · ${nf.format(dur)} ms`;
    else modeLabel = `Une fois · ${nf.format(dur)} ms`;
    const phases = (d.phases || [[0, dur, '']]).map((p) => ({ label: p[2], range: `${nf.format(p[0])}–${nf.format(p[1])} ms`, left: ((p[0] / dur) * 100).toFixed(2) }));
    const cuts = phases.slice(1);
    const params = (d.params || []).map((p) => ({ label: p[0], text: p[1] }));
    if (reduced && d0.rm && !d0.sim) params.unshift({ label: 'Mouvement réduit', text: 'Variante affichée : ' + REDUCED_MOVE.charAt(0).toLowerCase() + REDUCED_MOVE.slice(1) });
    const sc = SCENES[d.scene];
    return {
      id, n: d.n, name: d.name, trig: d.trig, modeLabel, W: sc.W, H: sc.H, phases, cuts,
      rows: rowsOf(d, comp.concat(feat)), demoRows: rowsOf(d, demo), hasDemo: demo.length > 0,
      params, hint: d.hint || '', hasHint: !!d.hint, bubble: d.bubble || '', sim: !!d.sim
    };
  };
  PC.ids = (sec) => ORDER.filter((id) => ST[id].sec === sec);
  PC.legend = Object.keys(EASES).map((k) => ({ key: k, label: EASES[k].label, def: EASES[k].def }));
  PC.answer = ANSWER_BLOCKS;
  PC.ST = ST;
  PC.SCENES = SCENES;
  window.PhotonCompanion = PC;
})();
