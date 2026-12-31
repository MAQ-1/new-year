// Simulates one sheet of paper crumpling into a ball and bakes it to public/data/crumple.bin(.gz).
// Run: node scripts/bake-crumple.mjs [preview.png]
// The sheet is 4 x 3 units, drawing side up. It cannot stretch, bends only along an irregular crease network,
// remembers its creases, and cannot pass through the desk or itself.
import { writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync, deflateSync } from 'node:zlib'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'

const W = 4, H = 3, FRAMES = 50, SUB = 60, ITER = 5, BALL = 0.74, SEED = 2027
// tuning knobs: how far facets are pushed in and out, how far they shear sideways, how hard the hands squeeze
const ROUGH = +(process.env.ROUGH ?? 0.3), SHEAR = +(process.env.SHEAR ?? 0.4), GRIP = +(process.env.GRIP ?? 0.09), OUT = process.env.OUT ?? 'public/data/crumple.bin'
let seed = SEED
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a + (b - a) * t

// ---- crease network: irregular Delaunay triangles, each split into 16 stiff little ones
const pts = []
const border = (n, f) => { for (let i = 0; i < n; i++) pts.push(f((i + (i ? (rnd() - 0.5) * 0.5 : 0)) / n)) }
border(12, (t) => [mix(-W / 2, W / 2, t), -H / 2]); border(9, (t) => [W / 2, mix(-H / 2, H / 2, t)])
border(12, (t) => [mix(W / 2, -W / 2, t), H / 2]); border(9, (t) => [-W / 2, mix(H / 2, -H / 2, t)])
const NB = pts.length
for (let tries = 0; tries < 9000; tries++) {
  const p = [(rnd() - 0.5) * (W - 0.24), (rnd() - 0.5) * (H - 0.24)], gap = 0.2 + 0.1 * Math.sin(p[0] * 2.1 + 1) * Math.cos(p[1] * 2.7)
  if (pts.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > gap)) pts.push(p)
}
function delaunay(P) {
  const S = [...P, [-50, -50], [50, -50], [0, 80]], n = P.length
  let T = [[n, n + 1, n + 2]]
  for (let i = 0; i < n; i++) {
    const [x, y] = S[i], edges = new Map(), keep = []
    for (const t of T) {
      const [a, b, c] = t.map((k) => S[k]), d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
      const A = a[0] ** 2 + a[1] ** 2, B = b[0] ** 2 + b[1] ** 2, C = c[0] ** 2 + c[1] ** 2
      const ux = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, uy = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d
      if ((x - ux) ** 2 + (y - uy) ** 2 < (a[0] - ux) ** 2 + (a[1] - uy) ** 2 - 1e-10) {
        for (const [p, q] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const k = p < q ? `${p},${q}` : `${q},${p}`; edges.set(k, edges.has(k) ? null : [p, q]) }
      } else keep.push(t)
    }
    T = keep
    for (const e of edges.values()) if (e) T.push([e[0], e[1], i])
  }
  return T.filter((t) => t.every((k) => k < n))
}
const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const coarse = delaunay(pts).map((t) => (area(...t.map((k) => pts[k])) < 0 ? [t[0], t[2], t[1]] : t)).filter((t) => Math.abs(area(...t.map((k) => pts[k]))) > 1e-4)

