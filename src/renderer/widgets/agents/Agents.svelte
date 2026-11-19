<script lang="ts">
  // Une ligne par session : pastille d'état, dossier, état et depuis quand. Croix pour
  // l'oublier. Mises à jour poussées par Photon ; l'horloge ne tourne que fenêtre visible.
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { AgentSession, AgentState } from '../../../shared/bridge'
  import { app } from '../../state.svelte'
  import type { WidgetProps } from '../types'
  import type { AgentsSettings } from './manifest'

  let { preview }: WidgetProps<AgentsSettings> = $props()

  const LABELS: Record<AgentState, string> = {
    waiting: 'attend ta réponse',
    done: 'a fini',
    working: 'travaille'
  }

  let sessions = $state<AgentSession[]>([])
  let now = $state(Date.now())
  void window.photon.agents().then((s) => (sessions = s))
  $effect(() => window.photon.onAgents((s) => (sessions = s)))
  $effect(() => {
    if (!app.visible) return
    now = Date.now()
    const timer = setInterval(() => (now = Date.now()), 30_000)
    return () => clearInterval(timer)
  })

  function ago(ms: number): string {
    const min = Math.floor((now - ms) / 60_000)
    if (min < 1) return 'à l’instant'
    if (min < 60) return `depuis ${min} min`
    const h = Math.floor(min / 60)
    return h < 24 ? `depuis ${h} h` : `depuis ${Math.floor(h / 24)} j`
  }
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Agents</span>
    {#if sessions.some((s) => s.state === 'waiting')}
      <span class="w-hint">{sessions.filter((s) => s.state === 'waiting').length} en attente</span>
    {/if}
  </div>
  {#if !sessions.length}
    <p class="w-message">
      {app.settings.bridge.enabled
        ? 'Aucune session. Colle les hooks de Réglages › Point d’entrée local dans Claude Code.'
        : 'Active le point d’entrée local dans Réglages, puis colle ses hooks dans Claude Code.'}
    </p>
  {:else}
    <ul class="w-list">
      {#each sessions as s (s.id)}
        <li class={s.state} title={s.message || undefined}>
          <span class="dot" aria-hidden="true"></span>
          <span class="folder">{s.folder}</span>
          <span class="state">{LABELS[s.state]} · {ago(s.since)}</span>
          {#if !preview}
            <button
              type="button"
              class="w-icon forget"
              aria-label="Oublier {s.folder}"
              onclick={() => window.photon.agentForget(s.id)}
            >
              <XIcon size={12} aria-hidden="true" />
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  li {
    display: grid;
    grid-template-columns: 8px minmax(0, 1fr) 24px;
    grid-template-rows: auto auto;
    align-items: center;
    column-gap: 10px;
    padding: 6px 8px;
    border-radius: var(--radius-row);
  }

  li.waiting {
    background: var(--surface-accent-soft);
  }

  .dot {
    grid-row: span 2;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--text-faint);
  }

  .waiting .dot {
    background: var(--accent);
  }

  .working .dot {
    background: var(--text-muted);
    animation: pulse var(--dur-pulse) var(--ease-out) infinite alternate;
  }

  @keyframes pulse {
    to {
      opacity: 0.3;
    }
  }

  .folder {
    font-size: var(--text-13);
    font-weight: var(--weight-medium);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .state {
    grid-column: 2;
    font-size: var(--text-12);
    color: var(--text-faint);
  }

  .waiting .state {
    color: var(--accent);
  }

  .forget {
    grid-column: 3;
    grid-row: 1 / span 2;
    opacity: 0;
  }

  li:hover .forget,
  .forget:focus-visible {
    opacity: 1;
  }
</style>
