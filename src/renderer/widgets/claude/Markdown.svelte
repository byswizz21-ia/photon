<script lang="ts">
  // Réponse de Claude mise en forme. Tout passe par du texte Svelte (échappé) : aucun HTML injecté.
  // oncopy : le calque du compagnon n'a pas window.photon.
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon'
  import CopyIcon from 'phosphor-svelte/lib/CopyIcon'
  import { parseMarkdown, type Inline } from './markdown'
  import { VISUAL_LANG } from './visual'
  import Visual from './Visual.svelte'

  let {
    text,
    oncopy = (code) => window.photon.copyText(code)
  }: { text: string; oncopy?: (code: string) => void } = $props()

  const blocks = $derived(parseMarkdown(text))

  // Bloc de code copié : coche pendant 1,5 s.
  let copied = $state(-1)
  function copy(index: number, code: string): void {
    oncopy(code)
    copied = index
    setTimeout(() => copied === index && (copied = -1), 1500)
  }
</script>

{#snippet line(parts: Inline[])}
  {#each parts as part, i (i)}
    {#if part.kind === 'code'}<code>{part.text}</code>{:else if part.kind === 'bold'}<strong
        >{part.text}</strong
      >{:else}{part.text}{/if}
  {/each}
{/snippet}

<div class="md">
  {#each blocks as block, index (index)}
    {#if block.kind === 'heading'}
      <p class="heading">{@render line(block.inline)}</p>
    {:else if block.kind === 'paragraph'}
      <p>{@render line(block.inline)}</p>
    {:else if block.kind === 'list'}
      <svelte:element this={block.ordered ? 'ol' : 'ul'}>
        {#each block.items as item, i (i)}
          <li>{@render line(item)}</li>
        {/each}
      </svelte:element>
    {:else if block.lang === VISUAL_LANG}
      <Visual source={block.text} />
    {:else}
      <div class="code">
        <button
          type="button"
          class="copy"
          aria-label="Copier le code"
          title="Copier"
          onclick={() => copy(index, block.text)}
        >
          {#if copied === index}<CheckIcon size={14} />{:else}<CopyIcon size={14} />{/if}
        </button>
        <pre><code>{block.text}</code></pre>
      </div>
    {/if}
  {/each}
</div>

<style>
  .md {
    display: flex;
    flex-direction: column;
    gap: 8px;
    line-height: 1.5;
  }

  p,
  ul,
  ol {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  ul,
  ol {
    padding-left: 20px;
    white-space: normal;
  }

  .heading {
    font-weight: var(--weight-semibold);
  }

  code {
    padding: 1px 5px;
    border-radius: var(--radius-kbd);
    background: var(--white-8);
    font-family: 'Cascadia Code', Consolas, monospace;
    font-size: 0.92em;
  }

  .code {
    position: relative;
    border: 1px solid var(--line);
    border-radius: var(--radius-input);
    background: var(--black-30);
  }

  pre {
    margin: 0;
    padding: 10px 12px;
    overflow-x: auto;
  }

  pre code {
    padding: 0;
    background: none;
  }

  .copy {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-kbd);
    background: var(--menu-bg-solid);
    cursor: pointer;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }

  .code:hover .copy,
  .copy:focus-visible {
    opacity: 1;
  }
</style>
