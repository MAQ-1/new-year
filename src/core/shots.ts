import { distanceFor, type Shot } from './stage.ts'
import { RAD, clamp } from './math.ts'

/** Framing is worked out from the shape of the screen, separately for tall and wide ones. */
export const tall = (aspect: number) => aspect < 0.95
/** Height of the planet's middle above the desk. */
export const FLOAT = 1.8
export function deskShot(aspect: number, pw: number, ph: number): Shot & { hw: number; hd: number } {
  const el = 75, lean = Math.sin(el * RAD), t = tall(aspect), view = t ? Math.max(pw / 0.9 / aspect, (ph * lean) / 0.74) : Math.max((ph * lean) / 0.86, pw / 0.62 / aspect)
  return { x: 0, y: 0, z: t ? 0.02 : 0, el, az: 0, dist: distanceFor(view), sx: 0, sy: t ? 0.03 : 0.004, hw: (view * aspect) / 2, hd: view / 2 / lean }
}
/** A little closer, leaning gently after Pip. */
export function walkShot(aspect: number, pw: number, ph: number): Shot { const s = deskShot(aspect, pw, ph); return { x: 0, y: 0, z: s.z, el: 72, az: 0, dist: s.dist * (tall(aspect) ? 0.94 : 0.88), sx: 0, sy: s.sy } }
export function foldShot(aspect: number, pw: number, ph: number): Shot { return { x: 0, y: 0.55, z: 0.05, el: 54, az: -5, dist: distanceFor(tall(aspect) ? Math.max((pw * 1.14) / aspect, 5.4) : Math.max(ph * 1.5, (pw * 1.3) / aspect)), sx: 0, sy: 0.05 } }
export function ballShot(aspect: number): Shot { return { x: 0, y: 0.84, z: 0, el: 30, az: -7, dist: distanceFor(tall(aspect) ? Math.max(2.6 / aspect, 4.3) : 3.9), sx: 0, sy: tall(aspect) ? 0.06 : 0 } }
/** The final picture: greeting below on tall screens, beside on wide ones. */
export function worldShot(aspect: number): Shot {
  if (tall(aspect)) { const view = Math.max(2 / 0.69 / aspect, 4.95); return { x: 0, y: FLOAT, z: 0, el: 15, az: 0, dist: distanceFor(view), sx: 0, sy: Math.min(clamp(0.155 + (0.5 - aspect) * 0.12, 0.125, 0.165), 0.48 - 1.86 / view) } }
  const view = Math.max(3.32, 2 / 0.46 / aspect); return { x: 0, y: FLOAT, z: 0, el: 15, az: 0, dist: distanceFor(view), sx: clamp(0.115 + (aspect - 1) * 0.13, 0.15, 0.2), sy: -0.4 / view }
}
/** Planet centred, for the middle of the growing. */
export function growShot(aspect: number): Shot { const s = worldShot(aspect); return { ...s, el: 20, az: -4, dist: s.dist * (tall(aspect) ? 0.93 : 0.92), sx: s.sx * 0.35, sy: tall(aspect) ? s.sy * 0.5 : -0.05 } }
