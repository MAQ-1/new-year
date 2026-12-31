import * as THREE from 'three'
import type { ASCIIEngine } from '../ascii/ASCIIEngine.ts'
import { spriteCloud, spriteMaterial } from '../ascii/Sprites.ts'
import { NOISE } from '../shaders/common.ts'
import { Simulation } from '../systems/Simulation.ts'
import { clamp, damp, rng } from '../utils/math.ts'
import { BaseWorld } from './base.ts'

const SIDE = 96
const N = SIDE * SIDE
const TRAIL = 4

const STEP = /* glsl */ `
uniform vec2 uCentre,uHalf; uniform float uHeld,uCharge,uTime,uCalm;
${NOISE}
void main(){
  ivec2 id=ivec2(gl_FragCoord.xy);
  float n=float(id.x+id.y*${SIDE});
  float a=hash1(n+.5)*6.2832, q=hash1(n+9.7);
  // Rest places: out past the edges, and the far corners of the dark.
  vec2 home=vec2(cos(a),sin(a))*uHalf*(.75+q*1.15);
  vec4 s=texelFetch(uState,id,0);
  if(uReset>.5){ o=vec4(home,0.,0.); return; }
  vec2 p=s.xy, v=s.zw;
  vec2 d=uCentre-p; float r=length(d)+.015; vec2 dir=d/r;
  float pull=uHeld*mix(.22,5.2,uCharge*uCharge);
  // Gravity, softened at the core, and frame-dragging that turns the fall into a spiral.
  v+=dir*pull/(r+.22)*uDt;
  v+=vec2(-dir.y,dir.x)*pull*(.55+.5*q)/(r+.35)*uDt*(1.-smoothstep(.75,1.,uCharge)*.7);
  float e=2.4;
  vec2 curl=vec2(vnoise(vec3(p*e,uTime*.6+n*.0001))-.5,vnoise(vec3(p.yx*e+9.,uTime*.6))-.5);
  v+=curl*uDt*(uHeld*1.1+.25)*uCalm;
  // Let go too early and everything keeps its momentum, then drifts home.
  v+=(1.-uHeld)*(home-p)*.55*uDt;
  v*=exp(-uDt*mix(.75,1.1+1.4*uCharge,uHeld));
  // Close orbits bleed energy and tighten as the mass grows.
  if(uHeld>.5&&r<.3) v+=dir*uDt*(1.+uCharge*4.)*smoothstep(.0,.2,r);
  p+=v*uDt;
  o=vec4(p,v);
}
`

const DRAW = /* glsl */ `
in vec3 position;
uniform sampler2D uState; uniform vec2 uCentre; uniform float uCharge,uShow,uCollapse,uAspectY;
void main(){
  float n=position.x, lag=position.y;
  vec4 s=texelFetch(uState,ivec2(int(n)%${SIDE},int(n)/${SIDE}),0);
  float q=hash1(n+3.1), k=hash1(n+77.);
  vec2 p=s.xy-s.zw*lag*.028*(.4+uCharge);
  float c=uCollapse*uCollapse*uCollapse;
  p=mix(p,uCentre,c);
  float r=length(uCentre-s.xy);
  float near=1.-smoothstep(.0,.9,r);
  float a=smoothstep(q*.62,q*.62+.2,uShow*1.02)*(.22+.78*near*(.35+uCharge))*(1.-lag*.27);
  a*=1.-smoothstep(.7,1.,uCollapse)*.85;
  vec3 col=mix(mix(DIM,SILVER,k),IVORY,near);
  col=mix(col,GOLD,near*near*uCharge*step(.72,q)*.8);
  float speed=length(s.zw);
  float size=mix(7.,13.,k*k)*(1.-lag*.12)*(1.-.45*near*uCharge)*(1.-c*.6);
  put(vec4(p.x/uAspectY,p.y,0.,1.),size,glyph(k*7.+floor(uTime*(1.+speed*3.)+q*9.)*.17, near>.55?2:k<.4?0:k<.75?1:3),col,a,(k-.5)*uTime*2.*uCharge);
}
`

