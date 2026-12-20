<script lang="ts">
  // Calculatrice : calcul en cours, résultat en direct, pavé et derniers calculs (clic : copier
  // le résultat). Clavier quand la case a le focus (clic dessus) : chiffres, opérateurs, Entrée,
  // Retour arrière, Échap (efface, puis ferme Photon comme ailleurs).
  import BackspaceIcon from 'phosphor-svelte/lib/BackspaceIcon'
  import CopyIcon from 'phosphor-svelte/lib/CopyIcon'
  import type { WidgetProps } from '../types'
  import { evaluate, formatNumber, rawNumber } from './calc'
  import { MAX_HISTORY, type CalculatorSettings, type CalcEntry } from './manifest'

  let { settings, save }: WidgetProps<CalculatorSettings> = $props()

  let expr = $state('')
  let shown = $state<{ expr: string; value: number } | null>(null) // dernier « = »
  let error = $state('')
  let copied = $state<number | null>(null) // index de la ligne copiée (-1 : résultat)
  let root: HTMLDivElement | undefined = $state()

  // Profil modifiable à la main : lignes abîmées ignorées.
  const history = $derived(
    (Array.isArray(settings.history) ? settings.history : []).filter(
      (e) => typeof e?.expr === 'string' && Number.isFinite(e.value)
    )
  )
  const live = $derived.by(() => {
    if (!expr.trim()) return null
    const result = evaluate(expr)
    return 'value' in result ? result.value : null
  })

  const KEYS = [
    ['C', '(', ')', '%', '÷'],
    ['7', '8', '9', '^', '×'],
    ['4', '5', '6', '⌫', '−'],
    ['1', '2', '3', ',', '+'],
    ['0', '=']
  ]

  function type(text: string): void {
    error = ''
    // Après « = », un opérateur continue avec le résultat, un chiffre recommence.
    if (shown && !expr) expr = /^[+−×÷^%]$/.test(text) ? rawNumber(shown.value) : ''
    shown = null
    expr += text
  }

  function back(): void {
    error = ''
    shown = null
    expr = expr.slice(0, -1)
  }

  function clear(): void {
    expr = ''
    error = ''
    shown = null
  }

  function equals(): void {
    if (!expr.trim()) return
    const result = evaluate(expr)
    if ('error' in result) {
      error = result.error
      return
    }
    const entry: CalcEntry = { expr: expr.trim(), value: result.value }
    shown = entry
    expr = ''
    save({ ...settings, history: [entry, ...history].slice(0, MAX_HISTORY) })
  }

  function press(key: string): void {
    if (key === 'C') clear()
    else if (key === '⌫') back()
    else if (key === '=') equals()
    else type(key)
  }

  function copy(value: number, index: number): void {
    window.photon.copyText(rawNumber(value))
    copied = index
    setTimeout(() => {
      if (copied === index) copied = null
    }, 1200)
  }

  // Touche du clavier → touche du pavé ; null : pas pour nous (laissée à Photon).
  function keyOf(event: KeyboardEvent): string | null {
    if (event.ctrlKey || event.altKey || event.metaKey) return null
    const k = event.key
    if (/^[0-9()^%]$/.test(k)) return k
    const map: Record<string, string> = {
      '+': '+',
      '-': '−',
      '*': '×',
      x: '×',
      '/': '÷',
      ',': ',',
      '.': ',',
      Enter: '=',
      '=': '=',
      Backspace: '⌫',
      Delete: 'C'
    }
    if (k === 'Escape') return expr || shown || error ? 'C' : null
    return map[k] ?? null
  }

  function onKeydown(event: KeyboardEvent): void {
    const key = keyOf(event)
    if (!key) return
    event.preventDefault()
    event.stopPropagation() // sinon la frappe part dans la barre de commande
    press(key)
  }

  const label = (key: string): string =>
    ({ '⌫': 'Effacer le dernier caractère', C: 'Tout effacer', '=': 'Égal' })[key] ?? key
</script>

<!-- Zone qui reçoit le clavier de la calculatrice (les touches du pavé restent des boutons). -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="w-body calc"
  bind:this={root}
  tabindex="0"
  role="application"
  aria-label="Calculatrice"
  onkeydown={onKeydown}
  onpointerdown={(e) => {
    if (!(e.target as HTMLElement).closest('button')) root?.focus()
  }}
