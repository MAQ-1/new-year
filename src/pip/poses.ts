import { type V2, arc, clamp, mix, smooth, spring } from '../core/math.ts'
import { type Pose, type Prop, blend, rest } from './pip.ts'

/** Feet and arms for walking. `at(d)` gives the ground, in Pip-heights, d ahead of the body; `phase` counts full strides. */
export function stride(phase: number, reach: number, at: (d: number) => V2, energy = 1): Pose {
  const p = rest(), foot = (k: number): [V2, number] => { const u = ((phase + k * 0.5) % 1 + 1) % 1; if (u < 0.5) { const g = at(mix(reach, -reach, u * 2)); return [g, 0] } const w = (u - 0.5) * 2, g = at(mix(-reach, reach, w * w * (3 - 2 * w))); return [{ x: g.x, y: g.y + 0.085 * energy * Math.sin(w * Math.PI) }, -0.7 * (1 - w) + 0.35 * w * Math.sin(w * Math.PI)] }
  ;[p.footA, p.toeA] = foot(0); [p.footB, p.toeB] = foot(1)
  const s = Math.sin(phase * Math.PI * 2), b = Math.abs(Math.sin(phase * Math.PI * 2 + 0.6))
  p.armA = [-0.75 * s * energy + 0.1, 0.55 + 0.25 * s]; p.armB = [0.75 * s * energy + 0.1, 0.55 - 0.25 * s]
  p.up = 0.028 * b * energy; p.squash = 0.12 * (b - 0.5) * energy; p.lean = 0.12 * energy; p.head = 0.05 * Math.sin(phase * Math.PI * 4); p.pack = 0.012 * b * energy; p.lookX = 0.75; p.wind = 0.25
  return p
}
export const breathe = (t: number): Pose => { const p = rest(), b = Math.sin(t * 2.1); p.squash = 0.035 * b; p.armA = [0.12 + 0.03 * b, 0.22]; p.armB = [-0.1 - 0.03 * b, 0.18]; p.head = 0.02 * Math.sin(t * 0.9); p.lookX = 0.35 + 0.25 * Math.sin(t * 0.45); return p }

