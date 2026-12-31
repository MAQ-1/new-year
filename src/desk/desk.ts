import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { paper } from '../core/materials.ts'
import { type Stage } from '../core/stage.ts'
import { STUDIO } from '../core/glsl.ts'
import { woodTexture } from '../core/textures.ts'
import { merge, move, shape, tint, warp } from '../core/shape.ts'
import { damp } from '../core/math.ts'

const LEN = 1.42
function pencilGeometry() {
  const R = 0.062, hex = (r: number, h: number, y: number, c: THREE.ColorRepresentation, r2 = r) => tint(move(new THREE.CylinderGeometry(r2, r, h, 6, 1), 0, y + h / 2), c)
  const cone = tint(new THREE.CylinderGeometry(R, 0.017, 0.2, 24, 5).translate(0, 0.17, 0), (x, y, z, o) => { const a = Math.atan2(z, x), scallop = 0.232 + 0.02 * Math.cos(a * 6); o.set(y > scallop ? '#B23F31' : '#DDB98A'); if (y < scallop) o.multiplyScalar(0.94 + 0.06 * Math.sin(a * 9 + y * 40)) })
  const parts = [tint(new THREE.CylinderGeometry(0.0175, 0.003, 0.07, 10).translate(0, 0.035, 0), '#2b2825'), cone, hex(R, LEN - 0.27 - 0.2, 0.27, '#C1483A')]
  for (let i = 0; i < 3; i++) parts.push(tint(new THREE.CylinderGeometry(R * (i === 1 ? 1.0 : 1.05), R * (i === 1 ? 1.0 : 1.05), 0.036, 18).translate(0, LEN - 0.18 + i * 0.036, 0), i === 1 ? '#a98f58' : '#d9bd7c'))
  parts.push(tint(warp(new THREE.CylinderGeometry(R * 0.93, R * 0.97, 0.1, 18, 3).translate(0, LEN - 0.03, 0), (v) => { if (v.y > LEN) { const k = 1 - (v.y - LEN) * 5; v.x *= k; v.z *= k; v.y += v.x * 0.15 } }), '#D99A8C'))
  return merge(parts)
}
function mugParts() {
  const p: [number, number][] = [[0, 0], [0.5, 0], [0.56, 0.03], [0.585, 0.1], [0.6, 0.5], [0.605, 0.92], [0.612, 0.965], [0.6, 0.985], [0.575, 0.985], [0.56, 0.96], [0.55, 0.5], [0.53, 0.14], [0, 0.12]]
  const body = tint(new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(q[0], q[1])), 64), (_x, y, _z, o) => { o.set('#EFE4CF'); if (y > 0.95) o.set('#C9785E').lerp(new THREE.Color('#EFE4CF'), 0.25) })
  const handle = tint(warp(new THREE.TorusGeometry(0.27, 0.065, 14, 36, Math.PI * 1.15).rotateZ(-Math.PI * 0.575), (v) => { v.x = v.x * 0.92 + 0.62; v.y = v.y * 1.05 + 0.5 }), '#EFE4CF')
  const coffee = tint(new THREE.CircleGeometry(0.556, 48).rotateX(-Math.PI / 2).translate(0, 0.8, 0), (x, _y, z, o) => { const r = Math.hypot(x, z); o.set(r > 0.5 ? '#8a5a36' : '#4a2c1b') })
  return { china: merge([body, handle]), coffee }
}
function leafGeometry() {
  const n = 26, W = (t: number) => 0.24 * Math.sin(Math.PI * t ** 0.8) ** 0.85 * (1 - 0.25 * t) + 0.012 * Math.sin(t * 40) * Math.sin(Math.PI * t), pos: number[] = [], idx: number[] = []
  for (let i = 0; i <= n; i++) for (let j = -4; j <= 4; j++) { const t = i / n, u = j / 4, w = W(t); pos.push((t - 0.5) * 1.0, 0.03 + 0.10 * Math.abs(u) ** 1.4 * w / 0.24 + 0.08 * Math.sin(t * 2.6) * (0.5 + 0.5 * u) + 0.012 * Math.sin(t * 46 + Math.abs(u) * 7) * Math.abs(u), u * w + 0.06 * Math.sin(t * 3)) }
  for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j; idx.push(a, a + 1, a + 9, a + 1, a + 10, a + 9) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  const blade = tint(g, (x, y, z, o) => { const t = x + 0.5, v = Math.abs(z - 0.06 * Math.sin(t * 3)) / Math.max(0.02, W(t)), vein = Math.abs(((t * 9 - v * 1.6) % 1 + 1) % 1 - 0.5) > 0.44 || v < 0.07; o.set('#A9683F').lerp(new THREE.Color('#C99355'), 0.5 + 0.5 * Math.sin(t * 5 + v * 2)).lerp(new THREE.Color('#6d4128'), vein ? 0.55 : 0.12 * v); void y })
  const stem = tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.48, 0.035, 0.005), new THREE.Vector3(-0.62, 0.05, -0.02), new THREE.Vector3(-0.78, 0.03, -0.075)]), 10, 0.011, 6), '#6d4128')
  return merge([blade, stem])
}
function clipGeometry() {
  const p = new THREE.CurvePath<THREE.Vector3>(), v = (x: number, z: number, y = 0.016) => new THREE.Vector3(x, y, z), half = (x0: number, z: number, r: number, dir: number, y: number) => { const pts = Array.from({ length: 9 }, (_, i) => { const a = (Math.PI * i) / 8; return v(x0 + dir * r * Math.sin(a), z - r * Math.cos(a) * Math.sign(1), y) }); return pts }
  const pts = [v(-0.12, 0.07), ...half(0.17, 0.0, 0.07, 1, 0.016).reverse(), ...half(-0.17, 0.018, 0.088, -1, 0.02), ...half(0.12, 0.034, 0.072, 1, 0.026).reverse(), v(-0.08, -0.038, 0.03)]
  p.add(new THREE.CatmullRomCurve3(pts, false, 'centripetal')); return tint(new THREE.TubeGeometry(p, 110, 0.0105, 7), '#b9b4aa')
}
/** Rubber with a paper sleeve, its corners rounded off by use. */
function eraserParts() {
  const rubber = tint(warp(new RoundedBoxGeometry(0.5, 0.17, 0.27, 5, 0.05), (v) => { if (v.x > 0.12) { const k = (v.x - 0.12) / 0.13; v.y -= 0.05 * k * k * (v.z > 0 ? 1.4 : 0.4) * (v.y > 0 ? 1 : 0); v.x -= 0.03 * k * Math.abs(v.z) * 6 } }).translate(0, 0.087, 0), (x, y, z, o) => { o.set('#F0E6D6'); if (x > 0.17) o.lerp(new THREE.Color('#8e867b'), 0.35 * (0.5 + 0.5 * Math.sin(z * 40 + y * 30))) })
  return merge([rubber, tint(new RoundedBoxGeometry(0.315, 0.182, 0.282, 2, 0.028).translate(-0.085, 0.092, 0), '#4d7f8c'), tint(new RoundedBoxGeometry(0.05, 0.186, 0.286, 1, 0.02).translate(0.03, 0.092, 0), '#FFF9EC')])
}

