import * as THREE from 'three'
import { paper } from '../core/materials.ts'
import { card, merge, move, tint } from '../core/shape.ts'
import { type V2, clamp, damp, mix } from '../core/math.ts'

/** Everything Pip can do, as numbers. Lengths are in Pip-heights (feet at 0, top of the head near 1). */
export type Pose = {
  /** body: hop height, squash (-1 flat .. 1 tall), lean forward in radians */
  up: number; squash: number; lean: number; hipX: number
  footA: V2; footB: V2; toeA: number; toeB: number
  /** upper and lower arm angles from hanging down, positive is forward */
  armA: [number, number]; armB: [number, number]
  head: number; lookX: number; lookY: number
  eyes: number; brow: number; browTilt: number; mouth: Mouth; blush: number
  /** scarf pull: -1 trails far behind, 0 hangs */
  wind: number; prop: Prop; propOpen: number; pack: number
  /** stretches the arms a little, for holding someone */
  reach: number
}
export type Mouth = 'smile' | 'grin' | 'oh' | 'wobble' | 'flat'
export type Prop = 'none' | 'map' | 'flag' | 'letter' | 'plane'
/** Scarf colours: band, knot, long tail, short tail. When two Pips meet, this tells them apart. */
const SCARF = { terracotta: ['#CB5C45', '#B94C38', '#CE6148', '#B94C38'], ocean: ['#5A94B0', '#447C99', '#629DBA', '#447C99'] } as const
export const rest = (): Pose => ({ up: 0, squash: 0, lean: 0, hipX: 0, footA: { x: 0.07, y: 0 }, footB: { x: -0.07, y: 0 }, toeA: 0, toeB: 0, armA: [0.12, 0.2], armB: [-0.1, 0.18], head: 0, lookX: 0.35, lookY: 0, eyes: 1, brow: 0, browTilt: 0, mouth: 'smile', blush: 0.6, wind: 0.15, prop: 'none', propOpen: 1, pack: 0, reach: 0 })

const THIGH = 0.125, HIP = 0.235, ARM = 0.118, INK = '#3b342e', CREAM = '#F7EEDC', CREAM2 = '#EADDC4'
const blob = (rx: number, ry: number, wob = 0.02, seed = 1, n = 40, f: (a: number) => number = () => 1) => new THREE.Shape(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = f(a) * (1 + wob * (Math.sin(a * 3 + seed) + 0.6 * Math.sin(a * 5 + seed * 2.7))); return new THREE.Vector2(Math.cos(a) * rx * k, Math.sin(a) * ry * k) }))
/** A pencil outline just inside the cut edge, a little unsteady, like someone drew first and cut after. */
function outline(s: THREE.Shape, z: number, w = 0.0075, inset = 0.012, seed = 1): THREE.BufferGeometry {
  const p = s.getPoints(12); if (p[0]!.distanceTo(p.at(-1)!) < 1e-4) p.pop(); const n = p.length, pos: number[] = [], ccw = THREE.ShapeUtils.area(p) > 0 ? 1 : -1
  const at = (i: number) => p[((i % n) + n) % n]!, nor = (i: number) => { const a = at(i - 1), b = at(i + 1), l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return new THREE.Vector2((-(b.y - a.y) / l) * ccw, ((b.x - a.x) / l) * ccw) }
  const ring = Array.from({ length: n }, (_, i) => { const q = at(i), m = nor(i), k = w * (0.75 + 0.45 * Math.sin(i * 0.9 + seed) * Math.sin(i * 0.37 + seed * 2)), o = inset + 0.0025 * Math.sin(i * 0.61 + seed); return [q.x + m.x * o, q.y + m.y * o, q.x + m.x * (o + k), q.y + m.y * (o + k)] as const })
  for (let i = 0; i < n; i++) { const a = ring[i]!, b = ring[(i + 1) % n]!, t = ccw > 0 ? [a[0], a[1], b[0], b[1], a[2], a[3], b[0], b[1], b[2], b[3], a[2], a[3]] : [a[0], a[1], a[2], a[3], b[0], b[1], b[0], b[1], a[2], a[3], b[2], b[3]]; for (let k = 0; k < 12; k += 2) pos.push(t[k]!, t[k + 1]!, z) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return tint(g, INK)
}
const cut = (s: THREE.Shape, color: string, depth = 0.026, seed = 1, line = true) => { const g = tint(card(s, depth, 0.005, 8), color); return line ? merge([g, outline(s, depth / 2 + 0.0012, depth < 0.025 ? 0.0052 : 0.0075, 0.008, seed)]) : g }
/** A stroke of ink with round ends. */
function stroke(pts: [number, number][], w: number, z = 0, color = INK) { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], z))), g = new THREE.TubeGeometry(c, 14, w / 2, 6); g.scale(1, 1, 1); return tint(g, color) }
const limb = (len: number, w0: number, w1: number, seed: number) => { const s = new THREE.Shape(), n = 6, L: [number, number][] = [], R: [number, number][] = []; for (let i = 0; i <= n; i++) { const t = i / n, w = mix(w0, w1, t) * (1 + 0.06 * Math.sin(i * 2.1 + seed)) / 2; L.push([-w, -t * len]); R.push([w, -t * len]) } s.setFromPoints([...L, [0, -len - w1 * 0.42] as [number, number], ...R.reverse(), [0, w0 * 0.4] as [number, number]].map((p) => new THREE.Vector2(p[0], p[1]))); return s }

