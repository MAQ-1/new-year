import { distanceFor, type Shot } from './stage.ts'
import { RAD } from './math.ts'

/** Framing is worked out from the shape of the screen, separately for tall and wide ones. */
export function deskShot(aspect: number, pw: number, ph: number): Shot & { hw: number; hd: number } {
  const el = 75, lean = Math.sin(el * RAD), tall = aspect < 0.95
  const view = tall ? Math.max(pw / 0.9 / aspect, (ph * lean) / 0.74) : Math.max((ph * lean) / 0.86, pw / 0.62 / aspect)
  return { x: 0, y: 0, z: tall ? 0.02 : 0, el, az: 0, dist: distanceFor(view), sx: 0, sy: tall ? 0.03 : 0.004, hw: (view * aspect) / 2, hd: view / 2 / lean }
}
