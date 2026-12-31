import { type V2, clamp, hash, RAD } from '../core/math.ts'
import { type Saved, GRID, VERSION, checkWorld } from '../../shared/rules.js'

/** Page space: the sheet is 4 x 3 units lying down or 3 x 4 standing up, origin in the middle, y up. */
export type Stroke = V2[]
export type Drawing = { portrait: boolean; strokes: Stroke[] }
export type Loop = { i: number; j: number; x: number; y: number; r: number }
export type Path = {
  portrait: boolean
  /** Evenly spaced points in the order they were drawn. */
  pts: V2[]
  /** Index of the first point of each stroke. */
  starts: number[]
  step: number
  length: number
  loops: Loop[]
  /** Indices of intentional corners. */
  corners: number[]
}
export type Traits = {
  seed: number; length: number; curvature: number; sharp: number; loops: number; crossings: number
  spreadX: number; spreadY: number; coverage: number; symmetry: number; heart: boolean
  /** How strongly each kind of landscape is called for, 0..1. */
  meadow: number; river: number; peaks: number; lakes: number; forest: number; minimal: number
}
export const pageSize = (portrait: boolean): [number, number] => (portrait ? [3, 4] : [4, 3])
const dist = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.y - b.y)
export const strokeLength = (s: Stroke) => s.reduce((n, p, i) => (i ? n + dist(p, s[i - 1]!) : 0), 0)

function simplify(s: Stroke, eps: number): Stroke {
  if (s.length < 3) return s
  const keep = new Uint8Array(s.length); keep[0] = keep[s.length - 1] = 1
  const stack: [number, number][] = [[0, s.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!, A = s[a]!, B = s[b]!, dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy; let far = eps, at = -1
    for (let i = a + 1; i < b; i++) { const p = s[i]!, t = l2 ? clamp(((p.x - A.x) * dx + (p.y - A.y) * dy) / l2) : 0, d = Math.hypot(p.x - A.x - dx * t, p.y - A.y - dy * t); if (d > far) { far = d; at = i } }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]) }
  }
  return s.filter((_, i) => keep[i])
}

const MAX_POINTS = 200
/** Drawing -> bytes: 12 bits per coordinate. The world is generated from these bytes, so a shared link rebuilds the same world. */
export function pack(d: Drawing): Uint8Array {
  const strokes = d.strokes.filter((s) => s.length).slice(0, 40)
  let eps = 0.008, S: Stroke[]
  do { S = strokes.map((s) => simplify(s, eps)); eps *= 1.35 } while (S.reduce((n, s) => n + s.length, 0) > MAX_POINTS && eps < 20)
  const [w, h] = pageSize(d.portrait), out = [1, (d.portrait ? 128 : 0) | S.length], q = (v: number) => Math.round(clamp(v) * 4095)
  for (const s of S) { out.push(s.length); for (const p of s) { const a = q(p.x / w + 0.5), b = q(p.y / h + 0.5); out.push(a >> 4, ((a & 15) << 4) | (b >> 8), b & 255) } }
  return Uint8Array.from(out)
}
export function unpack(b: Uint8Array): Drawing | null {
  if (b[0] !== 1 || b.length < 3) return null
  const portrait = !!(b[1]! & 128), n = b[1]! & 127, [w, h] = pageSize(portrait), strokes: Stroke[] = []; let o = 2
  for (let k = 0; k < n; k++) {
    const m = b[o++]; if (!m || o + m * 3 > b.length) return null
    const s: Stroke = []
    for (let i = 0; i < m; i++, o += 3) s.push({ x: (((b[o]! << 4) | (b[o + 1]! >> 4)) / 4095 - 0.5) * w, y: ((((b[o + 1]! & 15) << 8) | b[o + 2]!) / 4095 - 0.5) * h })
    strokes.push(s)
  }
  return strokes.length ? { portrait, strokes } : null
}
export const toCode = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export function fromCode(s: string): Uint8Array | null { try { return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) } catch { return null } }

/** What is kept of a world that is sent to someone: its seed and its strokes on a 12-bit grid. The same numbers as in the link code, so nothing is lost. */
export function toSaved(b: Uint8Array): Saved {
  const drawingData: number[][] = []; let o = 2
  for (let k = 0; k < (b[1]! & 127); k++) { const m = b[o++]!, s: number[] = []; for (let i = 0; i < m; i++, o += 3) s.push((b[o]! << 4) | (b[o + 1]! >> 4), ((b[o + 1]! & 15) << 8) | b[o + 2]!); drawingData.push(s) }
  return { planetSeed: String(hash(b)), drawingData, planetConfig: { portrait: !!(b[1]! & 128) }, worldVersion: VERSION }
}
/** Back to the very bytes the world was first grown from. */
export function fromSaved(v: unknown): { bytes: Uint8Array; seed: number } | null {
  const s = checkWorld(v); if (!s) return null
  const out = [1, (s.planetConfig.portrait ? 128 : 0) | s.drawingData.length]
  for (const l of s.drawingData) { out.push(l.length / 2); for (let i = 0; i < l.length; i += 2) { const a = Math.min(l[i]!, GRID), b = Math.min(l[i + 1]!, GRID); out.push(a >> 4, ((a & 15) << 4) | (b >> 8), b & 255) } }
  return { bytes: Uint8Array.from(out), seed: +s.planetSeed }
}

