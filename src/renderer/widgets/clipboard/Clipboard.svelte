<script lang="ts">
  // Épinglés d'abord, puis l'historique (relu chaque seconde fenêtre visible, renvoyé seulement
  // s'il a changé). Clic : recopie (l'élément remonte en tête) ; images et fichiers se glissent
  // vers une autre app ; liens : bouton pour les ouvrir ; punaise : épingle ou désépingle.
  import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon'
  import FileIcon from 'phosphor-svelte/lib/FileIcon'
  import ImageIcon from 'phosphor-svelte/lib/ImageIcon'
  import LinkIcon from 'phosphor-svelte/lib/LinkIcon'
  import ListIcon from 'phosphor-svelte/lib/ListIcon'
  import PushPinIcon from 'phosphor-svelte/lib/PushPinIcon'
  import TextTIcon from 'phosphor-svelte/lib/TextTIcon'
  import type { Component } from 'svelte'
  import { matchClip, orderClips, type ClipFilter, type ClipView } from '../../../shared/clipboard'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { ClipboardSettings } from './manifest'

  let { settings, editing, save, preview }: WidgetProps<ClipboardSettings> = $props()

  const FILTERS: { id: ClipFilter; label: string; icon: Component }[] = [
    { id: 'all', label: 'Tout', icon: ListIcon },
    { id: 'text', label: 'Textes', icon: TextTIcon },
    { id: 'link', label: 'Liens', icon: LinkIcon },
    { id: 'image', label: 'Images', icon: ImageIcon },
    { id: 'files', label: 'Fichiers', icon: FileIcon }
  ]

  let rev = 0
  let items = $state.raw<ClipView[]>([])
  let query = $state('')
  let filter = $state<ClipFilter>('all')
  let copied = $state<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  pollWhileVisible(async () => {
    const list = await window.photon.clipboardHistory(rev)
    if (!list) return
    rev = list.rev
    items = list.items
  }, 1_000)

  const shown = $derived(orderClips(items).filter((item) => matchClip(item, query, filter)))
  const hasRecent = $derived(items.some((item) => item.pinnedAt === null))

  async function copy(item: ClipView): Promise<void> {
    if (preview || !(await window.photon.clipboardCopy(item.id))) return
    copied = item.id
    clearTimeout(timer)
    timer = setTimeout(() => (copied = null), 1_200)
  }

  function drag(event: DragEvent, item: ClipView): void {
    event.preventDefault() // Windows prend le relais : vrai fichier glissé
    if (!preview) window.photon.clipboardDrag(item.id)
  }

  function pin(item: ClipView): void {
    if (!preview) window.photon.clipboardPin(item.id, item.pinnedAt === null)
  }

  $effect(() => () => clearTimeout(timer))

  // Une ligne d'aperçu : espaces et retours à la ligne réduits.
  const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 200)
  const fileName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path
  const filesLabel = (files: string[]): string =>
    files.length > 1
      ? `${fileName(files[0] ?? '')} + ${files.length - 1}`
      : fileName(files[0] ?? '')
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Presse-papiers</span>
    {#if hasRecent && !preview}
      <button
        type="button"
        class="clear"
        title="Les épinglés restent"
        onclick={() => window.photon.clipboardClear()}
      >
        Tout effacer
      </button>
    {/if}
  </div>
  {#if editing}
    <label class="keep">
      <input
        type="checkbox"
        checked={settings.keep}
        onchange={(event) => save({ ...settings, keep: event.currentTarget.checked })}
      />
      Garder l'historique après un redémarrage
    </label>
  {/if}
  {#if items.length}
    <div class="tools" data-no-drag>
      <input
        class="w-input search"
        type="search"
        placeholder="Rechercher"
        aria-label="Rechercher dans l'historique"
        bind:value={query}
      />
      {#each FILTERS as f (f.id)}
        <button
          type="button"
          class="w-icon"
          class:selected={filter === f.id}
          aria-pressed={filter === f.id}
          aria-label={f.label}
          title={f.label}
          onclick={() => (filter = f.id)}
        >
          <f.icon size={14} weight={filter === f.id ? 'fill' : 'regular'} />
        </button>
      {/each}
    </div>
  {/if}
  {#if shown.length}
    <ul class="w-list" data-no-drag>
      {#each shown as item (item.id)}
        {@const isPinned = item.pinnedAt !== null}
        {@const movable = item.kind === 'image' || item.kind === 'files'}
        <li>
          <button
            type="button"
            class="main"
            title={item.kind === 'files' ? item.files.join('\n') : item.text.slice(0, 1000)}
            draggable={movable}
            ondragstart={(event) => movable && drag(event, item)}
            onclick={() => void copy(item)}
          >
            {#if copied === item.id}
              <span class="line">Copié</span>
            {:else if item.kind === 'image'}
              {#if item.thumb}
                <img src={item.thumb} alt="Copie" draggable="false" />
              {:else}
                <span class="line"><ImageIcon size={14} /> Image</span>
              {/if}
            {:else if item.kind === 'files'}
              <span class="line"><FileIcon size={14} />{filesLabel(item.files)}</span>
            {:else}
              <span class="line" class:link={item.kind === 'link'}>{oneLine(item.text)}</span>
            {/if}
          </button>
          {#if item.kind === 'link'}
            <button
              type="button"
              class="w-icon side"
              aria-label="Ouvrir le lien"
              title="Ouvrir le lien"
              onclick={() => !preview && window.photon.clipboardOpen(item.id)}
            >
              <ArrowSquareOutIcon size={14} />
            </button>
          {/if}
          <button
            type="button"
            class="w-icon side pin"
            class:on={isPinned}
            aria-pressed={isPinned}
            aria-label={isPinned ? 'Désépingler' : 'Épingler'}
            onclick={() => pin(item)}
          >
            <PushPinIcon size={14} weight={isPinned ? 'fill' : 'regular'} />
          </button>
        </li>
      {/each}
    </ul>
  {:else if items.length}
    <p class="w-message">Rien ne correspond.</p>
  {:else}
    <p class="w-hint">Copie un texte, une image ou des fichiers : ils apparaîtront ici.</p>
  {/if}
</div>

<style>
  button {
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .clear {
    padding: 0;
    font-size: var(--text-12);
    color: var(--text-faint);
  }

  .clear:hover {
    color: var(--text);
  }

  .keep {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--text-12);
    color: var(--text-muted);
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
  }

  .search {
    flex: 1;
    min-height: var(--control-h-chip);
    margin-right: 4px;
  }

  .tools .selected {
    color: var(--accent);
  }

  /* Petite carte : la liste passe avant la recherche. */
  @container (max-height: 150px) {
    .tools {
      display: none;
    }
  }

  .w-list {
    gap: 2px;
  }

  li {
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: var(--radius-input);
  }

  li:hover {
    background: var(--white-6);
  }

  .main {
    flex: 1;
    min-width: 0;
    padding: 6px 10px;
    text-align: left;
    font-size: var(--text-13);
    color: var(--text-muted);
  }

  li:hover .main {
    color: var(--text);
  }

  .line {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .line :global(svg) {
    flex: none;
  }

  .link {
    display: block;
    color: var(--accent);
  }

  img {
    display: block;
    max-width: 100%;
    max-height: 56px;
    border-radius: var(--radius-input);
  }

  .side {
    opacity: 0;
  }

  li:hover .side,
  .side:focus-visible,
  .pin.on {
    opacity: 1;
  }

  .pin.on {
    color: var(--accent);
  }

  button:focus-visible {
    outline: var(--focus-ring);
    outline-offset: -2px;
  }
</style>
