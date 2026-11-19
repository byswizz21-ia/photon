<script lang="ts">
  // Étagère : dépose des fichiers ici, ressors-les en les glissant vers une autre app. Clic :
  // choisir (Ctrl : ajouter, Maj : plage), double-clic ou Entrée : ouvrir, Suppr : retirer.
  // Les fichiers choisis se glissent ensemble. Fichier déplacé ou supprimé : grisé.
  import DeviceMobileIcon from 'phosphor-svelte/lib/DeviceMobileIcon'
  import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon'
  import FileIcon from 'phosphor-svelte/lib/FileIcon'
  import FolderOpenIcon from 'phosphor-svelte/lib/FolderOpenIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { PhoneState, ShelfFile } from '../../../shared/api'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import type { WidgetProps } from '../types'
  import type { ShelfSettings } from './manifest'
  import Phone from './Phone.svelte'

  let { settings, editing, save, preview }: WidgetProps<ShelfSettings> = $props()

  let files = $state.raw<ShelfFile[] | undefined>()
  let selected = $state.raw<string[]>([])
  let anchor = '' // début d'une plage Maj + clic
  let phone = $state.raw<PhoneState | undefined>()
  let panel = $state(false)

  const read = async (): Promise<void> => {
    files = await window.photon.shelf()
    const here = new Set(files.filter((f) => !f.missing).map((f) => f.id))
    if (selected.some((id) => !here.has(id))) selected = selected.filter((id) => here.has(id))
    // Télécommande encore active QR fermé : on l'affiche pour pouvoir l'arrêter.
    if (settings.remote && !panel) phone = await window.photon.phoneState()
  }
  pollWhileVisible(read, 3_000)

  function size(bytes: number): string {
    if (bytes < 1e3) return `${bytes} o`
    const [value, unit] =
      bytes < 1e6 ? [bytes / 1e3, 'Ko'] : bytes < 1e9 ? [bytes / 1e6, 'Mo'] : [bytes / 1e9, 'Go']
    return `${value.toLocaleString('fr-FR', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`
  }

  function choose(event: MouseEvent, file: ShelfFile): void {
    const list = files ?? []
    const from = list.findIndex((f) => f.id === anchor)
    if (event.shiftKey && from >= 0) {
      const to = list.indexOf(file)
      selected = list
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .filter((f) => !f.missing)
        .map((f) => f.id)
      return
    }
    anchor = file.id
    if (event.ctrlKey) {
      selected = selected.includes(file.id)
        ? selected.filter((id) => id !== file.id)
        : [...selected, file.id]
    } else selected = [file.id]
  }

  // Le glisser emporte toute la sélection si le fichier en fait partie, sinon lui seul.
  function drag(event: DragEvent, file: ShelfFile): void {
    event.preventDefault() // Windows prend le relais : vrais fichiers glissés
    if (preview || file.missing) return
    window.photon.shelfDrag(selected.includes(file.id) ? selected : [file.id])
  }

  async function open(file: ShelfFile): Promise<void> {
    if (!preview && !file.missing) await window.photon.shelfOpen(file.id)
  }

  async function remove(ids: string[]): Promise<void> {
    if (preview || !ids.length) return
    await window.photon.shelfRemove(ids)
    selected = selected.filter((id) => !ids.includes(id))
    await read()
  }

  function onKey(event: KeyboardEvent, file: ShelfFile): void {
    if (event.key === 'Delete') void remove(selected.includes(file.id) ? selected : [file.id])
    else if (event.key === 'Enter') void open(file)
  }

  // Dépôt depuis l'Explorateur, en mode normal comme en mode édition.
  let over = $state(false)

  function onDragOver(event: DragEvent): void {
    event.preventDefault()
    over = event.dataTransfer?.types.includes('Files') ?? false
  }

  function onDragLeave(event: DragEvent & { currentTarget: HTMLElement }): void {
    const to = event.relatedTarget
    if (!(to instanceof Node && event.currentTarget.contains(to))) over = false
  }

  async function onDrop(event: DragEvent): Promise<void> {
    event.preventDefault()
    over = false
    if (preview) return
    const paths = [...(event.dataTransfer?.files ?? [])]
      .map((file) => window.photon.pathForFile(file))
      .filter(Boolean)
    if (paths.length && (await window.photon.shelfAdd(paths))) await read()
  }

  function setRemote(remote: boolean): void {
    save({ ...settings, remote })
    window.photon.phoneRemote(remote)
    if (!remote) phone = undefined
  }

  function closePanel(): void {
    panel = false
    void read()
  }

  const missing = $derived(files?.filter((f) => f.missing).map((f) => f.id) ?? [])
  const remotes = $derived(!panel && settings.remote ? (phone?.remotes ?? 0) : 0)
</script>

<div
  class="widget"
  class:over
  role="group"
  aria-label="Étagère"
  ondragover={onDragOver}
  ondragleave={onDragLeave}
  ondrop={onDrop}
