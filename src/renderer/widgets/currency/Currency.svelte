<script lang="ts">
  // Convertisseur (montant ou petit calcul, devise de départ, d'arrivée, inverser) et paires
  // favorites avec leur variation depuis la veille ; clic sur une paire : elle passe en haut.
  // Étoile : la paire affichée rejoint ou quitte les favorites. Mode édition : retirer.
  import ArrowsLeftRightIcon from 'phosphor-svelte/lib/ArrowsLeftRightIcon'
  import StarIcon from 'phosphor-svelte/lib/StarIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { CurrencyRates, Feed } from '../../../shared/api'
  import { feedPending, pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import { change, convert, formatRate, parseInput, parsePair } from './currency'
  import type { CurrencySettings } from './manifest'

  let { settings, editing, save }: WidgetProps<CurrencySettings> = $props()

  let feed = $state.raw<Feed<CurrencyRates> | undefined>()
  pollWhileVisible(async () => {
    feed = await window.photon.currencies()
    return feedPending(feed)
  }, 60_000)

  const data = $derived(feed?.items[0])
  const codes = $derived(Object.keys(data?.rates ?? {}).sort())
  const pairs = $derived(
    (Array.isArray(settings.pairs) ? settings.pairs : [])
      .map(parsePair)
      .filter((p): p is [string, string] => p !== null)
  )
  const pairKey = $derived(`${settings.from}/${settings.to}`)
  const starred = $derived(pairs.some(([a, b]) => `${a}/${b}` === pairKey))

  // Saisie en cours, remise à la valeur enregistrée quand le réglage change.
  let amountText = $derived(typeof settings.amount === 'string' ? settings.amount : '100')
  const amount = $derived(parseInput(amountText))
  const result = $derived(
    data && amount !== null ? convert(amount, settings.from, settings.to, data.rates) : null
  )

  const names = new Intl.DisplayNames('fr-FR', { type: 'currency' })
  const nameOf = (code: string): string => {
    try {
      return names.of(code) ?? code
    } catch {
      return code
    }
  }
  const money = (value: number, code: string): string => {
    try {
      return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: code }).format(value)
    } catch {
      return `${formatRate(value)} ${code}`
    }
  }
  const pct = new Intl.NumberFormat('fr-FR', {
    signDisplay: 'exceptZero',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
  const dayLabel = $derived(
    data ? dayFormat.format(new Date(`${data.date}T12:00`)).replace('.', '') : ''
  )

  function star(): void {
    const list = pairs.map(([a, b]) => `${a}/${b}`)
    save({
      ...settings,
      pairs: starred ? list.filter((p) => p !== pairKey) : [...list, pairKey].slice(0, 12)
    })
  }
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Devises</span>
    {#if feed?.error}<span class="w-hint">{feed.error}</span>{:else if data}<span
        class="w-hint"
        title="Taux de référence de la Banque centrale européenne">BCE · {dayLabel}</span
      >{/if}
  </div>

  {#if !feed || (!data && !feed.error)}
    <p class="w-message">Lecture des taux du jour…</p>
  {:else if !data}
    <p class="w-message">Taux indisponibles hors ligne.</p>
  {:else}
    <div class="convert" data-no-drag>
      <input
        class="w-input amount"
        bind:value={amountText}
        onchange={() => save({ ...settings, amount: amountText.trim().slice(0, 40) })}
        inputmode="decimal"
        aria-label="Montant"
        class:bad={amount === null && amountText.trim() !== ''}
      />
      <select
        class="w-input"
        value={settings.from}
        aria-label="Devise de départ"
        title={nameOf(settings.from)}
        onchange={(e) => save({ ...settings, from: e.currentTarget.value })}
      >
        {#each codes as code (code)}<option value={code}>{code}</option>{/each}
      </select>
      <button
        type="button"
        class="w-icon"
        aria-label="Inverser les devises"
        onclick={() => save({ ...settings, from: settings.to, to: settings.from })}
        ><ArrowsLeftRightIcon size={14} aria-hidden="true" /></button
      >
      <select
        class="w-input"
        value={settings.to}
        aria-label="Devise d'arrivée"
        title={nameOf(settings.to)}
        onchange={(e) => save({ ...settings, to: e.currentTarget.value })}
      >
        {#each codes as code (code)}<option value={code}>{code}</option>{/each}
      </select>
    </div>

    <div class="result">
      <p class="big" title={nameOf(settings.to)}>
        {result === null ? '—' : money(result, settings.to)}
      </p>
      {#if settings.from !== settings.to}
        <button
          type="button"
          class="w-icon"
          class:on={starred}
          aria-pressed={starred}
          aria-label={starred ? 'Retirer des paires favorites' : 'Ajouter aux paires favorites'}
          onclick={star}><StarIcon size={14} weight={starred ? 'fill' : 'regular'} /></button
        >
      {/if}
    </div>
    <p class="w-hint">
      1 {settings.from} = {formatRate(convert(1, settings.from, settings.to, data.rates) ?? 0)}
      {settings.to}
    </p>

    {#if pairs.length}
      <ul class="w-list pairs">
        {#each pairs as [a, b] (`${a}/${b}`)}
          {@const rate = convert(1, a, b, data.rates)}
          {@const delta = change(a, b, data.rates, data.previous)}
          <li>
            {#if editing}
              <button
                type="button"
                class="w-icon"
                aria-label={`Retirer ${a}/${b}`}
                onclick={() =>
                  save({
                    ...settings,
                    pairs: pairs.map(([x, y]) => `${x}/${y}`).filter((p) => p !== `${a}/${b}`)
                  })}><XIcon size={12} aria-hidden="true" /></button
              >
            {/if}
            <button
              type="button"
              class="pair"
              title={`${nameOf(a)} → ${nameOf(b)}`}
              onclick={() => save({ ...settings, from: a, to: b })}
            >
              <span class="codes">{a} <span class="arrow">→</span> {b}</span>
              <span class="rate">{rate === null ? '—' : formatRate(rate)}</span>
              {#if delta !== null}
                <span class="delta" class:up={delta > 0} class:down={delta < 0}
                  >{pct.format(delta)} %</span
                >
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="w-hint">Étoile : ajoute la paire affichée aux favorites.</p>
    {/if}
  {/if}
</div>

<style>
  p {
    margin: 0;
  }

  .convert {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 4px;
  }

  .convert select {
    padding: 0 4px;
  }

  .amount {
    grid-column: 1 / -1;
  }

  /* Carte large : tout sur une ligne. */
  @container (min-width: 340px) {
    .convert {
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto minmax(0, 1fr);
    }

    .amount {
      grid-column: auto;
    }
  }

  .amount.bad {
    border-color: var(--danger-border);
  }

  .result {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .big {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: clamp(20px, 10cqmin, 30px);
    font-weight: var(--weight-light);
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
  }

  .w-icon.on {
    color: var(--accent);
  }

  .pairs li {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .pair {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 8px;
    padding: 4px 6px;
    border: 0;
    border-radius: var(--radius-row);
    background: none;
    color: var(--text);
    font-size: var(--text-13);
    font-variant-numeric: tabular-nums;
    text-align: left;
    cursor: pointer;
  }

  .pair:hover {
    background: var(--surface-hover);
  }

  .codes {
    white-space: nowrap;
  }

  .rate {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: right;
    white-space: nowrap;
  }

  .arrow {
    color: var(--text-faint);
  }

  .delta {
    min-width: 48px;
    text-align: right;
    font-size: var(--text-12);
    color: var(--text-faint);
  }

  .delta.up {
    color: var(--accent-mint);
  }

  .delta.down {
    color: var(--danger-text);
  }

  @container (max-height: 200px) {
    .pairs {
      display: none;
    }
  }

  @container (max-width: 250px) {
    .delta {
      display: none;
    }
  }
</style>
