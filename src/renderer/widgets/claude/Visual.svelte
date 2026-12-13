<script lang="ts">
  // Visuel d'une réponse (bloc ```visuel, voir visual.ts) : barres, jauges, courbe ou chiffres.
  // Une seule série, donc une seule couleur (l'accent) ; textes en couleurs de texte ; valeur
  // exacte au survol. Bloc pas encore fini ou invalide : simple mention, jamais de JSON brut.
  import { formatValue, linePoints, parseVisual, ratio } from './visual'

  let { source }: { source: string } = $props()

  const visual = $derived(parseVisual(source))

  // Courbe : dessinée à la largeur réelle (pas d'étirement du trait ni du texte).
  const LINE_H = 64
  const PAD = 6
  let lineWidth = $state(0)
  const points = $derived(
    visual?.kind === 'line' && lineWidth > 0 ? linePoints(visual.data, lineWidth, LINE_H, PAD) : []
  )
  const path = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' '))
  const area = $derived(
    points.length ? `${path} L${points.at(-1)?.x},${LINE_H} L${points[0]?.x},${LINE_H} Z` : ''
  )
  // Extrêmes étiquetés (jamais une valeur sur chaque point).
  const extremes = $derived.by(() => {
    if (visual?.kind !== 'line' || !points.length) return []
    const values = visual.data.map((d) => d.value)
    const hi = values.indexOf(Math.max(...values))
    const lo = values.indexOf(Math.min(...values))
    return [...new Set([hi, lo])].map((i) => ({ i, top: i === hi }))
  })

  // Barres : en %, l'échelle va jusqu'à 100 ; sinon jusqu'à la plus grande valeur.
  const barMax = $derived(
    visual?.kind === 'bars'
      ? visual.unit === '%' && visual.data.every((d) => d.value <= 100)
        ? 100
        : Math.max(...visual.data.map((d) => d.value)) || 1
      : 1
  )
</script>

{#if !visual}
  <p class="pending">Graphique…</p>
{:else if visual.kind === 'bars'}
  <figure class="visual">
    {#if visual.title}<figcaption>{visual.title}</figcaption>{/if}
    <ul class="bars">
      {#each visual.data as d, i (i)}
        <li title="{d.label} : {formatValue(d.value, visual.unit)}">
          <span class="label">{d.label}</span>
          <span class="track">
            <span class="fill" style:--r={ratio(d.value, barMax)}></span>
          </span>
          <span class="value">{formatValue(d.value, visual.unit)}</span>
        </li>
      {/each}
    </ul>
  </figure>
{:else if visual.kind === 'gauges'}
  <div class="visual gauges">
    {#each visual.data as g, i (i)}
      <div
        class="gauge"
        role="meter"
        aria-label={g.label}
        aria-valuenow={g.value}
        aria-valuemin={0}
        aria-valuemax={g.max}
        title="{g.label} : {Math.round(ratio(g.value, g.max) * 100)} %"
      >
        <span class="label">{g.label}</span>
        <span class="value">{formatValue(g.value)} / {formatValue(g.max, g.unit)}</span>
        <span class="track wide">
          <span class="fill" style:--r={ratio(g.value, g.max)}></span>
        </span>
      </div>
    {/each}
  </div>
{:else if visual.kind === 'line'}
  <figure class="visual">
    {#if visual.title}<figcaption>{visual.title}</figcaption>{/if}
    <div class="plot" bind:clientWidth={lineWidth}>
      {#if points.length}
        <svg
          width={lineWidth}
          height={LINE_H}
          role="img"
          aria-label="{visual.title || 'Courbe'} : de {formatValue(
            visual.data[0]?.value ?? 0,
            visual.unit
          )} à {formatValue(visual.data.at(-1)?.value ?? 0, visual.unit)}"
        >
          <path class="area" d={area} />
          <path class="line" d={path} />
          {#each extremes as { i, top } (i)}
            {@const p = points[i]}
            {#if p}
              <circle class="dot" cx={p.x} cy={p.y} r="3" />
              <text
                x={Math.min(Math.max(p.x, 18), lineWidth - 18)}
                y={top ? p.y + 14 : p.y - 6}
                text-anchor="middle">{formatValue(visual.data[i]?.value ?? 0, visual.unit)}</text
              >
            {/if}
          {/each}
          <!-- Survol : une zone large par point, valeur exacte. -->
          {#each points as p, i (i)}
            <circle class="hit" cx={p.x} cy={p.y} r="10">
              <title
                >{visual.data[i]?.label} : {formatValue(
                  visual.data[i]?.value ?? 0,
                  visual.unit
                )}</title
              >
            </circle>
          {/each}
        </svg>
      {/if}
    </div>
    <div class="axis">
      <span>{visual.data[0]?.label}</span>
      <span>{visual.data.at(-1)?.label}</span>
    </div>
  </figure>
{:else}
  <div class="visual figures">
    {#each visual.data as f, i (i)}
      <div class="figure">
        <span class="big">{f.value}</span>
        <span class="label">{f.label}</span>
        {#if f.detail}<span class="detail">{f.detail}</span>{/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .visual {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-variant-numeric: tabular-nums;
  }

  figcaption,
  .pending {
    margin: 0;
    font-size: var(--text-12);
    color: var(--text-muted);
  }

  .bars {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .bars li {
    display: grid;
    grid-template-columns: minmax(0, 34%) 1fr auto;
    align-items: center;
    gap: 8px;
    font-size: var(--text-12);
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
  }

  .value {
    color: var(--text);
    white-space: nowrap;
  }

  /* Barre fine, bout arrondi côté valeur, partant de la base ; elle pousse en transform. */
  .track {
    height: 8px;
  }

  .track.wide {
    grid-column: 1 / -1;
    height: 6px;
    border-radius: var(--radius-bar);
    background: var(--white-8);
  }

  .fill {
    display: block;
    height: 100%;
    border-radius: 0 var(--radius-bar) var(--radius-bar) 0;
    background: var(--accent);
    transform: scaleX(var(--r));
    transform-origin: left;
    animation: grow var(--dur-spring) var(--ease-out);
  }

  .wide .fill {
    border-radius: var(--radius-bar);
  }

  @keyframes grow {
    from {
      transform: scaleX(0);
    }
  }

  .gauges {
    gap: 10px;
  }

  .gauge {
    display: grid;
    grid-template-columns: 1fr auto;
    row-gap: 4px;
    font-size: var(--text-12);
  }

  .plot {
    height: 64px;
  }

  svg {
    display: block;
    overflow: visible;
  }

  .line {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .area {
    fill: var(--surface-accent-soft);
  }

  .dot {
    fill: var(--accent);
  }

  text {
    fill: var(--text);
    font-size: var(--text-11);
  }

  .hit {
    fill: transparent;
  }

  .hit:hover {
    fill: var(--surface-accent-soft);
  }

  .axis {
    display: flex;
    justify-content: space-between;
    font-size: var(--text-11);
    color: var(--text-faint);
  }

  .figures {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
    gap: 6px;
  }

  .figure {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-input);
    background: var(--white-4);
    min-width: 0;
  }

  .big {
    font-size: var(--text-18);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-title);
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .figure .label {
    font-size: var(--text-11);
  }

  .detail {
    font-size: var(--text-11);
    color: var(--text-faint);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
