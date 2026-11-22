<script lang="ts">
  // Une barre par période : nom (aujourd'hui, semaine 47, novembre, 2026), pourcentage et temps
  // restant. Relu toutes les 30 s, seulement Photon ouvert (pollWhileVisible).
  // Mode édition : barres affichées et période personnelle (du … au …).
  import { dayKey } from '../../../shared/day'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { ProgressSettings } from './manifest'
  import {
    customSpan,
    isoWeek,
    leftLabel,
    ratio,
    spanOf,
    SPANS,
    type Span,
    type SpanKind
  } from './progress'

  let { settings, editing, save }: WidgetProps<ProgressSettings> = $props()

  let now = $state(new Date())
  pollWhileVisible(() => (now = new Date()), 30_000)

  const percent = new Intl.NumberFormat('fr-FR', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  })
  const monthName = new Intl.DateTimeFormat('fr-FR', { month: 'long' })
  const shortDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })

  const shown = $derived(
    (Object.keys(SPANS) as SpanKind[]).filter(
      (k) => !Array.isArray(settings.bars) || settings.bars.includes(k)
    )
  )
  const custom = $derived(customSpan(settings.since, settings.until))

  const name = (kind: SpanKind, at: Date): string =>
    ({
      day: "Aujourd'hui",
      week: `Semaine ${isoWeek(at)}`,
      month: monthName.format(at).replace(/^./, (c) => c.toUpperCase()),
      year: String(at.getFullYear())
    })[kind]

  type Row = { id: string; label: string; span: Span }
  const rows = $derived<Row[]>([
    ...shown.map((kind) => ({ id: kind, label: name(kind, now), span: spanOf(kind, now) })),
    ...(custom
      ? [
          {
            id: 'custom',
            label:
              settings.title ||
              `Jusqu'au ${shortDay.format(new Date(custom.end - 1)).replace('.', '')}`,
            span: custom
          }
        ]
      : [])
  ])

  function toggle(kind: SpanKind): void {
    const bars = shown.includes(kind) ? shown.filter((k) => k !== kind) : [...shown, kind]
    save({ ...settings, bars })
  }

  // Date de fin choisie sans début : la période part d'aujourd'hui.
  function setUntil(until: string): void {
    save({ ...settings, until, since: settings.since || (until ? dayKey(now) : '') })
  }
</script>

<div class="w-body" class:editing>
  {#if editing}
    <div class="w-chips" data-no-drag>
      {#each Object.entries(SPANS) as [kind, label] (kind)}
        <button
          type="button"
          class="w-chip"
          class:selected={shown.includes(kind as SpanKind)}
          aria-pressed={shown.includes(kind as SpanKind)}
          onclick={() => toggle(kind as SpanKind)}>{label}</button
        >
      {/each}
    </div>
    <div class="w-row custom" data-no-drag>
      <label class="w-field grow">
        Période à moi
        <input
          class="w-input"
          value={settings.title}
          maxlength="40"
          placeholder="Vacances, projet…"
          onchange={(e) => save({ ...settings, title: e.currentTarget.value.trim() })}
        />
      </label>
      <label class="w-field">
        Du
        <input
          class="w-input"
          type="date"
          value={settings.since}
          onchange={(e) => save({ ...settings, since: e.currentTarget.value })}
        />
      </label>
      <label class="w-field">
        Au
        <input
          class="w-input"
          type="date"
          value={settings.until}
          onchange={(e) => setUntil(e.currentTarget.value)}
        />
      </label>
    </div>
    {#if settings.until && !custom}
      <p class="w-hint">La date de fin doit suivre celle du début.</p>
    {/if}
  {/if}

  {#if !rows.length}
    <p class="w-message">Choisis une barre en mode édition.</p>
  {:else}
    <ul class="bars">
      {#each rows as row (row.id)}
        {@const r = ratio(row.span, now.getTime())}
        <li title={`Reste ${leftLabel(row.span.end - now.getTime())}`}>
          <div class="line">
            <span class="name">{row.label}</span>
            <span class="left">reste {leftLabel(row.span.end - now.getTime())}</span>
            <span class="pct">{percent.format(r)}</span>
          </div>
          <div
            class="track"
            role="meter"
            aria-label={row.label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(r * 100)}
          >
            <div class="fill" class:done={r >= 1} style:transform="scaleX({r})"></div>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .w-body.editing {
    height: auto;
  }

  .custom {
    align-items: flex-end;
    flex-wrap: wrap;
  }

  .grow {
    flex: 1 1 120px;
  }

  .bars {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    justify-content: space-evenly;
    gap: 6px;
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    margin-bottom: 4px;
    font-size: var(--text-13);
  }

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .left {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--text-12);
    color: var(--text-faint);
  }

  .pct {
    flex: none;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .track {
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--white-8);
    overflow: hidden;
  }

  .fill {
    height: 100%;
    background: var(--accent);
    transform-origin: left;
    transition: transform var(--dur-fill) var(--ease-out);
  }

  .fill.done {
    background: var(--accent-mint);
  }

  @container (max-width: 240px) {
    .left {
      visibility: hidden;
    }
  }
</style>