/** Unfolds out of the page, looks along the road, tugs the backpack straight. t runs 0..1. */
export function emerge(t: number, towards: V2): Pose {
  const p = rest(), a = clamp(t / 0.42), look = smooth(0.38, 0.55, t), tug = arc((t - 0.62) / 0.3)
  p.squash = a < 1 ? mix(-1, 0, spring(a, 2.6)) : 0; p.up = 0.12 * arc((t - 0.12) / 0.3); p.eyes = mix(0.25, 1.1, smooth(0.15, 0.4, t)); p.lookX = mix(0, clamp(towards.x, -1, 1), look); p.lookY = mix(0, clamp(towards.y, -0.9, 0.9), look); p.brow = 0.7 * look * (1 - smooth(0.6, 0.7, t))
  p.armA = [0.12 + 0.75 * tug, 0.2 + 1.7 * tug]; p.armB = [-0.1 - 0.4 * tug, 0.18 + 1.4 * tug]; p.pack = 0.05 * arc((t - 0.72) / 0.16); p.squash += -0.1 * arc((t - 0.66) / 0.12) + 0.12 * arc((t - 0.76) / 0.14); p.mouth = t > 0.7 ? 'smile' : t > 0.36 ? 'oh' : 'flat'; return p
}
/** Stops, breathes out, looks back at the road, and is quietly pleased. t in seconds. */
export function arrive(t: number): Pose {
  const p = breathe(0), skid = Math.exp(-t * 7), breath = arc((t - 0.22) / 0.62), proud = smooth(1.15, 1.5, t)
  p.lean = -0.32 * skid + 0.1 * breath - 0.06 * proud; p.squash = 0.2 * arc((t - 0.2) / 0.34) - 0.22 * arc((t - 0.5) / 0.4) + 0.08 * proud; p.eyes = 1 - 0.75 * arc((t - 0.42) / 0.36); p.mouth = t < 0.4 ? 'oh' : t < 1.1 ? 'flat' : 'smile'; p.blush = 0.6 + 0.4 * proud; p.lookX = 0.8; p.lookY = -0.1 * (1 - proud); p.head = 0.08 * proud
  p.armA = [mix(0.4, 0.55, proud), mix(0.3, 1.5, proud)]; p.armB = [mix(-0.4, -0.5, proud), mix(0.2, -1.4, proud)]; return p
}
export const startled = (t: number): Pose => { const p = rest(), j = arc(t / 0.42); p.up = 0.2 * j; p.squash = 0.35 * j - 0.3 * arc((t - 0.4) / 0.2); p.eyes = 1.4; p.brow = 1.2; p.mouth = 'oh'; p.armA = [1.1 * j + 0.5, 0.5]; p.armB = [-1.1 * j - 0.5, -0.5]; p.footA = { x: 0.1, y: 0.02 * j }; p.footB = { x: -0.1, y: 0.02 * j }; p.lookX = Math.sin(t * 9) * 0.7; p.wind = 0.5; return p }
/** In the air between two places. */
export const leap = (t: number): Pose => { const p = rest(), a = arc(t); p.squash = 0.3 * a - 0.35 * smooth(0.86, 1, t); p.lean = mix(0.3, -0.1, t); p.footA = { x: 0.14, y: 0.1 * a }; p.footB = { x: -0.13, y: 0.13 * a }; p.toeB = -0.6; p.armA = [1.9 * a + 0.2, 0.3]; p.armB = [-1.7 * a - 0.1, -0.3]; p.eyes = 1.15; p.brow = 0.8; p.mouth = 'grin'; p.wind = 0.8; p.lookX = 0.6; return p }
/** Keeping upright on paper that will not keep still. `rough` 0..1. */
export const wobble = (t: number, rough: number): Pose => { const p = rest(), s = Math.sin(t * 6.1) * rough, c = Math.sin(t * 9.7 + 1) * rough; p.lean = 0.24 * s; p.head = -0.16 * s; p.armA = [1.45 + 0.5 * s, 0.25 + 0.2 * c]; p.armB = [-1.45 + 0.5 * s, -0.25 + 0.2 * c]; p.footA = { x: 0.105, y: Math.max(0, 0.05 * c) }; p.footB = { x: -0.105, y: Math.max(0, -0.05 * c) }; p.squash = -0.18 * rough + 0.05 * c; p.eyes = 1.25; p.brow = 0.8; p.browTilt = 0.25; p.mouth = Math.sin(t * 2.4) > 0.2 ? 'oh' : 'wobble'; p.lookX = 0.7 * Math.sin(t * 2.3); p.lookY = -0.3; p.wind = 0.4; return p }
export const sit = (t: number): Pose => { const p = breathe(t); p.up = -0.115; p.squash = -0.05 + 0.03 * Math.sin(t * 2.2); p.footA = { x: 0.2, y: 0.075 + 0.02 * Math.sin(t * 3.2) }; p.footB = { x: 0.13, y: 0.07 - 0.02 * Math.sin(t * 3.2) }; p.toeA = p.toeB = 0.5; p.armA = [0.55, 0.2]; p.armB = [-0.6, -0.1]; return p }
export const gaze = (t: number): Pose => { const p = breathe(t); p.lookX = Math.sin(t * 2.2) * 0.95; p.lookY = 0.25; p.brow = 0.8; p.eyes = 1.18; p.mouth = t > 0.7 ? 'grin' : 'oh'; p.armA = [0.4, 0.5]; p.armB = [-0.4, -0.5]; p.head = 0.07 * Math.sin(t * 2.2); return p }
/** Reaches into the backpack, brings the flag round, lifts it and sets it down. t in seconds; it touches the ground at 1.55. */
export function plant(t: number): Pose {
  const p = rest(), reach = smooth(0, 0.35, t), lift = smooth(0.42, 0.95, t), down = smooth(1.32, 1.55, t); p.prop = 'none'
  p.armA = [mix(mix(0.1, -0.95, reach), mix(2.35, 1.05, down), lift), mix(mix(0.2, -0.9, reach), mix(0.1, 0.35, down), lift)]; p.armB = [-0.35 - 0.3 * lift, -0.2]; p.lean = -0.16 * reach * (1 - lift) - 0.1 * lift + 0.38 * down; p.squash = 0.14 * lift - 0.36 * down * (1 - smooth(1.6, 1.9, t)); p.pack = 0.035 * arc((t - 0.3) / 0.3); p.lookX = mix(mix(0.3, -0.7, reach), 0.8, lift); p.lookY = mix(mix(0, -0.3, reach), mix(0.6, -0.1, down), lift); p.mouth = t > 1.5 ? 'grin' : t > 0.8 ? 'smile' : 'flat'; p.eyes = 1.05; p.brow = 0.6 * lift; return p
}
export function cheer(t: number): Pose { const p = rest(), n = Math.floor(t / 0.62), u = (t / 0.62) % 1, k = n < 3 ? 1 - n * 0.22 : 0, a = arc(u); p.up = 0.27 * a * k; p.squash = (0.3 * a - 0.42 * (smooth(0.8, 1, u) + smooth(0.2, 0, u)) * 0.6) * k; const w = Math.sin(t * 13) * 0.16; p.armA = [2.25 + w, 0.3]; p.armB = [-2.25 + w, -0.3]; p.footA = { x: 0.1, y: 0.05 * a * k }; p.footB = { x: -0.1, y: 0.07 * a * k }; p.toeA = p.toeB = -0.5 * a * k; p.mouth = 'grin'; p.eyes = 1.1; p.brow = 1; p.blush = 1; p.lookY = 0.25; p.lookX = 0.1; p.wind = 0.35; return p }
export const wave = (t: number): Pose => { const p = breathe(t); p.armA = [2.3, 0.35 + 0.55 * Math.sin(t * 11)]; p.mouth = 'grin'; p.head = 0.1 * Math.sin(t * 5.5); p.lookX = 0.05; p.brow = 0.6; p.blush = 1; p.squash = 0.06 * Math.abs(Math.sin(t * 5.5)); return p }
export const giggle = (t: number): Pose => { const p = breathe(t), s = Math.sin(t * 22); p.squash = -0.12 + 0.07 * s; p.eyes = 0.2; p.mouth = 'grin'; p.blush = 1; p.lean = 0.07 * s; p.armA = [0.55, 1.9]; p.armB = [0.35, 1.9]; p.up = 0.03 * Math.abs(s); p.lookX = 0.1; return p }
export const spinPose = (t: number): Pose => { const p = cheer(t); p.armA = [1.6, 0]; p.armB = [-1.6, 0]; return p }
/** Winds up and tosses the envelope towards the camera; it leaves the hand at 0.62 s. */
export const toss = (t: number, prop: Prop = 'letter'): Pose => { const p = rest(), lift = smooth(0, 0.3, t), back = smooth(0.26, 0.5, t) * (1 - smooth(0.54, 0.64, t)), go = smooth(0.54, 0.66, t); p.prop = t < 0.62 ? prop : 'none'; p.propOpen = spring(t / 0.25); p.armA = [mix(mix(0.3, 1.2, lift), mix(-1.1, 1.9, go), Math.max(back, go)), mix(0.4, 0.15, go)]; p.lean = -0.25 * back + 0.35 * go * (1 - smooth(0.8, 1.2, t)); p.squash = -0.2 * back + 0.2 * arc((t - 0.55) / 0.3); p.mouth = 'grin'; p.brow = 0.6; p.lookX = 0.1; p.lookY = 0.15; return p }
/** Feels about in the backpack, finds something, and tosses it. It leaves the hand at `FETCHED` seconds. */
export const FETCHED = 1.04
export function fetchAndToss(t: number, prop: Prop = 'letter'): Pose { const p = rest(), reach = smooth(0, 0.28, t); p.armA = [mix(0.1, -0.95, reach), mix(0.2, -0.9, reach)]; p.armB = [-0.3 * reach - 0.1, 0]; p.lean = -0.16 * reach; p.lookX = mix(0.35, -0.7, reach); p.lookY = -0.3 * reach; p.pack = 0.035 * arc((t - 0.18) / 0.26); p.mouth = 'flat'; p.brow = 0.4 * reach; return blend(p, toss(Math.max(0, t - 0.42), prop), smooth(0.4, 0.56, t)) }
/** Holds an envelope out for someone, a little proudly. */
export const offer = (t: number): Pose => { const p = breathe(t); p.prop = 'letter'; p.propOpen = 1; p.armA = [1.32 + 0.05 * Math.sin(t * 2.1), 0.42]; p.armB = [-0.5, -0.9]; p.lookX = 0.15 + 0.12 * Math.sin(t * 0.7); p.mouth = 'smile'; p.brow = 0.5; p.blush = 0.95; p.head = 0.05 * Math.sin(t * 1.1); return p }
/** "Is that... someone?" */
export const notice = (t: number): Pose => { const p = breathe(t), j = arc(t / 0.34); p.up = 0.1 * j; p.squash = 0.2 * j - 0.16 * arc((t - 0.3) / 0.18); p.eyes = 1.3; p.brow = 1.1; p.lookX = 0.95; p.lookY = 0.12; p.mouth = t > 0.42 ? 'grin' : 'oh'; p.armA = [0.3 + 0.5 * j, 0.5]; p.armB = [-0.3 - 0.5 * j, -0.4]; return p }
/** Waving to someone beside, not to the camera. */
export const greet = (t: number): Pose => { const p = wave(t); p.lookX = 0.9; p.lookY = 0.1; p.lean = 0.05; p.up = 0.05 * Math.abs(Math.sin(t * 7)) * (1 - smooth(0.4, 0.9, t)); return p }
/** A hug between friends: arms round, eyes shut, a small sway. `over` puts this Pip's arms above the other's. */
export const hug = (t: number, over: boolean): Pose => { const p = rest(), sway = Math.sin(t * 2.6), squeeze = arc((t - 0.25) / 0.7); p.lean = 0.13 + 0.03 * squeeze; p.head = over ? -0.13 - 0.02 * sway : -0.05 + 0.02 * sway; p.reach = 0.5; p.armA = over ? [1.62 + 0.05 * squeeze, -0.42 - 0.1 * squeeze] : [1.2, -0.1]; p.armB = over ? [1.25, -0.1] : [1.45, 0.05]; p.squash = 0.03 * sway - 0.05 * squeeze; p.eyes = 0.1; p.mouth = 'smile'; p.blush = 1; p.brow = 0.55; p.lookX = 0.45; p.lookY = -0.05; p.footA = { x: 0.045, y: 0 }; p.footB = { x: -0.085, y: over ? 0 : 0.012 }; p.toeB = over ? 0 : -0.25; p.wind = 0.1; return p }
/** Side by side, hand in hand, looking out at whoever is watching. */
export const beside = (t: number, hello: number): Pose => { const p = breathe(t); p.reach = 0.2; p.armA = [0.98 + 0.04 * Math.sin(t * 1.3), 0.2]; p.armB = [mix(-0.12, -2.25, hello), mix(0.15, -0.35 - 0.5 * Math.sin(t * 10), hello)]; p.mouth = 'grin'; p.blush = 1; p.lookX = 0.12 + 0.2 * Math.sin(t * 0.6); p.brow = 0.4; return p }
