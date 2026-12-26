<script lang="ts">
  // Panneau « Réglages » : thème (fond, accent, verre) enregistré avec le thème, général via saveSettings.
  import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import {
    BAR_SHORTCUTS,
    COMPANION_MATERIALS,
    COMPANION_SHORTCUTS,
    COMPANION_SIZES,
    DEFAULT_TINT,
    NOTIFY_SOURCES,
    SHORTCUTS,
    SOUND_PRESETS,
    shortcutLabel,
    type Background,
    type CompanionSettings,
    type FontSettings,
    type IslandRule,
    type IslandSettings,
    type NotifySettings,
    type Settings,
    type SoundPreset,
    type SoundSettings,
    type Theme
  } from '../../shared/model'
  import type { DisplayInfo } from '../../shared/api'
  import { play, type SoundName } from '../sound.svelte'
  import { HUD_KINDS, type HudKind } from '../../shared/hud'
  import { app, reducedMotion, saveTheme } from '../state.svelte'
  import { importedFamily, importedFontName, resolvedAccent } from './apply.svelte'
  import BackupSettings from './BackupSettings.svelte'
  import MemorySettings from './MemorySettings.svelte'
  import SkinPicker from './SkinPicker.svelte'
  import BridgeSettings from './BridgeSettings.svelte'
  import { matchesQuery } from './search'
  import IslandImageSetting from './IslandImageSetting.svelte' // --- actions ---
  import { BAR_HEIGHT } from '../../shared/bar' // --- bar ---
  import TaskbarSettings from './TaskbarSettings.svelte' // --- taskbar ---
  import {
    GAMEBAR_ITEMS,
    GAMEBAR_SHORTCUTS,
    type FpsState,
    type GameBarItem,
    type GameBarSettings
  } from '../../shared/gamebar'

  let { onclose, onintro }: { onclose: () => void; onintro: () => void } = $props()

  const TABS = [
    ['glow', 'Lumineux'],
    ['wallpaper', "Fond d'écran"],
    ['image', 'Image'],
    ['gradient', 'Dégradé']
  ] as const
  const SWATCHES = [
    ['Bleu', '#7CC4FF'],
    ['Violet', '#B69CFF'],
    ['Orange', '#FFB86B'],
    ['Menthe', '#6EF2C2']
  ] as const

  const SOUND_GROUPS = [
    ['window', 'Ouverture et fermeture', 'Quand Photon apparaît ou se cache'],
    ['clicks', 'Clics', 'Boutons, cases, réglages, changement de profil'],
    ['grid', 'Mode édition', 'Ajouter, supprimer, déplacer un widget']
  ] as const

  const soundPresets = Object.entries(SOUND_PRESETS) as [SoundPreset, readonly [string, string]][]
  // Aperçu d'une ambiance : les sons de Photon dans l'ordre d'une utilisation.
  const DEMO: SoundName[] = [
    'open',
    'tap',
    'toggleOn',
    'toggleOff',
    'panelOpen',
    'profile',
    'add',
    'drop',
    'remove',
    'editOff',
    'notify'
  ]
  const DEMO_STEP = 420 // ms entre deux sons

  const px = (value: number): string => `${value} px`
  const percent = (value: number): string => `${Math.round(value * 100)} %`
  const DOCK_TINT = '#0e0d14' // couleur proposée au premier réglage du verre du dock (Obsidienne)
  const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

  const initial = app.theme.background
  // Onglet affiché : « Image » reste affiché tant qu'aucune image n'est choisie (le fond ne change pas).
  let tab = $state(initial.type)
  // Dernières couleurs du dégradé, pour les retrouver en revenant sur l'onglet.
  let lastGradient =
    initial.type === 'gradient'
      ? { from: initial.from, to: initial.to }
      : { from: '#1b2a4a', to: '#5b2a6e' }

  const bg = $derived(app.theme.background)
  const manual = $derived(app.theme.accent !== 'auto')
  const accent = $derived(resolvedAccent())
  // Un raccourci écrit à la main dans settings.json reste affiché.
  const withCurrent = (current: string, list: readonly string[]): readonly string[] =>
    list.includes(current) ? list : [current, ...list]
  const shortcuts = $derived(withCurrent(app.settings.shortcut, SHORTCUTS))
  const barShortcuts = $derived(withCurrent(app.settings.barShortcut, BAR_SHORTCUTS))

  // Écrans branchés, lus à l'ouverture du panneau. Écran fixe débranché : gardé dans la liste.
  let displays = $state<DisplayInfo[]>([])
  void window.photon.displays().then((list) => (displays = list))
  const screens = $derived([
    { id: 'mouse', label: 'Écran de la souris' },
    { id: 'primary', label: 'Écran principal' },
    ...displays,
    ...(/^\d+$/.test(app.settings.screen) && !displays.some((d) => d.id === app.settings.screen)
      ? [{ id: app.settings.screen, label: 'Écran débranché' }]
      : [])
  ])

  let panel: HTMLElement

  // Focus sur le 1er contrôle à l'ouverture.
  $effect(() => {
    panel.querySelector<HTMLElement>('input:checked')?.focus()
  })

  function patchTheme(patch: Partial<Theme>): void {
    Object.assign(app.theme, patch)
    saveTheme()
  }

  function setGradient(patch: Partial<typeof lastGradient>): void {
    lastGradient = { ...lastGradient, ...patch }
    patchTheme({ background: { type: 'gradient', ...lastGradient } })
  }

  function pickTab(id: string): void {
    if (id === 'wallpaper' || id === 'glow') {
      tab = id
      patchTheme({ background: { type: id } })
    } else if (id === 'gradient') {
      tab = 'gradient'
      setGradient({})
    } else {
      tab = 'image'
    }
  }

  // Windows sert l'image d'après le thème enregistré : on l'écrit avant d'afficher le nouveau fond.
  async function chooseImage(): Promise<void> {
    const path = await window.photon.pickFile('image')
    if (!path) return
    const background: Background = { type: 'image', path }
    await window.photon.saveTheme({ ...$state.snapshot(app.theme), background })
    app.theme.background = background
  }

  const font = $derived(app.theme.font)
  const imported = $derived(importedFontName(font.family))

  function patchFont(patch: Partial<FontSettings>): void {
    patchTheme({ font: { ...app.theme.font, ...patch } })
  }

  // « 400 · normale » : graisse du texte courant une fois le décalage appliqué.
  function weightLabel(shift: number): string {
    const weight = 400 + shift
    const name =
      weight <= 250
        ? 'très fine'
        : weight <= 350
          ? 'fine'
          : weight <= 450
            ? 'normale'
            : weight <= 550
              ? 'medium'
              : weight <= 650
                ? 'semi-grasse'
                : 'grasse'
    return `${weight} · ${name}`
  }

  // Polices installées sur Windows (Local Font Access). Demandées à l'ouverture du panneau (le clic
  // sur la roue compte comme geste de l'utilisateur), sinon au 1er clic sur le menu.
  // Refusé ou indisponible : le menu n'a que la police de Photon et celle du thème.
  let installed = $state<string[]>([])
  let asked = false
  type LocalFonts = () => Promise<{ family: string }[]>

  async function loadFonts(): Promise<void> {
    const query = (window as unknown as { queryLocalFonts?: LocalFonts }).queryLocalFonts
    if (asked || !query) return
    asked = true
    try {
      const list = await query()
      installed = [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b))
    } catch {
      asked = false // pas de geste de l'utilisateur (Tab) : on redemandera au prochain clic
    }
  }

  void loadFonts()

  // Menu : police de Photon, police du thème (importée, ou Windows absente de la liste), installées.
  const fontOptions = $derived([
    ['', 'Satoshi (police de Photon)'],
    ...(font.family && !installed.includes(font.family)
      ? [[font.family, imported ? `${imported} (importée)` : font.family]]
      : []),
    ...installed.map((family) => [family, family])
  ])

  async function importFont(): Promise<void> {
    const path = await window.photon.pickFile('font')
    const copy = path && (await window.photon.importFile('font', path))
    if (copy) patchFont({ family: importedFamily(copy) })
  }

  async function setting(patch: Partial<Settings>): Promise<void> {
    try {
      // Copie simple : un sous-objet encore réactif (proxy) ne passe pas l'IPC.
      app.settings = await window.photon.saveSettings($state.snapshot(patch) as Partial<Settings>)
    } catch (error) {
      console.error('[photon] réglage non enregistré', error)
    }
  }

  // Compagnon : clés inconnues gardées (réglages d'une version plus récente).
  const companion = $derived(app.settings.companion)
  const companionSizes = Object.entries(COMPANION_SIZES).map(([id, [name]]) => [id, name] as const)
  const companionModes = [
    ['question', 'Question'],
    ['agent', 'Agent']
  ] as const
  const companionChatter = [
    ['normal', 'Normal'],
    ['silent', 'Silencieux']
  ] as const

  const companionMaterials = [
    ['glass', 'Verre'],
    ['light', 'Lumière'],
    ['candy', 'Bonbon'],
    ['classic', 'Classique']
  ] as const

  const companionTalk = [
    ['never', 'Jamais'],
    ['sometimes', 'Parfois'],
    ['often', 'Souvent']
  ] as const

  function patchCompanion(patch: Partial<CompanionSettings>): void {
    void setting({ companion: { ...app.settings.companion, ...patch } })
  }

  const notifications = $derived(app.settings.notifications)
  const notifySources = Object.entries(NOTIFY_SOURCES)

  function patchNotify(patch: Partial<NotifySettings>): void {
    void setting({ notifications: { ...app.settings.notifications, ...patch } })
  }

  // Sons : appliqués tout de suite (le clic sur la case sonne déjà selon le nouveau choix),
  // enregistrés ensuite. Curseur du volume : enregistré, avec un son d'aperçu, une fois lâché.
  let soundTimer: ReturnType<typeof setTimeout> | undefined
  const sound = $derived(app.settings.sound)

  let demoTimers: ReturnType<typeof setTimeout>[] = []
  $effect(() => () => demoTimers.forEach(clearTimeout)) // panneau fermé : l'aperçu s'arrête

  function demo(full: boolean): void {
    demoTimers.forEach(clearTimeout)
    const names: SoundName[] = full ? DEMO : ['toggleOn', 'notify']
    demoTimers = names.map((name, i) => setTimeout(() => play(name, true), i * DEMO_STEP))
  }

  function pickPreset(preset: SoundPreset): void {
    patchSound({ preset })
    demo(false)
  }

  // --- Barre de jeu ---
  const gameBar = $derived(app.settings.gameBar)
  const gameBarItems = Object.entries(GAMEBAR_ITEMS) as [GameBarItem, string][]
  const gameBarShortcuts = $derived(withCurrent(app.settings.gameBar.shortcut, GAMEBAR_SHORTCUTS))
  const CORNERS = [
    ['top-left', 'Haut gauche'],
    ['top-right', 'Haut droite'],
    ['bottom-left', 'Bas gauche'],
    ['bottom-right', 'Bas droite']
  ] as const
  let fpsCheck = $state<FpsState | null>(null) // droits du compteur FPS, vérifiés à l'activation
  let fpsHelp = $state(false)

  // Curseurs : appliqués tout de suite à l'écran, enregistrés une fois lâchés.
  let gameBarTimer: ReturnType<typeof setTimeout> | undefined
  function patchGameBar(patch: Partial<GameBarSettings>, later = false): void {
    const next = { ...app.settings.gameBar, ...patch }
    app.settings.gameBar = next
    clearTimeout(gameBarTimer)
    if (!later) return void setting({ gameBar: next })
    gameBarTimer = setTimeout(() => void setting({ gameBar: next }), 250)
  }

  // Ordre d'affichage : celui de la liste, quel que soit l'ordre des clics.
  function toggleGameBarItem(item: GameBarItem, on: boolean): void {
    const chosen = on ? [...gameBar.items, item] : gameBar.items.filter((i) => i !== item)
    patchGameBar({ items: gameBarItems.map(([id]) => id).filter((id) => chosen.includes(id)) })
  }

  async function addGameBarApps(): Promise<void> {
    const names = await window.photon.pickAutoApps()
    patchGameBar({ apps: [...new Set([...gameBar.apps, ...names])].slice(0, 20) })
  }

  $effect(() => {
    if (gameBar.enabled && gameBar.items.includes('fps') && fpsCheck === null) {
      void window.photon.gameBarFps().then((state) => (fpsCheck = state))
    }
  })

  function patchSound(patch: Partial<SoundSettings>, later = false): void {
    const next = { ...app.settings.sound, ...patch }
    app.settings.sound = next
    clearTimeout(soundTimer)
    if (!later) return void setting({ sound: next })
    soundTimer = setTimeout(() => {
      void setting({ sound: next })
      play('toggleOn', true)
    }, 250)
  }

  // --- Îlot ---
  const island = $derived(app.settings.island)
  const ISLAND_RULES = [
    ['show', 'Toujours afficher'],
    ['dot', 'Réduire à un point'],
    ['hide', 'Cacher']
  ] as const
  const ISLAND_SHOW = [
    ['clock', 'Heure'],
    ['music', 'Musique en cours'],
    ['timer', 'Pomodoro ou compte à rebours']
  ] as const
  const MAX_ISLAND_APPS = 50
  const HUD_ITEMS = Object.entries(HUD_KINDS) as [HudKind, string][]

  function patchIsland(patch: Partial<IslandSettings>): void {
    void setting({ island: { ...app.settings.island, ...patch } })
  }

  async function addIslandApps(): Promise<void> {
    const names = await window.photon.pickAutoApps()
    const added = names.filter((name) => !(name in island.apps))
    const apps = {
      ...island.apps,
      ...Object.fromEntries(added.map((n) => [n, 'show' as IslandRule]))
    }
    patchIsland({ apps: Object.fromEntries(Object.entries(apps).slice(0, MAX_ISLAND_APPS)) })
  }

  // --- Rubriques et recherche ---
  // Chaque <section> porte sa rubrique (data-cat, sur elle ou un parent) et des mots-clés
  // (data-keywords). La recherche (search.ts) parcourt toutes les rubriques.
  const CATEGORIES = [
    ['look', 'Apparence'],
    ['window', 'Fenêtre'],
    ['companion', 'Compagnon'],
    ['island', 'Îlot et barre'],
    ['alerts', 'Sons et notifs'],
    ['advanced', 'Avancé']
  ] as const
  let category = $state<(typeof CATEGORIES)[number][0]>('look')
  let query = $state('')
  let empty = $state(false)

  function filter(): void {
    if (!panel) return
    const searching = query.trim() !== ''
    const matches = (text: string): boolean => matchesQuery(text, query)
    let found = false
    for (const section of panel.querySelectorAll<HTMLElement>('section')) {
      const group = section.closest<HTMLElement>('[data-cat]')
      const rows = [...section.children].filter(
        (child): child is HTMLElement => child instanceof HTMLElement && child.tagName !== 'H3'
      )
      if (!searching) {
        section.hidden = group?.dataset.cat !== category
        for (const row of rows) row.hidden = false
        continue
      }
      // Titre trouvé : toute la section. Sinon les lignes trouvées (titre compris : « compagnon
      // taille »), sinon toute la section si ses mots-clés correspondent (« transparence » → Verre).
      const title = section.querySelector('h3')?.textContent ?? ''
      const keywords = `${group?.dataset.keywords ?? ''} ${section.dataset.keywords ?? ''}`
      const hits = rows.filter((row) => matches(`${title} ${row.textContent ?? ''}`))
      const shown = matches(title) ? rows : hits.length > 0 ? hits : matches(keywords) ? rows : []
      for (const row of rows) row.hidden = !shown.includes(row)
      const any = shown.length > 0
      section.hidden = !any
      found ||= any
    }
    empty = searching && !found
  }

  $effect(() => {
    void query
    void category
    filter()
  })
  // Lignes qui apparaissent après coup ({#if}) : on refiltre. Seul childList est observé, donc
  // l'attribut hidden posé par filter ne relance pas l'observateur.
  $effect(() => {
    if (!panel) return
    const observer = new MutationObserver(filter)
    observer.observe(panel, { childList: true, subtree: true })
    return () => observer.disconnect()
  })

  function setIslandApp(name: string, rule: IslandRule | null): void {
    const apps = { ...island.apps }
    if (rule) apps[name] = rule
    else delete apps[name]
    patchIsland({ apps })
  }
