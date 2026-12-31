import * as THREE from 'three'
import { SHAPES, type Shape } from './bodyShapes.ts'
import type { Solid } from './surfaceNets.ts'

/** Joints of a person, each listed under the joint that carries it. Offsets are in metres, facing +z. */
const SKELETON = {
  hips: [null, 0, 0, 0],
  spine: ['hips', 0, 0.1, 0],
  chest: ['spine', 0, 0.17, -0.005],
  neck: ['chest', 0, 0.27, -0.012],
  head: ['neck', 0, 0.085, 0.012],
  armL: ['chest', 0.175, 0.205, -0.01],
  foreL: ['armL', 0, -0.275, 0],
  handL: ['foreL', 0, -0.245, 0],
  armR: ['chest', -0.175, 0.205, -0.01],
  foreR: ['armR', 0, -0.275, 0],
  handR: ['foreR', 0, -0.245, 0],
  legL: ['hips', 0.09, -0.03, 0],
  shinL: ['legL', 0, -0.42, 0],
  footL: ['shinL', 0, -0.41, 0],
  legR: ['hips', -0.09, -0.03, 0],
  shinR: ['legR', 0, -0.42, 0],
  footR: ['shinR', 0, -0.41, 0],
} as const
export type Joint = keyof typeof SKELETON
export const JOINTS = Object.keys(SKELETON) as Joint[]
/** Joint angles in radians, x y z. Anything left out rests at zero. */
export type Pose = Partial<Record<Joint, [number, number, number]>> & { at?: [number, number, number]; turn?: number }

export const Skin = { Skin: 0, Cloth: 1, Trousers: 2, Shoe: 3, Hair: 4 } as const
export type Skin = (typeof Skin)[keyof typeof Skin]

const PARTS: [Joint, Shape, Skin][] = [
  ['head', 'head', Skin.Skin], ['head', 'hair', Skin.Hair], ['chest', 'chest', Skin.Cloth], ['spine', 'spine', Skin.Cloth], ['hips', 'hips', Skin.Trousers],
  ['armL', 'arm', Skin.Cloth], ['armR', 'arm', Skin.Cloth], ['foreL', 'fore', Skin.Cloth], ['foreR', 'fore', Skin.Cloth], ['handL', 'hand', Skin.Skin], ['handR', 'hand', Skin.Skin],
  ['legL', 'thigh', Skin.Trousers], ['legR', 'thigh', Skin.Trousers], ['shinL', 'shin', Skin.Trousers], ['shinR', 'shin', Skin.Trousers], ['footL', 'foot', Skin.Shoe], ['footR', 'foot', Skin.Shoe],
]
const cache: Partial<Record<Shape, THREE.BufferGeometry>> = {}
const keep = (k: Shape, s: Solid) => {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(s.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3))
  g.setIndex(new THREE.BufferAttribute(s.index, 1))
  return (cache[k] = g)
}
const sculpt = (k: Shape) => cache[k] ?? keep(k, SHAPES[k]())

/** Sculpts the body in the background, so the opening never drops a frame. Without workers it happens on first use. */
export const prepareBody = () => new Promise<void>((done) => {
  try {
    const w = new Worker(new URL('./sculptor.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ k: Shape; s: Solid } | null>) => {
      if (e.data) keep(e.data.k, e.data.s)
      else { w.terminate(); done() }
    }
    w.onerror = () => { w.terminate(); done() }
  } catch { done() }
})

const q = new THREE.Quaternion(), e = new THREE.Euler()

/** A jointed person. */
export class Figure {
  readonly root = new THREE.Group()
  readonly joints = {} as Record<Joint, THREE.Object3D>
  readonly meshes: { mesh: THREE.Mesh; skin: Skin; joint: Joint }[] = []
  constructor() {
    for (const j of JOINTS) {
      const [parent, x, y, z] = SKELETON[j]
      const o = new THREE.Object3D()
      o.position.set(x, y, z)
      ;(parent ? this.joints[parent] : this.root).add(o)
      this.joints[j] = o
    }
  }
  /** Gives the skeleton a body. */
  dress(material: (skin: Skin) => THREE.Material) {
    for (const [j, p, skin] of PARTS) {
      const m = new THREE.Mesh(sculpt(p), material(skin))
      // Left and right are the same casting, mirrored.
      if (j.endsWith('R')) m.scale.x = -1
      this.joints[j].add(m)
      this.meshes.push({ mesh: m, skin, joint: j })
    }
    return this
  }
  pose(p: Pose, weight = 1) {
    for (const j of JOINTS) {
      const a = p[j]
      q.setFromEuler(a ? e.set(a[0], a[1], a[2], 'YXZ') : e.set(0, 0, 0))
      if (weight >= 1) this.joints[j].quaternion.copy(q)
      else this.joints[j].quaternion.slerp(q, weight)
    }
    if (p.at) {
      if (weight >= 1) this.joints.hips.position.set(...p.at)
      else this.joints.hips.position.lerp(new THREE.Vector3(...p.at), weight)
    }
    return this
  }
  /** Adds a small rotation on top of the pose: breath, a glance, a shift of weight. */
  nudge(j: Joint, x: number, y = 0, z = 0) {
    this.joints[j].quaternion.multiply(q.setFromEuler(e.set(x, y, z, 'YXZ')))
  }
}

/** Points spread over the body's surface, each tied to the joint that moves it. Used for people made of loose characters. */
export const bodyPoints = (n: number, random: () => number) => {
  const pos = new Float32Array(n * 3), joint = new Float32Array(n), nor = new Float32Array(n * 3)
  const list = PARTS.map(([j, p]) => {
    const g = sculpt(p), P = g.getAttribute('position'), I = g.getIndex()!
    const areas: number[] = []
    let sum = 0
    for (let i = 0; i < I.count; i += 3) {
      const [a, b, c] = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]
      const ux = P.getX(b) - P.getX(a), uy = P.getY(b) - P.getY(a), uz = P.getZ(b) - P.getZ(a)
      const vx = P.getX(c) - P.getX(a), vy = P.getY(c) - P.getY(a), vz = P.getZ(c) - P.getZ(a)
      sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
      areas.push(sum)
    }
    // Faces and hands carry the meaning, so they get more than their share.
    return { j, g, areas, sum: sum * (p === 'head' || p === 'hair' ? 1.7 : p === 'hand' ? 2.4 : 1) }
  })
  const total = list.reduce((s, l) => s + l.sum, 0)
  for (let i = 0; i < n; i++) {
    let r = random() * total, k = 0
    while (r > list[k].sum && k < list.length - 1) r -= list[k++].sum
    const { j, g, areas } = list[k], P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.getIndex()!
    const x = random() * areas[areas.length - 1]
    let lo = 0, hi = areas.length - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (areas[m] < x) lo = m + 1; else hi = m }
    let u = random(), w = random()
    if (u + w > 1) { u = 1 - u; w = 1 - w }
    const [a, b, c] = [I.getX(lo * 3), I.getX(lo * 3 + 1), I.getX(lo * 3 + 2)]
    const mir = j.endsWith('R') ? -1 : 1
    const mix = (s: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, o: number) => s.getComponent(a, o) * (1 - u - w) + s.getComponent(b, o) * u + s.getComponent(c, o) * w
    pos.set([mix(P, 0) * mir, mix(P, 1), mix(P, 2)], i * 3)
    nor.set([mix(N, 0) * mir, mix(N, 1), mix(N, 2)], i * 3)
    joint[i] = JOINTS.indexOf(j)
  }
  return { pos, nor, joint }
}