const SPLIT = 4, rest = [], tris = [], facet = [], crease = [], bump = [], key = new Map(), cb = pts.map(() => rnd() * 2 - 1), cs = pts.map(() => rnd() * 2 - 1), ct = pts.map(() => rnd() * 2 - 1), shearA = [], shearB = []
const vert = (t, i, j) => {
  const w = [SPLIT - i - j, i, j], id = t.map((v, k) => [v, w[k]]).filter((e) => e[1]).sort((a, b) => a[0] - b[0]).join('|')
  if (key.has(id)) return key.get(id)
  const p = [0, 1].map((c) => t.reduce((s, v, k) => s + (pts[v][c] * w[k]) / SPLIT, 0))
  rest.push(p); crease.push(w.some((x) => !x) ? 1 : 0); bump.push(t.reduce((s, v, k) => s + (cb[v] * w[k]) / SPLIT, 0)); shearA.push(t.reduce((s, v, k) => s + (cs[v] * w[k]) / SPLIT, 0)); shearB.push(t.reduce((s, v, k) => s + (ct[v] * w[k]) / SPLIT, 0)); key.set(id, rest.length - 1)
  return rest.length - 1
}
const hinge = new Map()
coarse.forEach((t, f) => {
  for (let i = 0; i < SPLIT; i++) for (let j = 0; j < SPLIT - i; j++) {
    tris.push([vert(t, i, j), vert(t, i + 1, j), vert(t, i, j + 1)]); facet.push(f)
    if (i + j < SPLIT - 1) { tris.push([vert(t, i + 1, j), vert(t, i + 1, j + 1), vert(t, i, j + 1)]); facet.push(f) }
  }
})
const N = rest.length
tris.forEach((t, k) => { for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], o = t[(e + 2) % 3], id = a < b ? `${a},${b}` : `${b},${a}`; if (!hinge.has(id)) hinge.set(id, { a, b, o: [], f: [] }); const h = hinge.get(id); h.o.push(o); h.f.push(facet[k]) } })
// ordered border loop, for the sheet's visible thickness
const next = new Map(); for (const t of tris) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3]; if (hinge.get(a < b ? `${a},${b}` : `${b},${a}`).o.length === 1) next.set(a, b) }
const loop = []; { const s = next.keys().next().value; let v = s; do { loop.push(v); v = next.get(v) } while (v !== s && loop.length < N) }
// deckled edge
for (const v of loop) { const p = rest[v], n = 0.011 * (Math.sin(p[0] * 17 + p[1] * 11) + rnd() - 0.5); if (Math.abs(Math.abs(p[0]) - W / 2) < 1e-6) p[0] += n; if (Math.abs(Math.abs(p[1]) - H / 2) < 1e-6) p[1] += n }

// ---- constraints
const link = [], bend = []
const len = (a, b) => { const p = rest[a][0] - rest[b][0], q = rest[a][1] - rest[b][1]; return Math.sqrt(p * p + q * q) }
for (const h of hinge.values()) { link.push([h.a, h.b, len(h.a, h.b)]); if (h.o.length === 2) { const soft = h.f[0] !== h.f[1]; bend.push([h.o[0], h.o[1], len(h.o[0], h.o[1]), soft]) } }
if (isMainThread) console.log(`${N} vertices, ${tris.length} triangles, ${coarse.length} facets, ${loop.length} on the border`)

// ---- where unseen hands would like the paper to be at time u
const rad = Math.PI / 180
export const wrapAngle = (rho) => 95 * rad * rho + 85 * rad * rho ** 6
const guide = (u) => {
  const kx = ss(0.14, 0.56, u) / 0.86 + 1e-4, k = ss(0.36, 0.76, u) / 0.86 + 1e-4, w = ss(0.36, 0.74, u), c = ss(0.66, 0.98, u), lift = ss(0.02, 0.15, u) * (1 - ss(0.17, 0.42, u))
  const R = mix(0.95, BALL, c), rough = 0.05 * ss(0.12, 0.6, u) + ROUGH * c, G = new Float64Array(N * 3); let low = 1e9
  for (let i = 0; i < N; i++) {
    const [x, y] = rest[i], s = Math.hypot(x, y), p = Math.atan2(y, x), rho = Math.min(1, (Math.abs(x / (W / 2)) ** 6 + Math.abs(y / (H / 2)) ** 6) ** (1 / 6))
    const cor = clamp((Math.abs(x) / (W / 2) + Math.abs(y) / (H / 2) - 1.25) / 0.75), up = lift * cor * cor
    const cyl = [Math.sin(kx * x) / kx * (1 - 0.0 * up), (Math.cos(kx * x) - 1) / kx + 0.62 * up, y * (1 - 0.06 * up)]
    const a = Math.min(Math.PI * 0.98, s * k), sph = [Math.sin(a) / k * Math.cos(p), (Math.cos(a) - 1) / k, Math.sin(a) / k * Math.sin(p)]
    const T = Math.max(0, wrapAngle(rho) + SHEAR * shearA[i] * ss(0, 0.3, rho)), p2 = p + SHEAR * 1.3 * shearB[i], r = R * (1 + rough * bump[i]), ball = [r * Math.sin(T) * Math.cos(p2), r * Math.cos(T) - R, r * Math.sin(T) * Math.sin(p2)]
    const q = c * 0.96
    for (let d = 0; d < 3; d++) G[i * 3 + d] = mix(mix(cyl[d], sph[d], w), ball[d], q)
    G[i * 3 + 1] += (1 - c) * rough * bump[i] * 0.9
    low = Math.min(low, G[i * 3 + 1])
  }
  for (let i = 0; i < N; i++) G[i * 3 + 1] += Math.max(0, 0.012 - low)
  return { G, pull: mix(0.0035, GRIP, ss(0.1, 0.9, u)), centre: [0, Math.max(0, 0.012 - low) - R, 0], core: c * BALL * 0.72 }
}

