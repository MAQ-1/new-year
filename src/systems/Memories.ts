import * as THREE from 'three'
import { spriteCloud, spriteMaterial, type SpriteShared } from '../ascii/Sprites.ts'
import { TAU, lerp, pulse, rng, smooth, type Rng } from '../utils/math.ts'
import { Figure, JOINTS, bodyPoints, type Pose } from './Figure.ts'

/**
 * Small moments from anybody's year, acted out by people made of loose characters.
 * Every figure is the same sculpted body as the person on the roof, in a different pose.
 */
const FIGURE = /* glsl */ `
in vec3 position,aNormal; in vec2 aBone;
uniform mat4 uBones[17]; uniform mat4 uPlace; uniform float uShow,uWarm;
void main(){
  mat4 m=uPlace*uBones[int(aBone.x)]; float s=aBone.y;
  vec4 w=m*vec4(position,1.); vec3 n=normalize(mat3(m)*aNormal);
  float e=smoothstep(s*.55,s*.55+.45,uShow); float loose=1.-e*e*(3.-2.*e);
  vec3 drift=vec3(vnoise(vec3(s*90.,uTime*.3,1.)),vnoise(vec3(s*70.,uTime*.3,5.)),vnoise(vec3(s*50.,uTime*.3,9.)))-.5;
  w.xyz+=drift*loose*3.2+vec3(0.,loose*.35,0.);
  vec4 mv=viewMatrix*w; vec4 c=projectionMatrix*mv; float d=-mv.z;
  vec3 V=normalize(-(mat3(viewMatrix)*vec3(0.))-mv.xyz); float f=dot(normalize(mat3(viewMatrix)*n),V);
  float lightSide=.5+.5*dot(n,normalize(vec3(.5,.8,.3)));
  float a=smoothstep(-.12,.25,f)*(.5+.6*lightSide)+pow(1.-abs(f),3.)*.5;
  put(c,clamp(36./d,6.,18.),glyph(s*53.+floor(uTime*.8+s*7.)*.13,lightSide>.62?2:lightSide>.4?3:1),mix(IVORY,GOLD,uWarm*(.8+.5*fract(s*13.))),a*e*.58*seen(c,.05),0.);
}
`
const PROPS = /* glsl */ `
in vec3 position; in vec2 aProp; // behaviour, seed
uniform mat4 uPlace; uniform float uShow,uAge;
void main(){
  int k=int(aProp.x); float s=aProp.y; vec3 p=position; float a=.8; vec3 col=mix(IVORY,GOLD,.35); float size=20.; int set=s>.5?1:3;
  if(k==1){ p.x=mod(p.x+uAge*(1.6+s*1.4)+1.,2.)-1.; a=.55*smoothstep(1.,.8,abs(p.x)); col=mix(SILVER,GOLD,step(.6,s)); set=0; } // the country going by
  if(k==2){ float u=fract(uAge*.4+s); p+=vec3(sin(u*5.+s*20.)*.05,u*.4,0.); a=sin(u*3.14)*.6; set=0; } // steam
  if(k==3){ a=.75+.25*sin(uTime*2.+s*6.); col=mix(GOLD,AMBER,s); set=2; size=24.; } // light
  if(k==4){ float f=exp(-sq((uAge-1.75)*4.)); a=f*exp(-length(position.xy-vec2(0.,1.5))*.3); col=IVORY; set=2; size=24.; } // a photograph being taken
  if(k==5){ float u=fract(uAge*.35+s); p.y+=u*.7; p.x+=sin(uAge*2.+s*9.)*.08; a=sin(u*3.14)*.8; col=GOLD; set=1; } // notes, laughter
  float e=smoothstep(s*.55,s*.55+.45,uShow); p+=(vec3(hash1(s*9.),hash1(s*17.),hash1(s*31.))-.5)*(1.-e)*2.6;
  vec4 mv=viewMatrix*uPlace*vec4(p,1.); vec4 c=projectionMatrix*mv;
  put(c,clamp(size*1.5/-mv.z,6.,18.),glyph(s*61.+floor(uTime*.7+s*5.)*.13,set),col,a*e*seen(c,.05),0.);
}
`
type Actor = { x: number; z: number; turn: number; pose: Pose }
type Memory = { act: (t: number) => Actor[]; props: (r: Rng, add: (kind: number, x: number, y: number, z: number) => void) => void; lift?: number }

