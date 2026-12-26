<script lang="ts">
  // Repères du mode prof (SPEC › Mode prof) : contour lumineux et étiquette autour de chaque élément
  // à utiliser, flèche pour un glisser-déposer. L'écran s'assombrit un instant autour d'eux pour
  // guider l'œil, puis redevient net. Rien ne capte la souris. Opacité et transform seulement ; les
  // pulsations s'arrêtent vite (chaque image d'un calque plein écran coûte).
  import type { CompanionGuide } from '../../shared/api'
  import type { Bounds } from '../../shared/model'
  import { guideMarks, spotPath } from './guide'

  let { guide, area }: { guide: CompanionGuide; area: Bounds } = $props()

  const marks = $derived(guideMarks(guide.marks, area))
</script>

{#if marks.length > 0}
  <svg class="spot" width={area.width} height={area.height} aria-hidden="true">
    <path fill-rule="evenodd" d={spotPath(marks, area)} />
  </svg>
  <svg class="arrows" width={area.width} height={area.height} aria-hidden="true">
    <defs>
      <marker
        id="guide-tip"
        viewBox="0 0 10 10"
        refX="8"
        refY="5"
        markerWidth="5"
        markerHeight="5"
        orient="auto"
      >
        <path d="M0 0 10 5 0 10Z" />
      </marker>
    </defs>
    {#each marks as mark, index (index)}
      {#if mark.arrow}
        <line
          x1={mark.arrow.x1}
          y1={mark.arrow.y1}
          x2={mark.arrow.x2}
          y2={mark.arrow.y2}
          marker-end="url(#guide-tip)"
        />
      {/if}
    {/each}
  </svg>
  {#each marks as mark, index (index)}
    <div
      class="mark"
      style:left="{mark.box.x}px"
      style:top="{mark.box.y}px"
      style:width="{mark.box.width}px"
      style:height="{mark.box.height}px"
    >
      <div class="ring"></div>
      {#if mark.label}
        <span class="label" class:below={mark.below} class:end={mark.end}>{mark.label}</span>
      {/if}
    </div>
  {/each}
{/if}

<style>
  .spot,
  .arrows {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .spot {
    fill: var(--guide-dim);
    opacity: 0;
    animation: spot var(--dur-guide-spot) var(--ease-out) both;
  }

  .arrows {
    animation: enter var(--dur-reveal) var(--ease-out) both;
  }

  line {
    stroke: var(--accent);
    stroke-width: 4;
    stroke-linecap: round;
  }

  marker path {
    fill: var(--accent);
  }

  .mark {
    position: absolute;
    pointer-events: none;
    animation: enter var(--dur-spring-card) var(--ease-spring) both;
  }

  .ring {
    position: absolute;
    inset: 0;
    border: 3px solid var(--accent);
    border-radius: var(--radius-input);
    box-shadow: var(--glow-card);
    animation: pulse var(--dur-pulse) var(--ease-out) 6 alternate;
  }

  .label {
    position: absolute;
    left: 0;
    bottom: calc(100% + 6px);
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--on-accent);
    font-size: var(--text-13);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
    box-shadow: var(--shadow-menu);
  }

  .label.below {
    top: calc(100% + 6px);
    bottom: auto;
  }

  .label.end {
    left: auto;
    right: 0;
  }

  :global([data-reduce-motion]) .ring {
    animation: none;
  }

  @keyframes enter {
    from {
      opacity: 0;
      transform: scale(1.06);
    }
  }

  @keyframes pulse {
    to {
      opacity: 0.45;
    }
  }

  @keyframes spot {
    15%,
    70% {
      opacity: 1;
    }
  }
</style>
