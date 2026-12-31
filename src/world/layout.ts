import { type V2, type V3, type Rng, clamp, cross, dot, gap, mix, noise, norm, RAD, rng, smooth } from '../core/math.ts'
import { type Path, type Traits, pageSize } from '../draw/path.ts'

/** Planet space: radius 1, the middle of the sheet faces +Y, the page's right is +X and its bottom is +Z. */
export const TILT = 50 * RAD
/** The spot that ends up on top once the planet has tipped towards the camera: Pip's hill. */
export const SUMMIT: V3 = [0, Math.cos(TILT), -Math.sin(TILT)]
/** Where the camera looks from in the final picture. */
export const FRONT: V3 = norm([0, Math.sin(TILT + 14 * RAD), Math.cos(TILT + 14 * RAD)])
export const SEA = 0.985

const wrap = (rho: number) => 95 * RAD * rho + 85 * RAD * rho ** 6
/** Same wrapping the crumple bake aims for, so the ball opens into the planet without turning inside out. */
export function toSphere(x: number, y: number, portrait: boolean): V3 {
  const [w, h] = pageSize(portrait), rho = Math.min(1, (Math.abs((2 * x) / w) ** 6 + Math.abs((2 * y) / h) ** 6) ** (1 / 6)), t = wrap(rho), p = Math.atan2(y, x)
  return [Math.sin(t) * Math.cos(p), Math.cos(t), -Math.sin(t) * Math.sin(p)]
}
export function toPage(d: V3, portrait: boolean): V2 {
  const [w, h] = pageSize(portrait), t = Math.acos(clamp(d[1], -1, 1)), p = Math.atan2(-d[2], d[0]); let a = 0, b = 1
  for (let i = 0; i < 22; i++) { const m = (a + b) / 2; wrap(m) < t ? (a = m) : (b = m) }
  const c = Math.cos(p), s = Math.sin(p), k = a / ((Math.abs((2 * c) / w) ** 6 + Math.abs((2 * s) / h) ** 6) ** (1 / 6))
  return { x: c * k, y: s * k }
}

export type Kind = 'pine' | 'leaf' | 'mountain' | 'house' | 'windmill' | 'lighthouse' | 'flower' | 'heartflower' | 'bicycle' | 'bridge' | 'boat' | 'rock' | 'tent' | 'whale' | 'cloud' | 'bush'
export type Item = { kind: Kind; d: V3; size: number; turn: number; tint: number; seed: number; /** 0..1 order of growing */ when: number }
export type Peak = { d: V3; r: number; h: number }
export type Lake = { d: V3; r: number }
export type World = {
  traits: Traits; portrait: boolean; items: Item[]; peaks: Peak[]; lakes: Lake[]; rivers: V3[][]; road: V3[]
  land: [string, string, string]; bloom: string[]; roof: string
  height: (d: V3) => number
  /** 0 = bare paper, 1 = painted meadow */
  green: (d: V3) => number
  roadGap: (d: V3) => number
}

const LAND: [string, string, string][] = [['#91A77B', '#C4D39B', '#48674E'], ['#9DB084', '#C4D39B', '#5C7A58'], ['#86A07A', '#B8CB92', '#48674E'], ['#A3AF78', '#D3D59B', '#66804F']]
const BLOOM = [['#EBC366', '#CE7155', '#FFF9EC'], ['#E6AA9E', '#FFF9EC', '#CA5545'], ['#73A7B4', '#EBC366', '#FFF9EC'], ['#CE7155', '#E6AA9E', '#EBC366']]

const around = (d: V3, r: number, a: number): V3 => { const u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u), s = Math.sin(r), c = Math.cos(r); return norm([d[0] * c + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * s, d[1] * c + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * s, d[2] * c + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * s]) }
const slerp = (a: V3, b: V3, t: number): V3 => { const g = gap(a, b); if (g < 1e-4) return a; const s = Math.sin(g), p = Math.sin((1 - t) * g) / s, q = Math.sin(t * g) / s; return norm([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]) }

