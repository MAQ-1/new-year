import * as THREE from 'three'
import { arc, clamp, mix, smooth, spring } from '../core/math.ts'
import { paper } from '../core/materials.ts'

type P3 = readonly [number, number, number]
/** Loose triangles whose corners are worked out again every frame. Few enough that this costs next to nothing. */
class Cards {
  mesh: THREE.Mesh; private p: Float32Array; private c: Float32Array; private n = 0; private col = new THREE.Color(); private painted = false
  constructor(max: number, key: string) {
    this.p = new Float32Array(max * 9); this.c = new Float32Array(max * 9); const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.c, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(max * 9).fill(0.577), 3))
    this.mesh = new THREE.Mesh(g, paper({ double: true, grain: 3, key })); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false
  }
  start() { this.n = 0 }
  tri(a: P3, b: P3, c: P3, color: string) { const k = this.n * 9; this.p.set(a, k); this.p.set(b, k + 3); this.p.set(c, k + 6); if (!this.painted) { this.col.set(color); for (let i = 0; i < 9; i += 3) this.col.toArray(this.c, k + i) } this.n++ }
  quad(a: P3, b: P3, c: P3, d: P3, color: string) { this.tri(a, b, c, color); this.tri(a, c, d, color) }
  end() { const g = this.mesh.geometry; g.setDrawRange(0, this.n * 3); g.getAttribute('position').needsUpdate = true; if (!this.painted) { this.painted = true; g.getAttribute('color').needsUpdate = true } }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose() }
}

/** Half length and half width of the sheet the airplane is folded from. The bridge starts out as the same sheet. */
export const LEAF: [number, number] = [0.27, 0.17]
const CREAM = '#FBF3E2', SHADE = '#EFE3CB', RED = '#CE7155', BLUE = '#5A94B0'

/** A dart folded from one sheet: `open` 0 is the airplane, 1 the flat sheet again. */
export class Airplane {
  private k = new Cards(16, 'dart'); mesh = this.k.mesh
  shape(open: number) {
    const [a, b] = LEAF, e = smooth(0, 1, open), k = this.k; k.start()
    for (const s of [1, -1]) {
      // each corner: where it is in the airplane, where it is in the sheet, and how far it swings out on the way
      const at = (f: P3, u: P3, swing = 0): P3 => [mix(f[0], u[0], e), mix(f[1], u[1], e) + swing * arc(open), mix(f[2], u[2], e) * s]
      const nose = at([a, 0, 0], [a, 0, 0]), keel = at([-a, -0.075, 0], [-a, 0, 0]), wing = at([-a, 0.012, 0.014], [-a, 0, b * 0.36]), tip = at([-a, 0.045, 0.155], [-a, 0, b]), edge = at([-a * 0.25, 0.028, 0.088], [a - b * 0.9, 0, b]), flap = at([-a * 0.1, 0.022, 0.018], [a, 0, b], 0.12)
      k.quad(nose, keel, wing, wing, s > 0 ? SHADE : CREAM); k.tri(nose, wing, edge, CREAM); k.tri(wing, tip, edge, CREAM); k.tri(nose, edge, flap, s > 0 ? RED : BLUE)
    }
    k.end()
  }
  dispose() { this.k.dispose() }
}

