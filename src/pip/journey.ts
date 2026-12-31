import { type V2, arc, clamp, mix, smooth } from '../core/math.ts'
import type { Path, Traits } from '../draw/path.ts'
import { type Pose, blend, rest } from './pip.ts'
import { arrive, breathe, emerge, leap, stride } from './poses.ts'

export type Place = { x: number; y: number; /** height above the page */ lift: number; rot: number; facing: number; pose: Pose; step: number; air: boolean }
type Leg = { kind: 'walk'; a: number; b: number; d: number } | { kind: 'hop'; a: number; b: number; d: number; flip: number } | { kind: 'pause'; at: number; d: number; mood: 'map' | 'up' | 'love' }
/** Pip's height on the page. */
export const TALL = 0.47
const EMERGE = 1.15, ARRIVE = 1.75
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Walks the visitor's own line. Everything is worked out up front, so the trip has a known length and cannot get stuck. */
export class Journey {
  dur: number; travel: number; legs: Leg[] = []; reactions: string[] = []
  private P: V2[]; private S: Float32Array; private tan: Float32Array; private rot: Float32Array; private face: Int8Array; private slope: Float32Array; private clock: Float32Array
  private trips: { t: number; k: number }[] = []; private cycle: number
  get arriveAt() { return EMERGE + this.travel }

