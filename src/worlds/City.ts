import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ASCIIEngine } from '../ascii/ASCIIEngine.ts'
import { rawMaterial, screenMesh } from '../ascii/pass.ts'
import { spriteCloud, spriteMaterial } from '../ascii/Sprites.ts'
import * as S from '../shaders/city.ts'
import * as A from '../shaders/citySprites.ts'
import { Figure, Skin, type Joint, type Pose } from '../systems/Figure.ts'
import { fireworks, type Burst } from '../systems/Fireworks.ts'
import { MEMORY_COUNT, MEMORY_LIFE, Memories } from '../systems/Memories.ts'
import { DEG, TAU, clamp, damp, lerp, path, pulse, rng, smooth, smoother, type V3 } from '../utils/math.ts'
import { BaseWorld } from './base.ts'

/** One moment of the year. Colours are light, not paint. */
type Air = {
  top: V3; low: V3; key: V3; dir: V3; amb: V3; sun: number; fog: number; win: number; snow: number; wet: number; stars: number; cloud: number
  leaf: number; bloom: number; autumn: number; rain: number; snowing: number; petal: number; mote: number; birds: number; fest: number; lamp: number; breath: number; wind: number
}
const NIGHT: Air = {
  top: [0.002, 0.003, 0.005], low: [0.045, 0.047, 0.056], key: [0.74, 0.77, 0.85], dir: [-0.62, 0.52, 0.42], amb: [0.2, 0.205, 0.225], sun: 0, fog: 0.0042, win: 0.52, snow: 0, wet: 0, stars: 1, cloud: 0.35,
  leaf: 0.12, bloom: 0, autumn: 1, rain: 0, snowing: 0, petal: 0, mote: 0, birds: 0.2, fest: 0, lamp: 0.75, breath: 0.4, wind: 1,
}
const day = (o: Partial<Air>): Air => ({ ...NIGHT, stars: 0, ...o })
const YEAR: Air[] = [
  NIGHT,
  day({ top: [0.05, 0.053, 0.06], low: [0.2, 0.205, 0.22], key: [0.42, 0.4, 0.38], dir: [0.8, 0.3, 0.25], amb: [0.3, 0.305, 0.32], fog: 0.026, win: 0.2, snow: 1, cloud: 0.5, leaf: 0, snowing: 0.75, birds: 0, lamp: 0.25, breath: 1, wind: 0.6 }),
  day({ top: [0.055, 0.058, 0.066], low: [0.17, 0.17, 0.175], key: [0.78, 0.74, 0.66], dir: [0.55, 0.7, 0.3], amb: [0.32, 0.32, 0.32], fog: 0.006, win: 0.05, cloud: 0.8, leaf: 0.95, bloom: 1, autumn: 0, petal: 0.8, birds: 1, lamp: 0, breath: 0, wind: 0.8 }),
  day({ top: [0.07, 0.066, 0.06], low: [0.27, 0.235, 0.185], key: [1.05, 0.93, 0.74], dir: [-0.72, 0.2, -0.55], amb: [0.3, 0.29, 0.275], sun: 1, fog: 0.0055, win: 0.08, cloud: 0.55, leaf: 1, bloom: 0.15, autumn: 0.1, mote: 0.8, birds: 0.7, lamp: 0.1, breath: 0, wind: 0.5 }),
  day({ top: [0.03, 0.032, 0.038], low: [0.1, 0.104, 0.115], key: [0.16, 0.165, 0.18], dir: [0.2, 0.9, 0.2], amb: [0.29, 0.295, 0.31], fog: 0.014, win: 0.42, wet: 1, cloud: 1, leaf: 1, autumn: 0.1, rain: 1, birds: 0, lamp: 0.55, breath: 0, wind: 1.6 }),
  day({ top: [0.008, 0.007, 0.01], low: [0.085, 0.065, 0.05], key: [0.36, 0.31, 0.26], dir: [-0.4, 0.6, 0.4], amb: [0.19, 0.17, 0.15], fog: 0.005, win: 0.82, stars: 0.5, cloud: 0.25, leaf: 0.75, autumn: 1, petal: 0.22, mote: 0.5, birds: 0, fest: 1, lamp: 1.1, breath: 0, wind: 0.8 }),
  { ...NIGHT, breath: 0.9, wind: 0.7, win: 0.42 },
]
/** When in the year each air is at its fullest, 0..1. */
const WHEN = [0, 0.11, 0.27, 0.44, 0.62, 0.8, 1]

const SEAT: V3 = [0, 0.545, 0.0]
const SITTING: Pose = {
  at: SEAT, hips: [-0.08, 0, 0], spine: [0.16, 0, 0], chest: [0.1, 0, 0], neck: [-0.02, 0, 0], head: [-0.2, 0, 0],
  legL: [-1.36, 0.12, 0], legR: [-1.42, -0.1, 0], shinL: [1.22, 0, 0.03], shinR: [1.42, 0, 0], footL: [0.25, 0, 0], footR: [0.35, 0, 0],
  armL: [-0.32, 0, 0.16], foreL: [-1.0, 0, -0.62], handL: [-0.1, 0, 0], armR: [0.12, 0, -0.24], foreR: [-0.3, 0, 0.05], handR: [0.5, 0, 0],
}
/** The way up from a rooftop edge: lean back, draw the knees in, plant the feet, rise. */
const RISE: [number, Pose][] = [
  [0, SITTING],
  [1.0, { at: [0, 0.62, -0.42], spine: [0.42, 0, 0], chest: [0.18, 0, 0], head: [-0.2, 0, 0], legL: [-2.1, 0.12, 0], legR: [-1.95, -0.1, 0], shinL: [2.15, 0, 0], shinR: [1.9, 0, 0], armL: [0.1, 0, 0.35], armR: [0.15, 0, -0.4], foreL: [-0.4, 0, 0], foreR: [-0.35, 0, 0] }],
  [2.0, { at: [0, 0.56, -0.98], spine: [0.55, 0, 0], chest: [0.15, 0, 0], head: [-0.35, 0, 0], legL: [-1.75, 0.08, 0], legR: [-1.6, -0.08, 0], shinL: [1.9, 0, 0], shinR: [1.75, 0, 0], footL: [-0.35, 0, 0], footR: [-0.35, 0, 0], armL: [-0.6, 0, 0.2], armR: [-0.5, 0, -0.2], foreL: [-0.7, 0, 0], foreR: [-0.6, 0, 0] }],
  [3.4, { at: [0, 0.945, -1.0], spine: [0.03, 0, 0], chest: [0.03, 0, 0], head: [-0.03, 0, 0], armL: [0.02, 0, 0.13], armR: [0.02, 0, -0.13], foreL: [-0.25, 0, 0], foreR: [-0.25, 0, 0], legL: [0.02, 0, 0.05], legR: [-0.02, 0, -0.05] }],
]
const MIRROR_AT = new THREE.Vector3(0, 1.62, -0.75)
/** Half-size of the mirror, and how far from it the eyes end up, in metres. */
export const MIRROR = { x: 0.48, y: 0.66, away: 1.87, fov: 46 }
const AZ0 = 64 * DEG