>
  {#if panel}
    <Phone remote={settings.remote} onclose={closePanel} />
  {:else}
    <div class="w-body">
      <div class="w-head">
        <span class="w-label">Étagère</span>
        <button
          type="button"
          class="phone"
          data-no-drag
          disabled={preview}
          onclick={() => (panel = true)}
        >
          <DeviceMobileIcon size={14} weight="duotone" aria-hidden="true" />
          Vers mon téléphone
        </button>
      </div>

      {#if remotes}
        <div class="w-row remote" data-no-drag>
          <span class="w-hint">
            {remotes > 1 ? `${remotes} télécommandes actives` : 'Télécommande active'}
          </span>
          <button type="button" class="w-chip" onclick={() => window.photon.phoneStop()}>
            Arrêter
          </button>
        </div>
      {/if}

      {#if editing}
        <div class="settings" data-no-drag>
          <label class="check">
            <input
              type="checkbox"
              checked={settings.remote}
              onchange={(event) => setRemote(event.currentTarget.checked)}
            />
            Téléphone en télécommande (musique, volume, micro, apps du Lanceur)
          </label>
          {#if missing.length}
            <button type="button" class="w-chip" onclick={() => remove(missing)}>
              Retirer les fichiers introuvables
            </button>
          {/if}
        </div>
      {/if}

      {#if files === undefined}
        <p class="w-message">Lecture…</p>
      {:else if !files.length}
        <p class="w-message">Glisse des fichiers ici pour les garder sous la main.</p>
      {:else}
        <ul class="w-list" aria-label="Fichiers">
          {#each files as file (file.id)}
            <li
              class="row"
              class:selected={selected.includes(file.id)}
              class:missing={file.missing}
              data-no-drag
            >
              <button
                type="button"
                class="file"
                aria-pressed={selected.includes(file.id)}
                draggable={!file.missing}
                title={file.missing
                  ? `${file.path} · introuvable`
                  : `${file.path} · glisser vers une autre app, double-clic pour ouvrir`}
                onclick={(event) => choose(event, file)}
                ondblclick={() => open(file)}
                ondragstart={(event) => drag(event, file)}
                onkeydown={(event) => onKey(event, file)}
              >
                <span class="icon">
                  {#if file.icon}
                    <img src={file.icon} alt="" width="20" height="20" draggable="false" />
                  {:else}
                    <FileIcon size={20} weight="duotone" aria-hidden="true" />
                  {/if}
                </span>
                <span class="name">{file.name}</span>
                <span class="size">{file.missing ? 'introuvable' : size(file.size)}</span>
              </button>
              <span class="tools">
                {#if !file.missing}
                  <button
                    type="button"
                    class="w-icon"
                    aria-label="Afficher dans le dossier"
                    onclick={() => !preview && window.photon.shelfShow(file.id)}
                  >
                    <FolderOpenIcon size={14} aria-hidden="true" />
                  </button>
                {/if}
                <button
                  type="button"
                  class="w-icon"
                  aria-label="Retirer de l'étagère"
                  onclick={() => remove([file.id])}
                >
                  <XIcon size={14} aria-hidden="true" />
                </button>
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  <!-- Calque d'accent : seule son opacité change quand un fichier survole le widget. -->
  <div class="drop" aria-hidden="true">
    <DownloadSimpleIcon size={24} weight="duotone" color="var(--accent)" />
    Dépose ici
  </div>
</div>

<style>
  .widget {
    position: relative;
    height: 100%;
    border-radius: inherit;
  }

  .phone {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: var(--control-h-chip);
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--surface-accent-soft);
    color: var(--accent);
    font-size: var(--text-12);
    cursor: pointer;
    white-space: nowrap;
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  .phone:active {
    transform: scale(var(--press-scale));
    transition-duration: var(--dur-press);
  }

  .remote {
    justify-content: space-between;
  }

  .settings {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--text-12);
    color: var(--text-muted);
  }

  .check input {
    accent-color: var(--accent);
  }

  .row {
    position: relative;
    border-radius: var(--radius-row);
  }

  .row:hover {
    background: var(--white-5);
  }

  .row.selected {
    background: var(--surface-accent-soft);
  }

  .file {
    width: 100%;
    min-height: 36px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 8px;
    border: 0;
    border-radius: inherit;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: var(--text-13);
    text-align: left;
    cursor: grab;
  }

  .missing .file {
    color: var(--text-faint);
    cursor: default;
  }

  .missing .icon {
    opacity: 0.4;
  }

  .icon {
    flex: none;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    color: var(--accent);
  }

  .icon img {
    display: block;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .size {
    flex: none;
    font-size: var(--text-12);
    color: var(--text-faint);
    font-variant-numeric: tabular-nums;
  }

  /* Outils au survol, par-dessus la taille. */
  .tools {
    position: absolute;
    top: 50%;
    right: 4px;
    display: flex;
    gap: 2px;
    padding-left: 8px;
    border-radius: var(--radius-pill);
    background: var(--menu-bg-solid);
    opacity: 0;
    transform: translateY(-50%);
    transition: opacity var(--dur-fast) var(--ease-out);
  }

  .row:hover .tools,
  .row:focus-within .tools {
    opacity: 1;
  }

  .drop {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    border-radius: inherit;
    background: color-mix(in srgb, var(--accent) 18%, var(--popover-bg));
    box-shadow: inset 0 0 0 1px var(--border-accent-soft);
    font-weight: var(--weight-medium);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur-hover) var(--ease-out);
  }

  .over .drop {
    opacity: 1;
  }
</style>
