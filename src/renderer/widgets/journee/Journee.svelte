<script lang="ts">
  // Journée de Cap, lue en fond par Photon (src/main/journee.ts) et poussée ici : aucun appel réseau
  // à l'ouverture. Petite carte : section en cours, suivante, habitudes. Haute : toute la journée.
  // Cocher change l'écran tout de suite ; si Cap ne confirme pas, la case revient avec un message.
  import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon'
  import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon'
  import FlameIcon from 'phosphor-svelte/lib/FlameIcon'
  import { SvelteMap } from 'svelte/reactivity'
  import { dayKey } from '../../../shared/day'
  import {
    checkKey,
    nowAndNext,
    withChecks,
    type CheckAction,
    type JourneeState,
    type JourPayload
  } from '../../../shared/journee'
  import { app } from '../../state.svelte'
  import type { WidgetProps } from '../types'
  import Check from './Check.svelte'
  import Login from './Login.svelte'
  import type { JourneeSettings } from './manifest'

  let { editing }: WidgetProps<JourneeSettings> = $props()

  const LARGE_PX = 360 // hauteur à partir de laquelle toute la journée tient

  let journee = $state.raw<JourneeState>()
  let now = $state(new Date())
  let height = $state(0)
  let refreshing = $state(false)
  let problem = $state<string | null>(null)

  const read = async (): Promise<void> => {
    journee = await window.photon.journee()
  }
  void read()
  $effect(() =>
    window.photon.onJournee((next) => {
      journee = next
      if (!next.error) problem = null // relecture réussie : l'échec d'avant n'a plus d'intérêt
    })
  )
  $effect(() => {
    if (!app.visible) return
    now = new Date()
    const timer = setInterval(() => (now = new Date()), 15_000)
    return () => clearInterval(timer)
  })

  // Cases cochées ici, en attente de la réponse de Cap.
  const checks = new SvelteMap<string, boolean>()
  const last: Record<string, number> = {} // dernier clic par case : seul lui libère l'attente
  let clicks = 0

  async function toggle(action: CheckAction, id: string, done: boolean): Promise<void> {
    const key = checkKey(action, id)
    const click = ++clicks
    last[key] = click
    checks.set(key, done)
    problem = null
    const error = await window.photon
      .journeeCheck(action, id, done)
      .catch(() => 'Modification annulée')
    await read()
    if (last[key] === click) checks.delete(key)
    if (error) problem = error
  }

  async function refresh(): Promise<void> {
    refreshing = true
    problem = null
    await window.photon.journeeRefresh().finally(() => (refreshing = false))
  }

  const day = $derived(journee?.day ? withChecks(journee.day, checks) : null)
  const today = $derived(day?.date === dayKey(now))
  const locked = $derived(!today || !!journee?.error) // hors ligne ou journée d'hier : lecture seule
  const large = $derived(height >= LARGE_PX)
  const { current, elapsed, next } = $derived(
    day && today ? nowAndNext(day.blocks, now) : { current: null, elapsed: 0, next: null }
  )
  const loose = $derived.by(() => {
    const placed = new Set(day?.blocks.flatMap((b) => b.tasks.map((t) => t.id)))
    const rest = day?.tasks.filter((t) => !placed.has(t.id)) ?? []
    const full = new Set(day?.overflow)
    return [
      { label: 'Pas la place aujourd’hui', tasks: rest.filter((t) => full.has(t.id)) },
      { label: 'Autres tâches', tasks: rest.filter((t) => !full.has(t.id)) }
    ].filter((group) => group.tasks.length)
  })

  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const long = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const short = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
  const dayName = (date: string): string => long.format(new Date(`${date}T12:00:00`))
  const updated = $derived.by(() => {
    if (!journee?.updatedAt) return ''
    const at = new Date(journee.updatedAt)
    const sameDay = dayKey(at) === dayKey(now)
    return `mis à jour ${sameDay ? '' : `le ${short.format(at)} `}à ${time.format(at)}`
  })

  // À l'ouverture et à chaque changement de section : la section en cours en haut de la liste.
  let list = $state<HTMLElement>()
  $effect(() => {
    if (!app.visible || !current || !list) return
    const row = list.querySelector<HTMLElement>('.current')
    if (row) list.scrollTop = row.offsetTop - list.offsetTop
  })
</script>

