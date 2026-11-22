<script lang="ts">
  // Widget externe : le plugin tourne dans une iframe sandbox « allow-scripts » (origine opaque,
  // jamais allow-same-origin), servie par photon-plugin://. Il ne voit ni window.photon ni le
  // reste de Photon : seulement ses réglages, le thème et la taille de sa case, par postMessage.
  import {
    parsePluginMessage,
    PLUGIN_ENTRY,
    PLUGIN_SCHEME,
    type PluginEvent,
    type PluginTheme
  } from '../../../shared/plugins'
  import { installed, readPlugins } from '../../lib/plugins.svelte'
  import { app } from '../../state.svelte'
  import type { WidgetProps } from '../types'
  import type { PluginSettings } from './manifest'

  let { settings, editing, save, preview }: WidgetProps<PluginSettings> = $props()

  let frame = $state<HTMLIFrameElement>()
  let box = $state<HTMLElement>()
  let size = $state({ width: 0, height: 0 })
  let ready = $state(false) // le plugin a dit « photon:ready »

  const enabled = $derived(app.settings.plugins)
  const info = $derived(installed.list.find((p) => p.id === settings.plugin))

  // Réglage coupé puis remis, plugin copié entre-temps : liste relue.
  $effect(() => {
    if (enabled) readPlugins()
  })

  function theme(): PluginTheme {
    const css = getComputedStyle(document.documentElement)
    const token = (name: string): string => css.getPropertyValue(name).trim()
    return {
      accent: token('--accent'),
      onAccent: token('--on-accent'),
      text: token('--text'),
      muted: token('--text-muted'),
      radius: app.theme.radius,
      font: token('--font-sans')
    }
  }

  // Origine opaque (sandbox) : '*' est la seule cible possible ; on ne lui envoie que ce qui
  // est à lui (ses réglages) ou public (thème, taille).
  function post(event: PluginEvent): void {
    frame?.contentWindow?.postMessage($state.snapshot(event), '*') // objets simples, pas d'état Svelte
  }

  function onMessage(event: MessageEvent): void {
    if (!frame || event.source !== frame.contentWindow) return // un autre plugin, ou personne
    const request = parsePluginMessage(event.data)
    if (!request) return
    if (request.type === 'photon:ready') {
      ready = true
      known = JSON.stringify(settings.data)
      post({ type: 'photon:init', data: settings.data, theme: theme(), size })
    } else if (!preview) {
      known = JSON.stringify(request.data) // déjà chez le plugin : pas renvoyé
      save({ ...settings, data: request.data })
    }
  }

  // Réglages du plugin changés ailleurs (même plugin épinglé sur le bureau, ou dans Photon) :
  // renvoyés au plugin.
  let known = ''
  $effect(() => {
    const json = JSON.stringify(settings.data)
    if (!ready || json === known) return
    known = json
    post({ type: 'photon:data', data: settings.data })
  })

  // Thème changé (accent, arrondi, police) : renvoyé une fois les variables CSS appliquées.
  $effect(() => {
    void [app.theme.accent, app.theme.radius, app.theme.font.family]
    if (ready) requestAnimationFrame(() => post({ type: 'photon:theme', theme: theme() }))
  })

  $effect(() => {
    if (ready) post({ type: 'photon:size', size: { ...size } })
  })

  $effect(() => {
    if (!box) return
    const watch = new ResizeObserver(([entry]) => {
      if (!entry) return
      size = {
        width: Math.round(entry.contentRect.width),
        height: Math.round(entry.contentRect.height)
      }
    })
    watch.observe(box)
    return () => watch.disconnect()
  })

  // Nouveau plugin dans la case (ou rechargement) : il redira « prêt ».
  $effect(() => {
    void info?.id
    ready = false
  })
</script>

<svelte:window onmessage={onMessage} />

<div class="widget" bind:this={box}>
  {#if !enabled}
    <p class="note">
      Widget externe désactivé.<br /><small>Réglages › Autoriser les widgets externes</small>
    </p>
  {:else if !info}
    <p class="note">
      {installed.read
        ? `Widget externe introuvable : « ${settings.plugin || '?'} ».`
        : 'Chargement du widget externe…'}
    </p>
  {:else}
    {#key info.id}
      <iframe
        bind:this={frame}
        class:editing
        title={info.name}
        src="{PLUGIN_SCHEME}://{info.id}/{PLUGIN_ENTRY}"
        sandbox="allow-scripts"
        referrerpolicy="no-referrer"
        loading="eager"
      ></iframe>
    {/key}
  {/if}
</div>

<style>
  .widget {
    box-sizing: border-box;
    height: 100%;
  }

  iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
    background: transparent;
    /* Même schéma que la page du plugin par défaut : sinon Chromium peint un fond opaque. */
    color-scheme: normal;
  }

  /* Mode édition : la carte se glisse même en la prenant par le plugin. */
  iframe.editing {
    pointer-events: none;
  }

  .note {
    margin: 0;
    height: 100%;
    display: grid;
    place-items: center;
    padding: 16px;
    box-sizing: border-box;
    text-align: center;
    font-size: var(--text-13);
    color: var(--text-muted);
  }

  .note small {
    color: var(--text-faint);
  }
</style>