const FINE = 0.03, MOST = 1800
export function trace(d: Drawing): Path {
  // an enormous scribble gets coarser points instead of a slower phone
  const STEP = Math.max(FINE, d.strokes.reduce((n, s) => n + strokeLength(s), 0) / MOST)
  const pts: V2[] = [], starts: number[] = [], corners: number[] = []; let length = 0
  for (const raw of d.strokes) {
    const L = strokeLength(raw), n = Math.max(1, Math.round(L / STEP)), s: V2[] = []; let k = 0, at = 0
    for (let i = 0; i <= n; i++) {
      const want = (L * i) / n
      while (k < raw.length - 2 && at + dist(raw[k]!, raw[k + 1]!) < want) { at += dist(raw[k]!, raw[k + 1]!); k++ }
      const a = raw[k]!, b = raw[Math.min(k + 1, raw.length - 1)]!, l = dist(a, b), t = l ? clamp((want - at) / l) : 0
      s.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    }
    // corners stay corners; everything else loses its jitter
    const turn = (i: number, w: number) => { const a = s[Math.max(0, i - w)]!, b = s[i]!, c = s[Math.min(s.length - 1, i + w)]!; if (i < 2 || i > s.length - 3) return 0; const u = Math.atan2(b.y - a.y, b.x - a.x), v = Math.atan2(c.y - b.y, c.x - b.x); let q = v - u; q = Math.atan2(Math.sin(q), Math.cos(q)); return Math.abs(q) }
    const T = s.map((_, i) => turn(i, 5)), sharp = T.map((t, i) => t > 62 * RAD && T.slice(Math.max(0, i - 5), i + 6).every((o) => o <= t))
    T.forEach((_, i) => { if (sharp[i] && !(corners.length && corners.at(-1)! >= pts.length && i + pts.length - corners.at(-1)! < 5)) corners.push(pts.length + i) })
    for (let pass = 0; pass < 3; pass++) { const c = s.map((p) => ({ ...p })); for (let i = 1; i < s.length - 1; i++) if (!sharp[i]) s[i] = { x: (c[i - 1]!.x + 2 * c[i]!.x + c[i + 1]!.x) / 4, y: (c[i - 1]!.y + 2 * c[i]!.y + c[i + 1]!.y) / 4 } }
    starts.push(pts.length); pts.push(...s); length += L
  }
  const path: Path = { portrait: d.portrait, pts, starts, step: STEP, length, loops: [], corners }
  path.loops = findLoops(path)
  return path
}