  constructor(path: Path, t: Traits) {
    const P = this.P = path.pts.length > 1 ? path.pts : [path.pts[0]!, { x: path.pts[0]!.x + 0.01, y: path.pts[0]!.y }], n = P.length, st = path.pts.length > 1 ? path.starts : [0], S = this.S = new Float32Array(n), isStart = new Set(st)
    for (let i = 1; i < n; i++) S[i] = S[i - 1]! + (isStart.has(i) ? 0 : Math.hypot(P[i]!.x - P[i - 1]!.x, P[i]!.y - P[i - 1]!.y))
    const ends = st.map((s, k) => [s, (st[k + 1] ?? n) - 1] as [number, number]), W = Math.max(2, Math.round(0.12 / path.step))
    this.tan = new Float32Array(n); this.rot = new Float32Array(n); this.face = new Int8Array(n); this.slope = new Float32Array(n); this.clock = new Float32Array(n)
    for (const [a, b] of ends) { let f = 0; for (let i = a; i <= b; i++) { const p = P[Math.max(a, i - W)]!, q = P[Math.min(b, i + W)]!, dx = q.x - p.x, dy = q.y - p.y, T = Math.atan2(dy, dx); this.tan[i] = T; if (!f) f = (P[Math.min(b, a + W * 4)]!.x - P[a]!.x) >= -0.02 ? 1 : -1; if (Math.cos(T) * f < -0.3) f = -f; this.face[i] = f; this.slope[i] = Math.atan2(dy, Math.abs(dx)) } }
    // on a loop Pip goes right round with the line; elsewhere stays more or less upright
    const round = new Float32Array(n), turnBase = new Float32Array(n)
    if (!t.heart) for (const l of path.loops) { if ((l.j - l.i) * path.step > 7) continue; const f = this.face[l.i]!; for (let i = l.i; i <= l.j; i++) { round[i] = 1; turnBase[i] = f } }
    for (let i = 0; i < n; i++) { const up = clamp(this.slope[i]!, -1.35, 1.35) * 0.52 * this.face[i]!; if (round[i]) { this.face[i] = turnBase[i]!; this.rot[i] = turnBase[i]! > 0 ? this.tan[i]! : this.tan[i]! - Math.PI } else this.rot[i] = up }
    for (let pass = 0; pass < 4; pass++) { const r = this.rot.slice(); for (const [a, b] of ends) for (let i = a + 1; i < b; i++) this.rot[i] = r[i]! + (wrapA(r[i - 1]! - r[i]!) + wrapA(r[i + 1]! - r[i]!)) * 0.3 }

    // which parts of the drawing are walked
    let route = ends.filter(([a, b]) => S[b]! - S[a]! > 0.05); if (!route.length) route = [ends[0]!]
    if (route.length > 3) { const mid = route.slice(1, -1).sort((x, y) => S[y[1]]! - S[y[0]]! - (S[x[1]]! - S[x[0]]!))[0]!; route = [route[0]!, mid, route.at(-1)!] }
    const long = 9.6, walked = route.reduce((s, [a, b]) => s + S[b]! - S[a]!, 0), tangled = t.crossings > 6 || walked > 13
    const find = (s: number) => { let i = 0; while (i < n - 1 && S[i]! < s) i++; return i }
    if (walked > long) { const [a0, b0] = route[0]!, [a1, b1] = route.at(-1)!, i = Math.min(b0, find(S[a0]! + 3)), j = Math.max(a1, find(S[b1]! - 2.1)); route = i < j ? [[a0, i], [j, b1]] : [[a0, b1]]; this.reactions.push('shortcut') }
    const len = route.reduce((s, [a, b]) => s + S[b]! - S[a]!, 0), time = clamp(1.25 + 0.42 * len, 1.3, 3.5)
    // pace: slower uphill and at corners, quicker downhill
    const hard = new Float32Array(n).fill(1); for (let i = 0; i < n; i++) if (!round[i]) hard[i] = this.slope[i]! > 0.5 ? 1 + 0.9 * smooth(0.5, 1.3, this.slope[i]!) : 1 - 0.42 * smooth(0.5, 1.2, -this.slope[i]!); for (const c of path.corners) for (let i = Math.max(0, c - 3); i < Math.min(n, c + 5); i++) hard[i]! *= 1.5
    let eff = 0; for (const [a, b] of route) for (let i = a + 1; i <= b; i++) eff += (S[i]! - S[i - 1]!) * hard[i]!
    route.forEach(([a, b], k) => {
      if (k) { const from = P[route[k - 1]![1]]!, far = Math.hypot(P[a]!.x - from.x, P[a]!.y - from.y); this.legs.push({ kind: 'hop', a: route[k - 1]![1], b: a, d: clamp(0.4 + far * 0.13, 0.45, 0.8), flip: far > 0.9 ? 1 : 0 }) }
      let c = 0; for (let i = a + 1; i <= b; i++) { c += ((S[i]! - S[i - 1]!) * hard[i]! / (eff || 1)) * time; this.clock[i] = c } this.clock[a] = 0
      this.legs.push({ kind: 'walk', a, b, d: Math.max(c, 0.12) })
      if (!k && route.length > 1 && tangled) { this.legs.push({ kind: 'pause', at: b, d: 0.85, mood: 'map' }); this.reactions.push('map') }
    })
    // at most one look up at a daunting climb, before it starts
    if (!this.reactions.length) { const w = this.legs[0] as Leg & { kind: 'walk' }; let run = 0, at = -1; for (let i = w.a; i <= w.b; i++) { if (this.slope[i]! > 0.98 && !round[i]) { run += path.step; if (run > 0.62) { at = i - Math.round(run / path.step) + 1; break } } else run = 0 } if (at >= w.a && w.kind === 'walk') { const a = Math.max(w.a, at), d1 = this.clock[a]!; this.legs.splice(0, 1, ...(a > w.a + 2 ? [{ kind: 'walk', a: w.a, b: a, d: d1 } as Leg] : []), { kind: 'pause', at: a, d: 0.5, mood: 'up' }, { kind: 'walk', a, b: w.b, d: w.d - d1 }); this.reactions.push('nervous') } }
    if (t.heart) { this.legs.push({ kind: 'pause', at: route.at(-1)![1], d: 0.75, mood: 'love' }); this.reactions.push('love') }
    this.travel = this.legs.reduce((s, l) => s + l.d, 0); this.dur = EMERGE + this.travel + ARRIVE
    this.cycle = clamp((len / time) * 0.34, 0.15, 0.4)
    // the sharpest corners nearly tip Pip over
    let at = 0; for (const l of this.legs) { if (l.kind === 'walk') for (const c of path.corners) if (c > l.a + 3 && c < l.b - 3 && this.trips.length < 2) { const tt = at + this.clock[c]! - this.clock[l.a]!; if (this.trips.every((q) => tt - q.t > 0.9)) this.trips.push({ t: tt, k: this.trips.length % 2 ? -1 : 1 }) } at += l.d }
    if (this.trips.length) this.reactions.push('stumble')
  }

