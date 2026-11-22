<script lang="ts">
  // Barre de jeu : une ligne de mesures calée dans le coin choisi. Tout vient de src/main/gamebar.ts
  // (une vue par seconde) ; la fenêtre laisse passer les clics, rien n'est interactif ici.
  import type { GameBarItem, GameBarStats, GameBarView } from '../../shared/gamebar'

  let view = $state<GameBarView | null>(null)
  window.gamebar.onView((next) => (view = next))

  const LABELS: Record<GameBarItem, string> = {
    fps: 'FPS',
    cpu: 'CPU',
    gpu: 'GPU',
    ram: 'RAM',
    cpuTemp: 'T° CPU',
    gpuTemp: 'T° GPU',
    net: 'NET'
  }

  const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, useGrouping: false })
  const percent = (value: number | null): string =>
    value === null ? '—' : `${Math.round(value)} %`
  const degrees = (value: number | null): string => (value === null ? '—' : `${Math.round(value)}°`)
  // Débit : 1 Mo = 1000² octets, comme le widget Réseau.
  const rate = (bytes: number | null): string =>
    bytes === null
      ? '—'
      : bytes < 1000 ** 2
        ? `${Math.round(bytes / 1000)} Ko/s`
        : `${decimal.format(bytes / 1000 ** 2)} Mo/s`

  function text(item: GameBarItem, s: GameBarStats): string {
    switch (item) {
      case 'fps':
        if (s.fpsState === 'denied') return 'droits requis'
        if (s.fpsState === 'error') return 'indisponible'
        return s.fps === null ? '—' : String(Math.round(s.fps))
      case 'cpu':
        return percent(s.cpu)
      case 'gpu':
        return percent(s.gpu)
      case 'ram':
        return s.ramUsed === null ? '—' : `${decimal.format(s.ramUsed / 1024 ** 3)} Go`
      case 'cpuTemp':
        return degrees(s.cpuTemp)
      case 'gpuTemp':
        return degrees(s.gpuTemp)
      case 'net':
        return s.down === null ? '—' : `↓ ${rate(s.down)}`
    }
  }
</script>

{#if view && view.items.length}
  <div
    class="wrap"
    class:right={view.corner.endsWith('right')}
    class:bottom={view.corner.startsWith('bottom')}
    style:--font-scale={view.scale}
    style:opacity={view.opacity}
  >
    <div class="bar" class:plain={!view.background}>
      {#each view.items as item (item)}
        <span class="item" class:fps={item === 'fps'}>
          <span class="label">{LABELS[item]}</span>
          <span class="value">{text(item, view.stats)}</span>
        </span>
      {/each}
    </div>
  </div>
{/if}

<style>
  /* La fenêtre est plus large que la barre : on la cale dans le coin choisi. */
  .wrap {
    height: 100vh;
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
  }

  .wrap.right {
    justify-content: flex-end;
  }

  .wrap.bottom {
    align-items: flex-end;
  }

  .bar {
    display: flex;
    align-items: baseline;
    gap: calc(14px * var(--font-scale));
    padding: calc(6px * var(--font-scale)) calc(14px * var(--font-scale));
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-pill);
    background: var(--drawer-bg);
    white-space: nowrap;
  }

  /* Sans fond : une ombre garde les chiffres lisibles sur un jeu clair. */
  .bar.plain {
    border-color: transparent;
    background: none;
    text-shadow: var(--shadow-thumb);
  }

  .item {
    display: inline-flex;
    align-items: baseline;
    gap: calc(5px * var(--font-scale));
  }

  .label {
    font-size: var(--text-11);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-label);
    color: var(--text-muted);
  }

  .value {
    font-size: var(--text-15);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }

  .fps .value {
    color: var(--accent);
  }
</style>