const TAIL = 7
/** A paper puppet: layered card, a rig of two-bone limbs, a drawn face and a scarf that never quite keeps up. */
/** A reflector card for the star: Pip never goes grey when the light is behind. */
const LIT = 'outgoingLight=mix(outgoingLight,max(outgoingLight,diffuseColor.rgb*vec3(.93,.90,.85)),.72);'
export class Pip {
  group = new THREE.Group()
  /** flips like a turned card when changing direction */
  body = new THREE.Group()
  private torso = new THREE.Group(); private headG = new THREE.Group(); private face = new THREE.Group()
  private legs: [THREE.Group, THREE.Group][] = []; private arms: [THREE.Group, THREE.Group][] = []; private hand = new THREE.Group()
  private eyeG: THREE.Object3D[] = []; private brows: THREE.Object3D[] = []; private mouths = {} as Record<Mouth, THREE.Object3D>; private cheeks: THREE.Mesh
  private packG = new THREE.Group(); private tails: { g: THREE.BufferGeometry; a: number[]; v: number[]; len: number; w: number; phase: number }[] = []
  props = {} as Record<Exclude<Prop, 'none'>, THREE.Object3D>
  facing = 1; private turned = 1; private blink = 2; private lastX = 0; private lastY = 0; private drag = 0; private clock = 0
  hit: THREE.Mesh