const { sin, cos, abs, max, PI } = Math
const line = (r: Rng, add: (x: number, y: number, z: number) => void, a: number[], b: number[], n: number) => {
  for (let i = 0; i < n; i++) { const u = r(); add(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)) }
}
const STAND = 0.95, SEAT = 0.5
const sit = (y = SEAT, z = 0): Pose => ({ at: [0, y, z], legL: [-1.5, 0.08, 0], legR: [-1.5, -0.08, 0], shinL: [1.5, 0, 0], shinR: [1.5, 0, 0] })

const MEMORIES: Memory[] = [
  { // Friends laughing together
    act: (t) => [-1, 1].map((s) => {
      const h = max(0, sin(t * 3.1 + (s > 0 ? 1.1 : 0))), shake = sin(t * 17 + s) * 0.03 * h
      return { x: s * 0.36, z: 0, turn: -s * 1.15, pose: { at: [0, STAND, 0], spine: [0.05 + h * 0.3 + shake, 0, 0], chest: [h * 0.12 + shake, 0, 0], head: [s < 0 ? -h * 0.5 : h * 0.25, 0, 0.1 * s], armL: [-0.55 - h * 0.35, 0, 0.25], foreL: [-1.35 - h * 0.3, 0, -0.6], armR: [-0.5 - (s > 0 ? h : 0) * 0.75, 0, -0.3], foreR: [-1.1, 0, 0.5], legL: [0.06, 0, 0.09], legR: [-0.1, 0, -0.08], shinL: [0.1, 0, 0], shinR: [0.14, 0, 0] } }
    }),
    props: (r, add) => { for (let i = 0; i < 26; i++) add(5, (r() - 0.5) * 0.9, 1.65 + r() * 0.25, (r() - 0.5) * 0.3) },
  },
  { // Looking out of a train window
    act: (t) => [{ x: 0.28, z: 0.08, turn: -PI / 2 + 0.32, pose: { ...sit(0.52), spine: [0.06, 0, 0], head: [0.05 + sin(t * 0.7) * 0.03, 0.35 + sin(t * 0.5) * 0.12, -0.16], armL: [-0.75, 0, 0.35], foreL: [-1.95, 0, -0.35], armR: [-0.3, 0, -0.1], foreR: [-0.9, 0, 0.3] } }],
    props: (r, add) => {
      const f = (x: number, y: number, z: number) => add(0, x, y, z)
      for (const [a, b] of [[[-0.8, 0.85], [0.8, 0.85]], [[-0.8, 1.75], [0.8, 1.75]], [[-0.8, 0.85], [-0.8, 1.75]], [[0.8, 0.85], [0.8, 1.75]]]) line(r, f, [...a, -0.5], [...b, -0.5], 90)
      for (let i = 0; i < 260; i++) { const y = r(); add(1, r() * 2 - 1, 0.95 + y * y * 0.68, -0.56) }
      line(r, f, [0.55, 0.45, 0.1], [0.55, 1.35, 0.16], 60)
      line(r, f, [0.02, 0.42, 0.1], [0.55, 0.42, 0.1], 50)
    },
  },
  { // Studying late at night
    act: (t) => [{ x: 0, z: 0.1, turn: PI / 2 - 0.3, pose: { ...sit(0.5), spine: [0.2, 0, 0], chest: [0.24, 0, 0], head: [0.42 + sin(t * 0.8) * 0.06, sin(t * 0.6) * 0.1, 0], armL: [-0.95, 0, 0.15], foreL: [-1.5, 0, -0.7], armR: [-0.85, 0.1 + sin(t * 5) * 0.03, -0.1], foreR: [-0.75 + sin(t * 9) * 0.03, sin(t * 3.4) * 0.12, 0.2] } }],
    props: (r, add) => {
      const f = (x: number, y: number, z: number) => add(0, x, y, z)
      for (let i = 0; i < 260; i++) f(0.24 + r() * 0.8, 0.78, -0.4 + r() * 0.75)
      line(r, f, [0.98, 0, -0.3], [0.98, 0.78, -0.3], 40); line(r, f, [0.98, 0, 0.3], [0.98, 0.78, 0.3], 40)
      for (let i = 0; i < 90; i++) f(0.36 + r() * 0.26, 0.81, -0.1 + r() * 0.3)
      line(r, f, [0.95, 0.8, -0.25], [0.9, 1.25, -0.25], 40); line(r, f, [0.9, 1.25, -0.25], [0.66, 1.3, -0.15], 30)
      for (let i = 0; i < 150; i++) { const u = r(), a = r() * TAU, w = 0.05 + u * 0.24; add(3, 0.62 + cos(a) * w * 0.8, 1.28 - u * 0.46, -0.1 + sin(a) * w * 0.8) }
    },
  },
  { // Falling, and getting back up
    act: (t) => {
      const fall = smooth(t, 0.5, 0.95), up = smooth(t, 1.35, 2.35), w = t * 5.2, walk = 1 - smooth(t, 0.4, 0.6), k = fall * (1 - up), rise = pulse(t, 1.3, 1.75, 1.85, 2.4)
      return [{ x: -0.5 + Math.min(t, 0.75) * 0.65 + up * 0.25, z: 0, turn: PI / 2 - 0.25, pose: {
        at: [0, lerp(STAND, 0.36, k) - rise * 0.08, 0], hips: [k * 1.05, 0, 0], spine: [k * 0.25 + rise * 0.3, 0, 0], head: [-k * 0.6 + up * 0.0, 0, 0],
        armL: [sin(w) * 0.45 * walk - k * 1.75 - rise * 0.3, 0, 0.12], armR: [-sin(w) * 0.45 * walk - k * 1.6 - rise * 0.9, 0, -0.12], foreL: [-0.25 - k * 0.25, 0, 0], foreR: [-0.25 - k * 0.35, 0, 0],
        legL: [-sin(w) * 0.42 * walk - k * 1.0 - rise * 1.1, 0, 0], legR: [sin(w) * 0.42 * walk - k * 0.55, 0, 0], shinL: [max(0, sin(w + 1)) * 0.6 * walk + k * 1.6 + rise * 1.2, 0, 0], shinR: [max(0, -sin(w + 1)) * 0.6 * walk + k * 1.4 + rise * 0.6, 0, 0],
      } }]
    },
    props: (r, add) => { for (let i = 0; i < 160; i++) add(0, r() * 2.2 - 1.1, 0, (r() - 0.5) * 0.35) },
  },
  { // A long phone call
    act: (t) => [{ x: 0, z: 0, turn: 0.35 + sin(t * 0.9) * 0.25, pose: { at: [0, 0.16, 0], spine: [0.12, 0, 0], head: [0.1 + sin(t * 1.6) * 0.07, 0.1, -0.2], armR: [-0.75, 0, -0.55], foreR: [-2.35, 0, 0.35], armL: [-0.5, 0, 0.2], foreL: [-0.95 + sin(t * 2.2) * 0.18, 0, -0.5], legL: [-1.45, 0.85, 0], legR: [-1.45, -0.85, 0], shinL: [2.1, 0, 0], shinR: [2.1, 0, 0] } }],
    props: (r, add) => { for (let i = 0; i < 150; i++) { const a = r() * TAU; add(0, cos(a) * 0.62, 0.02, sin(a) * 0.5) } for (let i = 0; i < 30; i++) add(5, -0.15 + (r() - 0.5) * 0.3, 0.95 + r() * 0.2, 0.1) }, lift: 0.25,
  },
  { // Dancing alone
    act: (t) => { const b = t * 5.4; return [{ x: sin(b * 0.5) * 0.12, z: 0, turn: t * 1.7, pose: { at: [0, STAND - 0.04 + abs(sin(b)) * 0.05, 0], hips: [0, 0, sin(b) * 0.13], spine: [0, sin(b * 0.5) * 0.25, -sin(b) * 0.2], head: [-0.2, 0, sin(b) * 0.16], armL: [-0.3, 0, 1.75 + sin(b * 0.5) * 0.7], foreL: [-0.5, 0, 0.55 + sin(b) * 0.4], armR: [-0.3, 0, -1.55 + sin(b * 0.5) * 0.75], foreR: [-0.5, 0, -0.55 + cos(b) * 0.4], legL: [-max(0, sin(b)) * 0.55, 0, 0.12], legR: [-max(0, -sin(b)) * 0.55, 0, -0.12], shinL: [max(0, sin(b)) * 1.0, 0, 0], shinR: [max(0, -sin(b)) * 1.0, 0, 0] } }] },
    props: (r, add) => { for (let i = 0; i < 46; i++) add(5, (r() - 0.5) * 1.6, 0.3 + r() * 1.2, (r() - 0.5) * 0.9) },
  },
  { // Watching the sun go down
    act: (t) => [{ x: 0, z: 0.35, turn: PI, pose: { at: [0, STAND, 0], head: [-0.05, sin(t * 0.6) * 0.08, 0.05], armL: [-0.1, 0, 0.12], armR: [0.1, 0, -0.14], foreL: [-0.2, 0, 0], foreR: [-0.35, 0, 0], legL: [0.02, 0, 0.05], legR: [-0.04, 0, -0.05], shinR: [0.08, 0, 0] } }],
    props: (r, add) => {
      for (let i = 0; i < 380; i++) { const a = r() * PI, q = Math.sqrt(r()) * 0.62; add(3, cos(a) * q, 0.72 + sin(a) * q, -1.0) }
      for (let i = 0; i < 180; i++) add(0, (r() * 2 - 1) * 1.15, 0.71, -1.0 + (r() - 0.5) * 0.1)
      for (let i = 0; i < 130; i++) { const u = r(); add(3, (r() - 0.5) * (0.9 - u * 0.5), 0.66 - u * 0.5, -0.95) }
    },
  },
  { // Friends taking a photograph
    act: (t) => [-1, 0, 1].map((s) => { const h = 0.03 * sin(t * 3 + s * 2); return { x: s * 0.4, z: abs(s) * -0.08, turn: -s * 0.2, pose: { at: [0, STAND - (s === 0 ? 0.1 : 0) + h * 0.4, 0], spine: [0, 0, s * 0.1], head: [-0.05, 0, s * 0.18 + h], armR: s === 1 ? [-1.75, 0.2, 0.15] : [-0.1, 0, s === 0 ? -1.2 : -1.0], foreR: s === 1 ? [-0.15, 0, 0] : [-0.4, 0, s === 0 ? -0.2 : -1.9], armL: s === 1 ? [-0.1, 0, 0.15] : [-0.15, 0, 1.25], foreL: [-0.4, 0, s === -1 ? 0.2 : 0.1], legL: [0, 0, 0.07], legR: [0, 0, -0.07], shinL: [s === 0 ? 0.35 : 0.04, 0, 0], shinR: [s === 0 ? 0.35 : 0.04, 0, 0] } } }),
    props: (r, add) => { for (let i = 0; i < 260; i++) add(4, (r() - 0.5) * 2.6, 0.7 + r() * 1.6, (r() - 0.5) * 0.7) },
  },
  { // A quiet meal
    act: (t) => { const b = smooth(sin(t * 1.9), -0.2, 0.9); return [{ x: -0.1, z: 0.1, turn: PI / 2 - 0.35, pose: { ...sit(0.5), spine: [0.12, 0, 0], chest: [0.08, 0, 0], head: [0.24 - b * 0.12, 0, 0], armR: [-0.75 - b * 0.25, 0, -0.12], foreR: [-0.95 - b * 1.2, 0, 0.35], armL: [-0.85, 0, 0.12], foreL: [-0.85, 0, -0.4] } }] },
    props: (r, add) => {
      const f = (x: number, y: number, z: number) => add(0, x, y, z)
      for (let i = 0; i < 260; i++) { const a = r() * TAU, q = Math.sqrt(r()) * 0.42; f(0.58 + cos(a) * q, 0.76, sin(a) * q) }
      line(r, f, [0.58, 0, 0], [0.58, 0.76, 0], 50)
      for (let i = 0; i < 90; i++) { const a = r() * TAU, u = r(); f(0.42 + cos(a) * (0.05 + u * 0.07), 0.78 + u * 0.07, sin(a) * (0.05 + u * 0.07)) }
      for (let i = 0; i < 60; i++) add(2, 0.42 + (r() - 0.5) * 0.1, 0.86, (r() - 0.5) * 0.1)
      for (let i = 0; i < 40; i++) add(3, 0.76, 0.8 + r() * 0.1, 0.1)
    },
  },
]
export const MEMORY_COUNT = MEMORIES.length
/** How long one moment stays, in seconds. */
export const MEMORY_LIFE = 3.3