// ---- simulate
const x = new Float64Array(N * 3), prev = new Float64Array(N * 3)
rest.forEach((p, i) => { x[i * 3] = p[0]; x[i * 3 + 1] = 0.012; x[i * 3 + 2] = p[1] }); prev.set(x)
const pull2 = (a, b, L, k, only) => {
  const i = a * 3, j = b * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9
  if (only && d > L) return d
  const g = (0.5 * k * (d - L)) / d
  x[i] += dx * g; x[i + 1] += dy * g; x[i + 2] += dz * g; x[j] -= dx * g; x[j + 1] -= dy * g; x[j + 2] -= dz * g
  return d
}
const CELL = 0.06, GAP = 0.034
const contact = () => {
  const grid = new Map(), cell = (i) => [0, 1, 2].map((d) => Math.floor(x[i * 3 + d] / CELL))
  for (let i = 0; i < N; i++) { const [a, b, c] = cell(i), k = (a + 512) * 1048576 + (b + 512) * 1024 + c + 512; const g = grid.get(k); g ? g.push(i) : grid.set(k, [i]) }
  for (let i = 0; i < N; i++) { const [a, b, c] = cell(i)
    for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) { const g = grid.get((a + p + 512) * 1048576 + (b + q + 512) * 1024 + c + r + 512); if (g) for (const j of g) if (j > i && len(i, j) > 0.13) pull2(i, j, GAP, 0.7, true) } }
}
const frames = [Float32Array.from(x)]
if (isMainThread) for (let f = 1; f < FRAMES; f++) {
  for (let s = 0; s < SUB; s++) {
    const u = (f - 1 + (s + 1) / SUB) / (FRAMES - 1), { G, pull, centre, core } = guide(u)
    for (let i = 0; i < N * 3; i++) { const v = (x[i] - prev[i]) * 0.955; prev[i] = x[i]; x[i] += v + (G[i] - x[i]) * pull }
    for (let it = 0; it < ITER; it++) {
      for (const b of bend) { const d = pull2(b[0], b[1], b[2], b[3] ? 0.035 : 0.55, false); if (b[3] && it === 0 && d < b[2] * 0.93) b[2] += (d - b[2]) * 0.012 }
      for (const l of link) pull2(l[0], l[1], l[2], 1, false)
      if (it === ITER - 1 && u > 0.2) contact()
      for (let i = 0; i < N; i++) {
        if (x[i * 3 + 1] < 0.012) { x[i * 3 + 1] = 0.012 }
        if (core > 0.1) { const a = x[i * 3], b = x[i * 3 + 1] - centre[1], c = x[i * 3 + 2], d = Math.hypot(a, b, c) || 1e-6; if (d < core) { const g = (core / d - 1) * 0.5; x[i * 3] += a * g; x[i * 3 + 1] += b * g; x[i * 3 + 2] += c * g } }
      }
    }
  }
  frames.push(Float32Array.from(x))
}
if (isMainThread) { let worst = 0, sum = 0; for (const [a, b, L] of link) { const F = frames.at(-1), d = Math.hypot(F[a * 3] - F[b * 3], F[a * 3 + 1] - F[b * 3 + 1], F[a * 3 + 2] - F[b * 3 + 2]) / L; worst = Math.max(worst, Math.abs(d - 1)); sum += Math.abs(d - 1) }
console.log(`final stretch: mean ${(100 * sum / link.length).toFixed(2)}%, worst ${(100 * worst).toFixed(1)}%`) }