{#snippet habits(items: JourPayload['habits'])}
  {#each items as habit (habit.id)}
    <Check
      title={habit.title}
      done={habit.done}
      disabled={locked}
      ontoggle={(done) => void toggle('habit', habit.id, done)}
    >
      {#snippet aside()}
        {#if habit.month_pct !== null}
          <span title="Depuis le 1er du mois">{Math.round(habit.month_pct)} %</span>
        {/if}
        <span class="streak" class:lit={habit.streak > 0} title="{habit.streak} jour(s) d'affilée">
          <FlameIcon size={12} weight={habit.streak > 0 ? 'fill' : 'regular'} aria-hidden="true" />
          {habit.streak}
        </span>
      {/snippet}
    </Check>
  {:else}
    <p class="w-hint">Aucune habitude dans Cap.</p>
  {/each}
{/snippet}

<div class="w-body" bind:clientHeight={height}>
  <div class="w-head">
    <span class="w-label">Ma journée</span>
    {#if journee?.connected && !editing}
      <div class="w-row">
        {#if large && today && day?.tasks_pct != null}
          <span class="w-hint">{Math.round(day.tasks_pct)} % des tâches</span>
        {/if}
        <button
          type="button"
          class="w-icon"
          aria-label="Actualiser"
          title={updated ? `Actualiser (${updated})` : 'Actualiser'}
          disabled={refreshing}
          onclick={() => void refresh()}
        >
          <ArrowClockwiseIcon size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          class="w-icon"
          aria-label="Ouvrir Cap"
          title="Ouvrir Cap"
          onclick={() => journee && window.photon.openUrl(journee.url)}
        >
          <ArrowSquareOutIcon size={14} aria-hidden="true" />
        </button>
      </div>
    {/if}
  </div>

  {#if !journee}
    <!-- Première lecture du cache : quelques millisecondes. -->
  {:else if !journee.connected}
    <Login url={journee.url} message={journee.error} />
  {:else if editing}
    <p class="w-message">
      Connecté à {journee.url.replace(/^https?:\/\//, '')}.
      {journee.remembered
        ? 'Session chiffrée par Windows, mot de passe jamais gardé.'
        : 'Windows ne peut pas chiffrer la session : il faudra te reconnecter au prochain lancement.'}
    </p>
    <button type="button" class="action logout" onclick={() => void window.photon.journeeLogout()}>
      Se déconnecter de Cap
    </button>
  {:else}
    {#if problem}<p class="w-hint problem" role="alert">{problem}</p>{/if}
    {#if journee.error}
      <p class="w-hint notice" role="status">
        {journee.error} · {updated || 'aucune journée gardée'} · lecture seule
      </p>
    {/if}
    {#if day && !today}
      <p class="w-hint notice" role="status">
        Journée du {dayName(day.date)}, pas celle d’aujourd’hui.
      </p>
    {/if}
    {#if !day}
      {#if !journee.error}<p class="w-message">Lecture de ta journée…</p>{/if}
    {:else if large}
      <div class="full">
        <ul class="w-list" bind:this={list}>
          {#each day.blocks as block (block.id)}
            <li class="block" class:current={block.id === current?.id}>
              <div class="line">
                <span class="hours">{block.start} – {block.end}</span>
                <span class="name" title={block.title}>{block.title}</span>
                {#if block.id === current?.id}<span class="tag">En cours</span>{/if}
              </div>
              {#if block.text}<p class="text">{block.text}</p>{/if}
              {#each block.tasks as task (`${task.id} ${task.start}`)}
                <Check
                  title={task.title}
                  done={task.done}
                  important={task.important}
                  disabled={locked}
                  ontoggle={(done) => void toggle('task', task.id, done)}
                >
                  {#snippet aside()}{task.start}{/snippet}
                </Check>
              {/each}
            </li>
          {:else}
            <li class="w-hint">Aucune section aujourd’hui.</li>
          {/each}
          {#each loose as group (group.label)}
            <li class="block">
              <span class="w-label">{group.label}</span>
              {#each group.tasks as task (task.id)}
                <Check
                  title={task.title}
                  done={task.done}
                  important={task.important}
                  disabled={locked}
                  ontoggle={(done) => void toggle('task', task.id, done)}
                >
                  {#snippet aside()}{#if task.estimate_min}{task.estimate_min} min{/if}{/snippet}
                </Check>
              {/each}
            </li>
          {/each}
        </ul>
        <section aria-label="Habitudes">
          <span class="w-label">Habitudes</span>
          {@render habits(day.habits)}
        </section>
      </div>
    {:else}
      {#if today}
        <div class="now">
          <div class="line">
            <span class="name big" title={current?.title}>{current?.title ?? 'Rien en cours'}</span>
            {#if current}<span class="hours">{current.start} – {current.end}</span>{/if}
          </div>
          {#if current}
            <div class="track" aria-hidden="true">
              <span style:transform="scaleX({elapsed})"></span>
            </div>
          {/if}
          <p class="w-hint next">
            {next ? `Ensuite, ${next.start} : ${next.title}` : 'Plus rien ensuite'}
          </p>
        </div>
      {/if}
      <div class="w-list">{@render habits(day.habits)}</div>
    {/if}
  {/if}
</div>

<style>
  .w-head {
    align-items: center;
  }

  .w-row,
  .notice,
  .problem,
  .now {
    flex: none;
  }

  .notice {
    color: var(--warn);
  }

  .problem {
    color: var(--danger-text);
  }

  .now {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-14);
    font-weight: var(--weight-medium);
  }

  .name.big {
    font-size: var(--text-18);
  }

  .hours {
    flex: none;
    font-size: var(--text-12);
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  .next {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .track {
    height: 4px;
    border-radius: var(--radius-bar);
    background: var(--white-8);
    overflow: hidden;
  }

  .track span {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: left;
  }

  .full {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .block {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid transparent;
    border-radius: var(--radius-row);
  }

  .block.current {
    border-color: var(--border-accent-soft);
    background: var(--surface-accent-soft);
  }

  .tag {
    flex: none;
    font-size: var(--text-11);
    font-weight: var(--weight-medium);
    color: var(--accent);
  }

  .text {
    margin: 2px 0;
    font-size: var(--text-13);
    line-height: 1.4;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--text-muted);
  }

  section {
    flex: none;
    max-height: 40%;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .streak {
    min-width: 32px;
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .streak.lit {
    color: var(--accent-orange);
  }

  .logout {
    flex: none;
    align-self: center;
  }

  /* Carte large : habitudes à droite de l'emploi du temps. */
  @container (min-width: 520px) {
    .full {
      flex-direction: row;
      gap: 20px;
    }

    section {
      width: 38%;
      max-height: none;
    }
  }
</style>
