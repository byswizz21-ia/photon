<script lang="ts">
  // Réglages › « Point d'entrée local » (serveur HTTP de src/main/bridge.ts, hooks de Claude
  // Code à copier) et « Micro » (raccourci qui le coupe).
  import type { BridgeStatus } from '../../shared/api'
  import { hookSettings, powershellExample, type BridgeSettings } from '../../shared/bridge'
  import { MIC_SHORTCUTS } from '../../shared/call'
  import { shortcutLabel, type Settings } from '../../shared/model'
  import { app } from '../state.svelte'

  const bridge = $derived(app.settings.bridge)
  let status = $state<BridgeStatus>({ listening: false, error: null })
  let shown = $state(false) // jeton en clair
  let variant = $state<'wsl' | 'windows'>('wsl')
  let copied = $state('') // dernier bloc copié, pour le libellé « Copié »
  let portText = $state(String(app.settings.bridge.port))
  let micActive = $state<string | null>(null) // raccourci vraiment enregistré

  // État du serveur, relu tant que le panneau est ouvert (il s'ouvre en tâche de fond) et la
  // fenêtre visible : call() réveille l'outil natif du son et lit le registre.
  $effect(() => {
    if (!app.visible) return
    const read = (): void => {
      void window.photon.bridgeStatus().then((s) => (status = s))
      void window.photon.call().then((c) => (micActive = c.shortcut))
    }
    read()
    const timer = setInterval(read, 1500)
    return () => clearInterval(timer)
  })

  async function save(patch: Partial<Settings>): Promise<void> {
    try {
      // Copie simple : un sous-objet encore réactif (proxy) ne passe pas l'IPC.
      app.settings = await window.photon.saveSettings($state.snapshot(patch) as Partial<Settings>)
    } catch (error) {
      console.error('[photon] réglage non enregistré', error)
    }
  }

  const patchBridge = (patch: Partial<BridgeSettings>): Promise<void> =>
    save({ bridge: { ...app.settings.bridge, ...patch } })

  function savePort(): void {
    const port = Number(portText)
    if (Number.isInteger(port) && port >= 1024 && port <= 65535) void patchBridge({ port })
    else portText = String(bridge.port)
  }

  async function regenerate(): Promise<void> {
    app.settings = await window.photon.bridgeNewToken()
    shown = true
  }

  function copy(id: string, text: string): void {
    window.photon.copyText(text)
    copied = id
    setTimeout(() => copied === id && (copied = ''), 1500)
  }

  const masked = $derived(`${bridge.token.slice(0, 6)}${'•'.repeat(20)}`)
  const example = $derived(powershellExample(bridge.port, bridge.token))
  const hooks = $derived(hookSettings(bridge.port, bridge.token, variant))
  const micShortcuts = $derived(
    MIC_SHORTCUTS.includes(app.settings.micShortcut as (typeof MIC_SHORTCUTS)[number]) ||
      !app.settings.micShortcut
      ? MIC_SHORTCUTS
      : [app.settings.micShortcut, ...MIC_SHORTCUTS]
  )
</script>

<section>
  <h3>Micro</h3>
  <label class="field">
    <span>Couper ou rétablir le micro</span>
    <select
      value={app.settings.micShortcut}
      onchange={(event) => save({ micShortcut: event.currentTarget.value })}
    >
      {#each micShortcuts as shortcut (shortcut)}
        <option value={shortcut}>{shortcutLabel(shortcut)}</option>
      {/each}
      <option value="">Aucun raccourci</option>
    </select>
    <small>
      {#if app.settings.micShortcut && micActive !== app.settings.micShortcut}
        Déjà pris par une autre app : choisis-en un autre.
      {:else}
        Partout dans Windows. Une carte reste affichée tant qu'il est coupé.
      {/if}
    </small>
  </label>
</section>

<section>
  <h3>Point d'entrée local</h3>
  <label class="check">
    <input
      type="checkbox"
      checked={bridge.enabled}
      onchange={(event) => patchBridge({ enabled: event.currentTarget.checked })}
    />
    <span>Activer</span>
    <small>
      Tes scripts et Claude Code envoient des notifications et des tuiles à Photon. Seulement depuis
      ce PC, avec le jeton.
    </small>
  </label>
  {#if bridge.enabled}
    <p class="status" class:error={status.error}>
      {status.error ?? (status.listening ? `Ouvert sur 127.0.0.1:${bridge.port}` : 'Ouverture…')}
    </p>
  {/if}
  <label class="field">
    <span>Port</span>
    <input
      class="w-input"
      inputmode="numeric"
      bind:value={portText}
      onchange={savePort}
      onkeydown={(event) => event.key === 'Enter' && savePort()}
    />
  </label>
  <div class="field">
    <span>Jeton</span>
    <div class="row">
      <code class="token">{shown ? bridge.token : masked}</code>
      <button type="button" class="action" onclick={() => (shown = !shown)}>
        {shown ? 'Masquer' : 'Voir'}
      </button>
    </div>
    <div class="row">
      <button type="button" class="action" onclick={() => copy('token', bridge.token)}>
        {copied === 'token' ? 'Copié' : 'Copier'}
      </button>
      <button type="button" class="action" onclick={regenerate}>Régénérer</button>
    </div>
    <small>Régénérer refuse les scripts et hooks qui utilisent l'ancien.</small>
  </div>

  <div class="field">
    <span>Exemple PowerShell</span>
    <pre>{example}</pre>
    <button type="button" class="action" onclick={() => copy('example', example)}>
      {copied === 'example' ? 'Copié' : "Copier l'exemple"}
    </button>
  </div>

  <div class="field">
    <span>Alertes Claude Code</span>
    <small>
      À coller dans <code>~/.claude/settings.json</code> (à fusionner avec un bloc « hooks » déjà présent).
      Photon dit quand une session attend ta réponse ou a fini.
    </small>
    <div class="row">
      <button
        type="button"
        class="w-chip"
        class:selected={variant === 'wsl'}
        onclick={() => (variant = 'wsl')}>Claude Code dans WSL</button
      >
      <button
        type="button"
        class="w-chip"
        class:selected={variant === 'windows'}
        onclick={() => (variant = 'windows')}>Sous Windows</button
      >
    </div>
    <pre>{hooks}</pre>
    <button type="button" class="action" onclick={() => copy('hooks', hooks)}>
      {copied === 'hooks' ? 'Copié' : 'Copier les hooks'}
    </button>
  </div>
</section>

<style>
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

  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: var(--text-13);
  }

  small {
    color: var(--text-faint);
    font-size: var(--text-12);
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

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .status {
    margin: 0;
    font-size: var(--text-12);
    color: var(--text-muted);
  }

  .status.error {
    color: var(--danger-text);
  }

  .token {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-size: var(--text-12);
    color: var(--text-muted);
  }

  pre {
    font-family: var(--font-mono);
    max-height: 180px;
    margin: 0;
    padding: 10px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-input);
    background: var(--white-4);
    font-size: var(--text-11);
    color: var(--text-muted);
    white-space: pre-wrap;
    word-break: break-all;
    user-select: text;
  }
</style>