// ---- rasteriser shared by the occlusion bake and the preview
const raster = (F, dir, size, half, mid, shade) => {
  const z = new Float32Array(size * size).fill(-1e9), id = shade ? new Int32Array(size * size).fill(-1) : null
  const up = Math.abs(dir[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0], nrm = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l) }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const R = nrm(cr(up, dir)), U = cr(dir, R), P = new Float32Array(N * 3), s = size / 2 / half
  for (let i = 0; i < N; i++) { const a = F[i * 3] - mid[0], b = F[i * 3 + 1] - mid[1], c = F[i * 3 + 2] - mid[2]; P[i * 3] = (a * R[0] + b * R[1] + c * R[2]) * s + size / 2; P[i * 3 + 1] = size / 2 - (a * U[0] + b * U[1] + c * U[2]) * s; P[i * 3 + 2] = a * dir[0] + b * dir[1] + c * dir[2] }
  tris.forEach(([a, b, c], t) => {
    const ax = P[a * 3], ay = P[a * 3 + 1], bx = P[b * 3], by = P[b * 3 + 1], cx = P[c * 3], cy = P[c * 3 + 1], D = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(D) < 1e-6) return
    for (let py = Math.max(0, Math.floor(Math.min(ay, by, cy))); py <= Math.min(size - 1, Math.ceil(Math.max(ay, by, cy))); py++) for (let px = Math.max(0, Math.floor(Math.min(ax, bx, cx))); px <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx))); px++) {
      const X = px + 0.5, Y = py + 0.5, w1 = ((X - ax) * (cy - ay) - (Y - ay) * (cx - ax)) / D, w2 = ((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) / D; if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue
      const d = P[a * 3 + 2] * (1 - w1 - w2) + P[b * 3 + 2] * w1 + P[c * 3 + 2] * w2, k = py * size + px; if (d > z[k]) { z[k] = d; if (id) id[k] = t }
    }
  })
  return { z, id, P }
}
const normals = (F) => { const n = new Float32Array(N * 3); for (const [a, b, c] of tris) { const e = [0, 1, 2].map((d) => F[b * 3 + d] - F[a * 3 + d]), g = [0, 1, 2].map((d) => F[c * 3 + d] - F[a * 3 + d]), m = [g[1] * e[2] - g[2] * e[1], g[2] * e[0] - g[0] * e[2], g[0] * e[1] - g[1] * e[0]]; for (const v of [a, b, c]) for (let d = 0; d < 3; d++) n[v * 3 + d] += m[d] } for (let i = 0; i < N; i++) { const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1; for (let d = 0; d < 3; d++) n[i * 3 + d] /= l } return n }
const DIRS = 72, dirs = Array.from({ length: DIRS }, (_, i) => { const y = 1 - (2 * i + 1) / DIRS, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [r * Math.cos(a), y, r * Math.sin(a)] })
const occlusion = (F) => {
  const n = normals(F), hit = new Float32Array(N), all = new Float32Array(N), mid = [0, 0.5, 0], size = 200, half = 2.7, bias = 0.045
  for (const d of dirs) { const { z, P } = raster(F, d, size, half, mid); for (let i = 0; i < N; i++) { const c = n[i * 3] * d[0] + n[i * 3 + 1] * d[1] + n[i * 3 + 2] * d[2]; if (c <= 0.05) continue; all[i] += c; const px = clamp(Math.floor(P[i * 3]), 0, size - 1), py = clamp(Math.floor(P[i * 3 + 1]), 0, size - 1); if (z[py * size + px] < P[i * 3 + 2] + bias) hit[i] += c } }
  return Uint8Array.from(hit, (h, i) => 255 * clamp(h / (all[i] || 1)))
}
if (!isMainThread) { parentPort.postMessage(workerData.map(occlusion)); process.exit(0) }
// frames are independent, so the occlusion bake is shared between cores
const JOBS = Math.min(FRAMES, Math.max(1, Math.floor(availableParallelism() / +(process.env.SHARE ?? 2))))
const parts = await Promise.all(Array.from({ length: JOBS }, (_, j) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: frames.filter((_, f) => f % JOBS === j) }).on('message', ok).on('error', no))))
const ao = frames.map((_, f) => parts[f % JOBS][Math.floor(f / JOBS)])