const crossing = (a: V2, b: V2, c: V2, d: V2) => { const o = (p: V2, q: V2, r: V2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0 }
function crossings(p: Path): [number, number][] {
  const out: [number, number][] = [], P = p.pts, k = P.length > 500 ? 2 : 1, S = new Set(p.starts)
  for (let i = 0; i + k < P.length; i += k) for (let j = i + 2 * k; j + k < P.length; j += k) {
    if (Math.abs(P[i]!.x - P[j]!.x) > 0.13 || Math.abs(P[i]!.y - P[j]!.y) > 0.13 || S.has(i + 1) || S.has(j + 1)) continue
    if (crossing(P[i]!, P[i + k]!, P[j]!, P[j + k]!)) { out.push([i, j]); if (out.length > 400) return out }
  }
  return out
}
function findLoops(p: Path): Loop[] {
  const P = p.pts, STEP = p.step, cand: [number, number][] = crossings(p)
  // a shape that nearly closes on itself counts too
  p.starts.forEach((a, k) => { const b = (p.starts[k + 1] ?? P.length) - 1; if (b - a > 14 && dist(P[a]!, P[b]!) < Math.max(0.22, (b - a) * STEP * 0.12)) cand.push([a, b]) })
  const L: Loop[] = []
  for (const [i, j] of cand) {
    const n = j - i; if (n * STEP < 0.45) continue
    let A = 0, x = 0, y = 0
    for (let k = i; k < j; k++) { const a = P[k]!, b = P[k + 1]!, c = a.x * b.y - b.x * a.y; A += c; x += (a.x + b.x) * c; y += (a.y + b.y) * c }
    { const a = P[j]!, b = P[i]!, c = a.x * b.y - b.x * a.y; A += c; x += (a.x + b.x) * c; y += (a.y + b.y) * c }
    if (Math.abs(A) / 2 < 0.02) continue
    const cx = x / (3 * A), cy = y / (3 * A); let r = 9
    for (let k = i; k <= j; k += 2) r = Math.min(r, Math.hypot(P[k]!.x - cx, P[k]!.y - cy))
    if (r > 0.09) L.push({ i, j, x: cx, y: cy, r })
  }
  L.sort((a, b) => b.r - a.r)
  const out: Loop[] = []; for (const l of L) if (out.length < 5 && out.every((o) => Math.hypot(o.x - l.x, o.y - l.y) > o.r + l.r * 0.6)) out.push(l)
  return out
}

function isHeart(p: Path): boolean {
  const P = p.pts; if (P.length < 30) return false
  const xs = P.map((q) => q.x), ys = P.map((q) => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0
  if (w < 0.3 || h < 0.3 || w / h > 2 || h / w > 2 || p.length > 5.5 * Math.max(w, h)) return false
  if (dist(P[0]!, P.at(-1)!) > 0.28 * Math.max(w, h)) return false
  const span = (f: number) => { const row = P.filter((q) => Math.abs(q.y - (y0 + h * f)) < h * 0.05).map((q) => q.x); return row.length ? (Math.max(...row) - Math.min(...row)) / w : 0 }
  const top = (f: number, r = 0.07) => { const c = P.filter((q) => Math.abs(q.x - (x0 + w * f)) < w * r).map((q) => q.y); return c.length ? (Math.max(...c) - y0) / h : 0 }
  const low = P.reduce((a, b) => (b.y < a.y ? b : a))
  const notch = Math.min(top(0.44, 0.045), top(0.5, 0.045), top(0.56, 0.045)), lobes = Math.min(Math.max(top(0.2), top(0.27)), Math.max(top(0.73), top(0.8)))
  return notch > 0 && lobes - notch > 0.065 && lobes > 0.85 && Math.abs((low.x - x0) / w - 0.5) < 0.2 && span(0.12) < 0.5 && span(0.7) > 0.8
}

export function read(p: Path, bytes: ArrayLike<number>): Traits {
  const P = p.pts, starts = new Set(p.starts), xs = P.map((q) => q.x), ys = P.map((q) => q.y), [w, h] = pageSize(p.portrait)
  let bend = 0
  for (let i = 3; i < P.length - 3; i += 3) { if (starts.has(i) || starts.has(i + 1) || starts.has(i + 2) || starts.has(i + 3)) continue; const a = P[i - 3]!, b = P[i]!, c = P[i + 3]!; const u = Math.atan2(b.y - a.y, b.x - a.x), v = Math.atan2(c.y - b.y, c.x - b.x); bend += Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) }
  const cells = new Set(P.map((q) => `${Math.floor((q.x / w + 0.5) * 12)},${Math.floor((q.y / h + 0.5) * 12)}`)), cx = xs.reduce((a, b) => a + b, 0) / P.length
  const near = P.filter((_, i) => i % 4 === 0), sym = near.filter((q) => near.some((o) => Math.hypot(2 * cx - q.x - o.x, q.y - o.y) < 0.14)).length / near.length
  const X = crossings(p).length, sharp = p.corners.length, L = p.length, heart = isHeart(p), loops = heart ? 0 : p.loops.length, curvature = bend / Math.max(L, 0.6)
  const dense = clamp((cells.size / 144 - 0.16) / 0.22) * clamp((L - 7) / 9) + clamp((X - 9) / 24), minimal = clamp((1.7 - L) / 1.1)
  const peaks = clamp((sharp - 1) / 5), lakes = clamp(loops / 1.6), river = clamp((curvature - 0.7) / 2.2) * (1 - peaks * 0.7)
  return {
    seed: hash(bytes), length: L, curvature, sharp, loops, crossings: X, spreadX: (Math.max(...xs) - Math.min(...xs)) / w, spreadY: (Math.max(...ys) - Math.min(...ys)) / h, coverage: cells.size / 144, symmetry: sym, heart,
    meadow: clamp(1 - Math.max(peaks, river * 0.8, lakes * 0.5, clamp(dense))), river, peaks, lakes, forest: clamp(dense), minimal,
  }
}

/** For a visitor who only taps: a small wandering line with one loop in it, around that point. */
export function littleJourney(at: V2, portrait: boolean): Stroke {
  const [w, h] = pageSize(portrait), W = w * 0.62, cx = clamp(at.x, -w / 2 + W / 2 + 0.25, w / 2 - W / 2 - 0.25), cy = clamp(at.y, -h / 2 + 0.6, h / 2 - 1.5), s: Stroke = []
  for (let i = 0; i <= 90; i++) { const t = i / 90, l = clamp((t - 0.42) / 0.24), a = l * Math.PI * 2, r = 0.26; s.push({ x: cx + (t - 0.5) * W - (l > 0 && l < 1 ? 0 : 0) + r * Math.sin(a) - 0.0 * l, y: cy + 0.17 * Math.sin(t * 9 + 0.6) + r * (1 - Math.cos(a)) }) }
  return s
}
