import { expect, test } from 'vitest'
import { COMPANION_SKINS, type CompanionSkin } from '../../shared/model'
import { SKIN_REACH, drawSkinBack, drawSkinFace, drawSkinFront, traceSkin } from './skins'

// Faux canvas : relève les points des tracés, en rayons.
function recorder(): { ctx: CanvasRenderingContext2D; points: [number, number][]; open: number[] } {
  const points: [number, number][] = []
  const open = [0] // save sans restore
  const pairs = (...v: number[]): void => {
    for (let i = 0; i < v.length; i += 2) points.push([v[i] ?? NaN, v[i + 1] ?? NaN])
  }
  const disc = (x: number, y: number, rx: number, ry = rx): void =>
    pairs(x - rx, y - ry, x + rx, y + ry)
  const calls: Record<string, unknown> = {
    save: () => (open[0] = (open[0] ?? 0) + 1),
    restore: () => (open[0] = (open[0] ?? 0) - 1),
    moveTo: pairs,
    lineTo: pairs,
    bezierCurveTo: pairs,
    quadraticCurveTo: pairs,
    arcTo: (a: number, b: number, c: number, d: number) => pairs(a, b, c, d),
    arc: (x: number, y: number, r: number) => disc(x, y, r),
    ellipse: (x: number, y: number, rx: number, ry: number) => disc(x, y, rx, ry),
    roundRect: (x: number, y: number, w: number, h: number) => pairs(x, y, x + w, y + h)
  }
  const ctx = new Proxy(calls, {
    get: (t, k) => t[k as string] ?? (() => undefined),
    set: () => true
  }) as unknown as CanvasRenderingContext2D
  return { ctx, points, open }
}

const ink = { light: '', dark: '', night: '', ink: '', blush: '', lamp: '' }

test('chaque skin tient dans le canvas prévu, penché, coiffé ou non', () => {
  for (const skin of Object.keys(COMPANION_SKINS) as CompanionSkin[])
    for (const lean of [-0.4, 0, 0.4])
      for (const tuck of [0, 1])
        for (const t of [0, 333, 5000]) {
          const m = { t, lean, tuck }
          const { ctx, points, open } = recorder()
          traceSkin(ctx, skin, 1, m)
          drawSkinBack(ctx, skin, 1, m, ink)
          drawSkinFront(ctx, skin, 1, 1, m, ink)
          drawSkinFace(ctx, skin, 1, 1, 0, 0, ink)
          expect(points.length).toBeGreaterThan(0)
          for (const [x, y] of points) expect(Math.hypot(x, y)).toBeLessThan(SKIN_REACH + 0.25)
          expect(open[0]).toBe(0)
        }
})
