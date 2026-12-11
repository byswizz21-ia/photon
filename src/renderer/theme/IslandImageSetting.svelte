<script lang="ts">
  // Réglages › Îlot › « Image de l'îlot » : image ou GIF copié chez Photon (importFile, comme les
  // widgets Image et GIF), affiché en petit rond dans la pilule.
  import type { Settings } from '../../shared/model'
  import { app } from '../state.svelte'

  const image = $derived(app.settings.island.image)
  let refused = $state(false) // format refusé ou fichier trop lourd

  async function save(next: string): Promise<void> {
    const island = { ...$state.snapshot(app.settings.island), image: next }
    try {
      app.settings = await window.photon.saveSettings({ island } as Partial<Settings>)
    } catch (error) {
      console.error('[photon] réglage non enregistré', error)
    }
  }

  async function choose(): Promise<void> {
    const path = await window.photon.pickFile('image')
    if (!path) return
    const copy = await window.photon.importFile('image', path)
    refused = !copy
    if (copy) await save(copy)
  }
</script>

<div class="field">
  <span class="line">Image de l'îlot</span>
  <div class="row">
    {#if image}
      <img src="photon://images/{encodeURIComponent(image)}" alt="" />
    {/if}
    <button type="button" class="action" onclick={choose}>
      {image ? 'Changer…' : 'Choisir une image ou un GIF…'}
    </button>
    {#if image}
      <button type="button" class="action" onclick={() => save('')}>Retirer</button>
    {/if}
  </div>
  <small>
    {refused
      ? 'Image refusée : format inconnu ou plus de 30 Mo'
      : 'Logo, avatar ou GIF animé, à gauche de l’heure'}
  </small>
</div>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .line {
    font-size: var(--text-13);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  img {
    width: 32px;
    height: 32px;
    border-radius: var(--radius-pill);
    object-fit: cover;
  }

  small {
    color: var(--text-faint);
    font-size: var(--text-12);
  }
</style>
