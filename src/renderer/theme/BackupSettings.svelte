<script lang="ts">
  // Réglages › « Importer et exporter » : un profil seul, ou toute la config (réglages, thèmes,
  // profils) pour la passer sur un autre PC ou la partager.
  import type { AppState } from '../../shared/api'
  import { changeProfile, flushProfile, flushTheme } from '../state.svelte'

  let message = $state('')
  let confirmConfig = $state(false)
  let askedAt = 0 // un double-clic ne doit pas valoir confirmation

  async function exportTo(run: () => Promise<boolean>, done: string): Promise<void> {
    flushProfile() // dernières retouches écrites avant la lecture
    flushTheme()
    message = (await run()) ? done : ''
  }

  async function importFrom(run: () => Promise<AppState | string | null>): Promise<void> {
    let error = ''
    const ok = await changeProfile(async () => {
      const result = await run()
      if (typeof result === 'string') error = result
      return typeof result === 'string' ? null : result
    })
    message = ok ? 'Importé' : error
  }

  function importConfig(): void {
    if (!confirmConfig) {
      confirmConfig = true
      askedAt = Date.now()
      return
    }
    if (Date.now() - askedAt < 500) return
    confirmConfig = false
    void importFrom(() => window.photon.importConfig())
  }
</script>

<section>
  <h3>Importer et exporter</h3>
  <div class="field">
    <span>Profil</span>
    <div class="row">
      <button
        type="button"
        class="action"
        onclick={() => exportTo(() => window.photon.exportProfile(), 'Profil exporté')}
      >
        Exporter ce profil…
      </button>
      <button
        type="button"
        class="action"
        onclick={() => importFrom(() => window.photon.importProfile())}
      >
        Importer un profil…
      </button>
    </div>
    <small>Le profil importé s'ajoute aux tiens.</small>
  </div>
  <div class="field">
    <span>Config complète</span>
    <div class="row">
      <button
        type="button"
        class="action"
        onclick={() => exportTo(() => window.photon.exportConfig(), 'Config exportée')}
      >
        Exporter la config…
      </button>
      <button
        type="button"
        class="action"
        class:confirm={confirmConfig}
        onclick={importConfig}
        onblur={() => (confirmConfig = false)}
      >
        {confirmConfig ? 'Tout remplacer ?' : 'Importer une config…'}
      </button>
    </div>
    <small>
      Tous les réglages, thèmes et profils. L'importer remplace les tiens (anciens profils gardés en
      .deleted dans le dossier de Photon).
    </small>
  </div>
  {#if message}<p class="status" role="status">{message}</p>{/if}
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  h3 {
    margin: 0;
    font-size: var(--text-12);
    font-weight: var(--weight-semibold);
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--text-faint);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: var(--text-13);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  small,
  .status {
    margin: 0;
    color: var(--text-faint);
    font-size: var(--text-12);
  }

  .confirm {
    color: var(--danger-text);
  }
</style>