export class Desk {
  group = new THREE.Group()
  pencil: THREE.Mesh
  private rest = { p: new THREE.Vector3(), q: new THREE.Quaternion() }
  private goal: { x: number; z: number; lift: number } | null = null
  private things: Record<string, THREE.Object3D> = {}
  private top: THREE.Mesh

  constructor(stage: Stage) {
    const S = stage.studio as unknown as Record<string, THREE.IUniform>, wood = woodTexture(stage.renderer, stage.tier === 2 ? 2048 : 1536)
    const m = paper({ vertexColors: false, smooth: true, key: 'desk', studio: S, uniforms: { uWood: { value: wood }, uBlob: { value: new THREE.Vector3() }, uBlob2: { value: new THREE.Vector3() } }, fragmentPars: `uniform sampler2D uWood; uniform vec3 uBlob,uBlob2; `, fragment: /* glsl */ `
      vec4 w=texture2D(uWood,vWorld.xz/14.+.5); float fine=texture2D(uPaper,vWorld.xz*vec2(.35,2.6)).a; diffuseColor.rgb=pow(w.rgb,vec3(2.2))*(.90+.20*fine);` })
    const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev(s, r); this.u = s.uniforms as typeof this.u; s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', /* glsl */ `
      if(uStudio>.001){ float lit=1.;
        #if NUM_DIR_LIGHT_SHADOWS > 0
          lit=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,1.,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius*1.8,vDirectionalShadowCoord[0]);
        #endif
        float away=length(vWorld.xz-uBlob.xy); if(uBlob2.z>.001) away=min(away,length(vWorld.xz-uBlob2.xy)); float pool=exp(-away*away*1.15)*uBlob.z;
        vec3 wall=studio(gl_FragCoord.xy/uRes)*mix(vec3(.80,.715,.62),vec3(1.),1.-(1.-lit)*.62*(1.-smoothstep(2.6,6.,away)))*mix(vec3(1.),vec3(.70,.60,.50),pool*.62);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,wall,uStudio); }`) }
    this.top = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), m); this.top.receiveShadow = true; this.group.add(this.top)
    const add = (name: string, g: THREE.BufferGeometry, o: { gloss?: number; smooth?: boolean; double?: boolean } = {}) => { const x = new THREE.Mesh(g, paper({ studio: S, smooth: true, grain: 0.7, ...o })); x.castShadow = x.receiveShadow = true; (this.things[name] ??= new THREE.Group()).add(x); this.group.add(this.things[name]!); return x }
    this.pencil = add('pencil', pencilGeometry(), { gloss: 0.32, smooth: false })
    const mug = mugParts(); add('mug', mug.china, { gloss: 0.5, double: true }); add('mug', mug.coffee, { gloss: 0.7 })
    add('leaf', leafGeometry(), { double: true, smooth: false }); add('clip', clipGeometry(), { gloss: 1.4 }); add('eraser', eraserParts(), { smooth: true })
  }
  private u: { uBlob?: { value: THREE.Vector3 }; uBlob2?: { value: THREE.Vector3 } } = {}
  /** Contact shadow under the floating planet. */
  pool(x: number, z: number, k: number) { this.u.uBlob?.value.set(x, z, k); this.u.uBlob2?.value.set(0, 0, 0) }
  /** And under a second one. */
  pool2(x: number, z: number, k: number) { this.u.uBlob2?.value.set(x, z, k) }

  /** Dresses the edges of whatever frame we have: hw and hd are the visible half width and depth of the desk. */
  arrange(hw: number, hd: number, pw: number, ph: number) {
    const tall = hw < hd, set = (n: string, x: number, z: number, r: number, s = 1) => { const o = this.things[n]!; o.position.set(x, 0, z); o.rotation.set(0, r, 0); o.scale.setScalar(s) }, side = (pw / 2 + hw) / 2, foot = (ph / 2 + hd) / 2
    if (tall) {
      set('mug', hw - 0.12, -hd + 0.42, -2.5, 1.02); set('leaf', -hw + 0.62, -foot + 0.05, 0.5, 0.92); set('clip', -0.1, -foot + 0.14, 0.35, 0.95); set('eraser', -hw + 0.55, foot - 0.32, 0.42, 0.92)
      this.rest.p.set(-0.12, 0.056, foot - 0.52); this.rest.q.setFromEuler(new THREE.Euler(0, 0.14, -Math.PI / 2, 'YXZ'))
    } else {
      set('mug', Math.max(side + 0.25, hw - 0.42), -hd + 0.42, -0.5, 1.12); set('leaf', -side - 0.1, -hd + 0.75, 0.75, 1.05); set('clip', side - 0.15, hd * 0.68, 1.1, 1.05); set('eraser', -side, hd * 0.56, 0.7, 1.05)
      this.rest.p.set(side + 0.12, 0.056, 0.95); this.rest.q.setFromEuler(new THREE.Euler(0, 1.95, -Math.PI / 2, 'YXZ'))
    }
    const g = this.things.pencil!; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); if (!this.goal) { this.pencil.position.copy(this.rest.p); this.pencil.quaternion.copy(this.rest.q) }
  }
  /** The red pencil itself follows the hand, then goes back to where it lay. */
  hold(x: number, z: number, lift = 0) { this.goal = { x, z, lift } }
  release() { this.goal = null }
  private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private grip = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, 0, -0.62))
  update(dt: number, studio: number) {
    const p = this.pencil, g = this.goal, near = g ? Math.hypot(p.position.x - g.x, p.position.z - g.z) : 0
    if (g) this.v.set(g.x, 0.016 + g.lift + Math.min(0.5, near * 0.5), g.z); else this.v.copy(this.rest.p).setY(this.rest.p.y + Math.min(0.5, Math.hypot(p.position.x - this.rest.p.x, p.position.z - this.rest.p.z) * 0.45))
    this.q.copy(g ? this.grip : this.rest.q); const k = g ? (near < 0.5 ? 60 : 13) : 6
    p.position.set(damp(p.position.x, this.v.x, k, dt), damp(p.position.y, this.v.y, g ? 30 : 7, dt), damp(p.position.z, this.v.z, k, dt)); p.quaternion.slerp(this.q, 1 - Math.exp(-(g ? 12 : 6) * dt))
    const show = studio < 0.985; for (const o of Object.values(this.things)) o.visible = show
  }
}
void shape; void STUDIO