export function imagine(path: Path, t: Traits): World {
  const R: Rng = rng(t.seed), pick = <T>(a: T[]) => a[Math.floor(R() * a.length) % a.length]!, S = t.seed % 9973, { portrait } = path
  const palette = Math.floor(R() * LAND.length), land = LAND[palette]!, bloom = t.heart ? ['#E6AA9E', '#CA5545', '#FFF9EC'] : pick(BLOOM), roof = pick(['#CE7155', '#CA5545', '#C9805F'])

  // ---- the visitor's line, on the sphere
  const every = Math.max(1, Math.ceil(path.pts.length / 220)), road = path.pts.filter((_, i) => i % every === 0).map((p) => toSphere(p.x, p.y, portrait))
  const roadCos = (d: V3) => { let m = -1; for (const r of road) { const c = r[0] * d[0] + r[1] * d[1] + r[2] * d[2]; if (c > m) m = c } return m }
  const roadGap = (d: V3) => Math.acos(clamp(roadCos(d), -1, 1))

  // ---- lakes sit inside loops
  const lakes: Lake[] = []
  for (const l of path.loops) { if (t.heart || lakes.length >= 4) break; const d = toSphere(l.x, l.y, portrait), e = toSphere(l.x + l.r, l.y, portrait), r = Math.min(gap(d, e), roadGap(d)) - 0.07; if (r > 0.07 && gap(d, SUMMIT) > r + 0.3) lakes.push({ d, r: Math.min(r, 0.42) }) }

  // ---- mountains rise beside the sharp turns
  const peaks: Peak[] = [], room = (d: V3, r: number) => gap(d, SUMMIT) > 0.42 + r * 0.6 && gap(d, SUMMIT) < 2.2 && lakes.every((l) => gap(d, l.d) > l.r + r * 0.7) && peaks.every((p) => gap(d, p.d) > (p.r + r) * 0.62)
  const want = Math.round(mix(t.minimal > 0.5 ? 0 : 1, 9, t.peaks) + (t.heart ? -0.5 : 0) + t.forest)
  const corner = path.corners.map((i) => { const P = path.pts, a = P[Math.max(0, i - 7)]!, b = P[i]!, c = P[Math.min(P.length - 1, i + 7)]!, x = 2 * b.x - a.x - c.x, y = 2 * b.y - a.y - c.y, l = Math.hypot(x, y) || 1; return { x: b.x + (x / l) * 0.34, y: b.y + (y / l) * 0.34 } })
  for (let k = 0; k < 240 && peaks.length < want; k++) {
    const c = corner[k], r = mix(0.17, 0.3, R()) * mix(0.9, 1.12, t.peaks), d = c ? toSphere(c.x, c.y, portrait) : around(k % 3 ? norm([FRONT[0] + (R() - 0.5) * 2.2, FRONT[1] * 0.4 + R() * 0.8 - 0.4, FRONT[2] * 0.5 - 0.5]) : FRONT, R() * 1.5, R() * 6.283)
    if (room(d, r) && roadGap(d) > r * 0.62) peaks.push({ d, r, h: r * mix(0.95, 1.35, R()) })
  }

  // ---- a river from the high ground to open water
  const rivers: V3[][] = [], open: V3 = norm([(S % 2 ? 1 : -1) * 0.94, 0.05 + 0.2 * R(), 0.35]), streams = t.river > 0.25 || t.lakes > 0.5 ? (t.river > 0.7 ? 2 : 1) : 0
  for (let k = 0; k < streams; k++) {
    const side = (k ? -1 : 1) * (S % 2 ? 1 : -1), from = peaks[k] ? around(peaks[k]!.d, peaks[k]!.r * 0.75, R() * 6.283) : around(SUMMIT, 0.46, (side > 0 ? 0.2 : 2.9) + R() * 0.5), to = lakes[k] ? around(lakes[k]!.d, lakes[k]!.r * 0.7, R() * 6.28) : norm([side * 0.96, open[1] - k * 0.3, open[2] + 0.25 * R()]), line: V3[] = [], n = 46, wig = mix(0.05, 0.13, t.river), ph = R() * 6, side3 = norm(cross(from, to)), g = gap(from, to)
    if (g < 0.35 || g > 2.4) continue
    for (let i = 0; i <= n; i++) { const u = i / n, d = slerp(from, to, u), w = wig * Math.sin(u * g * 7 + ph) * Math.sin(Math.min(1, u * 4) * 1.57) * Math.min(1, (1 - u) * 5); line.push(norm([d[0] + side3[0] * w, d[1] + side3[1] * w, d[2] + side3[2] * w])) }
    // the ribbon stops just inside the shore; the lake takes over from there
    const l = lakes[k], mouth = l ? line.findIndex((d) => gap(d, l.d) < l.r * 0.93) : -1, run = mouth > 3 ? line.slice(0, mouth + 1) : line
    if (run.every((d) => gap(d, SUMMIT) > 0.3)) rivers.push(run)
  }
  const riverCos = (d: V3) => { let m = -1; for (const l of rivers) for (const r of l) { const c = dot(r, d); if (c > m) m = c } return m }
  const riverGap = (d: V3) => (rivers.length ? Math.acos(clamp(riverCos(d), -1, 1)) : 9)

  // ---- terrain
  const roll = mix(0.02, 0.045, t.meadow), wet = mix(0.12, -0.12, clamp(t.lakes * 0.6 + t.river * 0.6)) + (t.minimal ? 0.05 : 0)
  const height = (d: V3) => {
    const r = roadGap(d), v = riverGap(d), hill = gap(d, SUMMIT), n = 0.62 * noise(d[0] * 1.7 + 3, d[1] * 1.7, d[2] * 1.7, S) + 0.3 * noise(d[0] * 3.7, d[1] * 3.7 + 5, d[2] * 3.7, S)
    const shore = Math.max(1 - r / 0.29, 1 - hill / 0.56, 1 - v / 0.2, ...peaks.map((p) => 1 - gap(d, p.d) / (p.r * 1.9)), 0.1 * dot(d, FRONT) + 1.25 * n + wet - 0.04)
    let h = mix(-0.085, 0.035, smooth(-0.06, 0.16, shore)) + roll * noise(d[0] * 3, d[1] * 3, d[2] * 3 + 9, S) * smooth(0.05, 0.3, shore)
    for (const p of peaks) { const q = 1 - gap(d, p.d) / (p.r * 1.5); if (q > 0) h += 0.42 * p.h * q * q * (1 + 0.35 * noise(d[0] * 11, d[1] * 11, d[2] * 11, S)) * smooth(0.02, 0.12, r) }
    h += 0.17 * smooth(0.52, 0.02, hill)
    h = mix(0.032 + 0.17 * smooth(0.52, 0.02, hill) + 0.012 * noise(d[0] * 4, d[1] * 4, d[2] * 4, S), h, smooth(0.05, 0.16, r))
    h = mix(0.012 + 0.1 * smooth(0.6, 0.2, hill), h, smooth(0.025, 0.12, v))
    for (const l of lakes) { const q = gap(d, l.d); h = mix(-0.07, h, smooth(l.r * 0.9, l.r + 0.045, q)) }
    return h
  }
  const green = (d: V3) => smooth(-0.28, 0.1, noise(d[0] * 2.3 + 8, d[1] * 2.3, d[2] * 2.3, S + 1) + 0.12 + 0.3 * t.forest - 0.12 * t.minimal)

  // ---- things that live there, placed by hand rather than sprinkled
  const items: Item[] = [], used: { d: V3; r: number }[] = [{ d: SUMMIT, r: 0.2 }, ...peaks.map((p) => ({ d: p.d, r: p.r * 0.72 }))]
  const free = (d: V3, r: number, off = 0.045) => roadGap(d) > r * 0.7 + off && riverGap(d) > r * 0.7 + 0.05 && used.every((u) => gap(u.d, d) > u.r + r)
  const add = (kind: Kind, d: V3, size: number, o: Partial<Item> = {}, keep = 0) => { items.push({ kind, d, size, turn: o.turn ?? R() * 6.283, tint: o.tint ?? R(), seed: R(), when: o.when ?? clamp(0.15 + gap(d, SUMMIT) * 0.26 + R() * 0.12) }); if (keep) used.push({ d, r: keep }) }
  const seek = (n: number, r: number, where: () => V3, ok: (d: V3, h: number) => boolean = () => true, off?: number) => { for (let i = 0; i < n; i++) { const d = where(), h = height(d); if (h > 0.014 && free(d, r, off) && ok(d, h)) return d } return null }
  const beside = (a: number, b: number) => () => around(road[Math.floor(R() * road.length)]!, mix(a, b, R()), R() * 6.283), front = (a: number) => () => around(FRONT, Math.sqrt(R()) * a, R() * 6.283), any = (): V3 => norm([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1])

  for (const p of peaks) add('mountain', p.d, p.h, { tint: R() })
  // one landmark faces the camera; which one, and where, follows the drawing
  const landmark: Kind = t.lakes > 0.5 || (t.river > 0.55 && S % 3 === 0) ? 'lighthouse' : 'windmill'
  const face = (lo: number, side = S % 2 ? 1 : -1) => (d: V3) => dot(d, FRONT) > lo && gap(d, SUMMIT) > 0.5 && d[0] * side > 0.14
  const mark = seek(500, 0.15, front(0.95), face(0.5)) ?? seek(500, 0.12, any, (d) => dot(d, FRONT) > 0.2); if (mark) add(landmark, mark, 0.4, { when: 0.42 }, 0.16)
  if (landmark === 'windmill' && t.lakes > 0.2) { const d = seek(200, 0.12, any, (d) => dot(d, FRONT) < 0.2); if (d) add('lighthouse', d, 0.36, {}, 0.14) }

  const homes = t.minimal > 0.5 ? 1 : Math.round(mix(3, 8, t.forest) + t.meadow), first = seek(500, 0.12, beside(0.13, 0.24), face(0.55, S % 2 ? -1 : 1)) ?? seek(300, 0.11, front(0.9))
  if (first) add('house', first, 0.23, { when: 0.36 }, 0.125)
  for (let i = 1; i < homes; i++) { const near = first && R() < 0.35 + 0.4 * t.forest, d = seek(140, 0.1, near ? () => around(first, mix(0.22, 0.4, R()), R() * 6.283) : beside(0.13, 0.3)) ?? seek(60, 0.1, any); if (d) add('house', d, mix(0.17, 0.215, R()), {}, 0.115) }

  // a bridge wherever the road meets a river
  rivers.forEach((l) => { const c = road.map((r, i) => ({ i, g: Math.min(...l.map((q) => gap(q, r))) })).filter((c) => c.g < 0.04 && c.i > 1 && c.i < road.length - 2).sort((a, b) => a.g - b.g)[0]; if (c) add('bridge', road[c.i]!, 0.24, { turn: c.i, when: 0.5 }) })
  if (lakes[0] && R() < 0.8) add('boat', around(lakes[0].d, lakes[0].r * 0.25, R() * 6.28), 0.11, { when: 0.6 })
  if (t.minimal < 0.5 || R() < 0.4) { const d = seek(200, 0.05, first ? () => around(first, mix(0.185, 0.24, R()), R() * 6.283) : beside(0.08, 0.14), undefined, 0.02); if (d) add('bicycle', d, 0.125, { when: 0.66 }, 0.05) }
  if (t.heart) { const d = seek(400, 0.09, () => around(toSphere(path.loops[0]?.x ?? 0, (path.loops[0]?.y ?? -0.2), portrait), R() * 0.3, R() * 6.28)) ?? seek(300, 0.08, front(0.7)); if (d) add('heartflower', d, 0.26, { when: 0.7 }, 0.1) }

  // woods grow in stands with clearings between them
  const groves = Array.from({ length: Math.round(mix(4, 11, t.forest) - 2 * t.minimal) }, () => { const d = R() < 0.62 ? front(1.25)() : any(); return { d, r: mix(0.16, 0.36, R()), pine: R() < 0.45 + 0.35 * t.peaks } })
  const trees = Math.round(mix(t.minimal > 0.5 ? 9 : 24, 84, t.forest) + 10 * t.meadow * (1 - t.minimal))
  for (let i = 0, n = 0; i < trees * 14 && n < trees; i++) { const g = pick(groves), d = around(g.d, g.r * Math.sqrt(R()), R() * 6.283), h = height(d), s = mix(0.12, 0.225, R() ** 1.3); if (h > 0.016 && free(d, s * 0.21)) { add(R() < 0.85 === g.pine ? 'pine' : 'leaf', d, s, {}, s * 0.2); n++ } }
  for (let i = 0; i < 12 + 10 * t.forest; i++) { const d = seek(8, 0.03, R() < 0.5 ? beside(0.07, 0.16) : any); if (d) add('bush', d, mix(0.045, 0.075, R()), {}, 0.035) }
  for (let i = 0; i < 9 + 12 * t.peaks; i++) { const p = peaks.length && R() < 0.7 ? pick(peaks) : null, d = seek(8, 0.02, p ? () => around(p.d, p.r * mix(0.8, 1.2, R()), R() * 6.283) : beside(0.05, 0.12), undefined, 0.02); if (d) add('rock', d, mix(0.025, 0.06, R()), {}, 0.025) }
  const beds = Array.from({ length: t.heart ? 9 : 5 }, () => (R() < 0.6 ? beside(0.07, 0.2) : front(1))()), flowers = Math.round(mix(34, 74, t.meadow) * (t.minimal > 0.5 ? 0.5 : 1) + (t.heart ? 70 : 0))
  for (let i = 0, n = 0; i < flowers * 6 && n < flowers; i++) { const d = around(pick(beds), 0.17 * Math.sqrt(R()), R() * 6.283); if (height(d) > 0.016 && free(d, 0.012, 0.03)) { add('flower', d, mix(0.05, 0.085, R()), { when: 0.9 }, 0.018); n++ } }

  // round the back, for anyone who turns the planet
  const camp = seek(300, 0.08, any, (d) => dot(d, FRONT) < -0.1 && dot(d, SUMMIT) > -0.5); if (camp) add('tent', camp, 0.15, {}, 0.09)
  for (let i = 0; i < 300; i++) { const d = any(); if (dot(d, FRONT) < 0.15 && dot(d, SUMMIT) > -0.45 && height(d) < -0.05 && height(around(d, 0.14, 0)) < -0.04 && height(around(d, 0.14, 3)) < -0.04) { add('whale', d, 0.17, { when: 0.8 }); break } }

  const clouds = 5 + Math.floor(R() * 2)
  for (let i = 0; i < clouds; i++) { const a = (i / clouds) * 6.283 + R() * 0.5; add('cloud', norm([Math.cos(a), mix(-0.35, 0.5, R()), Math.sin(a)]), mix(0.3, 0.46, R()), { when: 0.55 + 0.06 * i }) }
  return { traits: t, portrait, items, peaks, lakes, rivers, road, land, bloom, roof, height, green, roadGap }
}