  constructor(scarf: keyof typeof SCARF = 'terracotta') {
    const tone = SCARF[scarf], mat = paper({ grain: 7, key: 'pip', late: LIT }), thick = paper({ grain: 7, key: 'pip', double: true, late: LIT }), mesh = (g: THREE.BufferGeometry, p: THREE.Object3D, z = 0, m = mat) => { const o = new THREE.Mesh(g, m); o.position.z = z; o.castShadow = true; o.receiveShadow = true; p.add(o); return o }
    this.group.add(this.body); this.body.add(this.torso)
    // legs: thigh, shin with a little folded boot
    for (const side of [1, -1]) {
      const hip = new THREE.Group(), knee = new THREE.Group(); mesh(cut(limb(THIGH, 0.085, 0.072, side), side > 0 ? CREAM : CREAM2, 0.024, 2 + side), hip); mesh(cut(limb(THIGH - 0.03, 0.072, 0.06, side + 3), side > 0 ? CREAM : CREAM2, 0.022, 4 + side), knee, 0.002)
      const boot = new THREE.Shape([[-0.036, 0.045], [0.034, 0.045], [0.04, 0.02], [0.088, 0.006], [0.094, -0.022], [-0.04, -0.022]].map((p) => new THREE.Vector2(p[0], p[1]))); const b = new THREE.Group(); mesh(cut(boot, side > 0 ? '#8a6244' : '#745239', 0.034, 5), b, 0.004); b.position.y = -(THIGH - 0.022); b.name = 'boot'; knee.add(b)
      knee.position.y = -THIGH; hip.add(knee); hip.position.set(side * 0.045, HIP, side * 0.024); this.body.add(hip); this.legs.push([hip, knee])
    }
    // body: a folded cone of paper, widest at the hem, with one centre crease
    const coat = new THREE.Shape([[-0.135, 0], [-0.142, 0.03], [-0.105, 0.2], [-0.066, 0.31], [0.066, 0.31], [0.105, 0.2], [0.142, 0.03], [0.135, 0], [0.05, -0.008], [-0.05, 0.006]].map((p) => new THREE.Vector2(p[0], p[1])))
    const b = card(coat, 0.05, 0.007, 4), bp = b.getAttribute('position'); for (let i = 0; i < bp.count; i++) if (bp.getZ(i) > 0) bp.setZ(i, bp.getZ(i) + 0.035 * (1 - Math.abs(bp.getX(i)) / 0.145)); b.computeVertexNormals()
    mesh(merge([tint(b, CREAM), outline(coat, 0.0285, 0.0075, 0.008, 3)]), this.torso); mesh(merge([stroke([[0.005, 0.03], [0.0, 0.12], [0.004, 0.25]], 0.005, 0.062), tint(move(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 10), 0.03, 0.1, 0.058, Math.PI / 2), '#CE7155'), tint(move(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 10), 0.028, 0.17, 0.058, Math.PI / 2), '#CE7155')]), this.torso)
    this.torso.position.y = HIP - 0.03
    // backpack: folded box, flap, button and strap
    const box = new THREE.Shape([[-0.075, 0], [0.07, 0.004], [0.078, 0.16], [0.03, 0.195], [-0.04, 0.192], [-0.082, 0.15]].map((p) => new THREE.Vector2(p[0], p[1]))), flap = new THREE.Shape([[-0.088, 0.13], [0.084, 0.135], [0.08, 0.168], [0.03, 0.2], [-0.04, 0.198], [-0.09, 0.16]].map((p) => new THREE.Vector2(p[0], p[1])))
    mesh(cut(box, '#7d9a74', 0.1, 6), this.packG); mesh(cut(flap, '#5c7a58', 0.112, 7), this.packG, 0.002); mesh(tint(move(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10), 0, 0.13, 0.062, Math.PI / 2), '#EBC366'), this.packG); mesh(tint(move(new THREE.CylinderGeometry(0.027, 0.027, 0.17, 12), -0.005, 0.215, 0, 0, Math.PI / 2, 0).rotateZ(0), '#73A7B4'), this.packG)
    this.packG.position.set(-0.115, 0.075, -0.045); this.torso.add(this.packG); mesh(stroke([[-0.07, 0.27], [-0.02, 0.2], [-0.06, 0.09]], 0.016, 0.05, '#5c7a58'), this.torso)
    // arms, the far one behind the body
    for (const side of [1, -1]) { const sh = new THREE.Group(), el = new THREE.Group(); mesh(cut(limb(ARM, 0.062, 0.052, side + 8), side > 0 ? CREAM : CREAM2, 0.022, 9 + side), sh); mesh(cut(limb(ARM - 0.01, 0.052, 0.058, side + 6), side > 0 ? CREAM : CREAM2, 0.022, 11 + side), el, 0.003); el.position.y = -ARM + 0.006; sh.add(el); sh.position.set(side * 0.03, 0.262, side > 0 ? 0.078 : -0.05); this.torso.add(sh); this.arms.push([sh, el]) }
    this.hand.position.y = -ARM + 0.005; this.arms[0]![1].add(this.hand)
    // head: a rounded, slightly squashed paper oval in two layers
    const skull = blob(0.232, 0.212, 0.012, 2, 48, (a) => 1 + 0.035 * Math.cos(2 * a)), hg = card(skull, 0.075, 0.014, 6), hp = hg.getAttribute('position'); for (let i = 0; i < hp.count; i++) { const r = Math.hypot(hp.getX(i) / 0.232, hp.getY(i) / 0.212); if (hp.getZ(i) > 0) hp.setZ(i, hp.getZ(i) + 0.0 * r) } hg.computeVertexNormals()
    mesh(merge([tint(hg, CREAM), outline(skull, 0.0385, 0.0085, 0.011, 4)]), this.headG); mesh(cut(blob(0.036, 0.046, 0.03, 5, 14), CREAM2, 0.03, 8), this.headG, -0.02).position.set(-0.224, -0.012, -0.02)
    // a folded tuft, so the silhouette is never just a circle
    mesh(cut(new THREE.Shape([[-0.045, -0.03], [-0.1, 0.03], [-0.125, 0.085], [-0.05, 0.055], [-0.03, 0.12], [0.02, 0.05], [0.052, 0.062], [0.05, -0.03]].map((p) => new THREE.Vector2(p[0], p[1]))), '#C98A5A', 0.02, 9), this.headG).position.set(-0.01, 0.205, -0.012)
    this.headG.add(this.face); this.face.position.z = 0.041
    for (const s of [-1, 1]) { const e = new THREE.Group(); mesh(tint(new THREE.SphereGeometry(0.0235, 14, 10).scale(1, 1.28, 0.35), '#241f1b'), e); mesh(tint(new THREE.SphereGeometry(0.0068, 8, 6).scale(1, 1, 0.5).translate(0.008, 0.012, 0.009), '#FFF9EC'), e); e.position.set(s * 0.078, 0.002, 0); this.face.add(e); this.eyeG.push(e); const w = new THREE.Group(); mesh(stroke([[-0.026, -0.004], [0, 0.006], [0.026, -0.004]], 0.0095, 0.002), w); w.position.set(s * 0.08, 0.062, 0); this.face.add(w); this.brows.push(w) }
    this.cheeks = mesh(merge([-1, 1].map((s) => tint(new THREE.CircleGeometry(0.031, 18).scale(1.15, 0.78, 1).translate(s * 0.137, -0.052, 0.0006), '#EDB3A0'))), this.face); this.cheeks.castShadow = false
    const M: Record<Mouth, THREE.BufferGeometry> = {
      smile: stroke([[-0.038, 0.007], [-0.018, -0.011], [0.018, -0.011], [0.038, 0.007]], 0.0095), flat: stroke([[-0.026, 0], [0, 0.002], [0.026, -0.002]], 0.0095), wobble: stroke([[-0.036, -0.004], [-0.018, 0.007], [0, -0.005], [0.018, 0.007], [0.036, -0.004]], 0.0095),
      grin: merge([tint(new THREE.ShapeGeometry(new THREE.Shape([[-0.046, 0.013], [0.046, 0.013], [0.036, -0.016], [0.016, -0.034], [-0.016, -0.034], [-0.036, -0.016]].map((p) => new THREE.Vector2(p[0], p[1])))), '#5a2f28'), tint(new THREE.ShapeGeometry(new THREE.Shape([[-0.024, -0.021], [0.024, -0.021], [0.014, -0.032], [-0.014, -0.032]].map((p) => new THREE.Vector2(p[0], p[1])))).translate(0, 0, 0.001), '#D98873')]), oh: tint(new THREE.CircleGeometry(0.0195, 16).scale(0.9, 1.15, 1), '#5a2f28') }
    for (const k of Object.keys(M) as Mouth[]) { const o = mesh(M[k], this.face); o.position.set(0, -0.068, 0.002); this.mouths[k] = o }
    this.headG.position.set(0.008, 0.49, 0.03); this.torso.add(this.headG)
    // scarf: a wrapped band and two loose tails
    const band = new THREE.Shape([[-0.115, 0.012], [-0.1, 0.05], [0, 0.034], [0.108, 0.052], [0.122, 0.012], [0.09, -0.03], [0, -0.046], [-0.09, -0.028]].map((p) => new THREE.Vector2(p[0], p[1])))
    mesh(cut(band, tone[0], 0.13, 12), this.torso).position.set(0, 0.302, 0.012); mesh(cut(blob(0.034, 0.03, 0.05, 3, 12), tone[1], 0.04, 13), this.torso).position.set(-0.078, 0.296, 0.082)
    for (const [len, w, z, c] of [[0.36, 0.07, 0.092, tone[2]], [0.27, 0.062, 0.078, tone[3]]] as const) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * 2 * 3), 3)); const col = new Float32Array(TAIL * 2 * 3), k = new THREE.Color(); for (let i = 0; i < TAIL; i++) { k.set(i === TAIL - 2 ? '#F2DCC0' : c); for (const j of [0, 1]) col.set([k.r, k.g, k.b], (i * 2 + j) * 3) } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const idx: number[] = []; for (let i = 0; i < TAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx); const o = mesh(g, this.torso, 0, thick); o.position.set(-0.085, 0.3, z); o.frustumCulled = false; this.tails.push({ g, a: Array(TAIL).fill(-Math.PI / 2), v: Array(TAIL).fill(0), len, w, phase: len * 20 }) }
    this.hit = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); this.hit.position.y = 0.5; this.group.add(this.hit)
    this.makeProps()
  }
  private makeProps() {
    const map = new THREE.Group(), m = paper({ grain: 5, double: true, key: 'pip' }), page = (x0: number, x1: number, z0: number, z1: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x0, -0.085, z0, x1, -0.085, z1, x1, 0.085, z1, x0, -0.085, z0, x1, 0.085, z1, x0, 0.085, z0], 3)); g.computeVertexNormals(); return tint(g, '#EBD9AE') }
    const sheet = new THREE.Mesh(merge([page(-0.13, -0.045, 0.02, 0), page(-0.045, 0.045, 0, 0.02), page(0.045, 0.13, 0.02, 0), stroke([[-0.1, -0.04], [-0.05, 0.03], [0.0, -0.03], [0.04, 0.035], [0.08, 0.0]], 0.008, 0.024, '#CA5545'), stroke([[0.07, 0.015], [0.1, -0.015]], 0.009, 0.026, '#48674E'), stroke([[0.07, -0.015], [0.1, 0.015]], 0.009, 0.026, '#48674E')]), m); sheet.castShadow = true; map.add(sheet); this.props.map = map
    const letter = new THREE.Group(), env = new THREE.Mesh(merge([tint(card(new THREE.Shape([[-0.12, -0.075], [0.12, -0.075], [0.12, 0.075], [-0.12, 0.075]].map((p) => new THREE.Vector2(p[0], p[1]))), 0.014, 0.003), '#FFF9EC'), stroke([[-0.115, 0.07], [-0.055, 0.028], [0, -0.01], [0.055, 0.028], [0.115, 0.07]], 0.006, 0.009, '#C8B28C'), tint(new THREE.CircleGeometry(0.02, 14).translate(0, -0.008, 0.013), '#CA5545')]), m); env.castShadow = true; letter.add(env); this.props.letter = letter
    const wing = (s: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0.15, 0, 0, -0.12, 0.02, 0, -0.12, 0.05, s * 0.1, 0.15, 0, 0, -0.12, -0.05, 0, -0.12, 0.02, 0], 3)); g.computeVertexNormals(); return tint(g, s > 0 ? '#FFF9EC' : '#EADDC4') }, plane = new THREE.Mesh(merge([wing(1), wing(-1), stroke([[-0.118, -0.05], [0, -0.026], [0.148, 0]], 0.006, 0.002, '#C8B28C')]), m); plane.castShadow = true; plane.rotation.z = 0.25; this.props.plane = new THREE.Group().add(plane)
    this.props.flag = new THREE.Group()
    for (const o of Object.values(this.props)) { o.visible = false; this.hand.add(o) }
  }

  private leg(i: number, foot: V2, toe: number, hipX: number, hipY: number) {
    const [hip, knee] = this.legs[i]!, side = i ? -1 : 1, hx = side * 0.045 + hipX, L = THIGH; let dx = foot.x - hx, dy = foot.y + 0.022 - hipY; const d = clamp(Math.hypot(dx, dy), 0.03, L * 2 - 0.002), k = Math.hypot(dx, dy) || 1; dx *= d / k; dy *= d / k
    const a = Math.atan2(dx, -dy), b = Math.acos(clamp(d / 2 / L, -1, 1)); hip.position.set(hx, hipY, side * 0.024); hip.rotation.z = a + b; knee.rotation.z = -2 * b; knee.children[1]!.rotation.z = -(a - b) + toe
  }
  /** Puts Pip into a pose. Secondary motion (scarf, blinking, flipping round) looks after itself. */
  apply(p: Pose, dt: number) {
    this.clock += dt; const s = p.squash, sy = 1 + s * 0.22, sx = 1 - s * 0.15, hipY = HIP * (1 + s * 0.3) - Math.max(0, -s) * 0.02
    this.turned = damp(this.turned, this.facing, 14, dt); const f = Math.abs(this.turned) < 0.06 ? 0.06 * (this.turned < 0 ? -1 : 1) : this.turned; this.body.scale.x = f
    this.body.position.y = p.up
    this.torso.position.set(p.hipX, hipY - 0.03, 0); this.torso.rotation.z = -p.lean; this.torso.scale.set(sx, sy, 1)
    this.leg(0, { x: p.footA.x, y: p.footA.y - 0 }, p.toeA, p.hipX, hipY); this.leg(1, p.footB, p.toeB, p.hipX, hipY)
    ;[p.armA, p.armB].forEach((a, i) => { const s = i ? -1 : 1, r = Math.abs(a[0]) / 2, out = Math.sin(Math.min(r, 1.57)) ** 2; this.arms[i]![0].scale.y = 1 + p.reach; this.arms[i]![0].rotation.z = a[0]; this.arms[i]![1].rotation.z = a[1]; this.arms[i]![0].position.set(s * 0.03 + Math.sign(a[0]) * 0.085 * out, 0.262 + 0.02 * out, mix(i ? -0.05 : 0.078, -0.012, clamp((r - 0.6) * 4))) })
    this.headG.rotation.z = p.head + p.lean * 0.45; this.headG.scale.set(1 / sx, 1 / sy * (1 + s * 0.06), 1)
    this.face.position.x = p.lookX * 0.075; this.face.position.y = 0.004 + p.lookY * 0.055; this.face.scale.x = 1 - Math.abs(p.lookX) * 0.1
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.4 + 2.8 * Math.abs(Math.sin(this.clock * 7.3)); const lid = this.blink < 0 ? Math.abs(this.blink + 0.065) / 0.065 : 1
    this.eyeG.forEach((e) => { e.scale.y = Math.max(0.09, Math.min(p.eyes, 1.35) * lid); e.scale.x = p.eyes > 1 ? 1 + (p.eyes - 1) * 0.5 : 1 }); this.brows.forEach((b, i) => { b.position.y = 0.062 + p.brow * 0.026; b.rotation.z = p.browTilt * (i ? -1 : 1) })
    for (const k of Object.keys(this.mouths) as Mouth[]) this.mouths[k]!.visible = k === p.mouth
    this.cheeks.scale.setScalar(0.7 + 0.45 * p.blush)
    this.packG.position.y = 0.075 + p.pack; this.packG.rotation.z = p.pack * 2.2
    for (const k of Object.keys(this.props) as (keyof Pip['props'])[]) { const o = this.props[k]!; o.visible = p.prop === k && p.propOpen > 0.02; if (o.visible) o.scale.setScalar(Math.min(1, p.propOpen)) }
    // scarf: each link chases the one before it, against wind, gravity and Pip's own movement
    const w = this.group.position, vx = (w.x - this.lastX) / Math.max(dt, 0.004), vy = (w.y + p.up * 0.4 - this.lastY) / Math.max(dt, 0.004); this.lastX = w.x; this.lastY = w.y + p.up * 0.4; this.drag = damp(this.drag, clamp(Math.hypot(vx, vy) * 0.5), 6, dt)
    const pull = clamp(p.wind + this.drag * 0.8), t = this.clock
    for (const T of this.tails) {
      const P = T.g.getAttribute('position') as THREE.BufferAttribute, want0 = mix(-1.75, -Math.PI + 0.12, pull) + p.lean * 0.6; let x = 0, y = 0
      for (let i = 0; i < TAIL; i++) { const flap = (0.1 + 0.32 * pull) * Math.sin(t * (4.5 + 4 * pull) - i * 0.85 + T.phase) * (i / TAIL), want = (i ? mix(T.a[i - 1]!, want0, 0.35) : want0) + flap; T.v[i]! += (want - T.a[i]!) * 190 * dt; T.v[i]! *= Math.exp(-13 * dt); T.a[i]! += clamp(T.v[i]! * dt, -0.4, 0.4)
        const a = T.a[i]!, nx = -Math.sin(a) * T.w * 0.5, ny = Math.cos(a) * T.w * 0.5, z = 0.012 * Math.sin(i * 1.1 + t * 3 + T.phase); P.setXYZ(i * 2, x + nx, y + ny, z); P.setXYZ(i * 2 + 1, x - nx, y - ny, z + 0.006); x += Math.cos(a) * (T.len / (TAIL - 1)); y += Math.sin(a) * (T.len / (TAIL - 1)) }
      P.needsUpdate = true; T.g.computeVertexNormals()
    }
  }
  turnNow() { this.turned = this.facing }
}

/** Mixes two poses. Expressions switch at the halfway point, as a face does. */
export function blend(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a; if (t >= 1) return b
  const o = {} as Record<string, unknown>
  for (const k of Object.keys(a) as (keyof Pose)[]) { const x = a[k], y = b[k]; o[k] = typeof x === 'number' ? mix(x, y as number, t) : Array.isArray(x) ? x.map((v, i) => mix(v, (y as number[])[i]!, t)) : typeof x === 'object' ? { x: mix(x.x, (y as V2).x, t), y: mix(x.y, (y as V2).y, t) } : t < 0.5 ? x : y }
  return o as Pose
}