  private point(i: number, a = 0, b = this.P.length - 1): V2 { const c = clamp(i, a, b), k = Math.min(Math.floor(c), b), q = Math.min(k + 1, b), u = c - k, p = this.P[k]!, r = this.P[q]!; return { x: mix(p.x, r.x, u), y: mix(p.y, r.y, u) } }
  private val(A: ArrayLike<number>, i: number) { const k = clamp(Math.floor(i), 0, A.length - 1), q = Math.min(k + 1, A.length - 1); return mix(A[k]!, A[q]!, i - k) }
  private near(i: number, rot: number, facing: number, a: number, b: number) { const o = this.point(i, a, b), c = Math.cos(-rot), s = Math.sin(-rot), S = this.S, here = this.val(S, i); return (d: number): V2 => { const want = here + d * TALL * 1; let k = i; if (d > 0) while (k < b && this.val(S, k) < want) k += 0.5; else while (k > a && this.val(S, k) > want) k -= 0.5; const p = this.point(k, a, b), x = (p.x - o.x) / TALL, y = (p.y - o.y) / TALL, short = d - (this.val(S, clamp(k, a, b)) - here) / TALL; return { x: (x * c - y * s) * facing + (Math.abs(short) > 0.03 ? short : 0), y: x * s + y * c } } }