const POINTS = 3000
const PROP_MAX = 760

type Slot = { figs: { rig: Figure; points: THREE.Points; u: { uBones: { value: THREE.Matrix4[] }; uPlace: { value: THREE.Matrix4 }; uShow: { value: number }; uWarm: { value: number } } }[]; props: THREE.Points; pu: { uPlace: { value: THREE.Matrix4 }; uShow: { value: number }; uAge: { value: number } }; which: number }

export class Memories {
  readonly group = new THREE.Group()
  private slots: Slot[] = []
  private sets: { geometry: THREE.BufferGeometry; count: number }[]
  private m = new THREE.Matrix4()
  private place = new THREE.Matrix4()

  constructor(shared: SpriteShared) {
    const r = rng(365)
    const b = bodyPoints(POINTS, r)
    const bone = new Float32Array(POINTS * 2)
    for (let i = 0; i < POINTS; i++) bone.set([b.joint[i], r()], i * 2)
    this.sets = MEMORIES.map((m) => {
      const pos: number[] = [], kind: number[] = []
      m.props(r, (k, x, y, z) => { if (kind.length < PROP_MAX * 2) { pos.push(x, y, z); kind.push(k, r()) } })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
      g.setAttribute('aProp', new THREE.BufferAttribute(new Float32Array(kind), 2))
      return { geometry: g, count: kind.length / 2 }
    })
    for (let s = 0; s < 2; s++) {
      const figs = [0, 1, 2].map(() => {
        const u = { uBones: { value: JOINTS.map(() => new THREE.Matrix4()) }, uPlace: { value: new THREE.Matrix4() }, uShow: { value: 0 }, uWarm: { value: 0.4 } }
        const points = spriteCloud(POINTS, [['position', b.pos, 3], ['aNormal', b.nor, 3], ['aBone', bone, 2]], spriteMaterial(shared, FIGURE, u))
        this.group.add(points)
        return { rig: new Figure(), points, u }
      })
      const pu = { uPlace: { value: new THREE.Matrix4() }, uShow: { value: 0 }, uAge: { value: 0 } }
      const props = new THREE.Points(this.sets[0].geometry, spriteMaterial(shared, PROPS, pu))
      props.frustumCulled = false
      this.group.add(props)
      this.slots.push({ figs, props, pu, which: -1 })
    }
  }
  hide() { for (const s of this.slots) { s.props.visible = false; for (const f of s.figs) f.points.visible = false } }