const v: V3 = [0, 0, 0]

export class City extends BaseWorld {
  private env
  private skyU
  private w: Record<string, THREE.IUniform> = {}
  private person: Figure
  private faceU: { uFace: THREE.IUniform<number>; uBlink: THREE.IUniform<number>; uSmile: THREE.IUniform<number>; uGaze: THREE.IUniform<THREE.Vector2>; uStudio: THREE.IUniform<number>; uHero: THREE.IUniform<number>; uMirrorLight: THREE.IUniform<THREE.Vector3> }
  private engine: ASCIIEngine
  private memories: Memories
  private works
  private counts: { p: THREE.Points; n: number }[] = []
  private scarf: THREE.Mesh
  private fly
  private look
  private air: Air = structuredClone(NIGHT)
  private calm: boolean
  private smile = 0
  /** The mirror's frame, so the portrait can take over its surface. */
  frameStars!: THREE.Points
  private tmp = new THREE.Vector3()
  private headAt = new THREE.Vector3()
  private stills = new THREE.PerspectiveCamera(17, 0.8, 0.1, 10)

  constructor(engine: ASCIIEngine, calm: boolean) {
    super(0.08, 1100)
    this.engine = engine
    this.calm = calm
    const sh = engine.shared
    const vec = () => ({ value: new THREE.Vector3() })
    this.env = {
      uTime: sh.uTime, uEye: { value: this.camera.position }, uSkyTop: vec(), uSkyLow: vec(), uKeyDir: vec(), uKey: vec(), uAmb: vec(),
      uFog: { value: 0 }, uWin: { value: 0 }, uSnow: { value: 0 }, uWet: { value: 0 }, uFlash: { value: 0 }, uDeep: { value: 0 },
    }
    const env = this.env
    const f = (n: number) => ({ value: n })
    this.w = { uLamp: f(0), uFest: f(0), uRain: f(0), uSnowing: f(0), uPetal: f(0), uMote: f(0), uBirds: f(0), uLeaf: f(0), uBloom: f(0), uAutumn: f(0), uBreath: f(0), uSteam: f(1), uWind: f(1), uStarry: f(1), uGather: f(0), uVeil: f(0), uCalm: f(calm ? 0.4 : 1), uCup: { value: new THREE.Vector3(0.36, 0.53, 0.02) }, uMouth: vec(), uAhead: vec(), uMirrorAt: { value: MIRROR_AT } }
    const w = this.w
    const raw = (vertexShader: string, fragmentShader: string, uniforms: object, side: THREE.Side = THREE.FrontSide) =>
      new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...env, ...uniforms }, side })

    // Sky, veil
    this.skyU = { uStars: f(1), uSunDisc: f(0), uCloud: f(0), uVeil: w.uVeil, uSunDir: env.uKeyDir }
    const skyBody = S.ENV.replace('uniform vec3 uEye', 'uniform float uTime; uniform vec3 uEye') + S.SKY
    this.scene.add(this.sky(skyBody, { ...env, ...this.skyU }))
    const veil = screenMesh(rawMaterial(S.VEIL, { uVeil: w.uVeil, uTime: sh.uTime }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }))
    veil.renderOrder = 100
    this.scene.add(veil)

    const r = rng(41)
    this.scene.add(this.buildings(r, raw))
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), raw(S.WORLD_VERT, S.GROUND_FRAG, {}))
    ground.position.y = -42
    this.scene.add(ground)
    this.scene.add(new THREE.Mesh(this.roof(), raw(S.PROP_VERT, S.PROP_FRAG, { uLamp: w.uLamp }, THREE.DoubleSide)))
    this.scene.add(this.trees(r, raw), this.cars(raw), this.neighbours(r, raw))

    // The person
    this.faceU = { uFace: f(0), uBlink: f(0), uSmile: f(0), uGaze: { value: new THREE.Vector2() }, uStudio: f(0), uHero: f(0.1), uMirrorLight: { value: new THREE.Vector3(-0.35, 0.45, 0.9) } }
    const mats = new Map<Skin, THREE.Material>()
    this.person = new Figure().dress((k) => {
      if (!mats.has(k)) mats.set(k, raw(S.PERSON_VERT, S.PERSON_FRAG, { ...this.faceU, uSkin: { value: k }, uWind: w.uWind, uLamp: w.uLamp }))
      return mats.get(k)!
    })
    for (const m of this.person.meshes) {
      if (m.joint === 'head' && m.skin === Skin.Skin) m.mesh.material = raw(S.PERSON_VERT, S.PERSON_FRAG, { ...this.faceU, uFace: f(1), uSkin: { value: 0 }, uWind: w.uWind, uLamp: w.uLamp })
      m.mesh.frustumCulled = false
      m.mesh.layers.enable(1)
    }
    this.person.root.rotation.y = Math.PI // facing the city
    this.scarf = this.knit(raw)
    this.scarf.layers.enable(1)
    this.person.joints.chest.add(this.scarf)
    this.scene.add(this.person.root)

    this.loose(r)
    this.memories = new Memories(sh)
    this.glyphs.add(this.memories.group)

    const bursts: Burst[] = []
    for (let i = 0; i < 9; i++) bursts.push({ at: i * 0.55 + r() * 0.3, p: [Math.cos(i * 2.4) * (90 + r() * 70), 10 + r() * 32, Math.sin(i * 2.4) * (90 + r() * 70)], size: 15 + r() * 14, warm: r() < 0.7 ? 0.9 : 0.2, kind: i % 4 === 2 ? 1 : 0 })
    this.works = fireworks(sh, bursts, 130, new THREE.Vector3(0, 1, 0))
    this.glyphs.add(this.works.points)

    const az = (a: number, d: number, y: number): V3 => [Math.sin(a) * d, y, Math.cos(a) * d]
    this.fly = path([
      { t: 0, p: [70, 560, 330] }, { t: 2.6, p: [40, 190, 236] }, { t: 4.6, p: [8, 42, 150] }, { t: 6.6, p: [5, 12, 74] }, { t: 8.4, p: [2.6, 4.2, 22] },
      { t: 10.6, p: az(0.22, 4.0, 1.75) }, { t: 13, p: az(0.5, 3.1, 1.5) }, { t: 15.4, p: az(AZ0, 1.75, 1.36) }, { t: 19, p: az(AZ0 + 0.06, 1.5, 1.32) },
    ])
    this.look = path([
      { t: 0, p: [10, -42, 20] }, { t: 2.6, p: [4, -42, -8] }, { t: 4.8, p: [0, -20, -20] }, { t: 7, p: [0, -2, -14] }, { t: 9, p: [0, 1, 0] }, { t: 10.8, p: [0, 1.12, -0.1] }, { t: 13, p: [0, 1.15, -0.05] }, { t: 15.4, p: [0.0, 1.235, 0.0] }, { t: 19, p: [0.01, 1.235, 0] },
    ])
    this.set(NIGHT)
  }

  // ---------------------------------------------------------------- building the place

  private buildings(r: () => number, raw: (v: string, f: string, u: object) => THREE.Material) {
    const at: number[] = [], size: number[] = []
    const add = (x: number, z: number, w: number, h: number, d: number) => {
      at.push(x, -42, z, r())
      size.push(w, h, d, r())
    }
    // The hero's own building, whose roof is the floor of the story at y = 0.
    add(0, 8.6, 19, 42 - 0.02, 17.4)
    for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
      const cx = i * 46, cz = 8.6 + j * 46
      if (i === 0 && j === 0) {
        add(-13.4, 14, 6.4, 25, 17); add(13.4, 14, 6.4, 31, 17)
        continue
      }
      const far = Math.hypot(cx, cz)
      // The way in is kept low, and so is the view the person came up here for.
      const way = i === 0 && j > 0, view = Math.abs(cx) < 60 && cz < 0 && cz > -190
      const down = Math.exp(-(((cx + 60) / 120) ** 2) - ((cz + 270) / 90) ** 2)
      const cells = r() < 0.3 ? 1 : 2
      for (let a = 0; a < cells; a++) for (let b = 0; b < cells; b++) {
        const w = (34 / cells) * (0.78 + r() * 0.18), d = (34 / cells) * (0.78 + r() * 0.18)
        let h = 14 + r() * r() * 58 + down * 95 * (0.4 + r())
        if (far < 60) h = Math.min(h, 48)
        if (way) h = 12 + r() * 22
        if (view) h = Math.min(h, 16 + r() * 24)
        const x = cx + (cells === 2 ? (a - 0.5) * 17 : 0), z = cz + (cells === 2 ? (b - 0.5) * 17 : 0)
        add(x, z, w, h, d)
        if (h > 44 && r() < 0.6) add(x, z, w * 0.6, h * (1.1 + r() * 0.12), d * 0.6)
      }
    }
    const g = new THREE.InstancedBufferGeometry()
    const box = new THREE.BoxGeometry(1, 1, 1)
    g.setAttribute('position', box.getAttribute('position'))
    g.setAttribute('normal', box.getAttribute('normal'))
    g.setIndex(box.getIndex())
    g.setAttribute('iAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4))
    g.setAttribute('iSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 4))
    g.instanceCount = at.length / 4
    const m = new THREE.Mesh(g, raw(S.BUILDING_VERT, S.BUILDING_FRAG, {}))
    m.frustumCulled = false
    return m
  }

  /** The rooftop and what people leave on rooftops. Colour channels: albedo, glow, wind, texture. */
  private roof() {
    const parts: THREE.BufferGeometry[] = []
    const put = (g: THREE.BufferGeometry, albedo: number, glow = 0, wind: number | ((x: number, y: number) => number) = 0, tex = 0) => {
      const p = g.getAttribute('position'), c = new Float32Array(p.count * 4)
      for (let i = 0; i < p.count; i++) c.set([albedo, glow, typeof wind === 'number' ? wind : wind(p.getX(i), p.getY(i)), tex], i * 4)
      g.setAttribute('color', new THREE.BufferAttribute(c, 4))
      g.deleteAttribute('uv')
      parts.push(g.index ? g.toNonIndexed() : g)
    }
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, albedo: number, glow = 0) => put(new THREE.BoxGeometry(w, h, d).translate(x, y, z), albedo, glow)
    const rod = (x: number, y: number, z: number, rad: number, h: number, albedo: number, top = rad) => put(new THREE.CylinderGeometry(top, rad, h, 12).translate(x, y + h / 2, z), albedo)
    put(new THREE.PlaneGeometry(18.4, 17, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.01, 8.5), 0.3, 0, 0, 1)
    // The ledge
    box(0, 0.21, 0, 19, 0.42, 0.42, 0.42); box(0, 0.44, 0, 19.1, 0.05, 0.52, 0.6)
    box(-9.3, 0.45, 8.6, 0.4, 0.9, 17, 0.36); box(9.3, 0.45, 8.6, 0.4, 0.9, 17, 0.36); box(0, 0.45, 17, 19, 0.9, 0.4, 0.36)
    // Water tank on its legs
    for (const [x, z] of [[-6.6, 6], [-4.8, 6], [-6.6, 7.8], [-4.8, 7.8]]) box(x, 0.7, z, 0.13, 1.4, 0.13, 0.4)
    rod(-5.7, 1.4, 6.9, 1.25, 1.9, 0.52); rod(-5.7, 3.3, 6.9, 1.25, 0.4, 0.62, 0.3); box(-5.7, 1.36, 6.9, 2.5, 0.12, 2.5, 0.4)
    for (const y of [1.8, 2.4, 3.0]) put(new THREE.TorusGeometry(1.27, 0.035, 5, 28).rotateX(Math.PI / 2).translate(-5.7, y, 6.9), 0.75)
    // The way up here
    box(5.9, 1.3, 10.4, 3.2, 2.6, 3.4, 0.4); box(5.9, 2.68, 10.4, 3.6, 0.16, 3.8, 0.6); box(5.2, 1.05, 8.66, 0.95, 2.1, 0.06, 0.2, 0.42); box(5.2, 2.36, 8.55, 0.3, 0.14, 0.2, 0.6, 1)
    // Antennas
    rod(-2.6, 0, 11.5, 0.05, 4.6, 0.7); for (const [y, l] of [[4.4, 1.0], [4.0, 1.5], [3.6, 1.9]]) box(-2.6, y, 11.5, l, 0.05, 0.05, 0.75)
    rod(7.6, 2.7, 10.8, 0.045, 3.2, 0.7); box(7.6, 5.4, 10.8, 1.3, 0.045, 0.045, 0.75); box(7.6, 5.0, 10.8, 0.9, 0.045, 0.045, 0.75)
    put(new THREE.SphereGeometry(0.55, 16, 8, 0, TAU, 0, 1.1).rotateX(1.9).translate(-7.6, 1.5, 11.6), 0.7); rod(-7.6, 0, 11.6, 0.05, 1.2, 0.6)
    // Washing, left out
    rod(2.6, 0, 5.4, 0.035, 2.0, 0.65); rod(7.6, 0, 5.0, 0.035, 2.0, 0.65); box(5.1, 1.98, 5.2, 5, 0.02, 0.02, 0.7)
    for (const [x, wd, h, al] of [[3.4, 0.9, 1.1, 0.72], [4.6, 0.62, 0.72, 0.5], [5.6, 1.15, 1.25, 0.8], [6.8, 0.6, 0.6, 0.58]]) put(new THREE.PlaneGeometry(wd, h, 8, 8).translate(x, 1.98 - h / 2, 5.2), al, 0, (_x, y) => (1.98 - y) * 0.24)
    // Poles for the lights, a crate, an old chair, plant pots
    rod(-3.3, 0, 1.3, 0.035, 2.75, 0.6); rod(3.5, 0, 1.6, 0.035, 2.85, 0.6); rod(3.2, 0, 7, 0.035, 2.9, 0.6)
    box(1.5, 0.2, 1.5, 0.5, 0.4, 0.42, 0.42)
    box(-1.2, 0.42, 3.6, 0.46, 0.05, 0.46, 0.6); box(-1.2, 0.78, 3.82, 0.46, 0.66, 0.05, 0.55); for (const [x, z] of [[-1.4, 3.4], [-1.0, 3.4], [-1.4, 3.8], [-1.0, 3.8]]) box(x, 0.2, z, 0.04, 0.42, 0.04, 0.5)
    rod(-2.15, 0, 1.25, 0.24, 0.46, 0.55, 0.32); rod(-2.15, 0.44, 1.25, 0.042, 1.25, 0.42, 0.026); rod(2.35, 0, 0.75, 0.13, 0.26, 0.55, 0.18); rod(-1.45, 0, 0.85, 0.12, 0.22, 0.5, 0.16)
    for (const [a, l, y] of [[0.6, 0.5, 1.3], [2.5, 0.55, 1.42], [4.4, 0.45, 1.5]]) put(new THREE.CylinderGeometry(0.012, 0.022, l, 5).translate(0, l / 2, 0).rotateZ(-0.8).rotateY(a).translate(-2.15, y, 1.25), 0.4)
    // The cup
    put(new THREE.CylinderGeometry(0.043, 0.036, 0.095, 18).translate(0.36, 0.515, 0.02), 0.98); put(new THREE.TorusGeometry(0.026, 0.008, 6, 14).translate(0.408, 0.515, 0.02), 0.95)
    return mergeGeometries(parts)!
  }

  /** Street trees: a trunk and a crown, one per lamp-post gap. */
  private trees(r: () => number, raw: (v: string, f: string, u: object) => THREE.Material) {
    const blob = new THREE.IcosahedronGeometry(1, 2)
    const p = blob.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const k = 1 + 0.24 * Math.sin(x * 5 + y * 3) * Math.sin(z * 6 + 1) + 0.12 * Math.sin(y * 11 + z * 7)
      p.setXYZ(i, x * k, y * k, z * k)
    }
    blob.computeVertexNormals()
    const trunk = new THREE.CylinderGeometry(0.16, 0.24, 3.4, 6).toNonIndexed()
    const parts: THREE.BufferGeometry[] = []
    const tag = (g: THREE.BufferGeometry, a: number, wind: number) => {
      const n = g.getAttribute('position').count, c = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) c.set([a, 0, wind, 0], i * 4)
      g.setAttribute('color', new THREE.BufferAttribute(c, 4))
      g.deleteAttribute('uv')
      return g
    }
    for (let i = 0; i < 74; i++) {
      const along = (Math.floor(r() * 26) - 13) * 11.5 + 5.7, lane = (Math.floor(r() * 5) - 2) * 46, side = r() < 0.5 ? -1 : 1
      const [x, z] = r() < 0.6 ? [along, -14.4 + lane + side * 8] : [23 + lane + side * 8, along]
      const s = 1.5 + r() * 1.3
      parts.push(tag(trunk.clone().translate(x, -40.4, z), 0.2, 0), tag(blob.clone().scale(s, s * 1.1, s).translate(x, -38 + s * 0.7, z), 0.32, 0.12))
    }
    return new THREE.Mesh(mergeGeometries(parts)!, raw(S.PROP_VERT, S.PROP_FRAG, { uLamp: { value: 0 } }))
  }

  private cars(raw: (v: string, f: string, u: object) => THREE.Material) {
    const box = new THREE.BoxGeometry(4.2, 1.35, 1.8), top = new THREE.BoxGeometry(2.2, 0.8, 1.6).translate(-0.2, 0.95, 0)
    const g0 = mergeGeometries([box, top])!
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', g0.getAttribute('position'))
    g.setAttribute('normal', g0.getAttribute('normal'))
    g.setIndex(g0.getIndex())
    const n = 90
    g.setAttribute('iId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1))
    g.instanceCount = n
    const vert = `precision highp float; uniform mat4 projectionMatrix,viewMatrix; uniform float uTime; in vec3 position,normal; in float iId; out vec3 vW,vN; out vec4 vC;
      float hash1(float n){ return fract(sin(n*127.1)*43758.5453); } ${A.CAR_PATH}
      void main(){ vec4 k=car(iId,uTime); mat2 m=mat2(k.z,k.w,-k.w,k.z); vec3 p=position; p.xz=m*p.xz; vW=vec3(k.x,-41.2,k.y)+p; vN=vec3(m*normal.xz,normal.y).xzy; vC=vec4(.42,0.,0.,0.); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`
    const m = new THREE.Mesh(g, raw(vert, S.PROP_FRAG, { uLamp: { value: 0 } }))
    m.frustumCulled = false
    return m
  }

  /** Other lives, on other roofs. */
  private neighbours(r: () => number, raw: (v: string, f: string, u: object) => THREE.Material) {
    const parts: THREE.BufferGeometry[] = []
    const person = (x: number, y: number, z: number) => {
      const s = 0.95 + r() * 0.12
      for (const g of [new THREE.CapsuleGeometry(0.2, 0.62, 3, 8).translate(0, 1.12, 0), new THREE.SphereGeometry(0.125, 8, 6).translate(0, 1.68, 0), new THREE.CapsuleGeometry(0.08, 0.7, 2, 6).translate(0.1, 0.42, 0), new THREE.CapsuleGeometry(0.08, 0.7, 2, 6).translate(-0.1, 0.42, 0)]) {
        const h = g.index ? g.toNonIndexed() : g
        const n = h.getAttribute('position').count, c = new Float32Array(n * 4)
        for (let i = 0; i < n; i++) c.set([0.55, 0, h.getAttribute('position').getY(i) * 0.05, 0], i * 4)
        h.setAttribute('color', new THREE.BufferAttribute(c, 4))
        h.deleteAttribute('uv')
        parts.push(h.scale(s, s, s).translate(x, y, z))
      }
    }
    for (let i = 0; i < 7; i++) person(-13.4 + (r() - 0.5) * 4, -17, 9 + r() * 9)
    for (let i = 0; i < 6; i++) person(13.4 + (r() - 0.5) * 4, -11, 8 + r() * 9)
    for (let i = 0; i < 60; i++) {
      const lane = (Math.floor(r() * 3) - 1) * 46, side = r() < 0.5 ? -1 : 1, along = (r() - 0.5) * 200
      if (r() < 0.6) person(along, -42, -14.4 + lane + side * (7 + r() * 2))
      else person(23 + lane + side * (7 + r() * 2), -42, along)
    }
    return new THREE.Mesh(mergeGeometries(parts)!, raw(S.PROP_VERT, S.PROP_FRAG, { uLamp: { value: 0 } }))
  }

  /** A scarf: one loop, one tail that never quite hangs still. */
  private knit(raw: (v: string, f: string, u: object, s?: THREE.Side) => THREE.Material) {
    const loop = new THREE.TorusGeometry(0.076, 0.033, 9, 26).rotateX(Math.PI / 2 - 0.16).translate(0, 0.288, 0.004)
    const tail = new THREE.BoxGeometry(0.095, 0.5, 0.02, 3, 16, 1).translate(0, -0.25, 0)
    const tag = (g: THREE.BufferGeometry, isTail: number) => {
      const p = g.getAttribute('position'), c = new Float32Array(p.count * 2)
      for (let i = 0; i < p.count; i++) c.set([isTail, isTail ? -p.getY(i) / 0.5 : 0], i * 2)
      g.setAttribute('aTail', new THREE.BufferAttribute(c, 2))
      g.deleteAttribute('uv')
      return g.toNonIndexed()
    }
    const g = mergeGeometries([tag(loop, 0), tag(tail, 1)])!
    const vert = `precision highp float; uniform mat4 projectionMatrix,viewMatrix,modelMatrix; uniform float uTime,uWind; in vec3 position,normal; in vec2 aTail; out vec3 vW,vN,vL;
      void main(){ vec3 p=position; vec3 n=normal; vL=vec3(p.xy,-1.);
        if(aTail.x>.5){ float u=aTail.y; float a=.5+.32*uWind+.22*sin(uTime*1.7-u*3.4)*uWind; float c=cos(a*(.4+u*.8)), s=sin(a*(.4+u*.8));
          float sway=sin(uTime*2.3-u*5.)*.065*u*uWind; vec3 q=vec3(p.x+sway+.03*u, -u*.5*c, -u*.5*s+sin(uTime*2.9-u*6.5)*.045*u*uWind); q.z+=p.z*c; q.y-=p.z*s; p=q+vec3(-.055,.272,-.086); n=vec3(0.,s,-c)*sign(normal.z+.001); }
        vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=mat3(modelMatrix)*n; gl_Position=projectionMatrix*viewMatrix*w; }`
    const frag = S.PERSON_FRAG.replace('else { c=vec3(.27', 'else if(uSkin==5){ c=mix(vec3(1.,.835,.58),vec3(1.,.737,.408),step(.5,fract(vL.y*26.)))*.86; fam=INK_DENSE; }\n  else { c=vec3(.27')
    return new THREE.Mesh(g, raw(vert, frag, { ...this.faceU, uSkin: { value: 5 }, uWind: this.w.uWind, uLamp: this.w.uLamp }, THREE.DoubleSide))
  }

  /** Everything small enough to be a single character. */
  private loose(r: () => number) {
    const sh = this.engine.shared, w = this.w, env = this.env, add = (n: number, attrs: [string, number, (i: number) => number[]][], body: string, u: object) => {
      const p = spriteCloud(n, attrs.map(([name, size, f]) => {
        const a = new Float32Array(n * size)
        for (let i = 0; i < n; i++) a.set(f(i), i * size)
        return [name, a, size]
      }), spriteMaterial(sh, body, u as Record<string, THREE.IUniform>))
      this.glyphs.add(p)
      this.counts.push({ p, n })
      return p
    }
    const three = () => [r(), r(), r()]
    const starry = `in vec3 position; in vec3 aSeed; uniform float uStarry; uniform vec3 uEye;
      void main(){ vec4 c=projectionMatrix*viewMatrix*vec4(uEye+position*800.,1.); float tw=.55+.45*sin(uTime*(.4+aSeed.x*2.)+aSeed.y*50.);
      put(c,5.+aSeed.z*aSeed.z*8.,glyph(aSeed.x*9.,aSeed.z>.9?1:0),mix(SILVER,IVORY,aSeed.z),tw*(.3+.7*aSeed.z)*uStarry*smoothstep(-.02,.2,position.y)*seen(c,1e6),0.); }`
    add(1300, [['position', 3, () => { const y = Math.pow(r(), 1.2), a = r() * TAU, s = Math.sqrt(1 - y * y); return [Math.cos(a) * s, y, Math.sin(a) * s] }], ['aSeed', 3, three]], starry, { uStarry: w.uStarry, uEye: env.uEye })
    add(7200, [['position', 3, three], ['aKind', 2, (i) => [i % 8 < 4 ? 0 : i % 8 < 6 ? 1 : i % 8 < 7 ? 2 : 3, r()]]], A.WEATHER, { uRain: w.uRain, uSnowing: w.uSnowing, uPetal: w.uPetal, uMote: w.uMote, uCalm: w.uCalm, uEye: env.uEye })

    const lamps: number[][] = []
    for (let i = -9; i <= 9; i++) for (let l = -3; l <= 3; l++) for (const s of [-1, 1]) lamps.push([i * 11.5, -36, -14.4 + l * 46 + s * 6.6, 0, r(), 0.5], [23 + l * 46 + s * 6.6, -36, -14.4 + i * 11.5, 0, r(), 0.5])
    const poles: V3[] = [[-3.3, 2.72, 1.3], [3.5, 2.82, 1.6], [3.2, 2.87, 7], [-5.7, 3.4, 6.9], [-3.3, 2.72, 1.3]]
    for (let k = 0; k < 4; k++) for (let i = 0; i < 15; i++) { const u = (i + 0.5) / 15, a = poles[k], b = poles[k + 1]; lamps.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u) - Math.sin(u * Math.PI) * 0.42, lerp(a[2], b[2], u), 1, r(), 0.062]) }
    for (let i = 0; i < 26; i++) if (Math.abs(i - 12.5) > 2) lamps.push([(i - 12.5) * 0.62, 0.53, 0.16, 2, r(), 0.075])
    for (let i = 0; i < 190; i++) lamps.push([(r() - 0.5) * 220, -40 + r() * 36, (r() - 0.5) * 220, 2, r(), 0.34])
    for (let i = 0; i < 85; i++) lamps.push([(r() - 0.5) * 260, -34 + r() * 22, (r() - 0.5) * 260, 3, r(), 1.1])
    add(lamps.length, [['position', 3, (i) => lamps[i].slice(0, 3)], ['aLamp', 3, (i) => lamps[i].slice(3)]], A.LAMPS, { uWin: env.uWin, uLamp: w.uLamp, uFest: w.uFest, uFog: env.uFog })
    add(90 * 4, [['position', 3, (i) => [Math.floor(i / 4), i % 4, 0]]], A.CARLIGHTS, { uWin: env.uWin, uFog: env.uFog, uEye: env.uEye })
    add(110, [['position', 3, three]], A.BIRDS, { uBirds: w.uBirds })
    add(130, [['position', 3, three]], A.VAPOUR, { uCup: w.uCup, uMouth: w.uMouth, uAhead: w.uAhead, uBreath: w.uBreath, uSteam: w.uSteam })
    add(640, [['position', 3, () => {
      const a = r() * TAU, z = r() * 2 - 1, s = Math.sqrt(1 - z * z), q = Math.cbrt(0.25 + 0.75 * r())
      return [-2.15 + Math.cos(a) * s * 0.62 * q, 1.95 + z * 0.55 * q, 1.25 + Math.sin(a) * s * 0.62 * q]
    }], ['aSeed', 3, three]], A.LEAVES, { uLeaf: w.uLeaf, uBloom: w.uBloom, uAutumn: w.uAutumn, uKey: env.uKey, uAmb: env.uAmb })
    this.frameStars = add(3000, [['position', 3, three], ['aFrom', 3, () => { const a = r() * TAU, d = 3 + r() * r() * 50; return [Math.cos(a) * d, r() < 0.4 ? 5 + r() * 30 : -6 + r() * 12, -Math.abs(Math.sin(a)) * d - 1] }]], A.MIRROR, { uGather: w.uGather, uMirrorAt: w.uMirrorAt })
  }

  // ---------------------------------------------------------------- weather

  private set(a: Air) {
    const e = this.env, w = this.w
    e.uSkyTop.value.set(...a.top); e.uSkyLow.value.set(...a.low); e.uKey.value.set(...a.key); e.uKeyDir.value.set(...a.dir).normalize(); e.uAmb.value.set(...a.amb)
    e.uFog.value = a.fog; e.uWin.value = a.win; e.uSnow.value = a.snow; e.uWet.value = a.wet
    w.uStarry.value = a.stars; this.skyU.uSunDisc.value = a.sun; this.skyU.uCloud.value = a.cloud; this.skyU.uStars.value = a.stars
    w.uLeaf.value = a.leaf; w.uBloom.value = a.bloom; w.uAutumn.value = a.autumn; w.uRain.value = a.rain; w.uSnowing.value = a.snowing; w.uPetal.value = a.petal; w.uMote.value = a.mote
    w.uBirds.value = a.birds; w.uFest.value = a.fest; w.uLamp.value = a.lamp; w.uBreath.value = a.breath; w.uWind.value = a.wind * (this.calm ? 0.5 : 1)
  }
  /** Blends to any point in the year, 0..1. */
  private weather(y: number) {
    let i = 0
    while (i < WHEN.length - 2 && y > WHEN[i + 1]) i++
    const k = smooth(y, lerp(WHEN[i], WHEN[i + 1], 0.22), lerp(WHEN[i], WHEN[i + 1], 0.8))
    const a = YEAR[i], b = YEAR[i + 1], o = this.air
    for (const n of Object.keys(a) as (keyof Air)[]) {
      const p = a[n], q = b[n]
      if (typeof p === 'number') (o[n] as number) = lerp(p, q as number, k)
      else for (let j = 0; j < 3; j++) (o[n] as V3)[j] = lerp(p[j], (q as V3)[j], k)
    }
    this.set(o)
  }

  // ---------------------------------------------------------------- the person

  /** Breath, blinks, and the small shifts nobody notices themselves making. */
  private alive(sitting: number) {
    const t = this.engine.shared.uTime.value, p = this.person
    const b = Math.sin(t * 1.55)
    p.nudge('chest', -0.022 * b, 0, 0); p.nudge('spine', 0.008 * b, 0.02 * Math.sin(t * 0.31), 0.016 * Math.sin(t * 0.43))
    p.nudge('armL', 0.012 * b, 0, 0.012 * b); p.nudge('armR', 0.01 * b, 0, -0.012 * b)
    p.nudge('head', 0.02 * Math.sin(t * 0.53), 0.055 * Math.sin(t * 0.37), 0.02 * Math.sin(t * 0.29))
    p.nudge('handL', 0.12 * Math.sin(t * 0.8), 0, 0.08 * Math.sin(t * 0.6)); p.nudge('foreL', 0.03 * Math.sin(t * 0.7), 0, 0)
    // Feet over the edge swing without being told to.
    p.nudge('shinL', sitting * 0.13 * Math.sin(t * 1.1), 0, 0); p.nudge('shinR', sitting * 0.1 * Math.sin(t * 1.1 + 1.9), 0, 0)
    const c = (t * 0.27 + 0.3 * Math.sin(t * 0.21)) % 1
    this.faceU.uBlink.value = Math.max(0, 1 - Math.abs(c - 0.5) / 0.024) + Math.max(0, 1 - Math.abs(c - 0.565) / 0.02) * (Math.sin(t * 0.7) > 0.4 ? 1 : 0)
    this.faceU.uBlink.value = clamp(this.faceU.uBlink.value)
    this.faceU.uGaze.value.set(0.5 * Math.sin(t * 0.4), 0.3 * Math.sin(t * 0.33))
  }
  private body(turn: number, smile: number) {
    this.person.root.visible = true
    this.person.pose(SITTING)
    this.alive(1)
    // The whole upper body takes part in looking back: hips a little, chest more, head most.
    const k = smoother(turn)
    const j = (n: Joint, x: number, y: number, z = 0) => this.person.nudge(n, x * k, -y * k, -z * k)
    j('hips', 0, 0.16); j('spine', -0.06, 0.34, 0.02); j('chest', -0.05, 0.4, 0.03); j('neck', 0, 0.36); j('head', 0.24, 0.62, -0.09)
    this.faceU.uGaze.value.multiplyScalar(1 - k).add(new THREE.Vector2(-0.5 * k, 0.05 * k))
    this.smile = smile
    this.faceU.uSmile.value = smile
    this.breathe()
  }
  private breathe() {
    this.person.root.updateMatrixWorld(true)
    const h = this.person.joints.head
    this.w.uMouth.value.set(0, 0.052, 0.1).applyMatrix4(h.matrixWorld)
    this.w.uAhead.value.set(0, 0, 1).transformDirection(h.matrixWorld)
    this.headAt.set(0, 0.11, 0).applyMatrix4(h.matrixWorld)
  }
  private rest(particles: number) {
    this.w.uVeil.value = this.w.uGather.value = this.env.uFlash.value = this.env.uDeep.value = 0
    this.faceU.uHero.value = 0.1
    this.faceU.uStudio.value = 0
    this.works.points.visible = false
    this.memories.hide()
    for (const c of this.counts) c.p.geometry.setDrawRange(0, c.n > 500 ? Math.floor(c.n * Math.max(0.3, particles)) : c.n)
  }

  // ---------------------------------------------------------------- the shots

  /** Down through the cloud, between the buildings, to one roof. t runs 0 to 19. */
  descend(t: number, particles: number) {
    this.rest(particles)
    this.set(NIGHT)
    this.w.uVeil.value = 1 - smooth(t, 0.2, 2.2)
    this.body(smooth(t, 13.1, 16), smooth(t, 16.4, 18))
    const c = this.camera
    this.fly(t, v)
    c.position.set(...v)
    this.look(t, v)
    c.up.set(0, 1, 0)
    c.lookAt(...v)
    // As the head turns, the lens closes in on the face.
    this.lens(lerp(lerp(52, 44, smooth(t, 7, 11)), 26, smoother(t, 12.4, 16.2)))
  }

  /** The year goes round. t runs 0 to 1 over the length given in seconds. */
  year(t: number, seconds: number, particles: number) {
    this.rest(particles)
    this.weather(smooth(t, 0, 0.02) * t)
    this.body(1 - smooth(t, 0.02, 0.12), 1 - smooth(t, 0.04, 0.14) + 0.7 * smooth(t, 0.9, 1))
    this.faceU.uHero.value = 0.1 + 0.34 * smooth(t, 0, 0.1) * (1 - 0.5 * smooth(t, 0.9, 1))
    this.env.uDeep.value = 0.36 * smooth(t, 0, 0.1) * (1 - smooth(t, 0.9, 1))
    const c = this.camera, az = AZ0 + 0.06 + smooth(t, 0, 0.1) * 0.15 + t * (TAU - 0.55)
    const open = smoother(t, 0, 0.12)
    const d = lerp(1.5, this.tall ? 4.2 : 3.3, open), y = lerp(1.32, 1.62, open) + 0.22 * Math.sin(t * 9) * open
    c.position.set(Math.sin(az) * d, y, Math.cos(az) * d)
    c.up.set(0, 1, 0)
    c.lookAt(0, lerp(1.235, this.tall ? 1.42 : 1.12, open), 0)
    this.lens(lerp(26, 46, open))
    // The moments of the year stand beside the person, on alternating sides, always turned to the viewer.
    const s = t * seconds, first = 0.9, gap = (seconds - first - MEMORY_LIFE + 0.2) / (MEMORY_COUNT - 1)
    for (let i = 0; i < MEMORY_COUNT; i++) {
      const age = s - first - i * gap
      if (age < 0 || age > MEMORY_LIFE) continue
      // Placed for where the camera will be halfway through, then allowed to drift past.
      const mid = lerp(az, AZ0 + 0.21 + ((first + i * gap + MEMORY_LIFE / 2) / seconds) * (TAU - 0.55), 0.5)
      const side = i % 2 ? 1 : -1, right = this.tmp.set(Math.cos(mid), 0, -Math.sin(mid))
      const back = this.tall ? 1.5 : 1.0, off = this.tall ? side * 0.62 : side * 1.72
      const at = new THREE.Vector3(right.x * off - Math.sin(mid) * back, this.tall ? 1.72 : 0.55, right.z * off - Math.cos(mid) * back)
      this.memories.show(i, age, at, mid, this.tall ? 0.72 : 0.86, particles)
    }
    const y01 = t
    this.works.points.visible = y01 > 0.68 && y01 < 0.97
    this.works.u.uClock.value = (y01 - 0.72) * seconds
    this.works.u.uDark.value = pulse(y01, 0.68, 0.74, 0.88, 0.96)
    // Two far-off flickers of lightning, never a strobe.
    const q = (y01 - 0.6) * seconds
    this.env.uFlash.value = this.calm ? 0 : 0.3 * (Math.exp(-((q / 0.16) ** 2)) + 0.6 * Math.exp(-(((q - 1.5) / 0.2) ** 2)))
  }

  /** Standing up, and the mirror coming together. t in seconds from 0; it settles by 7 and can wait for ever. */
  stand(t: number, particles: number) {
    this.rest(particles)
    this.set(YEAR[6])
    const p = this.person
    p.root.visible = true
    let i = 0
    while (i < RISE.length - 2 && t > RISE[i + 1][0]) i++
    p.pose(RISE[i][1])
    p.pose(RISE[i + 1][1], Math.max(1e-4, Math.min(0.9999, smooth(t, RISE[i][0], RISE[i + 1][0]))))
    this.alive(1 - smooth(t, 0, 0.6))
    this.smile = this.faceU.uSmile.value = 0.35
    this.breathe()
    this.w.uGather.value = clamp((t - 1.6) / 4.6)
    const c = this.camera, az0 = AZ0 + 0.21 + TAU - 0.55
    // From beside the ledge, round behind the shoulder, and into their eyes.
    const k = smoother(t, 0, 3.6), z = smoother(t, 3.2, 7.2)
    const az = lerp(az0 - TAU, 0.24, k), d = lerp(this.tall ? 4.2 : 3.3, 3.2, k)
    c.position.set(Math.sin(az) * d, lerp(1.62 + 0.22 * Math.sin(9), 1.85, k), Math.cos(az) * d + k * 0.7)
    c.position.lerp(this.tmp.set(0.02, 1.62, 1.12), z)
    c.up.set(0, 1, 0)
    c.lookAt(this.tmp.set(0, lerp(this.tall ? 1.42 : 1.12, 1.62, k), lerp(0, -0.75, k)))
    // Step past the body once the lens is inside the head.
    p.root.visible = c.position.distanceTo(this.headAt) > 0.42
    this.lens(MIRROR.fov)
  }

  /** Letting go: the camera follows the gold upwards. t runs 0 to 1. */
  lift(t: number, particles: number) {
    this.rest(particles)
    this.set(YEAR[6])
    this.person.root.visible = true
    this.person.pose(RISE[3][1])
    this.alive(0)
    this.person.nudge('head', -0.55 * smooth(t, 0, 0.3), 0, 0)
    this.breathe()
    const e = smoother(t, 0, 1), h = 1.62 + 520 * Math.pow(e, 2.6)
    const c = this.camera
    c.position.set(0.02 + e * 3, h, 1.12 + smooth(t, 0, 0.35) * 5.5 + e * 6)
    c.up.set(0, 1, 0)
    // First up with the gold, then down at the shrinking roof.
    const dir = this.tmp.set(0, lerp(0, 0.75, pulse(t, 0, 0.16, 0.18, 0.42)) - 1.6 * smooth(t, 0.2, 0.62), -1 + 0.4 * smooth(t, 0.2, 0.6)).normalize()
    c.lookAt(dir.add(c.position))
    this.person.root.visible = c.position.distanceTo(this.headAt) > 0.42
    this.lens(lerp(46, 52, e))
    this.w.uVeil.value = smooth(t, 0.74, 0.98)
  }

  /** The person's own reflection, for visitors who would rather not use a camera. */
  reflect(target: THREE.WebGLRenderTarget, dt: number, smile: number) {
    const p = this.person, r = this.engine.renderer, eye = this.env.uEye.value
    const was = p.root.visible
    p.root.visible = true
    p.pose(RISE[3][1])
    this.alive(0)
    this.smile = damp(this.smile, smile, 1.4, dt)
    this.faceU.uSmile.value = this.smile
    this.faceU.uStudio.value = 1
    this.breathe()
    const s = this.stills
    s.aspect = target.width / target.height
    s.layers.set(1)
    s.position.copy(this.headAt).add(this.tmp.set(0, -0.02, -1.5))
    s.up.set(0, 1, 0)
    s.lookAt(this.headAt.x * 0.3, this.headAt.y - 0.035, this.headAt.z)
    s.updateProjectionMatrix()
    s.updateMatrixWorld()
    const keep = this.tmp.copy(eye).clone()
    eye.copy(s.position)
    this.faceU.uMirrorLight.value.set(-0.5, 0.45, -0.85)
    r.setRenderTarget(target)
    r.setClearColor(0, 1)
    r.clear(true, true, false)
    r.render(this.scene, s)
    eye.copy(keep)
    this.faceU.uStudio.value = 0
    p.root.visible = was
  }
}
