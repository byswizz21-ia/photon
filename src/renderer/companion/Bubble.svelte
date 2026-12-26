<script lang="ts">
  // Bulle du compagnon (SPEC › Parole) : verre des menus de Photon, pointe vers le corps, derniers
  // messages, saisie, mode Question / Agent / Bypass, carte de validation, notification annoncée
  // (V3), étape du mode prof (V6). Le calque la place à chaque image (place) ; le processus principal décide si elle est
  // ouverte et tient la conversation.
  import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon'
  import ArrowUpIcon from 'phosphor-svelte/lib/ArrowUpIcon'
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import GraduationCapIcon from 'phosphor-svelte/lib/GraduationCapIcon'
  import StopIcon from 'phosphor-svelte/lib/StopIcon'
  import type { CompanionBubble, CompanionGuide, CompanionMode } from '../../shared/api'
  import Approval from '../widgets/claude/Approval.svelte'
  import Markdown from '../widgets/claude/Markdown.svelte'
  import type { BubblePlacement, BubbleSide } from './bubble'

  let {
    bubble,
    limits,
    draft = $bindable(''),
    onresize
  }: {
    bubble: CompanionBubble
    limits: { width: number; height: number } // taille au plus (bubbleLimits)
    draft?: string // gardé par le calque : survit à la fermeture
    onresize: () => void // taille changée : le calque la replace
  } = $props()

  const MODES: { id: CompanionMode; label: string; hint: string }[] = [
    { id: 'question', label: 'Question', hint: 'Lit et cherche sur le web, ne modifie rien' },
    { id: 'agent', label: 'Agent', hint: 'Agit sur le PC, chaque action te sera demandée' },
    { id: 'bypass', label: 'Bypass', hint: 'Agit sur le PC sans rien demander' }
  ]
  let confirmBypass = $state(false)

  let choosing = $state(false) // pastille du mode dépliée
  const mode = $derived(MODES.find((m) => m.id === bubble.mode))

  // Bypass demande une confirmation, comme dans la barre Claude de Photon.
  function choose(next: CompanionMode): void {
    choosing = false
    confirmBypass = next === 'bypass' && bubble.mode !== 'bypass'
    if (!confirmBypass) window.companion.mode(next)
  }

  let root: HTMLDivElement
  let field = $state<HTMLTextAreaElement>()
  let thread = $state<HTMLElement>()
  let width = $state(0)
  let height = $state(0)
  let side = $state<BubbleSide>('top')
  let placed = $state(false)

  const messages = $derived(bubble.messages)
  const blocked = $derived(bubble.busy || bubble.elsewhere)
  const guide = $derived(bubble.guide ?? null)
  const latest = $derived(messages.at(-1))
  let show = $state(false) // « Montre-moi » : la prochaine question part avec l'écran, mode prof

  // Posée par le calque, image par image : transform seulement.
  export function place(at: BubblePlacement): void {
    root.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`
    root.style.setProperty('--tail', `${at.tail}px`)
    side = at.side
    placed = true
  }

  export function size(): { width: number; height: number } {
    return { width, height }
  }

  export function focusField(): void {
    field?.focus()
  }

  $effect(() => {
    void width
    void height
    onresize()
  })

  // Ouverte avec le clavier déjà donné (raccourci) : on écrit tout de suite.
  $effect(() => {
    if (document.hasFocus()) field?.focus()
  })

  // Clic dans la bulle alors que le calque n'a pas le clavier : il le demande. Annonce : pas de
  // saisie, « Répondre » le prend.
  // Mode prof : « Suivant » laisse le clavier à l'app guidée, seul le champ le prend.
  function claimFocus(event: PointerEvent): void {
    if (guide && event.target !== field) return
    if (!bubble.announce && !document.hasFocus()) window.companion.focus(true)
  }

  function send(): void {
    const text = draft.trim()
    if (!text || blocked || !bubble.available) return
    window.companion.ask(text, show)
    draft = ''
    show = false
    stick = true
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      send()
    }
  }

  // Défilement : suit la réponse tant que l'utilisateur est en bas du fil.
  let stick = true

  function onScroll(): void {
    if (thread) stick = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40
  }

  $effect(() => {
    void messages
    if (stick && thread) thread.scrollTop = thread.scrollHeight
  })

  // Copie d'un bloc de code : presse-papier du navigateur (pas de window.photon dans le calque).
  function copy(code: string): void {
    void navigator.clipboard.writeText(code).catch(() => undefined)
  }
</script>

{#snippet dots()}
  <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
{/snippet}

<!-- Étape du mode prof : la consigne ici, les repères sur l'écran (Guide.svelte). -->
{#snippet lesson(step: CompanionGuide)}
  <div class="lesson">
    <div class="top">
      <span class="count">Étape {step.step} sur {step.total}</span>
      <span class="bar" aria-hidden="true">
        <span style:transform="scaleX({step.step / step.total})"></span>
      </span>
    </div>
    {#if step.note}<p class="note-text">{step.note}</p>{/if}
    <p class="title" role="status">{step.title}</p>
    <p class="text">{step.text}</p>
    {#if step.keys.length > 0}
      <p class="keys">
        {#each step.keys as key, index (index)}<kbd>{key}</kbd>{/each}
      </p>
    {/if}
    {#if latest?.role === 'assistant' && !latest.step}
      {#if latest.error}
        <p class="error">{latest.error}</p>
      {:else if bubble.busy || step.checking}
        <p class="status">
          {@render dots()}
          {step.checking ? 'Je vérifie…' : (latest.status ?? 'Je réfléchis…')}
        </p>
      {:else if latest.text}
        <Markdown text={latest.text} oncopy={copy} />
      {/if}
    {:else if step.checking}
      <p class="status">{@render dots()}Je vérifie…</p>
    {/if}
    <div class="row">
      <button type="button" class="chip" onclick={() => window.companion.endGuide()}>Arrêter</button
      >
      <button
        type="button"
        class="chip next"
        disabled={step.checking}
        onclick={() => window.companion.next()}
      >
        {step.click ? 'C’est fait' : 'Suivant'}
      </button>
    </div>
  </div>
{/snippet}

<svelte:window onfocus={() => document.activeElement === document.body && field?.focus()} />

<div
  class="bubble"
  class:placed
  data-side={side}
  data-bypass={bubble.mode === 'bypass' || undefined}
  role="dialog"
  aria-label="Compagnon"
  tabindex="-1"
  style:width="{limits.width}px"
  bind:this={root}
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  onpointerdown={claimFocus}
>
  <div class="card" style:max-height="{limits.height}px">
    <svg class="tail" viewBox="0 0 24 11" aria-hidden="true">
      <path d="M0 0C6 0 7.5 3 9.5 7.5C10.7 10.3 13.3 10.3 14.5 7.5C16.5 3 18 0 24 0Z" />
    </svg>
    {#if bubble.approval}
      <Approval
        approval={bubble.approval}
        onanswer={(id, allow) => window.companion.approve(id, allow)}
      />
    {:else if bubble.announce?.own}
      <div class="announce" role="status">
        <button type="button" class="said" onclick={() => window.companion.open(true)}>
          {bubble.announce.body}
        </button>
        <div class="row">
          <button
            type="button"
            class="chip"
            title="Il ne parle plus de lui-même pendant 2 h"
            onclick={() => window.companion.menu('hush')}
          >
            Pas maintenant
          </button>
          {#if bubble.available}
            <button type="button" class="chip next" onclick={() => window.companion.open(true)}>
              Répondre
            </button>
          {/if}
        </div>
      </div>
    {:else if bubble.announce}
      <div class="announce" role="status">
        <button
          type="button"
          class="note"
          title="Ouvrir"
          onclick={() => window.companion.announceClick()}
        >
          <span class="title">{bubble.announce.title}</span>
          {#if bubble.announce.body}<span class="body">{bubble.announce.body}</span>{/if}
        </button>
        {#if bubble.available}
          <div class="row">
            <button type="button" class="chip" onclick={() => window.companion.open(true)}>
              Répondre
            </button>
          </div>
        {/if}
      </div>
    {:else if !bubble.available}
      <p class="hint">Claude Code est introuvable sur ce PC.</p>
    {:else}
      {#if guide}{@render lesson(guide)}{:else}
        <header>
          {#if choosing}
            <div class="modes" role="radiogroup" aria-label="Mode du compagnon">
              {#each MODES as item (item.id)}
                <button
                  type="button"
                  role="radio"
                  class:bypass={item.id === 'bypass'}
                  aria-checked={bubble.mode === item.id}
                  title={item.hint}
                  disabled={bubble.busy}
                  onclick={() => choose(item.id)}
                >
                  {item.label}
                </button>
              {/each}
            </div>
          {:else}
            <button
              type="button"
              class="mode"
              class:bypass={bubble.mode === 'bypass'}
              aria-label="Mode : {mode?.label}. Changer de mode"
              title={mode?.hint}
              disabled={bubble.busy}
              onclick={() => (choosing = true)}
            >
              {mode?.label}
              <CaretDownIcon size={10} weight="bold" aria-hidden="true" />
            </button>
          {/if}
          {#if messages.length > 0}
            <button
              type="button"
              class="icon"
              aria-label="Ouvrir dans Photon"
              title="Ouvrir dans Photon"
              onclick={() => window.companion.menu('photon')}
            >
              <ArrowSquareOutIcon size={16} aria-hidden="true" />
            </button>
          {/if}
        </header>

        {#if confirmBypass}
          <div class="confirm" role="alertdialog" aria-label="Activer le mode Bypass">
            <p>
              <strong>Bypass</strong> : j'agis sur ton PC (fichiers, commandes) sans rien te demander.
              Je reviens au mode des réglages au prochain lancement de Photon.
            </p>
            <div class="row">
              <button type="button" class="chip" onclick={() => (confirmBypass = false)}
                >Annuler</button
              >
              <button
                type="button"
                class="chip danger"
                onclick={() => {
                  confirmBypass = false
                  window.companion.mode('bypass')
                }}
              >
                Activer
              </button>
            </div>
          </div>
        {/if}

        {#if messages.length > 0}
          <div class="thread" bind:this={thread} onscroll={onScroll}>
            {#each messages as message, index (index)}
              {#if message.role === 'user'}
                <p class="user">{message.text}</p>
              {:else}
                <div class="assistant">
                  {#if message.text}<Markdown text={message.text} oncopy={copy} />{/if}
                  {#if message.status}
                    <p class="status">
                      {@render dots()}{message.status}
                    </p>
                  {:else if !message.text && !message.error && bubble.busy && index === messages.length - 1}
                    <p class="status">
                      {@render dots()}Je réfléchis…
                    </p>
                  {/if}
                  {#if message.error}<p class="error">{message.error}</p>{/if}
                </div>
              {/if}
            {/each}
          </div>
        {/if}
      {/if}

      {#if bubble.elsewhere}<p class="notice">Je réponds déjà dans Photon.</p>{/if}

      <div class="composer">
        {#if !guide}
          <button
            type="button"
            class="show"
            aria-pressed={show}
            aria-label="Montre-moi à l'écran"
            title="Montre-moi : je regarde ton écran et je te guide étape par étape"
            onclick={() => {
              show = !show
              field?.focus()
            }}
          >
            <GraduationCapIcon size={18} weight={show ? 'fill' : 'regular'} aria-hidden="true" />
          </button>
        {/if}
        <textarea
          rows="1"
          placeholder={guide
            ? 'Une question sur cette étape ?'
            : show
              ? 'Qu’est-ce que je te montre ?'
              : 'Demande-moi quelque chose…'}
          aria-label="Question pour le compagnon"
          bind:this={field}
          bind:value={draft}
          onkeydown={onKeydown}></textarea>
        {#if bubble.busy}
          <button
            type="button"
            class="send"
            aria-label="Arrêter"
            title="Arrêter"
            onclick={() => window.companion.stop()}
          >
            <StopIcon size={16} weight="fill" />
          </button>
        {:else}
          <button
            type="button"
            class="send"
            aria-label="Envoyer"
            title="Envoyer (Entrée)"
            disabled={!draft.trim() || blocked}
            onclick={send}
          >
            <ArrowUpIcon size={16} weight="bold" />
          </button>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .bubble {
    position: absolute;
    top: 0;
    left: 0;
    visibility: hidden; /* jusqu'à la première place : pas d'éclair en haut à gauche */
    will-change: transform;
    outline: none;
  }

  .bubble.placed {
    visibility: visible;
  }

  /* Ouverture : grandit depuis la pointe. */
  .card {
    --origin: var(--tail) 100%;
    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-bubble);
    /* Calque transparent : Chromium n'y floute pas le fond, la bulle doit être presque opaque. */
    /* Sa lumière éclaire la bulle depuis la pointe. */
    background:
      radial-gradient(
        220px 150px at var(--origin),
        color-mix(in srgb, var(--accent) 24%, transparent),
        transparent
      ),
      var(--glass-sheen), var(--menu-bg-solid);
    backdrop-filter: var(--glass-filter-menu);
    box-shadow: var(--shadow-menu);
    font-size: var(--text-13);
    transform-origin: var(--origin);
    animation:
      grow var(--dur-spring) var(--ease-spring),
      appear var(--dur-reveal) var(--ease-out);
  }

  [data-side='bottom'] .card {
    --origin: var(--tail) 0;
  }

  [data-side='left'] .card {
    --origin: 100% var(--tail);
  }

  [data-side='right'] .card {
    --origin: 0 var(--tail);
  }

  @keyframes grow {
    from {
      transform: scale(0.85);
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  /* Pointe arrondie (dessinée vers le bas), collée au bord tourné vers le corps, à sa lumière. */
  .tail {
    position: absolute;
    width: 24px;
    height: 11px;
    fill: color-mix(in srgb, var(--accent) 24%, var(--menu-bg-solid));
  }

  [data-side='top'] .tail {
    top: 100%;
    left: calc(var(--tail) - 12px);
  }

  [data-side='bottom'] .tail {
    bottom: 100%;
    left: calc(var(--tail) - 12px);
    transform: rotate(180deg);
  }

  /* Côtés : tournée autour de son centre (24 × 11). */
  [data-side='left'] .tail {
    top: calc(var(--tail) - 5.5px);
    left: calc(100% - 6.5px);
    transform: rotate(-90deg);
  }

  [data-side='right'] .tail {
    top: calc(var(--tail) - 5.5px);
    right: calc(100% - 6.5px);
    transform: rotate(90deg);
  }

  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  button {
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
    opacity: 0.4;
  }

  .mode {
    min-height: 24px;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 10px;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--surface-accent-soft);
    font-size: var(--text-11);
    color: var(--accent);
  }

  .mode.bypass {
    color: var(--danger-text-strong);
    background: var(--danger-surface-strong);
  }

  .modes {
    display: flex;
    padding: 2px;
    border-radius: var(--radius-pill);
    background: var(--black-22);
  }

  .modes button {
    min-height: 24px; /* cible cliquable minimale */
    padding: 2px 10px;
    border: 0;
    border-radius: var(--radius-pill);
    background: none;
    font-size: var(--text-11);
    color: var(--text-faint);
  }

  .modes button:not(:disabled):hover {
    color: var(--text);
  }

  .modes [aria-checked='true'] {
    color: var(--accent);
    background: var(--surface-accent-soft);
  }

  .modes .bypass[aria-checked='true'] {
    color: var(--danger-text-strong);
    background: var(--danger-surface-strong);
  }

  /* Bypass actif : halo rouge sur la bulle tant qu'il dure. */
  [data-bypass] .card {
    box-shadow: var(--shadow-menu), var(--halo-bypass-card);
  }

  .confirm {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--danger-border-soft);
    border-radius: var(--radius-menu);
    background: var(--danger-surface-soft);
    font-size: var(--text-12);
  }

  .confirm p {
    margin: 0;
  }

  .row {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }

  .chip {
    min-height: var(--control-h-chip);
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--white-4);
    font-size: var(--text-12);
    color: var(--text-muted);
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  .chip:hover {
    color: var(--text);
    background: var(--white-8);
  }

  .chip:active {
    transform: scale(0.95);
    transition-duration: var(--dur-press);
  }

  .chip.danger {
    border-color: transparent;
    background: var(--danger);
    color: var(--white);
  }

  .chip.next {
    border-color: transparent;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: var(--weight-semibold);
  }

  .lesson {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
  }

  .lesson p {
    margin: 0;
  }

  .lesson .top {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .lesson .count {
    flex: none;
    font-size: var(--text-11);
    color: var(--text-faint);
  }

  .lesson .bar {
    flex: 1;
    height: 4px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--white-8);
  }

  .lesson .bar span {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: 0 50%;
    transition: transform var(--dur-spring) var(--ease-out);
  }

  .lesson .title {
    font-size: var(--text-15);
    font-weight: var(--weight-semibold);
  }

  .lesson .text {
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .lesson .note-text {
    padding: 6px 10px;
    border-radius: var(--radius-menu);
    background: var(--surface-accent-soft);
  }

  .keys {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  kbd {
    min-width: 28px;
    box-sizing: border-box;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-bottom-width: 3px;
    border-radius: var(--radius-icon);
    background: var(--white-8);
    font: inherit;
    font-weight: var(--weight-semibold);
    text-align: center;
  }

  .show {
    flex: none;
    width: 26px;
    height: var(--control-h-pill);
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-faint);
  }

  .show:hover {
    color: var(--text);
  }

  .show[aria-pressed='true'] {
    color: var(--accent);
  }

  /* Notification annoncée : petite carte cliquable (son action), puis « Répondre ». */
  .announce {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  /* Phrase dite de lui-même : du texte, pas une carte. */
  .said {
    padding: 2px;
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: var(--text-15);
    text-align: left;
    overflow-wrap: anywhere;
  }

  .note {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-menu);
    background: var(--white-4);
    color: var(--text);
    font: inherit;
    text-align: left;
  }

  .note:hover {
    background: var(--white-8);
  }

  .note .title {
    font-size: var(--text-13);
    font-weight: var(--weight-semibold);
    overflow-wrap: anywhere;
  }

  .note .body {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
    font-size: var(--text-13);
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .icon {
    width: var(--control-h-chip);
    height: var(--control-h-chip);
    margin-left: auto;
    display: grid;
    place-items: center;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-icon);
    background: none;
    color: var(--text-faint);
  }

  .icon:hover {
    border-color: var(--line);
    background: var(--white-6);
    color: var(--text);
  }

  .hint,
  .notice {
    margin: 0;
    font-size: var(--text-13);
    color: var(--text-muted);
  }

  /* Le fil défile au-delà de la hauteur maximale de la bulle. */
  .thread {
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    user-select: text;
  }

  .user {
    align-self: flex-end;
    max-width: 85%;
    margin: 0;
    padding: 6px 10px;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-bubble) var(--radius-bubble) var(--radius-bar) var(--radius-bubble);
    background: var(--white-7);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    /* Long texte collé : 4 lignes. */
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .assistant {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .status {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text-muted);
  }

  /* Trois points qui sautent l'un après l'autre. */
  .dots {
    flex: none;
    display: flex;
    gap: 4px;
  }

  .dots i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
    animation: dot var(--dur-pulse) var(--ease-out) infinite;
  }

  .dots i:nth-child(2) {
    animation-delay: calc(var(--dur-pulse) / 6);
  }

  .dots i:nth-child(3) {
    animation-delay: calc(var(--dur-pulse) / 3);
  }

  :global([data-reduce-motion]) .dots i {
    animation: none;
  }

  @keyframes dot {
    0%,
    60%,
    100% {
      opacity: 0.4;
      transform: none;
    }
    30% {
      opacity: 1;
      transform: translateY(-4px);
    }
  }

  .error {
    margin: 0;
    color: var(--danger-text);
  }

  .composer {
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding: 4px 4px 4px 10px;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-tile);
    background: var(--black-22);
  }

  .composer:focus-within {
    border-color: var(--border-focus);
  }

  /* Grandit avec le texte jusqu'à 5 lignes. */
  textarea {
    flex: 1;
    min-height: 22px;
    max-height: 110px;
    field-sizing: content;
    margin: 4px 0;
    padding: 0;
    border: 0;
    outline: 0;
    resize: none;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: var(--text-13);
    line-height: 22px;
    user-select: text;
  }

  textarea::placeholder {
    color: var(--text-faint);
  }

  .send {
    flex: none;
    width: var(--control-h-pill);
    height: var(--control-h-pill);
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: var(--radius-input);
    background: var(--accent);
    color: var(--on-accent);
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  .send:not(:disabled):active {
    transform: scale(0.9);
    transition-duration: var(--dur-press);
  }
</style>
