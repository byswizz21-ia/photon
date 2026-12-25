<script lang="ts">
  // Ligne à cocher : tâche ou habitude. `aside` : texte discret à droite.
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon'
  import type { Snippet } from 'svelte'

  let {
    title,
    done,
    important = false,
    disabled,
    ontoggle,
    aside
  }: {
    title: string
    done: boolean
    important?: boolean
    disabled: boolean
    ontoggle(done: boolean): void
    aside?: Snippet
  } = $props()
</script>

<button
  type="button"
  role="checkbox"
  aria-checked={done}
  aria-label={important ? `${title} (importante)` : title}
  class:done
  {disabled}
  onclick={() => ontoggle(!done)}
>
  <span class="box" class:important aria-hidden="true">
    {#if done}<CheckIcon size={11} weight="bold" />{/if}
  </span>
  <span class="title" {title}>{title}</span>
  {#if aside}<span class="aside">{@render aside()}</span>{/if}
</button>

<style>
  button {
    flex: none;
    width: 100%;
    min-height: 28px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 6px;
    border: 0;
    border-radius: var(--radius-row);
    background: none;
    font-size: var(--text-13);
    text-align: left;
    cursor: pointer;
  }

  button:hover:enabled {
    background: var(--surface-hover);
  }

  button:disabled {
    cursor: default;
  }

  .box {
    flex: none;
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    display: grid;
    place-items: center;
    border: 1.5px solid var(--white-30);
    border-radius: 50%;
    color: var(--on-accent);
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  button:active:enabled .box {
    transform: scale(0.9);
    transition-duration: var(--dur-press);
  }

  .box.important {
    border-color: var(--accent-orange);
  }

  .done .box {
    border-color: var(--accent);
    background: var(--accent);
  }

  button:disabled .box {
    opacity: 0.5;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .done .title {
    color: var(--text-faint);
  }

  .aside {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--text-12);
    font-variant-numeric: tabular-nums;
    color: var(--text-faint);
  }
</style>
