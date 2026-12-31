export type V2 = { x: number; y: number }
export type V3 = [number, number, number]
export const TAU = Math.PI * 2
export const RAD = Math.PI / 180
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
/** Frame-rate independent approach: the same feel at 30 and 120 frames a second. */
export const damp = (a: number, b: number, rate: number, dt: number) => mix(b, a, Math.exp(-rate * dt))
/** Pop past the target and settle, like stiff card on a hinge. */
export const spring = (t: number, over = 1.4) => { if (t <= 0) return 0; if (t >= 1) return 1; const u = t - 1; return 1 + (over + 1) * u * u * u + over * u * u }
/** A bump that rises and falls once between 0 and 1. */
export const arc = (t: number) => Math.sin(clamp(t) * Math.PI)

export type Rng = () => number
export function rng(seed: number): Rng {
  let s = seed | 0
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function hash(data: ArrayLike<number>): number { let h = 2166136261; for (let i = 0; i < data.length; i++) { h ^= data[i]!; h = Math.imul(h, 16777619) } return h >>> 0 }

const lattice = (x: number, y: number, z: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ s; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1 }
/** Smooth value noise in -1..1. */
export function noise(x: number, y: number, z: number, s = 0): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z)
  const e = (i: number, j: number) => mix(lattice(X + i, Y + j, Z, s), lattice(X + i, Y + j, Z + 1, s), w)
  return mix(mix(e(0, 0), e(1, 0), u), mix(e(0, 1), e(1, 1), u), v)
}
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const norm = (a: V3): V3 => { const l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** Angle between two unit vectors. */
export const gap = (a: V3, b: V3) => Math.acos(clamp(dot(a, b), -1, 1))