  /** Shows moment i at age t. at is where it stands, turn makes it face the viewer. */
  show(i: number, t: number, at: THREE.Vector3, turn: number, scale: number, particles: number) {
    if (i < 0 || i >= MEMORIES.length || t < 0 || t > MEMORY_LIFE) return
    const mem = MEMORIES[i], slot = this.slots[i % 2]
    const show = pulse(t, 0, 0.95, MEMORY_LIFE - 0.95, MEMORY_LIFE)
    this.place.makeRotationY(turn).scale(new THREE.Vector3(scale, scale, scale)).setPosition(at.x, at.y + (mem.lift ?? 0), at.z)
    if (slot.which !== i) { slot.props.geometry = this.sets[i].geometry; slot.which = i }
    slot.props.visible = true
    slot.pu.uPlace.value.copy(this.place)
    slot.pu.uShow.value = show
    slot.pu.uAge.value = t
    const cast = mem.act(t)
    slot.figs.forEach((f, k) => {
      const a = cast[k]
      f.points.visible = !!a
      if (!a) return
      f.rig.pose(a.pose)
      f.rig.root.updateMatrixWorld(true)
      this.m.makeRotationY(a.turn).setPosition(a.x, 0, a.z)
      JOINTS.forEach((j, n) => f.u.uBones.value[n].multiplyMatrices(this.m, f.rig.joints[j].matrixWorld))
      f.u.uPlace.value.copy(this.place)
      f.u.uShow.value = show
      f.points.geometry.setDrawRange(0, Math.floor(POINTS * Math.min(1, Math.max(0.45, particles + 0.1) / (cast.length > 2 ? 1.25 : 1))))
    })
  }
}