>
  {#if history.length}
    <ul class="w-list history" aria-label="Derniers calculs">
      {#each history as entry, i (i)}
        <li>
          <button
            type="button"
            class="past"
            title="Copier le résultat"
            onclick={() => copy(entry.value, i)}
          >
            <span class="pexpr">{entry.expr} =</span>
            <span class="pval">{copied === i ? 'Copié' : formatNumber(entry.value)}</span>
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="w-hint empty">Les derniers calculs s'afficheront ici.</p>
  {/if}

  <div class="screen" aria-live="polite">
    <p class="expr">
      {#if shown && !expr}{shown.expr} ={:else}{expr}<span class="caret"></span>{/if}
    </p>
    <div class="result">
      {#if error}
        <span class="error">{error}</span>
      {:else if shown && !expr}
        <span class="value">{formatNumber(shown.value)}</span>
        <button
          type="button"
          class="w-icon"
          aria-label="Copier le résultat"
          onclick={() => shown && copy(shown.value, -1)}
          >{#if copied === -1}<span class="ok">✓</span>{:else}<CopyIcon
              size={14}
              aria-hidden="true"
            />{/if}</button
        >
      {:else}
        <span class="value preview">{live === null ? (expr ? '…' : '0') : formatNumber(live)}</span>
      {/if}
    </div>
  </div>

  <div class="pad" data-no-drag>
    {#each KEYS.flat() as key (key)}
      <button
        type="button"
        class="key"
        class:op={/^[+−×÷^%()]$/.test(key)}
        class:eq={key === '='}
        class:zero={key === '0'}
        class:soft={key === 'C' || key === '⌫'}
        aria-label={label(key)}
        tabindex="-1"
        onclick={() => press(key)}
      >
        {#if key === '⌫'}<BackspaceIcon size={16} aria-hidden="true" />{:else}{key}{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .calc {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto auto;
    outline: 0;
  }

  .history {
    flex-direction: column-reverse; /* le plus récent en bas, près de l'écran */
    justify-content: flex-start;
    gap: 0;
  }

  .past {
    width: 100%;
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 2px 6px;
    border: 0;
    border-radius: var(--radius-row);
    background: none;
    color: var(--text-faint);
    font-size: var(--text-12);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .past:hover {
    background: var(--surface-hover);
    color: var(--text-muted);
  }

  .pexpr {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pval {
    flex: none;
    color: var(--text-muted);
  }

  .empty {
    align-self: end;
    text-align: right;
  }

  .screen {
    min-width: 0;
    text-align: right;
  }

  .expr {
    margin: 0;
    min-height: 1.4em;
    font-size: var(--text-13);
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .caret {
    display: inline-block;
    width: 1px;
    height: 1em;
    margin-left: 1px;
    vertical-align: -0.15em;
    background: var(--accent);
    opacity: 0;
  }

  .calc:focus-within .caret {
    animation: blink 1s steps(1) infinite;
  }

  @keyframes blink {
    50% {
      opacity: 1;
    }
  }

  .result {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .value {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: clamp(22px, 11cqmin, 34px);
    font-weight: var(--weight-light);
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
  }

  .value.preview {
    color: var(--text-muted);
  }

  .error {
    font-size: var(--text-14);
    line-height: clamp(26px, 13cqmin, 39px);
    color: var(--danger-text);
  }

  .ok {
    color: var(--accent);
    font-size: var(--text-12);
  }

  .pad {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    grid-auto-rows: clamp(26px, 9cqh, 40px);
    gap: 4px;
  }

  .key {
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: var(--radius-row);
    background: var(--white-5);
    color: var(--text);
    font-size: var(--text-15);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  .key:hover {
    background: var(--surface-hover);
  }

  .key:active {
    transform: scale(var(--press-scale));
  }

  .key.op {
    color: var(--accent);
  }

  .key.soft {
    color: var(--text-muted);
  }

  .key.zero {
    grid-column: span 3;
  }

  .key.eq {
    grid-column: span 2;
    background: var(--accent);
    color: var(--on-accent);
  }

  /* Carte large : derniers calculs dans une colonne à gauche. */
  @container (min-width: 420px) {
    .calc {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
      grid-template-rows: auto minmax(0, 1fr);
      column-gap: 16px;
    }

    .history,
    .empty {
      grid-column: 1;
      grid-row: 1 / span 2;
    }

    .screen,
    .pad {
      grid-column: 2;
    }
  }

  /* Carte basse : le pavé d'abord, les calculs passés au clavier seulement. */
  @container (max-height: 300px) {
    .history,
    .empty {
      display: none;
    }
  }
</style>