const PANELS = 26, FLAGS = [RED, '#EBC366', BLUE, '#E6AA9E', '#91A77B']
export type Ends = { a: THREE.Vector3; b: THREE.Vector3; arch: number }
/** One long strip, pleated like a concertina. It pulls out from the middle to both planets, then its railings stand up. */
export class Bridge {
  private k = new Cards(PANELS * 26, 'span'); mesh = this.k.mesh; ends: Ends = { a: new THREE.Vector3(), b: new THREE.Vector3(1, 0, 0), arch: 0.2 }
  length = 1; private table: number[] = []
  /** Bounce after landing and under footsteps, set by the meeting. */
  give = 0; loads: number[] = []
  set(e: Ends) { this.ends = e; this.table = [0]; let l = 0, q = this.at(0, true); for (let i = 1; i <= 80; i++) { const p = this.at(i / 80, true); l += Math.hypot(p[0] - q[0], p[1] - q[1]); this.table.push(l); q = p } this.length = l }
  /** The walking line, 0..1. Between planets at different heights it is two flights with a level landing in the middle. */
  at(s: number, still = false): [number, number, number] {
    const { a, b, arch } = this.ends, t = clamp(s), climb = t - (0.88 * Math.sin(t * Math.PI * 4)) / (Math.PI * 4); let y = mix(a.y, b.y, climb) + arch * Math.sin(t * Math.PI)
    if (!still) { y += this.give * Math.sin(t * Math.PI); for (const l of this.loads) y -= 0.013 * Math.exp(-(((t - l) / 0.13) ** 2)) * Math.sin(t * Math.PI) }
    return [mix(a.x, b.x, t), y, mix(a.z, b.z, t)]
  }
  /** Fraction of the span after walking `d` along it. */
  along(d: number) { const T = this.table; let i = 1; while (i < 80 && T[i]! < d) i++; return (i - 1 + clamp((d - T[i - 1]!) / (T[i]! - T[i - 1]! || 1))) / 80 }
  /** `out` 0..1 how far it is pulled out, `pleat` 0..1 how sharp the folds are, `rail` 0..1 the railings. */
  shape(out: number, pleat: number, rail: number, time: number) {
    const K = this.k, W = LEAF[1], panel = this.length / PANELS, first = (LEAF[0] * 2) / this.length, ext = mix(first, 1, out), span = panel * ext, h = Math.sqrt(Math.max(0, (panel * 1.012) ** 2 - span ** 2)) * pleat; K.start()
    const base = Array.from({ length: PANELS + 1 }, (_, i) => { const s = 0.5 + (i / PANELS - 0.5) * ext, p = this.at(s), far = Math.abs(2 * i / PANELS - 1), curl = 0.2 * (1 - out) * out * 4 * far ** 3; p[1] += (i % 2 ? 0.5 : -0.5) * h + curl; return p })
    const L = (p: P3, z: number, y = 0): P3 => [p[0], p[1] + y, p[2] + z], pop = (i: number) => spring(clamp((rail * 1.6 - Math.abs(2 * i / PANELS - 1) * 0.6) / 1), 1.2), airmail = [RED, CREAM, BLUE, CREAM]
    for (let i = 0; i < PANELS; i++) {
      const p = base[i]!, q = base[i + 1]!, c = i % 2 ? CREAM : SHADE, m = airmail[i % 4]!, w = W - 0.035
      K.quad(L(p, -w), L(p, w), L(q, w), L(q, -w), c)
      // a striped border, like an airmail envelope
      K.quad(L(p, w), L(p, W), L(q, W), L(q, w), m); K.quad(L(p, -W), L(p, -w), L(q, -w), L(q, -W), m)
      K.quad(L(p, W), L(p, W, -0.022), L(q, W, -0.022), L(q, W), m); K.quad(L(p, -W), L(p, -W, -0.022), L(q, -W, -0.022), L(q, -W), m)
    }
    const post = (p: P3, z: number, tall: number) => { const t = 0.0085; K.quad([p[0] - t, p[1] - 0.02, p[2] + z], [p[0] + t, p[1] - 0.02, p[2] + z], [p[0] + t, p[1] + tall, p[2] + z], [p[0] - t, p[1] + tall, p[2] + z], '#B08358'); K.quad([p[0], p[1] - 0.02, p[2] + z - t], [p[0], p[1] - 0.02, p[2] + z + t], [p[0], p[1] + tall, p[2] + z + t], [p[0], p[1] + tall, p[2] + z - t], '#9A7049') }
    for (const [z, tall] of [[-W + 0.012, 0.2], [W - 0.012, 0.062]] as const) {
      for (let i = 0; i <= PANELS; i += 2) post(base[i]!, z, tall * Math.max(0.0001, pop(i)))
      for (let i = 0; i < PANELS; i += 2) {
        const a = base[i]!, b = base[i + 2]!, ha = tall * pop(i), hb = tall * pop(i + 2), sag = 0.022, mid: P3 = [(a[0] + b[0]) / 2, (a[1] + ha + b[1] + hb) / 2 - sag * Math.min(1, ha * 9), a[2] + z], A: P3 = [a[0], a[1] + ha, a[2] + z], B: P3 = [b[0], b[1] + hb, b[2] + z], d = 0.007 * Math.min(1, rail * 2), dn = (p: P3): P3 => [p[0], p[1] - d, p[2]]
        K.quad(dn(A), dn(mid), mid, A, '#C98A5A'); K.quad(dn(mid), dn(B), B, mid, '#C98A5A')
        if (z < 0) { const f = Math.min(1, pop(i)) * smooth(0.5, 1, rail), sway = 0.014 * Math.sin(time * 2.6 + i * 0.8); for (const u of [0, 1]) { const p = u ? mid : A, q = u ? B : mid, l = mix(0.12, 0.2, u), r = 1 - mix(0.12, 0.2, 1 - u), x: P3 = [mix(p[0], q[0], l), mix(p[1], q[1], l) - 0.005, p[2] + 0.002], y: P3 = [mix(p[0], q[0], r), mix(p[1], q[1], r) - 0.005, p[2] + 0.002]; K.tri(x, y, [(x[0] + y[0]) / 2 + sway * f, (x[1] + y[1]) / 2 - 0.075 * f, p[2] + 0.004 + sway * f], FLAGS[(i + u) % 5]!) } }
      }
    }
    K.end()
  }
  dispose() { this.k.dispose() }
}
