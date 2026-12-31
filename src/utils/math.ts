export const TAU = Math.PI * 2
export const DEG = Math.PI / 180

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Position of x between a and b, clamped to 0..1. */
export const span = (x: number, a: number, b: number) => clamp((x - a) / (b - a))
export const smooth = (x: number, a = 0, b = 1) => {
  const t = span(x, a, b)
  return t * t * (3 - 2 * t)
}
export const smoother = (x: number, a = 0, b = 1) => {
  const t = span(x, a, b)
  return t * t * t * (t * (t * 6 - 15) + 10)
}
/** Rises over [a,b], holds, falls over [c,d]. */
export const pulse = (x: number, a: number, b: number, c: number, d: number) => smooth(x, a, b) * (1 - smooth(x, c, d))
export const easeIn = (t: number, p = 3) => Math.pow(clamp(t), p)
export const easeInOut = (t: number, p = 3) => {
  t = clamp(t)
  return t < 0.5 ? Math.pow(2 * t, p) / 2 : 1 - Math.pow(2 - 2 * t, p) / 2
}
/** Frame-rate independent approach. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt))
/** Shortest signed angle from a to b. */
export const angleTo = (a: number, b: number) => {
  const d = (b - a) % TAU
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d
}

export type Rng = () => number
export const rng = (seed: number): Rng => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r())

export type V3 = [number, number, number]
type Key = { t: number; p: V3 }
/** Time-keyed Catmull-Rom path with non-uniform (Hermite) tangents, so speed stays continuous through every key. */
export const path = (keys: Key[]) => (t: number, out: V3): V3 => {
  const n = keys.length
  if (t <= keys[0].t) return copy(out, keys[0].p)
  if (t >= keys[n - 1].t) return copy(out, keys[n - 1].p)
  let i = 0
  while (keys[i + 1].t < t) i++
  const a = keys[i], b = keys[i + 1]
  const prev = keys[i - 1], next = keys[i + 2]
  const h = b.t - a.t
  const u = (t - a.t) / h
  const u2 = u * u, u3 = u2 * u
  for (let k = 0; k < 3; k++) {
    const m0 = prev ? (b.p[k] - prev.p[k]) / (b.t - prev.t) : 0
    const m1 = next ? (next.p[k] - a.p[k]) / (next.t - a.t) : 0
    out[k] = (2 * u3 - 3 * u2 + 1) * a.p[k] + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b.p[k] + (u3 - u2) * h * m1
  }
  return out
}
const copy = (o: V3, p: V3) => {
  o[0] = p[0]; o[1] = p[1]; o[2] = p[2]
  return o
}
