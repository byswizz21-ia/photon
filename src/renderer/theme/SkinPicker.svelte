<script lang="ts">
  // Choix du skin du compagnon : un aperçu par forme, dessiné par le vrai code (companion/draw.ts)
  // avec la couleur du thème et la matière choisie. Immobile : rien à payer une fois dessiné.
  import { COMPANION_SKINS, type CompanionMaterial, type CompanionSkin } from '../../shared/model'
  import { drawFigure } from '../companion/draw'
  import { readPalette } from '../companion/palette'
  import { BASE_POSE } from '../companion/pose'

  let {
    value,
    material,
    accent,
    pick
  }: {
    value: CompanionSkin
    material: CompanionMaterial
    accent: string
    pick: (skin: CompanionSkin) => void
  } = $props()

  const W = 88
  const H = 76
  const R = 20
  const skins = Object.entries(COMPANION_SKINS) as [CompanionSkin, string][]

  // Redessiné quand la matière ou l'accent change.
  const preview =
    (skin: CompanionSkin, look: CompanionMaterial, color: string) =>
    (canvas: HTMLCanvasElement): void => {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const dpr = window.devicePixelRatio || 1
      canvas.width = W * dpr
      canvas.height = H * dpr
      ctx.scale(dpr, dpr)
      const ground = H - 8
      const pose = { ...BASE_POSE, x: W / 2, y: ground, halo: 0 }
      const figure = { pose, radius: R, trail: [], stretch: null, zzz: null, ground }
      const palette = readPalette(canvas)
      drawFigure(ctx, { ...figure, skin, material: look }, { ...palette, accent: color }, '')
    }
</script>

<fieldset>
  <legend>Skin du compagnon</legend>
  {#each skins as [id, name] (id)}
    <label>
      <input
        type="radio"
        name="companionSkin"
        value={id}
        checked={value === id}
        onchange={() => pick(id)}
      />
      <span>
        <canvas aria-hidden="true" {@attach preview(id, material, accent)}></canvas>
        {name}
      </span>
    </label>
  {/each}
</fieldset>

<style>
  fieldset {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  label {
    position: relative;
    display: flex;
  }

  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  span {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 4px 4px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-input);
    background: var(--white-4);
    color: var(--text-muted);
    font-size: var(--text-13);
    font-weight: var(--weight-medium);
  }

  canvas {
    width: 88px;
    height: 76px;
  }

  input:hover + span {
    color: var(--text);
    background: var(--white-6);
  }

  input:checked + span {
    border-color: var(--accent);
    color: var(--text);
  }

  input:focus-visible + span {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