  at(t: number): Place {
    const first = this.legs[0]!, i0 = first.kind === 'walk' ? first.a : first.kind === 'pause' ? first.at : first.a
    if (t < EMERGE) { const p = this.P[i0]!, ahead = this.P[Math.min(this.P.length - 1, i0 + 24)]!, f = this.face[i0] || 1, r = this.rot[i0]! * smooth(0.8, 1.15, t); return { ...p, lift: 0, rot: r, facing: f, pose: emerge(t / EMERGE, { x: Math.abs(ahead.x - p.x) * 2.2, y: (ahead.y - p.y) * 2 }), step: 0, air: false } }
    let u = t - EMERGE, last = i0
    for (const l of this.legs) {
      if (u > l.d) { u -= l.d; last = l.kind === 'pause' ? l.at : l.b; continue }
      if (l.kind === 'pause') return this.pause(l, u)
      if (l.kind === 'hop') { const a = this.P[l.a]!, b = this.P[l.b]!, k = u / l.d, e = mix(k, smooth(0, 1, k), 0.5), far = Math.hypot(b.x - a.x, b.y - a.y), f = Math.abs(b.x - a.x) > 0.15 ? Math.sign(b.x - a.x) : this.face[l.b]!, h = arc(k); return { x: mix(a.x, b.x, e), y: mix(a.y, b.y, e) + h * (0.12 + far * 0.12), lift: h * (0.25 + 0.22 * far), rot: mix(this.rot[l.a]!, this.rot[l.b]!, k) - (l.flip ? f * Math.PI * 2 * smooth(0.12, 0.9, k) : 0), facing: f, pose: leap(k), step: 0, air: true } }
      return this.walk(l, u, t - EMERGE)
    }
    const p = this.P[last]!, s = t - this.arriveAt, back = s > 0.92 ? -1 : 1, r = this.rot[last]!; return { ...p, lift: 0, rot: r * (1 - smooth(0, 0.35, s)), facing: (this.face[last] || 1) * back, pose: arrive(s), step: 0, air: false }
  }
  private pause(l: Leg & { kind: 'pause' }, u: number): Place {
    const k = u / l.d, p = breathe(u), f = this.face[l.at] || 1, in_ = smooth(0, 0.22, k) * (1 - smooth(0.82, 1, k))
    if (l.mood === 'map') { p.prop = 'map'; p.propOpen = in_; p.armA = [0.25 + 0.75 * in_, 0.3 + 0.7 * in_]; p.lookX = 0.7 * Math.sin(u * 8); p.lookY = -0.25; p.browTilt = 0.35; p.brow = 0.5; p.mouth = 'wobble'; p.head = 0.2 * in_ }
    if (l.mood === 'up') { p.lookX = 0.6; p.lookY = 0.95 * in_; p.brow = 1 * in_; p.browTilt = 0.4 * in_; p.mouth = k > 0.55 ? 'wobble' : 'oh'; p.eyes = 1.2; p.lean = -0.18 * in_; p.squash = -0.12 * arc((k - 0.55) / 0.35) }
    if (l.mood === 'love') { p.armA = [0.12 + 2.1 * in_, 0.2]; p.armB = [-0.1 - 2.1 * in_, -0.2]; p.up = 0.12 * Math.abs(Math.sin(u * 8)) * in_; p.mouth = 'grin'; p.blush = 1; p.eyes = 0.7; p.head = 0.12 * Math.sin(u * 8) }
    return { ...this.P[l.at]!, lift: 0, rot: this.rot[l.at]! * (l.mood === 'love' ? 1 - in_ : 1), facing: f, pose: p, step: 0, air: false }
  }
  private walk(l: Leg & { kind: 'walk' }, u: number, travelled: number): Place {
    const want = this.clock[l.a]! + (l.d <= 0.121 ? 0 : u); let a = l.a, b = l.b; while (b - a > 1) { const m = (a + b) >> 1; this.clock[m]! <= want ? (a = m) : (b = m) } const c0 = this.clock[a]!, c1 = this.clock[b]!, i = a + (c1 > c0 ? clamp((want - c0) / (c1 - c0)) : 0)
    const p = this.point(i, l.a, l.b), rot = this.rot[a]! + wrapA(this.rot[b]! - this.rot[a]!) * (i - a), f = this.face[Math.round(i)] || 1, slope = this.val(this.slope, i), ground = this.near(i, rot, f, l.a, l.b), phase = this.val(this.S, i) / this.cycle
    let pose = stride(phase, Math.min(0.17, this.cycle / 4 / TALL), ground, clamp(this.cycle / 0.27, 0.65, 1.2))
    const loop = Math.abs(wrapA(rot)) > 0.95, up = loop ? 0 : smooth(0.55, 1.15, slope), down = loop ? 0 : smooth(0.72, 1.12, -slope)
    if (up > 0) { pose.lean += 0.3 * up; pose.armA[0] *= 1 + 0.5 * up; pose.browTilt = -0.3 * up; pose.squash -= 0.1 * up; pose.lookY = 0.45 * up; if (up > 0.5) pose.mouth = 'flat' }
    if (down > 0) { const s = rest(), g1 = ground(0.16), g2 = ground(0.1); s.footA = { x: g1.x, y: g1.y + 0.03 }; s.footB = { x: g2.x, y: g2.y + 0.035 }; s.toeA = s.toeB = 0.35; s.lean = -0.34; s.up = -0.055; s.squash = -0.12; s.armA = [2.0 + 0.2 * Math.sin(u * 17), 0.2]; s.armB = [-2.0 + 0.2 * Math.sin(u * 15), -0.2]; s.mouth = 'grin'; s.eyes = 1.15; s.brow = 0.8; s.wind = 0.95; s.lookX = 0.7; pose = blend(pose, s, down) }
    if (loop) { pose.mouth = 'grin'; pose.eyes = 1.15; pose.wind = 0.8 }
    let extra = 0
    for (const q of this.trips) { const s = travelled - q.t; if (s > -0.06 && s < 0.6) { const k = Math.exp(-Math.max(0, s) * 4.2) * smooth(-0.06, 0.03, s); extra += 0.5 * k * Math.cos(s * 15) * q.k * f; pose.armA = [1.5 + 1.1 * Math.sin(s * 26) * k, 0.2]; pose.armB = [-1.5 + 1.1 * Math.cos(s * 26) * k, -0.2]; pose.mouth = 'oh'; pose.eyes = 1.35; pose.brow = 1; pose.up += 0.05 * k } }
    return { ...p, lift: 0, rot: rot + extra, facing: f, pose, step: phase * 2, air: false }
  }
}
