<script lang="ts">
  // Panneau « Vers mon téléphone » : QR code de la page servie par Photon sur le Wi-Fi.
  // Ouvert = serveur lancé (10 min au plus) ; fermé = partage arrêté. Avec la télécommande,
  // c'est ici qu'on tape le code affiché par le téléphone pour l'autoriser.
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import { onDestroy } from 'svelte'
  import type { PhoneState } from '../../../shared/api'
  import { pollWhileVisible } from '../../lib/poll.svelte'

  let { remote, onclose }: { remote: boolean; onclose: () => void } = $props()

  const FIREWALL_HINT_MS = 30_000 // aucune visite après 30 s : sans doute le pare-feu

  let share = $state.raw<PhoneState | undefined>()
  let opened = $state(0)
  let now = $state(Date.now())
  let code = $state('')
  let paired = $state<'' | 'ok' | 'wrong'>('')

  async function start(): Promise<void> {
    share = undefined
    opened = Date.now()
    share = await window.photon.phoneStart(remote)
  }
  void start()

  // Lecture seulement une fois le serveur lancé (sinon on lirait « arrêté » pendant le démarrage).
  pollWhileVisible(async () => {
    now = Date.now()
    if (share?.on) share = await window.photon.phoneState()
  }, 1_500)

  function close(): void {
    window.photon.phoneClose()
    onclose()
  }
  onDestroy(() => window.photon.phoneClose()) // widget retiré, profil changé

  async function pair(event: SubmitEvent): Promise<void> {
    event.preventDefault()
    paired = (await window.photon.phonePair(code)) ? 'ok' : 'wrong'
    code = ''
  }

  const minutes = $derived(share ? Math.max(0, Math.ceil((share.until - now) / 60_000)) : 0)
  const silent = $derived(share?.visits === 0 && now - opened > FIREWALL_HINT_MS)
</script>

<div class="panel" data-no-drag>
  <div class="w-head">
    <span class="w-label">Vers mon téléphone</span>
    <button type="button" class="w-icon" aria-label="Fermer" onclick={close}>
      <XIcon size={14} aria-hidden="true" />
    </button>
  </div>

  {#if !share}
    <p class="w-message">Recherche du réseau Wi-Fi…</p>
  {:else if share.error || !share.on || !share.sharing}
    <div class="stopped">
      <p class="w-message">{share.error || 'Partage arrêté.'}</p>
      <button type="button" class="w-chip" onclick={start}>
        {share.error ? 'Réessayer' : 'Relancer'}
      </button>
    </div>
  {:else}
    <div class="body">
      <img class="qr" src={share.qr} alt="QR code du partage" draggable="false" />
      <div class="info">
        <p class="lead">Scanne avec l'appareil photo du téléphone, sur le même Wi-Fi.</p>
        <p class="w-hint">
          {share.visits ? 'Téléphone connecté' : 'En attente du téléphone'} · fermeture dans {minutes}
          min
        </p>
        {#if share.received}
          <p class="w-hint">
            {share.received > 1 ? `${share.received} fichiers reçus` : '1 fichier reçu'} · Téléchargements
            › Photon
          </p>
        {/if}
        {#if silent}
          <p class="w-hint warn">
            Rien ne s'ouvre ? Le pare-feu Windows bloque peut-être Photon : autorise-le sur les
            réseaux privés (Pare-feu › Autoriser une application).
          </p>
        {/if}
        {#if remote && share.pairing}
          <form class="pair" onsubmit={pair}>
            <input
              class="w-input"
              bind:value={code}
              inputmode="numeric"
              maxlength="4"
              pattern={'\\d{4}'}
              placeholder="Code du téléphone"
              aria-label="Code à 4 chiffres affiché sur le téléphone"
            />
            <button type="submit" class="w-chip selected">Autoriser</button>
          </form>
        {/if}
        {#if paired === 'wrong'}
          <p class="w-hint warn">Code faux.</p>
        {:else if share.remotes}
          <p class="w-hint">
            {share.remotes > 1 ? `${share.remotes} télécommandes actives` : 'Télécommande active'}
          </p>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .panel {
    position: absolute;
    inset: 0;
    z-index: 2;
    box-sizing: border-box;
    padding: clamp(12px, 8cqmin, 20px);
    display: flex;
    flex-direction: column;
    gap: 10px;
    border-radius: inherit;
    overflow: hidden auto;
  }

  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 14px;
  }

  .qr {
    flex: none;
    width: min(180px, 100%);
    aspect-ratio: 1;
    border-radius: var(--radius-row);
  }

  .info {
    flex: 1 1 160px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .lead {
    margin: 0;
    font-size: var(--text-13);
    color: var(--text-body);
  }

  .warn {
    color: var(--danger-text);
  }

  .stopped {
    margin: auto 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .stopped .w-message {
    margin: 0;
  }

  .pair {
    display: flex;
    gap: 6px;
  }

  .pair .w-input {
    width: 140px;
    letter-spacing: var(--tracking-label);
  }
</style>