// ---- write
const Q = 10000, head = new Uint32Array([0x57504c41, N, tris.length, FRAMES, loop.length])
const i16 = (n) => new Int16Array(n), R0 = i16(N * 2), idx = Uint16Array.from(tris.flat()), fc = Uint16Array.from(facet), lp = Uint16Array.from(loop), P = i16(N * 3 * FRAMES)
rest.forEach((p, i) => { R0[i * 2] = p[0] * Q; R0[i * 2 + 1] = p[1] * Q })
{ let last = new Int32Array(N * 3), v = new Int32Array(N * 3); frames.forEach((F, f) => { for (let d = 0; d < 3; d++) for (let i = 0; i < N; i++) { const q = Math.round(F[i * 3 + d] * Q / 4) * 1, o = i * 3 + d, dv = q - last[o]; P[f * N * 3 + d * N + i] = dv - v[o]; v[o] = dv; last[o] = q } }) }
const pack = (parts) => Buffer.concat(parts.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)))
// the flat page loads first and is tiny; the motion follows while the visitor draws
const sheet = gzipSync(pack([head, R0, idx, fc, lp, Uint8Array.from(crease)]), { level: 9 }), motion = gzipSync(pack([P, ...ao]), { level: 9 })
mkdirSync('public/data', { recursive: true }); writeFileSync(OUT.replace('crumple', 'sheet'), sheet); writeFileSync(OUT, motion)
console.log(`page ${(sheet.length / 1024).toFixed(0)} KB, motion ${(motion.length / 1024).toFixed(0)} KB`)

// ---- preview sheet
if (process.argv[2]) {
  const S = 300, cols = 5, pick = [4, 9, 14, 19, 24, 29, 34, 39, 44, 49], rows = 4, img = Buffer.alloc(S * cols * S * rows * 3, 200), nd = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l) }, L = nd([-0.6, 0.8, 0.1])
  pick.forEach((f, k) => [[0, 1, 0.25], [0.2, 0.45, 1]].forEach((view, m) => {
    const F = frames[f], n = normals(F), d = nd(view), half = f < 25 ? 2.3 : 1.35, { id, P: PP } = raster(F, d, S, half, [0, f < 25 ? 0.4 : 0.75, 0], true), ox = (k % cols) * S, oy = (Math.floor(k / cols) * 2 + m) * S
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) { const t = id[y * S + xx]; if (t < 0) continue; const [a, b, c] = tris[t], e = [0, 1, 2].map((q) => F[b * 3 + q] - F[a * 3 + q]), g = [0, 1, 2].map((q) => F[c * 3 + q] - F[a * 3 + q]); let q = nd([g[1] * e[2] - g[2] * e[1], g[2] * e[0] - g[0] * e[2], g[0] * e[1] - g[1] * e[0]]); const front = q[0] * d[0] + q[1] * d[1] + q[2] * d[2] > 0; if (!front) q = q.map((v) => -v)
      const o = front ? (ao[f][a] + ao[f][b] + ao[f][c]) / 765 : 0.55, lit = Math.min(1, (0.35 + 0.7 * Math.max(0, q[0] * L[0] + q[1] * L[1] + q[2] * L[2])) * (0.35 + 0.65 * o)), r = rest[a], ink = front && Math.abs(r[1] - 0.5 * Math.sin(r[0] * 3)) < 0.05, i = ((oy + y) * S * cols + ox + xx) * 3
      const col = ink ? [70, 60, 55] : front ? [245, 237, 220] : [225, 205, 180]; for (let h = 0; h < 3; h++) img[i + h] = col[h] * lit }
  }))
  const w = S * cols, h = S * rows, raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) img.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 }), crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8); o.writeUInt32BE(d.length); const e = Buffer.alloc(4); e.writeUInt32BE(crc(b)); return Buffer.concat([o.subarray(0, 4), b, e]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2
  writeFileSync(process.argv[2], Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
}
