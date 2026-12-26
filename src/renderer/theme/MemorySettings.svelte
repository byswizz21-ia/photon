<script lang="ts">
  // Mémoire du compagnon (data/companion-memory.json, src/main/companion/memory.ts) : une phrase
  // par ligne, que l'utilisateur relit, corrige ou efface.
  const KEY = 'companion-memory'

  let text = $state('')
  let typing = false

  async function load(): Promise<void> {
    const raw = (await window.photon.sharedLoad(KEY)) as { facts?: unknown } | null
    const facts = Array.isArray(raw?.facts) ? raw.facts.filter((f) => typeof f === 'string') : []
    if (!typing) text = facts.join('\n')
  }

  $effect(() => {
    void load()
    return window.photon.onSharedChanged((key) => key === KEY && void load())
  })

  function save(): void {
    typing = false
    const facts = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    void window.photon.sharedSave(KEY, { facts })
  }
</script>

<label>
  <span>Mémoire</span>
  <textarea
    class="w-input"
    rows="4"
    maxlength="12000"
    placeholder="Rien pour l'instant. Dis-lui « retiens que… », ou écris ici."
    bind:value={text}
    onfocus={() => (typing = true)}
    onblur={save}></textarea>
  <small>Ce qu'il sait de toi, une phrase par ligne. Efface une ligne pour qu'il l'oublie</small>
</label>

<style>
  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  small {
    color: var(--text-faint);
    font-size: var(--text-12);
    font-weight: var(--weight-regular);
  }
</style>