</script>

{#snippet segmented(
  label: string,
  name: string,
  options: readonly (readonly [string, string])[],
  value: string,
  pick: (id: string) => void
)}
  <fieldset class="seg">
    <legend class="sr">{label}</legend>
    {#each options as [id, text] (id)}
      <label>
        <input type="radio" {name} value={id} checked={value === id} onchange={() => pick(id)} />
        <span>{text}</span>
      </label>
    {/each}
  </fieldset>
{/snippet}

{#snippet range(
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  format: (value: number) => string,
  set: (value: number) => void,
  hint?: string
)}
  <label class="field">
    <span class="line">
      <span>{label}</span>
      <span class="value" aria-hidden="true">{format(value)}</span>
    </span>
    <input
      type="range"
      {min}
      {max}
      {step}
      {value}
      aria-valuetext={format(value)}
      style:--fill="{((value - min) / (max - min)) * 100}%"
      oninput={(event) => set(event.currentTarget.valueAsNumber)}
    />
    {#if hint}<small>{hint}</small>{/if}
  </label>
{/snippet}

{#snippet picker(label: string, value: string, set: (value: string) => void)}
  <label class="color">
    <input type="color" {value} oninput={(event) => set(event.currentTarget.value)} />
    <span>{label}</span>
  </label>
{/snippet}

<div class="settings" role="dialog" aria-label="Réglages" bind:this={panel}>
  <header class="head">
    <h2>Réglages</h2>
    <button
      type="button"
      class="action icon"
      aria-label="Fermer les réglages"
      title="Fermer"
      onclick={onclose}
    >
      <XIcon size={18} weight="bold" aria-hidden="true" />
    </button>
  </header>

  <div class="finder">
    <label class="search">
      <MagnifyingGlassIcon size={16} aria-hidden="true" />
      <input
        bind:value={query}
        type="search"
        placeholder="Chercher un réglage"
        aria-label="Chercher un réglage"
        data-settings-search
        onkeydown={(event) => {
          // Échap vide d'abord la recherche, puis (recherche vide) ferme les réglages.
          if (event.key === 'Escape' && query) {
            event.stopPropagation()
            query = ''
          }
        }}
      />
    </label>
    {#if !query.trim()}
      <div class="tabs" role="tablist" aria-label="Rubriques des réglages">
        {#each CATEGORIES as [id, label] (id)}
          <button
            type="button"
            role="tab"
            aria-selected={category === id}
            onclick={() => (category = id)}>{label}</button
          >
        {/each}
      </div>
    {/if}
  </div>

  <section
    data-cat="look"
    data-keywords="fond d'écran image dégradé lumineux wallpaper couleur du panneau teinte musique"
  >
    <h3>Fond</h3>
    {@render segmented('Type de fond', 'background', TABS, tab, pickTab)}
    {#if tab === 'image'}
      <div class="row">
        <button type="button" class="action" onclick={chooseImage}>Choisir une image…</button>
        {#if bg.type === 'image'}
          <span class="file" title={bg.path}>{fileName(bg.path)}</span>
        {/if}
      </div>
    {:else if bg.type === 'gradient'}
      <div class="row">
        {@render picker('Début', bg.from, (from) => setGradient({ from }))}
        {@render picker('Fin', bg.to, (to) => setGradient({ to }))}
      </div>
    {/if}
    <div class="row">
      {@render picker('Couleur du panneau', app.theme.tint, (tint) => patchTheme({ tint }))}
      {#if app.theme.tint !== DEFAULT_TINT}
        <button type="button" class="action" onclick={() => patchTheme({ tint: DEFAULT_TINT })}
          >Par défaut</button
        >
      {/if}
    </div>
    <label class="check">
      <input
        type="checkbox"
        checked={app.theme.musicTint}
        onchange={(event) => patchTheme({ musicTint: event.currentTarget.checked })}
      />
      <span>Teinter Photon selon la musique</span>
      <small>Le verre prend la couleur de la pochette pendant la lecture</small>
    </label>
  </section>

  <section data-cat="look" data-keywords="accent couleur thème">
    <h3>Couleur d'accent</h3>
    {@render segmented(
      "Mode de l'accent",
      'accent',
      [
        ['auto', 'Selon le fond'],
        ['manual', 'Manuelle']
      ],
      manual ? 'manual' : 'auto',
      (id) => patchTheme({ accent: id === 'manual' ? accent : 'auto' })
    )}
    <div class="row">
      {#each SWATCHES as [name, hex] (hex)}
        <button
          type="button"
          class="swatch"
          style:--c={hex}
          aria-label={name}
          title={name}
          aria-pressed={manual && accent.toLowerCase() === hex.toLowerCase()}
          onclick={() => patchTheme({ accent: hex })}
        ></button>
      {/each}
      {@render picker('Personnalisée', accent, (value) => patchTheme({ accent: value }))}
    </div>
  </section>

  <section
    data-cat="look"
    data-keywords="transparence flou opacité arrondi coins densité compacte aérée verre"
  >
    <h3>Verre</h3>
    <!-- Mode fenêtre : flou de Windows (acrylic, fixe), sauf avec le flou réglable. -->
    {@render range(
      'Flou du verre',
      app.theme.blur,
      0,
      120,
      1,
      px,
      (blur) => patchTheme({ blur }),
      app.settings.mode === 'window' && !app.settings.liveBlur
        ? 'En mode fenêtre : activer « Flou réglable » ci-dessous'
        : undefined
    )}
    {@render range('Opacité du verre', app.theme.opacity, 0, 1, 0.01, percent, (opacity) =>
      patchTheme({ opacity })
    )}
    <label class="check">
      <input
        type="checkbox"
        checked={app.settings.liveBlur}
        onchange={(event) => setting({ liveBlur: event.currentTarget.checked })}
      />
      <span>Flou réglable en mode fenêtre</span>
      <small>
        Photon filme l'écran derrière lui (≈ 2 % de CPU, seulement ouvert) et n'apparaît plus dans
        les captures d'écran
      </small>
    </label>
    {@render range('Arrondi', app.theme.radius, 0, 40, 1, px, (radius) => patchTheme({ radius }))}
    <div class="field">
      <span class="line" aria-hidden="true">Densité</span>
      {@render segmented(
        'Densité',
        'density',
        [
          ['compact', 'Compacte'],
          ['comfortable', 'Aérée']
        ],
        app.theme.density,
        (id) => patchTheme({ density: id === 'compact' ? 'compact' : 'comfortable' })
      )}
    </div>
  </section>

  <section data-cat="look" data-keywords="texte écriture taille graisse gras font typographie">
    <h3>Police</h3>
    <label class="field">
      <span class="line">Police</span>
      <select
        value={font.family}
        onpointerdown={loadFonts}
        onchange={(event) => patchFont({ family: event.currentTarget.value })}
      >
        {#each fontOptions as [family, label] (family)}
          <option value={family}>{label}</option>
        {/each}
      </select>
      <small>Polices installées sur Windows, ou un fichier .ttf, .otf, .woff importé</small>
    </label>
    <div class="row">
      <button type="button" class="action" onclick={importFont}>Importer une police…</button>
    </div>
    {@render range('Graisse', font.weight, -200, 300, 50, weightLabel, (weight) =>
      patchFont({ weight })
    )}
    {@render range('Taille du texte', font.scale, 0.8, 1.4, 0.05, percent, (scale) =>
      patchFont({ scale })
    )}
  </section>

  <section
    data-cat="window"
    data-keywords="plein écran fenêtre fenêtré écran moniteur deuxième second épingler permanent toujours devant au-dessus rester ouvert"
  >
    <h3>Fenêtre</h3>
    <div class="field">
      <span class="line" aria-hidden="true">Mode</span>
      {@render segmented(
        'Mode',
        'mode',
        [
          ['fullscreen', 'Plein écran'],
          ['window', 'Fenêtre']
        ],
        app.settings.mode,
        (id) => setting({ mode: id === 'window' ? 'window' : 'fullscreen' })
      )}
    </div>
    {#if app.settings.mode === 'fullscreen'}
      <label class="check">
        <input
          type="checkbox"
          checked={app.theme.fill}
          onchange={(event) => patchTheme({ fill: event.currentTarget.checked })}
        />
        <span>Remplir tout l'écran</span>
        <small>Le panneau va jusqu'aux bords, sans marge autour</small>
      </label>
      {#if !app.theme.fill}
        {@render range(
          'Largeur du panneau',
          app.theme.panelWidth,
          0.5,
          1,
          0.01,
          percent,
          (panelWidth) => patchTheme({ panelWidth })
        )}
      {/if}
    {/if}
    <label class="check">
      <input
        type="checkbox"
        checked={app.settings.alwaysOnTop}
        disabled={app.settings.mode !== 'window'}
        onchange={(event) => setting({ alwaysOnTop: event.currentTarget.checked })}
      />
      <span>Toujours au-dessus</span>
      {#if app.settings.mode !== 'window'}<small>Mode fenêtre uniquement</small>{/if}
    </label>
    <label class="check">
      <input
        type="checkbox"
        checked={app.settings.pinned && app.settings.mode === 'window'}
        onchange={(event) =>
          setting(
            event.currentTarget.checked ? { pinned: true, mode: 'window' } : { pinned: false }
          )}
      />
      <span>Rester ouvert</span>
      <small>
        Passe en mode fenêtre. Ni Échap ni une app ouverte ne cachent Photon, affiché au démarrage.
        Le raccourci le cache toujours.
      </small>
    </label>
    <label class="field">
      <span class="line">Écran</span>
      <select
        value={app.settings.screen}
        onchange={(event) => setting({ screen: event.currentTarget.value })}
      >
        {#each screens as option (option.id)}
          <option value={option.id}>{option.label}</option>
        {/each}
      </select>
      <small>Jamais par-dessus un jeu ou une vidéo en plein écran s'il y a un autre écran</small>
    </label>
  </section>

  <section
    data-cat="window"
    data-keywords="raccourci clavier touche barre de commande animations intro ouverture profils automatique"
  >
    <h3>Raccourcis et comportement</h3>
    <label class="field">
      <span class="line">Raccourci</span>
      <select
        value={app.settings.shortcut}
        onchange={(event) => setting({ shortcut: event.currentTarget.value })}
      >
        {#each shortcuts as shortcut (shortcut)}
          <option value={shortcut}>{shortcutLabel(shortcut)}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span class="line">Barre de commande seule</span>
      <select
        value={app.settings.barShortcut}
        onchange={(event) => setting({ barShortcut: event.currentTarget.value })}
      >
        {#each barShortcuts as shortcut (shortcut)}
          <option value={shortcut}>{shortcutLabel(shortcut)}</option>
        {/each}
      </select>
    </label>
    <label class="check">
      <input
        type="checkbox"
        checked={app.settings.reduceMotion}
        onchange={(event) => setting({ reduceMotion: event.currentTarget.checked })}
      />
      <span>Réduire les animations</span>
    </label>
    <button type="button" class="action" disabled={reducedMotion()} onclick={onintro}>
      Revoir l'animation d'ouverture
    </button>
    <label class="check">
      <input
        type="checkbox"
        checked={app.settings.autoProfiles}
        onchange={(event) => setting({ autoProfiles: event.currentTarget.checked })}
      />
      <span>Bascule automatique des profils</span>
      <small>Règles de chaque profil : bouton « Auto » en mode édition</small>
    </label>
  </section>

  <section
    data-cat="companion"
    data-keywords="assistant claude boule bulle agent personnage danse mémoire balade question skin chat lapin fantôme flamme robot"
  >
    <h3>Compagnon</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={companion.enabled}
        onchange={(event) => patchCompanion({ enabled: event.currentTarget.checked })}
      />
      <span>Afficher le compagnon</span>
      <small>Vit sur le bureau, hors de Photon</small>
    </label>
    {#if companion.enabled}
      <div class="field">
        <span class="line" aria-hidden="true">Taille</span>
        {@render segmented(
          'Taille du compagnon',
          'companionSize',
          companionSizes,
          companion.size,
          (id) => patchCompanion({ size: id === 'small' || id === 'large' ? id : 'medium' })
        )}
      </div>
      <div class="field">
        <span class="line" aria-hidden="true">Skin</span>
        <SkinPicker
          value={companion.skin}
          material={companion.material}
          accent={resolvedAccent()}
          pick={(skin) => patchCompanion({ skin })}
        />
      </div>
      <div class="field">
        <span class="line" aria-hidden="true">Matière</span>
        {@render segmented(
          'Matière du compagnon',
          'companionMaterial',
          companionMaterials,
          companion.material,
          (id) => {
            const material = COMPANION_MATERIALS.find((m) => m === id)
            if (material) patchCompanion({ material })
          }
        )}
      </div>
      <label class="field">
        <span class="line">Raccourci pour lui parler</span>
        <select
          value={companion.shortcut}
          onchange={(event) => {
            const value = event.currentTarget.value
            const shortcut = COMPANION_SHORTCUTS.find((s) => s === value)
            if (shortcut !== undefined) patchCompanion({ shortcut })
          }}
        >
          {#each COMPANION_SHORTCUTS as shortcut (shortcut)}
            <option value={shortcut}>{shortcut ? shortcutLabel(shortcut) : 'Aucun'}</option>
          {/each}
        </select>
      </label>
      <div class="field">
        <span class="line" aria-hidden="true">Mode</span>
        {@render segmented(
          'Mode du compagnon',
          'companionMode',
          companionModes,
          companion.mode,
          (id) => patchCompanion({ mode: id === 'agent' ? 'agent' : 'question' })
        )}
        <small>Mode de la bulle à chaque lancement</small>
      </div>
      <div class="field">
        <span class="line" aria-hidden="true">Bavardage</span>
        {@render segmented(
          'Bavardage du compagnon',
          'companionChatter',
          companionChatter,
          companion.chatter,
          (id) => patchCompanion({ chatter: id === 'silent' ? 'silent' : 'normal' })
        )}
        <small>Silencieux : il ne parle que si tu lui parles</small>
      </div>
      <div class="field">
        <span class="line" aria-hidden="true">Parler de lui-même</span>
        {@render segmented(
          'Parler de lui-même',
          'companionTalk',
          companionTalk,
          companion.talk,
          (id) => patchCompanion({ talk: id === 'never' || id === 'often' ? id : 'sometimes' })
        )}
        <small>
          {companion.chatter === 'silent'
            ? 'Bavardage normal uniquement'
            : 'Une remarque ou une question, au plus toutes les 45 min (Souvent : 15 min). Claude ne reçoit que le nom de l’app ouverte et sa mémoire'}
        </small>
      </div>
      <label class="check">
        <input
          type="checkbox"
          checked={companion.roam}
          onchange={(event) => patchCompanion({ roam: event.currentTarget.checked })}
        />
        <span>Se balader</span>
        <small
          >Il marche, saute sur une fenêtre voisine et s'occupe quand tu ne te sers pas de lui</small
        >
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={companion.announce}
          disabled={companion.chatter === 'silent'}
          onchange={(event) => patchCompanion({ announce: event.currentTarget.checked })}
        />
        <span>Annoncer les notifications de Photon</span>
        <small>
          {companion.chatter === 'silent'
            ? 'Bavardage normal uniquement'
            : 'Dans sa bulle quand Photon est caché, sauf la musique'}
        </small>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={companion.brief}
          disabled={companion.chatter === 'silent'}
          onchange={(event) => patchCompanion({ brief: event.currentTarget.checked })}
        />
        <span>Brief du matin</span>
        <small>Une fois par jour, le matin, si le bavardage est normal</small>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={companion.groove}
          onchange={(event) => patchCompanion({ groove: event.currentTarget.checked })}
        />
        <span>Danser sur la musique</span>
        <small>
          Casque et danse quand la musique de Photon joue. Il écoute le son du PC, rien n'est
          enregistré
        </small>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={companion.mic}
          disabled={!companion.groove}
          onchange={(event) => patchCompanion({ mic: event.currentTarget.checked })}
        />
        <span>Mode écoute</span>
        <small>
          Il écoute le micro en permanence pour danser sur la musique autour de toi. Rien n'est
          enregistré
        </small>
      </label>
      <MemorySettings />
    {/if}
  </section>

  <section data-cat="alerts" data-keywords="son audio bruit clic ambiance volume">
    <h3>Sons</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={sound.enabled}
        onchange={(event) => patchSound({ enabled: event.currentTarget.checked })}
      />
      <span>Sons de Photon</span>
      <small>Le volume de Windows n'est jamais modifié</small>
    </label>
    {#if sound.enabled}
      <fieldset class="presets">
        <legend>Ambiance</legend>
        {#each soundPresets as [id, [name, hint]] (id)}
          <label>
            <input
              type="radio"
              name="sound-preset"
              value={id}
              checked={sound.preset === id}
              onchange={() => pickPreset(id)}
            />
            <span>{name}</span>
            <small>{hint}</small>
          </label>
        {/each}
      </fieldset>
      <button type="button" class="action" onclick={() => demo(true)}>Écouter l'ambiance</button>
      {@render range('Volume', sound.volume, 0, 1, 0.05, percent, (volume) =>
        patchSound({ volume }, true)
      )}
      {#each SOUND_GROUPS as [group, label, hint] (group)}
        <label class="check">
          <input
            type="checkbox"
            checked={sound[group]}
            onchange={(event) => patchSound({ [group]: event.currentTarget.checked })}
          />
          <span>{label}</span>
          <small>{hint}</small>
        </label>
      {/each}
    {/if}
  </section>

  <section data-cat="alerts" data-keywords="alertes rappels toast urssaf anniversaires">
    <h3>Notifications</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={notifications.enabled}
        onchange={(event) => patchNotify({ enabled: event.currentTarget.checked })}
      />
      <span>Notifications de Photon</span>
      <small>L'avertissement avant un arrêt du PC part toujours</small>
    </label>
    <div class="field">
      <span class="line" aria-hidden="true">Style</span>
      {@render segmented(
        'Style des notifications',
        'notifyStyle',
        [
          ['photon', 'Photon'],
          ['windows', 'Windows']
        ],
        notifications.style,
        (id) => patchNotify({ style: id === 'windows' ? 'windows' : 'photon' })
      )}
      <small class="hint">
        {notifications.style === 'photon'
          ? 'Cartes de Photon en bas à droite. En jeu plein écran ou en Ne pas déranger, Windows prend le relais.'
          : 'Centre de notifications de Windows.'}
      </small>
    </div>
    {#if notifications.enabled}
      {#each notifySources as [source, [label, hint]] (source)}
        <label class="check">
          <input
            type="checkbox"
            checked={notifications.sources[source] !== false}
            onchange={(event) =>
              patchNotify({
                sources: { ...notifications.sources, [source]: event.currentTarget.checked }
              })}
          />
          <span>{label}</span>
          <small>{hint}</small>
        </label>
      {/each}
    {/if}
    <button type="button" class="action" onclick={() => window.photon.notifyTest()}>
      Envoyer une notification d'essai
    </button>
  </section>

  <section
    data-cat="island"
    data-keywords="ilot dynamic island pilule dock barre musique pop-up volume luminosité batterie"
  >
    <h3>Îlot</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={island.enabled}
        onchange={(event) => patchIsland({ enabled: event.currentTarget.checked })}
      />
      <span>Îlot ou barre sur le bord de l'écran</span>
      <small>Heure, musique et minuteur toujours visibles ; survol pour les contrôles</small>
    </label>
    {#if island.enabled}
      <!-- --- bar --- -->
      <div class="field">
        <span class="line" aria-hidden="true">Affichage</span>
        {@render segmented(
          "Affichage de l'îlot",
          'islandLayout',
          [
            ['island', 'Îlot'],
            ['dock', 'Dock'],
            ['bar', 'Barre']
          ],
          island.layout,
          (id) => patchIsland({ layout: id === 'bar' || id === 'dock' ? id : 'island' })
        )}
        {#if island.layout === 'dock'}
          <small>
            Pilule flottante avec tes apps (Réglages › Barre des tâches) et tes widgets ; crayon au
            bout pour en ajouter
          </small>
        {:else if island.layout === 'bar'}
          <small>Crayon au bout de la barre : ajouter, ranger et élargir des widgets</small>
        {/if}
      </div>
      {#if island.layout === 'dock'}
        <div class="field">
          <span class="line" aria-hidden="true">Style</span>
          {@render segmented(
            'Style du dock',
            'dockLook',
            [
              ['obsidian', 'Obsidienne'],
              ['drop', 'Goutte'],
              ['horizon', 'Horizon']
            ],
            island.dockLook,
            (id) => patchIsland({ dockLook: id === 'drop' || id === 'horizon' ? id : 'obsidian' })
          )}
        </div>
        <div class="row">
          {@render picker('Couleur du verre', island.dockTint || DOCK_TINT, (dockTint) =>
            patchIsland({ dockTint })
          )}
          {#if island.dockTint}
            <button type="button" class="action" onclick={() => patchIsland({ dockTint: '' })}
              >Celle du style</button
            >
          {/if}
        </div>
        {@render range('Opacité du verre', island.dockOpacity, 0, 1, 0.01, percent, (dockOpacity) =>
          patchIsland({ dockOpacity, dockTint: island.dockTint || DOCK_TINT })
        )}
      {/if}
      {#if island.layout !== 'island'}
        <div class="field">
          <span class="line" aria-hidden="true">Bord</span>
          {@render segmented(
            island.layout === 'dock' ? 'Bord du dock' : 'Bord de la barre',
            'islandEdge',
            [
              ['top', 'En haut'],
              ['bottom', 'En bas']
            ],
            island.edge,
            (id) => patchIsland({ edge: id === 'top' ? 'top' : 'bottom' })
          )}
        </div>
        {@render range(
          island.layout === 'dock' ? 'Hauteur du dock' : 'Hauteur de la barre',
          island.height,
          BAR_HEIGHT.min,
          BAR_HEIGHT.max,
          2,
          px,
          (height) => patchIsland({ height })
        )}
        <label class="check">
          <input
            type="checkbox"
            checked={island.autoHide}
            onchange={(event) => patchIsland({ autoHide: event.currentTarget.checked })}
          />
          <span>Masquer automatiquement</span>
          <small>
            Les apps prennent tout l'écran ; souris tout {island.edge === 'top'
              ? 'en haut'
              : 'en bas'}
            pour faire sortir {island.layout === 'dock' ? 'le dock' : 'la barre'}
          </small>
        </label>
      {:else}
        <div class="field">
          <span class="line" aria-hidden="true">Forme</span>
          {@render segmented(
            "Forme de l'îlot",
            'islandShape',
            [
              ['float', 'Îlot flottant'],
              ['notch', 'Encoche']
            ],
            island.shape,
            (id) => patchIsland({ shape: id === 'notch' ? 'notch' : 'float' })
          )}
        </div>
      {/if}
      <label class="field">
        <span class="line">Écran de l'îlot</span>
        <select
          value={island.screen}
          onchange={(event) =>
            patchIsland({ screen: event.currentTarget.value as IslandSettings['screen'] })}
        >
          <option value="primary">Écran principal</option>
          <option value="mouse">Écran de la souris</option>
          <option value="all">Tous les écrans</option>
        </select>
      </label>
      <!-- --- glass --- -->
      <label class="field">
        <span class="line">Verre de l'îlot</span>
        <select
          value={island.glass}
          onchange={(event) =>
            patchIsland({ glass: event.currentTarget.value as IslandSettings['glass'] })}
        >
          <option value="wallpaper">Fond d'écran flouté (léger)</option>
          <option value="live">Flou réel de l'écran</option>
        </select>
        <small>
          {island.glass === 'live'
            ? "Les fenêtres derrière l'îlot transparaissent. L'îlot filme son écran : il n'apparaît plus dans les captures et les vidéos (OBS, Discord)"
            : "Aucun calcul, l'îlot reste visible dans les captures et les vidéos"}
        </small>
      </label>
      <IslandImageSetting />
      {#if island.layout === 'dock' || (island.shape === 'float' && island.layout === 'island')}
        {@render range('Distance du bord', island.offset, 0, 64, 1, px, (offset) =>
          patchIsland({ offset })
        )}
      {/if}
      <fieldset class="field plain">
        <legend class="line">Au repos</legend>
        {#each ISLAND_SHOW as [key, label] (key)}
          <label class="check">
            <input
              type="checkbox"
              checked={island.show[key]}
              onchange={(event) =>
                patchIsland({ show: { ...island.show, [key]: event.currentTarget.checked } })}
            />
            <span>{label}</span>
          </label>
        {/each}
      </fieldset>
      <!-- --- wave --- -->
      <label class="check">
        <input
          type="checkbox"
          checked={island.wave.enabled}
          onchange={(event) =>
            patchIsland({ wave: { ...island.wave, enabled: event.currentTarget.checked } })}
        />
        <span>Onde musicale</span>
        <small>Le bas de la pilule ondule au rythme de la musique en cours</small>
      </label>
      {#if island.wave.enabled}
        {@render range('Force', island.wave.strength, 0, 2, 0.1, percent, (strength) =>
          patchIsland({ wave: { ...island.wave, strength } })
        )}
      {/if}
      <!-- --- music --- -->
      <fieldset class="field plain">
        <legend class="line">Musique dans l'îlot</legend>
        <label class="check">
          <input
            type="checkbox"
            checked={island.cover}
            onchange={(event) => patchIsland({ cover: event.currentTarget.checked })}
          />
          <span>Couleurs de la pochette</span>
          <small>Pendant la lecture, l'îlot prend la teinte du morceau</small>
        </label>
        <label class="field">
          <span class="line">Paroles en direct</span>
          <select
            value={island.lyrics}
            onchange={(event) =>
              patchIsland({ lyrics: event.currentTarget.value as IslandSettings['lyrics'] })}
          >
            <option value="auto">Comme les widgets de musique</option>
            <option value="on">Toujours</option>
            <option value="off">Jamais</option>
          </select>
          <small>Titre et artiste envoyés à LRCLIB pour trouver les paroles synchronisées</small>
        </label>
      </fieldset>
      <fieldset class="field plain">
        <legend class="line">Pop-ups système</legend>
        {#each HUD_ITEMS as [key, label] (key)}
          <label class="check">
            <input
              type="checkbox"
              checked={island.hud[key]}
              onchange={(event) =>
                patchIsland({ hud: { ...island.hud, [key]: event.currentTarget.checked } })}
            />
            <span>{label}</span>
          </label>
        {/each}
        <small>Affichés dans l'îlot quand il est visible</small>
      </fieldset>
      <div class="field">
        <span class="line" aria-hidden="true">Jeu, vidéo ou visio en plein écran</span>
        {@render segmented(
          'Îlot pendant une app en plein écran',
          'islandFullscreen',
          [
            ['hide', 'Cacher'],
            ['dot', 'Réduire à un point']
          ],
          island.fullscreen,
          (id) => patchIsland({ fullscreen: id === 'dot' ? 'dot' : 'hide' })
        )}
      </div>
      <div class="field">
        <span class="line">Règles par app</span>
        {#each Object.entries(island.apps) as [name, rule] (name)}
          <div class="row">
            <span class="file" title={name}>{name}</span>
            <select
              value={rule}
              aria-label="Îlot avec {name}"
              onchange={(event) => setIslandApp(name, event.currentTarget.value as IslandRule)}
            >
              {#each ISLAND_RULES as [id, label] (id)}
                <option value={id}>{label}</option>
              {/each}
            </select>
            <button
              type="button"
              class="action icon"
              aria-label="Retirer {name}"
              title="Retirer"
              onclick={() => setIslandApp(name, null)}
            >
              <XIcon size={14} weight="bold" aria-hidden="true" />
            </button>
          </div>
        {/each}
        <button type="button" class="action" onclick={addIslandApps}>Ajouter une app…</button>
        <small>Appliquées quand l'app est au premier plan ou en plein écran</small>
      </div>
    {/if}
  </section>
  <!-- --- taskbar --- -->
  <div
    class="group"
    data-cat="island"
    data-keywords="barre des tâches taskbar démarrer windows remplacer"
  >
    <TaskbarSettings />
  </div>
  <!-- Point d'entrée local et micro -->
  <div
    class="group"
    data-cat="advanced"
    data-keywords="micro couper muet raccourci serveur http api local claude code jeton"
  >
    <BridgeSettings />
  </div>
  <!-- --- Notifications Windows --- -->
  <section data-cat="alerts" data-keywords="notifications windows applications toast">
    <h3>Notifications Windows</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={app.settings.windowsNotifications.enabled}
        onchange={(event) =>
          setting({
            windowsNotifications: {
              ...$state.snapshot(app.settings.windowsNotifications),
              enabled: event.currentTarget.checked
            }
          })}
      />
      <span>Afficher les notifications Windows dans Photon</span>
      <small>
        Widget Notifications. Lues sur ce PC et gardées en mémoire seulement : rien n'est envoyé ni
        enregistré.
      </small>
    </label>
  </section>
  <!-- --- Barre de jeu --- -->
  <section data-cat="advanced" data-keywords="jeu fps gpu cpu températures overlay gaming">
    <h3>Barre de jeu</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={gameBar.enabled}
        onchange={(event) => patchGameBar({ enabled: event.currentTarget.checked })}
      />
      <span>Barre d'infos par-dessus les jeux</span>
      <small>
        Jeux en plein écran fenêtré ou sans bordure. Windows ne laisse rien s'afficher par-dessus un
        jeu en plein écran exclusif.
      </small>
    </label>
    {#if gameBar.enabled}
      <div class="field">
        <span class="line" aria-hidden="true">Apparaît</span>
        {@render segmented(
          'Quand la barre apparaît',
          'gameBarTrigger',
          [
            ['fullscreen', 'App en plein écran'],
            ['apps', 'Apps choisies']
          ],
          gameBar.trigger,
          (id) => patchGameBar({ trigger: id === 'apps' ? 'apps' : 'fullscreen' })
        )}
        <small class="hint">
          {gameBar.trigger === 'apps'
            ? 'Quand une de ces apps est au premier plan.'
            : 'Quand l’app au premier plan couvre tout son écran (jeu, vidéo en plein écran).'}
        </small>
      </div>
      {#if gameBar.trigger === 'apps'}
        <div class="row">
          {#each gameBar.apps as name (name)}
            <button
              type="button"
              class="action"
              title="Retirer"
              onclick={() => patchGameBar({ apps: gameBar.apps.filter((a) => a !== name) })}
            >
              {name}
              <XIcon size={12} weight="bold" aria-hidden="true" />
            </button>
          {/each}
          <button type="button" class="action" onclick={addGameBarApps}>Ajouter une app…</button>
        </div>
      {/if}
      <fieldset class="presets">
        <legend>Éléments affichés</legend>
        {#each gameBarItems as [item, label] (item)}
          <label>
            <input
              type="checkbox"
              checked={gameBar.items.includes(item)}
              onchange={(event) => toggleGameBarItem(item, event.currentTarget.checked)}
            />
            <span>{label}</span>
            {#if item === 'fps' && fpsCheck === 'denied'}
              <small>FPS : droits requis</small>
            {:else if item === 'fps' && fpsCheck === 'error'}
              <small>FPS indisponible sur ce PC</small>
            {:else if item === 'cpuTemp'}
              <small>Avec LibreHardwareMonitor ouvert (serveur web activé)</small>
            {/if}
          </label>
        {/each}
      </fieldset>
      {#if fpsCheck === 'denied' || fpsCheck === 'error'}
        <button type="button" class="action" onclick={() => (fpsHelp = !fpsHelp)}>
          {fpsHelp ? 'Masquer l’aide' : 'Pourquoi le FPS ne marche pas ?'}
        </button>
        {#if fpsHelp}
          <small class="hint">
            Le FPS se lit comme PresentMon ou la Xbox Game Bar : avec le suivi d’événements de
            Windows, réservé aux administrateurs et au groupe « Utilisateurs du journal de
            performances ». Le plus simple : ouvrir la Xbox Game Bar (Win+G), widget Performances,
            onglet FPS, « Demander l’accès », puis redémarrer le PC. Photon ne change jamais vos
            droits lui-même.
          </small>
        {/if}
      {/if}
      <div class="field">
        <span class="line" aria-hidden="true">Coin</span>
        {@render segmented('Coin de l’écran', 'gameBarCorner', CORNERS, gameBar.corner, (id) =>
          patchGameBar({ corner: CORNERS.find(([corner]) => corner === id)?.[0] ?? 'top-left' })
        )}
      </div>
      {@render range('Opacité', gameBar.opacity, 0.3, 1, 0.05, percent, (opacity) =>
        patchGameBar({ opacity }, true)
      )}
      {@render range('Taille', gameBar.scale, 0.8, 1.6, 0.05, percent, (scale) =>
        patchGameBar({ scale }, true)
      )}
      <label class="check">
        <input
          type="checkbox"
          checked={gameBar.background}
          onchange={(event) => patchGameBar({ background: event.currentTarget.checked })}
        />
        <span>Fond sombre derrière les chiffres</span>
      </label>
      <label class="field">
        <span class="line">Afficher ou cacher</span>
        <select
          value={gameBar.shortcut}
          onchange={(event) => patchGameBar({ shortcut: event.currentTarget.value })}
        >
          {#each gameBarShortcuts as shortcut (shortcut)}
            <option value={shortcut}>{shortcutLabel(shortcut)}</option>
          {/each}
        </select>
        <small>Jusqu’à ce qu’une autre app passe au premier plan</small>
      </label>
    {/if}
  </section>
  <!-- Widgets externes (src/main/plugins.ts) : coupés par défaut. -->
  <section data-cat="advanced" data-keywords="plugins extensions html widget externe">
    <h3>Widgets externes</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={app.settings.plugins}
        onchange={(event) => setting({ plugins: event.currentTarget.checked })}
      />
      <span>Autoriser les widgets externes</span>
      <small>Isolés, sans réseau ni accès à Windows. Menu « Ajouter », rubrique Externes</small>
    </label>
    <button type="button" class="action" onclick={() => window.photon.pluginsOpen()}>
      Ouvrir le dossier des plugins
    </button>
  </section>
  <div
    class="group"
    data-cat="advanced"
    data-keywords="sauvegarde importer exporter partager fichier config configuration transférer pc profil"
  >
    <BackupSettings />
  </div>
  {#if empty}<p class="empty">Aucun réglage pour « {query.trim()} »</p>{/if}
</div>

<style>
  /* Tiroir de verre à droite. no-drag : en mode fenêtre il recouvre la barre qui déplace la fenêtre. */
  .settings {
    position: absolute;
    top: 12px;
    right: 12px;
    bottom: 12px;
    box-sizing: border-box;
    width: min(360px, calc(100% - 24px));
    padding: 20px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 24px;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius);
    background: var(--glass-sheen), var(--drawer-bg);
    backdrop-filter: var(--glass-filter-drawer);
    box-shadow: var(--shadow-popover);
    -webkit-app-region: no-drag;
    animation: open var(--dur-reveal) var(--ease-out);
  }

  @keyframes open {
    from {
      opacity: 0;
      transform: translateX(16px);
    }
  }

  /* Recherche et rubriques : restent visibles en haut pendant le défilement. */
  .finder {
    position: sticky;
    top: -20px;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: -8px -20px 0;
    padding: 8px 20px 12px;
    background: var(--drawer-bg-solid);
  }

  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    min-height: 40px;
    border-radius: var(--radius-input);
    background: var(--surface-field);
    color: var(--text-faint);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--text-13);
  }

  .search input::-webkit-search-cancel-button {
    filter: invert(1);
    opacity: 0.6;
  }

  .search:focus-within {
    outline: var(--focus-ring);
    outline-offset: var(--focus-offset);
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tabs button {
    min-height: 30px;
    padding: 4px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--white-4);
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-13);
    font-weight: var(--weight-medium);
    cursor: pointer;
  }

  .tabs button:hover {
    color: var(--text);
    background: var(--white-6);
  }

  .tabs button[aria-selected='true'] {
    border-color: transparent;
    background: var(--accent);
    color: var(--on-accent);
  }

  .tabs button:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-offset);
  }

  /* Composants qui posent leurs propres sections : le groupe ne compte pas dans la mise en page. */
  .group {
    display: contents;
  }

  .settings :global([hidden]) {
    display: none !important;
  }

  .empty {
    margin: 0;
    font-size: var(--text-13);
    color: var(--text-muted);
    text-align: center;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: var(--text-18);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-title);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  h3 {
    margin: 0;
    font-size: var(--text-12);
    font-weight: var(--weight-semibold);
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--text-faint);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 16px;
    min-width: 0;
  }

  .file {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .line {
    display: flex;
    justify-content: space-between;
    font-size: var(--text-13);
  }

  .value {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  /* Boutons radio en pastilles : l'input couvre la case (clavier, clic), le texte est dessous. */
  .seg {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 2px;
    min-width: 0;
    margin: 0;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--white-4);
  }

  .seg label {
    position: relative;
    display: flex;
  }

  .seg input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    border-radius: var(--radius-pill);
    opacity: 0;
    cursor: pointer;
  }

  .seg span {
    flex: 1;
    display: grid;
    place-items: center;
    min-height: 32px;
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    font-size: var(--text-13);
    font-weight: var(--weight-medium);
    line-height: 1.2;
    text-align: center;
    text-wrap: balance;
    color: var(--text-muted);
  }

  .seg input:not(:checked):hover + span {
    color: var(--text);
    background: var(--white-6);
  }

  .seg input:checked + span {
    background: var(--accent);
    color: var(--on-accent);
  }

  input[type='range'] {
    appearance: none;
    width: 100%;
    height: 20px;
    margin: 0;
    background: transparent;
    cursor: pointer;
  }

  input[type='range']::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(to right, var(--accent) var(--fill), var(--white-18) var(--fill));
  }

  input[type='range']::-webkit-slider-thumb {
    appearance: none;
    width: 16px;
    height: 16px;
    margin-top: -6px;
    border: 0;
    border-radius: 50%;
    background: var(--white);
    box-shadow:
      0 0 0 3px color-mix(in srgb, var(--accent) 40%, transparent),
      var(--shadow-thumb);
    transition: transform var(--dur-fast) var(--ease-out);
  }

  input[type='range']:active::-webkit-slider-thumb {
    transform: scale(1.15);
  }

  .swatch {
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--c);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25);
    cursor: pointer;
    transition: transform var(--dur-fast) var(--ease-out);
  }

  .swatch:hover {
    transform: scale(1.12);
  }

  .swatch[aria-pressed='true'] {
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.25),
      0 0 0 2px var(--surface-ring),
      0 0 0 4px var(--text);
  }

  .color {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--text-13);
    color: var(--text-muted);
    cursor: pointer;
  }

  .color input {
    appearance: none;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    cursor: pointer;
  }

  .color input::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  .color input::-webkit-color-swatch {
    border: 0;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25);
  }

  /* Ambiances : cartes radio sur deux colonnes, la choisie prend l'accent. */
  .presets {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .presets legend {
    margin-bottom: 8px;
    padding: 0;
    font-size: var(--text-13);
  }

  .presets label {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-row);
    background: var(--white-4);
    cursor: pointer;
    transition: background var(--dur-hover) var(--ease-out);
  }

  .presets label:hover {
    background: var(--white-6);
  }

  .presets label:has(input:checked) {
    border-color: var(--border-accent-soft);
    background: var(--surface-accent-soft);
  }

  .presets label:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .presets input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .presets span {
    font-size: var(--text-13);
    font-weight: var(--weight-semibold);
  }

  .presets label:has(input:checked) span {
    color: var(--accent);
  }

  .presets small {
    color: var(--text-faint);
    font-size: var(--text-12);
    line-height: 1.35;
  }

  .check {
    display: grid;
    grid-template-columns: 18px 1fr;
    align-items: center;
    gap: 2px 10px;
    font-size: var(--text-13);
    cursor: pointer;
  }

  .check input {
    margin: 0;
    accent-color: var(--accent);
    cursor: inherit;
  }

  .check small {
    grid-column: 2;
    color: var(--text-faint);
    font-size: var(--text-12);
  }

  .field small {
    color: var(--text-faint);
    font-size: var(--text-12);
  }

  /* Îlot : groupe de cases sans cadre de fieldset. */
  .plain {
    margin: 0;
    padding: 0;
    border: none;
  }

  .check:has(input:disabled) {
    cursor: default;
    opacity: 0.6;
  }

  select {
    min-height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-row);
    background: var(--white-6);
    color: var(--text);
    font: inherit;
    font-size: var(--text-13);
    cursor: pointer;
  }

  select option {
    background: var(--surface-option);
    color: var(--text);
  }
</style>
