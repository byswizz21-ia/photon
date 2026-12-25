<script lang="ts">
  // Première connexion à Cap : adresse, email, mot de passe. Le mot de passe part une fois vers Cap
  // (src/main/journee.ts), puis il est oublié.
  let { url, message }: { url: string; message: string | null } = $props()

  let typed = $state<string>()
  let email = $state('')
  let password = $state('')
  let sending = $state(false)
  let error = $state<string | null>(null)

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault()
    if (sending) return
    sending = true
    error = null
    try {
      error = await window.photon.journeeLogin(typed ?? url, email, password)
    } catch {
      error = 'Connexion impossible'
    } finally {
      password = ''
      sending = false
    }
  }
</script>

<form onsubmit={submit} data-no-press data-no-drag>
  <input
    class="w-input"
    bind:value={() => typed ?? url, (v) => (typed = v)}
    placeholder="https://mon-cap.example"
    aria-label="Adresse de Cap"
    inputmode="url"
    autocomplete="off"
    required
  />
  <input
    class="w-input"
    type="email"
    bind:value={email}
    placeholder="Email"
    aria-label="Email"
    autocomplete="off"
    required
  />
  <input
    class="w-input"
    type="password"
    bind:value={password}
    placeholder="Mot de passe"
    aria-label="Mot de passe"
    autocomplete="off"
    required
  />
  {#if error ?? message}<p class="w-hint error" role="alert">{error ?? message}</p>{/if}
  <button type="submit" class="action primary" disabled={sending}>
    {sending ? 'Connexion…' : 'Se connecter à Cap'}
  </button>
</form>

<style>
  form {
    box-sizing: border-box;
    width: 100%;
    max-width: 360px;
    align-self: center;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
  }

  .w-input {
    flex: none;
  }

  .action {
    flex: none;
    justify-content: center;
  }

  .error {
    color: var(--danger-text);
  }
</style>
