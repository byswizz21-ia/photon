<script lang="ts">
  // Image ou GIF choisi par l'utilisateur (Réglages › Îlot), en petit rond dans la pilule. Réduire
  // les animations : la première image du GIF, figée dans un canvas.
  let { src, still }: { src: string; still: boolean } = $props()

  const PX = 40 // canvas en 2× pour un écran haute densité

  let broken = $state(false) // copie supprimée à la main, format illisible : rien
  let canvas = $state<HTMLCanvasElement>()

  $effect(() => {
    broken = false
    if (!still || !canvas) return
    const target = canvas
    const image = new Image()
    image.onload = () => {
      // Recadrage carré au centre, comme object-fit: cover.
      const side = Math.min(image.naturalWidth, image.naturalHeight)
      const x = (image.naturalWidth - side) / 2
      const y = (image.naturalHeight - side) / 2
      target.getContext('2d')?.drawImage(image, x, y, side, side, 0, 0, PX, PX)
    }
    image.onerror = () => (broken = true)
    image.src = src
    return () => (image.onload = image.onerror = null)
  })
</script>

{#if !broken}
  {#if still}
    <canvas bind:this={canvas} width={PX} height={PX} aria-hidden="true"></canvas>
  {:else}
    <img {src} alt="" onerror={() => (broken = true)} />
  {/if}
{/if}

<style>
  img,
  canvas {
    width: 20px;
    height: 20px;
    flex: none;
    margin-left: -6px; /* plus près du bord arrondi de la pilule */
    border-radius: var(--radius-pill);
    object-fit: cover;
  }
</style>