/** The disc that forms around the pointer, drawn in the character grid. */
const DISC = /* glsl */ `
uniform vec2 uCentre; uniform float uCharge,uCollapse,uTime,uAspectY,uShow;
void shade(vec3 ro, vec3 rd){
  vec2 p=(vUv*2.-1.)*vec2(uAspectY,1.)-uCentre;
  float shrink=1.-uCollapse*uCollapse*.985;
  float r=length(p)/max(shrink,.012), a=atan(p.y,p.x);
  float R=mix(.12,.36,uCharge);
  // Spiral density: the pattern winds tighter and turns faster towards the core.
  float w=log(r+.03)*3.4+uTime*(1.2+2.6*uCharge);
  float s=vnoise(vec3(cos(a+w)*2.2,sin(a+w)*2.2,r*7.-uTime*.7))*.65+.5*sq(.5+.5*cos(2.*(a+w)));
  float body=exp(-pow(max(r-R*.42,0.)/(R*.85),1.25));
  float hole=smoothstep(R*.16,R*.36,r);
  float ring=exp(-sq((r-R*.34)/(R*.07)));
  float l=(body*s*hole*.72+ring*.85*uCharge)*uCharge*uCharge*1.25;
  // At the very end only a point of light is left.
  float point=exp(-dot(p,p)*mix(900.,5200.,uCollapse))*smoothstep(.55,1.,uCharge+uCollapse);
  l=l*(1.-smoothstep(.55,1.,uCollapse))+point*1.2;
  vec3 col=mix(IVORY,GOLD,smoothstep(R*.9,R*.2,r)*.55);
  o=vec4(col*l*uShow,INK_ANY);
}
`

/** Before everything: a dark screen, a hand, and the first gravity. */
export class Singularity extends BaseWorld {
  /** 0 to 1: how close the held mass is to becoming a universe. */
  charge = 0
  collapse = 0
  held = false
  /** Pointer in normalised device coordinates. */
  readonly pointer = new THREE.Vector2()
  private centre = new THREE.Vector2()
  private sim: Simulation
  private u
  private show = 0
  private cloud: THREE.Points
  private engine: ASCIIEngine

  constructor(engine: ASCIIEngine, calm: boolean) {
    super(0.1, 10)
    this.engine = engine
    const centre = { value: this.centre }
    this.sim = new Simulation(engine.renderer, SIDE, SIDE, STEP, {
      uCentre: centre, uHalf: { value: new THREE.Vector2(1, 1) }, uHeld: { value: 0 }, uCharge: { value: 0 },
      uTime: engine.shared.uTime, uCalm: { value: calm ? 0.3 : 1 },
    })
    this.u = {
      uState: { value: null as THREE.Texture | null }, uCentre: centre, uCharge: { value: 0 }, uShow: { value: 0 },
      uCollapse: { value: 0 }, uAspectY: { value: 1 }, uTime: engine.shared.uTime,
    }
    const pos = new Float32Array(N * TRAIL * 3)
    const r = rng(4)
    for (let i = 0; i < N * TRAIL; i++) {
      pos[i * 3] = Math.floor(i / TRAIL)
      pos[i * 3 + 1] = i % TRAIL
      pos[i * 3 + 2] = r()
    }
    this.cloud = spriteCloud(N * TRAIL, [['position', pos, 3]], spriteMaterial(engine.shared, DRAW, this.u))
    this.glyphs.add(this.cloud)
    this.scene.add(this.sky(DISC, this.u))
    this.lens()
  }
  resize(aspect: number) {
    super.resize(aspect)
    this.u.uAspectY.value = aspect
    this.sim.u.uHalf.value.set(Math.max(aspect, 0.6), Math.max(1, 0.8))
  }
  reset() {
    this.charge = this.collapse = this.show = 0
    this.held = false
    this.sim.reset()
  }
  /** Returns true once the mass is complete. */
  update(dt: number, seconds: number, particles: number) {
    this.charge = this.collapse > 0 ? 1 : clamp(this.charge + (this.held ? dt / seconds : -dt / 1.1))
    this.show = damp(this.show, this.held || this.collapse > 0 ? 1 : 0, this.held ? 1.6 : 1.3, dt)
    const x = this.pointer.x * this.aspect, y = this.pointer.y
    const k = this.show < 0.02 ? 1 : 1 - Math.exp(-dt * 9)
    this.centre.set(this.centre.x + (x - this.centre.x) * k, this.centre.y + (y - this.centre.y) * k)
    const s = this.sim.u
    s.uHeld.value = this.held || this.collapse > 0 ? 1 : 0
    s.uCharge.value = this.charge
    this.sim.advance(dt)
    this.u.uState.value = this.sim.texture
    this.u.uCharge.value = this.charge
    this.u.uShow.value = this.show
    this.u.uCollapse.value = this.collapse
    this.cloud.geometry.setDrawRange(0, Math.floor((N * Math.max(0.45, particles)) | 0) * TRAIL)
    const res = this.engine.shared.uRes.value
    const mass = this.charge * this.charge * (1 - this.collapse)
    this.engine.lens.set((this.pointer.x * 0.5 + 0.5) * res.x, (this.pointer.y * 0.5 + 0.5) * res.y, Math.min(res.x, res.y) * 0.18, mass * 0.55)
    return this.charge >= 1
  }
  get idle() { return !this.held && this.show < 0.004 && this.collapse === 0 }
  /** Where the universe will begin, in device coordinates. */
  get origin() { return new THREE.Vector2(this.centre.x / this.aspect, this.centre.y) }
}
