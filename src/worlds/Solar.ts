import * as THREE from 'three'
import type { ASCIIEngine } from '../ascii/ASCIIEngine.ts'
import { FONT } from '../ascii/GlyphAtlas.ts'
import { spriteCloud, spriteMaterial } from '../ascii/Sprites.ts'
import { INK, NOISE, PALETTE } from '../shaders/common.ts'
import { EARTH_MAP, PLANETS, SUN_SURFACE } from '../shaders/planets.ts'
import { fireworks, type Burst } from '../systems/Fireworks.ts'
import { longitude, type PlanetName } from '../systems/astronomy.ts'
import { TAU, clamp, easeInOut, lerp, path, pulse, rng, smooth, smoother, span, type V3 } from '../utils/math.ts'
import { BaseWorld } from './base.ts'

type Spec = { name: PlanetName; kind: number; orbit: number; r: number; spin: number; tilt: number }
/** Distances and sizes are set for the eye. The angles around the Sun are real. */
const SPECS: Spec[] = [
  { name: 'mercury', kind: 0, orbit: 19, r: 0.9, spin: 0.05, tilt: 0 },
  { name: 'venus', kind: 1, orbit: 27, r: 1.7, spin: -0.04, tilt: 0.05 },
  { name: 'earth', kind: 2, orbit: 38, r: 2, spin: 0, tilt: 0 },
  { name: 'mars', kind: 3, orbit: 50, r: 1.5, spin: 0.14, tilt: 0.4 },
  { name: 'jupiter', kind: 4, orbit: 72, r: 6, spin: 0.1, tilt: 0.05 },
  { name: 'saturn', kind: 5, orbit: 98, r: 4.8, spin: 0.1, tilt: 0.45 },
  { name: 'uranus', kind: 6, orbit: 122, r: 3.2, spin: 0.08, tilt: 1.6 },
  { name: 'neptune', kind: 7, orbit: 144, r: 3.1, spin: 0.08, tilt: 0.5 },
]
const SUN_R = 10
/** How many Earth radii away the camera is when this world hands over to the close-up Earth. */
export const HANDOVER = 3.3

const BODY_VERT = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix,modelViewMatrix,modelMatrix;
in vec3 position,normal; out vec3 vN,vW; out vec3 vWorldN;
void main(){ vN=normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vWorldN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`
const BODY_FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
in vec3 vN,vW,vWorldN; out vec4 o;
uniform float uTime,uBuild,uGlow; uniform vec3 uEye,uLightObj;
${NOISE}${PALETTE}${INK}
#if KIND==2
${EARTH_MAP}
#else
${PLANETS}
#endif
void main(){
  vec3 n=normalize(vN);
  float b=vnoise(n*5.+uTime*.2)*.6+vnoise(n*13.)*.4;
  if(b>uBuild*1.15) discard;
  float fam; vec3 c;
  vec3 V=normalize(uEye-vW), N=normalize(vWorldN);
  float rim=pow(1.-max(dot(N,V),0.),3.);
#if KIND==2
  c=earthLook(n,normalize(uLightObj),uTime,fam);
#else
  c=planetLook(n,uTime,fam)*(.05+1.05*smoothstep(-.12,.95,dot(n,normalize(uLightObj))));
#endif
  float lit=smoothstep(-.3,.5,dot(n,normalize(uLightObj)));
  c+=mix(SILVER,GOLD,uGlow)*rim*(.12+.5*lit)*(KIND==2?1.2:.7);
  c+=GOLD*smoothstep(.16,.0,uBuild*1.15-b)*step(uBuild,.99);
  c=mix(c,c*vec3(1.18,1.02,.82)+GOLD*.1*lit,uGlow);
  o=vec4(c,fam);
}
`
const RING_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
in vec3 vN,vW,vWorldN; out vec4 o;
uniform float uTime,uBuild; uniform vec3 uCentre; uniform float uR;
${NOISE}${PALETTE}${INK}
void main(){
  vec3 d=vW-uCentre; float r=length(d)/uR;
  float band=.55+.45*sin(r*46.)*sin(r*17.+1.);
  float gap=smoothstep(.0,.03,abs(r-1.96)-.035);
  float den=band*gap*smoothstep(1.26,1.36,r)*smoothstep(2.36,2.28,r)*(.72+.28*vnoise(vec3(r*60.,0.,0.)));
  if(den<.12||hash1(floor(r*40.))>uBuild*1.1) discard;
  // The planet's own shadow falls across its rings.
  vec3 L=normalize(-uCentre); float along=dot(d,-L); float off=length(d+L*along);
  float shade=along>0.?smoothstep(.93,1.06,off/uR):1.;
  o=vec4(mix(IVORY,GOLD,.38)*den*(.12+.88*shade)*.95,INK_LINE);
}
`

const SUN = /* glsl */ `
uniform float uTime,uSun,uCorona,uScale;
${SUN_SURFACE}
void shade(vec3 ro, vec3 rd){
  float R=${SUN_R.toFixed(1)}*uScale;
  float b=-dot(ro,rd); vec3 q=ro+rd*b; float d=length(q);
  vec3 col=vec3(0.); gl_FragDepth=1.;
  float fam=INK_ANY;
  if(d<R&&b>0.){
    float t=b-sqrt(R*R-d*d);
    vec3 n=(ro+rd*t)/R;
    float s=sunBoil(n,uTime), mu=sqrt(1.-d*d/(R*R));
    float hot=smoothstep(.32,.86,s);
    col=mix(AMBER*.3,mix(GOLD,IVORY,.6),hot)*(.4+.72*hot);
    col+=GOLD*pow(1.-mu,2.5)*.75;
    vec4 c=projP*viewP*vec4(ro+rd*t,1.);
    gl_FragDepth=c.z/c.w*.5+.5;
    fam=INK_DENSE;
  } else if(b>0.){
    float h=(d-R)/R;
    vec3 u=q/d;
    float ray=fbm(u*3.4+vec3(uTime*.05)); float fine=vnoise(u*11.-uTime*.13);
    float tongue=smoothstep(.45,.85,vnoise(u*5.+uTime*.16));
    col=mix(AMBER,GOLD,exp(-h*3.))*(exp(-h*3.6)*(.05+.95*ray*ray*1.7)+exp(-h*(15.-11.*tongue))*.42+.05/(1.+h*h*2.)*(.4+fine))*uCorona;
    fam=INK_SOFT; if(max(col.r,col.g)>.42) fam=INK_LINE;
  }
  o=vec4(col*uSun,fam);
}
`

const STAR_VERT = /* glsl */ `
in vec3 position; in vec3 aSeed; uniform vec3 uEye;
void main(){
  vec4 c=projectionMatrix*viewMatrix*vec4(uEye+position*900.,1.);
  float tw=.6+.4*sin(uTime*(.4+aSeed.x*2.)+aSeed.y*50.);
  put(c,5.+aSeed.z*aSeed.z*8.,glyph(aSeed.x*9.,aSeed.z>.9?1:0),mix(SILVER,mix(IVORY,GOLD,step(.85,aSeed.y)*.7),aSeed.z),tw*(.35+.65*aSeed.z)*seen(c,1e6),0.);
}
`
const ORBIT_VERT = /* glsl */ `
in vec3 position; // angle, orbit index, seed
uniform float uDraw[8]; uniform float uRadius[8]; uniform vec3 uEye; uniform float uOrbits;
void main(){
  int i=int(position.y); float R=uRadius[i];
  float th=position.x+uTime*.25/sqrt(R*.1)*.2;
  float open=uDraw[i];
  vec3 p=vec3(cos(th)*R,(hash1(position.z*77.)-.5)*R*.16*(1.-open),-sin(th)*R);
  p.xz*=1.+(1.-open)*(position.z-.5)*.7;
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv; float d=-mv.z;
  float shown=smoothstep(position.x/6.2832,position.x/6.2832+.12,open*1.12);
  float dash=.55+.45*step(.35,fract(position.x*20.+uTime*.35));
  put(c,clamp(260./d,4.,11.),glyph(position.z*8.,i%3==0?0:1),mix(SILVER,IVORY,.25),shown*dash*.42*uOrbits*seen(c,.01)*smoothstep(1.,8.,d),0.);
}
`
const DUST_VERT = /* glsl */ `
in vec3 position; in vec2 aOf; // planet index, seed
uniform vec3 uAt[8]; uniform float uSize[8]; uniform float uBuilt[8];
void main(){
  int i=int(aOf.x); float b=uBuilt[i], q=aOf.y;
  float e=smoothstep(q*.45,q*.45+.55,b);
  float th=position.x*6.2832+uTime*1.1+(1.-e)*5.*(1.-q*.5), z=position.y*2.-1.;
  float r=uSize[i]*mix(5.+7.*position.z,1.02,e);
  vec3 p=uAt[i]+vec3(cos(th)*sqrt(1.-z*z*e),z*mix(.18,1.,e),sin(th)*sqrt(1.-z*z*e))*r;
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv;
  float a=smoothstep(0.,.12,b)*(1.-smoothstep(.75,1.,b));
  put(c,clamp(130./-mv.z,4.,12.),glyph(q*13.+floor(uTime*4.+q*9.)*.2,e>.7?2:0),mix(SILVER,GOLD,e*.8),a*.9*seen(c,.02),0.);
}
`
/** Close to Saturn, the rings turn out to be made of countless separate characters. */
const RINGS_VERT = /* glsl */ `
in vec3 position; uniform vec3 uCentre; uniform mat3 uTurn; uniform float uR,uBuild;
void main(){
  float r=mix(1.3,2.32,position.y); r+=step(abs(r-1.96),.05)*.09;
  float th=position.x*6.2832+uTime*.55/pow(r,1.5);
  vec3 p=uCentre+uTurn*(vec3(cos(th)*r,(position.z-.5)*.02,sin(th)*r)*uR);
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv; float d=-mv.z;
  float a=smoothstep(34.,9.,d)*smoothstep(.4,2.,d)*uBuild;
  vec3 L=normalize(-uCentre), q=p-uCentre; float along=dot(q,-L);
  float sh=along>0.?smoothstep(.93,1.06,length(q+L*along)/uR):1.;
  put(c,clamp(70./d*(.5+position.z),3.,26.),glyph(position.x*51.,position.z>.7?2:position.z>.35?1:3),mix(IVORY,GOLD,position.z*.6),a*(.1+.8*sh)*seen(c,.03),position.x*9.+uTime*(position.z-.5));
}
`
const FLARE_VERT = /* glsl */ `
in vec3 position; in vec4 aLoop; // loop direction + size
uniform float uSun,uScale;
void main(){
  float R=${SUN_R.toFixed(1)}*uScale; vec3 n=normalize(aLoop.xyz);
  vec3 t=normalize(cross(n,vec3(.3,1.,.2)));
  float life=fract(uTime*.07+hash1(aLoop.w*9.+aLoop.x)); float grow=sin(life*3.1416);
  float u=fract(position.x+uTime*.09);
  float w=aLoop.w*R*.34, h=aLoop.w*R*.62*grow;
  vec3 p=n*(R*.985+sin(u*3.1416)*h)+t*(u-.5)*2.*w;
  p+=(vec3(position.y,position.z,hash1(position.x*31.))-.5)*R*.05*(.5+sin(u*3.1416));
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv;
  put(c,clamp(190./-mv.z,3.,13.),glyph(position.y*9.+floor(uTime*3.+position.z*7.)*.21,position.z>.6?1:0),mix(AMBER,mix(GOLD,IVORY,.5),position.y),grow*.85*uSun*seen(c,.015),0.);
}
`

/**
 * One body of characters with three lives: the trail Earth leaves behind, the figure 2026, and the figure 2027.
 * The first three digits only ever hold still. In the last one, every character finds its own way from 6 to 7.
 */
const YEAR_VERT = /* glsl */ `
in vec3 position; in vec3 aA,aB; in vec2 aDigit; // digit index, seed
uniform float uSweep,uStart,uForm,uStir,uMorph,uGold,uGone,uPop,uTilt; uniform vec4 uLay[4]; uniform vec3 uEarthAt;
vec3 place(vec3 g, int i){
  vec4 L=uLay[i]; vec3 s=g*L.w;
  // A small sway, so the sculpture shows its depth.
  s.xz=rot(uTilt)*s.xz; s.yz=rot(uTilt*.6)*s.yz;
  return vec3(L.x+s.x,L.z+s.z,-(L.y+s.y));
}
void main(){
  float q=position.x,k=position.y,w=position.z,seed=aDigit.y; int i=int(aDigit.x);
  // life one: the trail
  float th=q*6.2832; float shown=smoothstep(th/6.2832,th/6.2832+.006,uSweep); float age=max(uSweep-q,0.);
  float rad=38.+(k-.5)*(1.1+2.2*age)*(.4+w)+sin(th*9.+uTime*.6)*.25;
  float an=uStart+th;
  vec3 ring=vec3(cos(an)*rad,(w-.5)*(1.+2.*age),-sin(an)*rad);
  // life two: the digits
  float f=smoothstep(seed*.45,seed*.45+.55,uForm); f=f*f*(3.-2.*f);
  vec3 A=aA; float e=0., mid=0.;
  if(i==3){
    // It starts as unrest inside the 6...
    vec3 j=vec3(vnoise(vec3(aA.xy*3.,uTime*1.1+k*2.)),vnoise(vec3(aA.yx*3.+5.,uTime*1.2+q*2.)),vnoise(vec3(aA.xy*3.+9.,uTime)))-.5;
    A+=j*uStir*.34;
    // ...then each character leaves, is swept around, and settles somewhere new.
    float s0=seed*.42; e=smoothstep(s0,s0+.58,uMorph); mid=sin(e*3.14159);
    vec3 m=mix(A,aB,e*e*(3.-2.*e));
    float sp=mid*(2.2+2.6*k);
    m.xy=rot(-sp)*m.xy; m.xz=rot(mid*(w-.5)*2.4)*m.xz;
    m*=1.+mid*(.35+1.15*w); m+=j*mid*.7; m.z+=mid*(q-.5)*1.8;
    A=m;
  }
  vec3 fig=place(A,i);
  vec3 p=mix(ring,fig,f);
  float arc=sin(f*3.14159);
  p+=(vec3(vnoise(vec3(q*30.,uTime*.4,1.)),vnoise(vec3(k*30.,uTime*.4,2.)),vnoise(vec3(w*30.,uTime*.4,3.)))-.5)*arc*26.;
  p.xz=rot(arc*1.1)*p.xz; p.y+=arc*8.*w;
  // the end: the figure loosens into drifting gold
  float g=smoothstep(seed*.6,seed*.6+.4,uGone);
  p+=(vec3(q,k,w)-.5)*g*vec3(90.,50.,90.)+vec3(0.,g*g*24.,-g*10.);
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv;
  float front=smoothstep(-.12,.12,aA.z);
  vec3 col=mix(mix(IVORY,GOLD,.25+.6*w*(1.-age)),IVORY,f);
  col=mix(col,mix(GOLD,AMBER,w*.7),max(uGold*(.35+.5*k),mid*.9));
  float glint=pow(max(0.,sin(aA.x*2.2-aA.y*1.4+uTime*1.3+float(i)*.9)),18.);
  float a=mix((.35+.65*w)*exp(-age*.9)*(.75+.25*sin(uTime*3.+q*70.)),mix(.34,.95,front)*(.72+.28*k)+glint*.5,f);
  a=mix(a,.9,mid)*shown*(1.-g);
  float size=mix(6.+5.*w,uPop*(.82+.4*k),f)*(1.-.18*mid);
  put(c,size,glyph(q*41.+floor(uTime*(.35+mid*7.)+k*9.)*.17,f<.5?(w>.6?1:0):k>.45?2:3),col*(1.+glint*.5),a,mid*(q-.5)*14.);
}
`

/** Galaxies that light up around the new year, turning. */
const FAR_VERT = /* glsl */ `
in vec3 position; in vec4 aHome; uniform float uDawn; uniform vec2 uSpan;
void main(){
  float r=pow(position.x,.62), a=aHome.w*3.14159+log(1.+r*5.)*2.6+(position.y-.5)*1.7-uTime*.16; float s=aHome.z*min(uSpan.x,uSpan.y);
  vec2 q=vec2(cos(a),sin(a)*.55)*r*s; q=rot(aHome.x*2.4)*q;
  vec4 mv=viewMatrix*vec4(aHome.x*uSpan.x+q.x,-26.,aHome.y*uSpan.y+q.y,1.);
  float on=smoothstep(position.z*.6,position.z*.6+.4,uDawn);
  put(projectionMatrix*mv,mix(6.5,5.,r),glyph(position.z*23.,r<.12?2:r<.45?1:0),mix(GOLD,SILVER,r),on*(1.-r*.6)*(.3+.16*sin(uTime*1.5+position.z*40.)),0.);
}
`
const EM = 100
/** Points inside a digit's strokes, given depth, in units where the digit is about 1 tall. */
const digitPoints = (d: string, n: number, seed: number) => {
  const c = document.createElement('canvas')
  c.width = c.height = EM * 1.6
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.font = `700 ${EM * 1.35}px ${FONT}`
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  g.fillStyle = '#fff'
  g.fillText(d, c.width / 2, c.height * 0.5 + EM * 0.47)
  const px = g.getImageData(0, 0, c.width, c.height).data
  const inside: number[] = []
  for (let i = 0; i < c.width * c.height; i++) if (px[i * 4 + 3] > 128) inside.push(i)
  const r = rng(seed), out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const k = inside[Math.floor(((i + r()) / n) * inside.length)]
    out[i * 3] = ((k % c.width) + r() - c.width / 2) / EM
    out[i * 3 + 1] = (c.height / 2 - Math.floor(k / c.width) - r()) / EM
    // Most of the characters face the viewer; the rest give the sides their depth.
    out[i * 3 + 2] = r() < 0.6 ? 0.13 + r() * 0.03 : -0.15 + r() * 0.28
  }
  return out
}
const shuffle = (a: Float32Array, seed: number) => {
  const r = rng(seed)
  for (let i = a.length / 3 - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    for (let k = 0; k < 3; k++) [a[i * 3 + k], a[j * 3 + k]] = [a[j * 3 + k], a[i * 3 + k]]
  }
  return a
}

const YEAR_N = 13000
const v: V3 = [0, 0, 0]
type LookAt = { from: number; full: number; until: number; off: number; p: THREE.Vector3 }

export class Solar extends BaseWorld {
  /** The Sun's direction in camera space at the moment of handover, so Earth is lit the same on both sides of it. */
  readonly sunInView = new THREE.Vector3()
  /** Latitude the camera looks from at handover, in radians. */
  viewLat = 0
  private planets: { spec: Spec; mesh: THREE.Mesh; at: THREE.Vector3; angle: number; u: Record<string, THREE.IUniform> }[] = []
  private eyeU = { value: new THREE.Vector3() }
  private sunU
  private orbitU
  private dustU
  private ringU
  private ringsU
  private yearU
  private works
  private starAlpha = { value: 1 }
  private map: THREE.IUniform<THREE.Texture | null>
  private eye!: ReturnType<typeof path>
  private looks: LookAt[] = []
  private engine: ASCIIEngine
  private year: THREE.Points
  private earthOffset = new THREE.Vector3()
  private tmp = new THREE.Vector3()
  private tmp2 = new THREE.Vector3()
  /** Longitude facing the camera at handover, in radians. */
  private facing = 0

  constructor(engine: ASCIIEngine, map: THREE.IUniform<THREE.Texture | null>, now: Date) {
    super(0.2, 2400)
    this.engine = engine
    this.map = map
    this.fov = 48
    const sh = engine.shared
    const cam = this.camera
    this.sunU = { uTime: sh.uTime, uSun: { value: 1 }, uCorona: { value: 1 }, uScale: { value: 1 }, projP: { value: cam.projectionMatrix }, viewP: { value: cam.matrixWorldInverse } }
    this.scene.add(this.sky('uniform mat4 projP,viewP;\n' + SUN, this.sunU, { depthWrite: true, depthTest: true, depthFunc: THREE.AlwaysDepth }))

    const sphere = new THREE.SphereGeometry(1, 72, 48)
    for (const spec of SPECS) {
      const angle = longitude(spec.name, now)
      const u = {
        uTime: sh.uTime, uBuild: { value: 1 }, uGlow: { value: 0 }, uEye: this.eyeU, uLightObj: { value: new THREE.Vector3() }, uMap: this.map,
      }
      const mesh = new THREE.Mesh(sphere, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BODY_VERT, fragmentShader: BODY_FRAG, defines: { KIND: spec.kind }, uniforms: u }))
      mesh.scale.setScalar(spec.r)
      mesh.rotation.order = 'ZYX'
      this.scene.add(mesh)
      this.planets.push({ spec, mesh, at: mesh.position, angle, u })
    }
    const sat = this.planets[5]
    this.ringU = { uTime: sh.uTime, uBuild: { value: 1 }, uCentre: { value: sat.at }, uR: { value: sat.spec.r } }
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.26, 2.36, 160, 1).rotateX(-Math.PI / 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BODY_VERT, fragmentShader: RING_FRAG, uniforms: this.ringU, side: THREE.DoubleSide }))
    sat.mesh.add(ring)

    const r = rng(8)
    const fill = (n: number, size: number, f: (i: number) => number[]) => {
      const a = new Float32Array(n * size)
      for (let i = 0; i < n; i++) a.set(f(i), i * size)
      return a
    }
    const three = () => [r(), r(), r()]
    const dir = () => {
      const z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z)
      return [Math.cos(a) * s, z, Math.sin(a) * s]
    }
    this.glyphs.add(spriteCloud(2600, [['position', fill(2600, 3, dir), 3], ['aSeed', fill(2600, 3, three), 3]], spriteMaterial(sh, STAR_VERT, { uEye: this.eyeU, uAlpha: this.starAlpha })))

    this.orbitU = { uDraw: { value: new Array(8).fill(1) }, uRadius: { value: SPECS.map((s) => s.orbit) }, uEye: this.eyeU, uOrbits: { value: 1 } }
    const per = SPECS.map((s) => Math.round(120 + s.orbit * 4.2))
    const orb: number[] = []
    per.forEach((n, i) => { for (let j = 0; j < n; j++) orb.push((j / n) * TAU, i, r()) })
    this.glyphs.add(spriteCloud(orb.length / 3, [['position', new Float32Array(orb), 3]], spriteMaterial(sh, ORBIT_VERT, this.orbitU)))

    this.dustU = { uAt: { value: this.planets.map((p) => p.at) }, uSize: { value: SPECS.map((s) => s.r) }, uBuilt: { value: new Array(8).fill(1) } }
    this.glyphs.add(spriteCloud(8 * 420, [['position', fill(8 * 420, 3, three), 3], ['aOf', fill(8 * 420, 2, (i) => [Math.floor(i / 420), r()]), 2]], spriteMaterial(sh, DUST_VERT, this.dustU)))

    this.ringsU = { uCentre: { value: sat.at }, uTurn: { value: new THREE.Matrix3() }, uR: { value: sat.spec.r }, uBuild: { value: 1 } }
    this.glyphs.add(spriteCloud(5200, [['position', fill(5200, 3, three), 3]], spriteMaterial(sh, RINGS_VERT, this.ringsU)))

    const loops = Array.from({ length: 9 }, () => [...dir().map((x, i) => (i === 1 ? x * 0.6 : x)), 0.5 + r() * 0.8])
    this.glyphs.add(spriteCloud(9 * 170, [['position', fill(9 * 170, 3, three), 3], ['aLoop', fill(9 * 170, 4, (i) => loops[Math.floor(i / 170)]), 4]], spriteMaterial(sh, FLARE_VERT, { uSun: this.sunU.uSun, uScale: this.sunU.uScale })))

    // The year
    const each = YEAR_N / 4
    const a = new Float32Array(YEAR_N * 3), b = new Float32Array(YEAR_N * 3)
    ;['2', '0', '2', '6'].forEach((d, i) => {
      const p = shuffle(digitPoints(d, each, 30 + i), i)
      a.set(p, i * each * 3)
      b.set(i === 3 ? shuffle(digitPoints('7', each, 77), 9) : p, i * each * 3)
    })
    // Interleave the digits, so drawing fewer characters thins all four equally.
    const mixUp = (s: Float32Array) => {
      const o = new Float32Array(s.length)
      for (let i = 0; i < YEAR_N; i++) {
        const from = (i % 4) * each + Math.floor(i / 4)
        for (let k = 0; k < 3; k++) o[i * 3 + k] = s[from * 3 + k]
      }
      return o
    }
    this.yearU = {
      uSweep: { value: 0 }, uStart: { value: 0 }, uForm: { value: 0 }, uStir: { value: 0 }, uMorph: { value: 0 }, uGold: { value: 0 }, uGone: { value: 0 },
      uPop: { value: 10 }, uTilt: { value: 0 }, uLay: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uEarthAt: { value: this.planets[2].at },
    }
    this.year = spriteCloud(YEAR_N, [
      ['position', fill(YEAR_N, 3, three), 3], ['aA', mixUp(a), 3], ['aB', mixUp(b), 3], ['aDigit', fill(YEAR_N, 2, (i) => [i % 4, r()]), 2],
    ], spriteMaterial(sh, YEAR_VERT, this.yearU))
    this.glyphs.add(this.year)

    const bursts: Burst[] = []
    for (let i = 0; i < 15; i++) {
      const side = i % 2 ? 1 : -1
      bursts.push({
        at: 0.9 + i * 0.46 + r() * 0.25, p: [side * (0.35 + r() * 0.6), 0, -0.15 - r() * 0.75], size: 0.2 + r() * 0.2, warm: r() < 0.7 ? 0.9 : 0.15, kind: (i % 5 === 3 ? 1 : i % 4 === 1 ? 2 : 0),
      })
    }
    // Two waves of light spread out from the year at the moment it turns.
    bursts.push({ at: 0.1, p: [0, 0, 0], size: 1.25, warm: 0.9, kind: 1 }, { at: 0.5, p: [0, 0, 0], size: 1.9, warm: 0.4, kind: 1 })
    this.works = fireworks(sh, bursts, 340, new THREE.Vector3(0, 0, -1))
    this.works.points.position.y = -12
    this.glyphs.add(this.works.points)
    this.far = { uDawn: { value: 0 }, uSpan: { value: new THREE.Vector2(1, 1) } }
    const homes = [[-0.8, -0.72, 0.2], [0.82, -0.62, 0.26], [-0.72, 0.74, 0.24], [0.68, 0.78, 0.17], [0.1, -0.9, 0.13]]
    this.farStars = spriteCloud(5 * 420, [['position', fill(5 * 420, 3, three), 3], ['aHome', fill(5 * 420, 4, (i) => [...homes[Math.floor(i / 420)], i % 2 ? 1 : 0]), 4]], spriteMaterial(sh, FAR_VERT, this.far))
    this.glyphs.add(this.farStars)
    this.plan()
  }
  private far!: { uDawn: { value: number }; uSpan: { value: THREE.Vector2 } }
  private farStars!: THREE.Points

  /** Radians. Which meridian looks at the camera when the close-up begins. */
  setFacing(lon: number) { this.facing = lon }

  /** Lays the flight through wherever the planets happen to be today. */
  private plan() {
    this.settle(0)
    const P = (i: number) => this.planets[i].at.clone()
    const out = (p: THREE.Vector3) => p.clone().setY(0).normalize()
    const tan = (p: THREE.Vector3) => new THREE.Vector3(0, 1, 0).cross(out(p))
    const at = (p: THREE.Vector3, o: number, t: number, y: number) => p.clone().addScaledVector(out(p), o).addScaledVector(tan(p), t).setY(y)
    const [, , earth, mars, jup, sat] = [0, 1, 2, 3, 4, 5].map(P)
    const S = out(sat)
    // Pass each planet on the side that leads to the next one.
    const lead = (from: THREE.Vector3, to: THREE.Vector3) => Math.sign(tan(from).dot(to.clone().sub(from))) || 1
    const s1 = lead(sat, jup), s2 = lead(jup, mars), s3 = lead(mars, earth)
    const start = S.clone().multiplyScalar(260).setY(96).addScaledVector(tan(sat), -s1 * 120)
    const keys: { t: number; p: THREE.Vector3 }[] = [
      { t: 0, p: start },
      { t: 2.5, p: S.clone().multiplyScalar(29).setY(9).addScaledVector(tan(sat), -s1 * 13) },
      { t: 4.5, p: S.clone().multiplyScalar(66).setY(30).addScaledVector(tan(sat), -s1 * 38) },
      { t: 6.5, p: at(sat, -11, -s1 * 17, 5.6) },
      { t: 7.7, p: at(sat, -16, s1 * 5, 3.4) },
      { t: 9.4, p: at(jup, -14, -s2 * 11, 3) },
      { t: 11, p: at(mars, -3.6, -s3 * 3, 0.9) },
    ]
    const toSun = out(earth).negate()
    this.earthOffset.copy(toSun).multiplyScalar(0.5).addScaledVector(tan(earth), -s3 * 0.85).setY(0.16).normalize()
    const er = SPECS[2].r
    keys.push({ t: 12.4, p: earth.clone().addScaledVector(this.earthOffset, er * 5.4) }, { t: 14, p: earth.clone().addScaledVector(this.earthOffset, er * HANDOVER) })
    // Never fly through the Sun: if a leg passes close to it, arch over.
    for (let i = keys.length - 1; i > 3; i--) {
      const a = keys[i - 1], b = keys[i], d = b.p.clone().sub(a.p)
      const u = clamp(-a.p.dot(d) / d.lengthSq())
      const c = a.p.clone().addScaledVector(d, u)
      if (u > 0.05 && u < 0.95 && c.length() < 26) {
        const push = c.clone().setY(0)
        if (push.length() < 1) push.copy(tan(a.p))
        keys.splice(i, 0, { t: lerp(a.t, b.t, u), p: push.setLength(24).setY(16) })
      }
    }
    this.eye = path(keys.map((k) => ({ t: k.t, p: [k.p.x, k.p.y, k.p.z] as V3 })))
    const sun = new THREE.Vector3()
    this.looks = [
      { from: -1, full: 0, until: 4.3, off: 5.8, p: sun },
      { from: 4.3, full: 5.8, until: 7.2, off: 8.4, p: sat },
      { from: 7.2, full: 8.4, until: 9.5, off: 10.5, p: jup },
      { from: 9.5, full: 10.5, until: 11, off: 12, p: mars },
      { from: 11, full: 12, until: 99, off: 100, p: earth },
    ]
    // How the Sun sits relative to the final camera.
    const f = this.earthOffset.clone().negate(), rt = f.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), up = rt.clone().cross(f)
    this.sunInView.set(toSun.dot(rt), toSun.dot(up), -toSun.dot(f)).normalize()
    this.viewLat = Math.asin(this.earthOffset.y)
  }

  /** Puts every planet on its orbit. extra turns Earth further around the Sun. */
  private settle(extra: number) {
    const t = this.engine.shared.uTime.value
    for (const p of this.planets) {
      const a = p.angle + (p.spec.kind === 2 ? extra : 0)
      p.at.set(Math.cos(a) * p.spec.orbit, 0, -Math.sin(a) * p.spec.orbit)
      p.mesh.rotation.z = p.spec.tilt
      if (p.spec.kind === 2) {
        const o = this.earthOffset
        p.mesh.rotation.y = Math.atan2(-o.z, o.x) - this.facing
      } else p.mesh.rotation.y = t * p.spec.spin
      p.mesh.updateMatrixWorld()
      const L = p.u.uLightObj.value as THREE.Vector3
      L.copy(p.at).negate().normalize().applyQuaternion(p.mesh.quaternion.clone().invert())
    }
    this.ringsU?.uTurn.value.setFromMatrix4(new THREE.Matrix4().makeRotationZ(SPECS[5].tilt))
  }
  private build(f: (i: number) => number) {
    this.planets.forEach((p, i) => {
      const b = f(i)
      p.u.uBuild.value = b
      p.mesh.visible = b > 0.01
      this.dustU.uBuilt.value[i] = b
      this.orbitU.uDraw.value[i] = clamp(b * 1.4)
    })
    this.ringU.uBuild.value = this.ringsU.uBuild.value = f(5)
  }
  private aim(shiftY = 0) {
    this.lens(this.fov, 0, shiftY)
    this.eyeU.value.copy(this.camera.position)
  }
  private calmYear() {
    this.year.visible = false
    this.works.points.visible = this.farStars.visible = false
    this.works.u.uClock.value = -10
    for (const p of this.planets) p.u.uGlow.value = 0
    this.sunU.uScale.value = this.sunU.uSun.value = this.sunU.uCorona.value = 1
    this.starAlpha.value = 1
    this.orbitU.uOrbits.value = 1
  }

  /** Falling in from the galaxy, past the giants, to Earth. t runs 0 to 14. */
  arrive(t: number) {
    this.calmYear()
    this.settle(0)
    // Worlds condense from the inside out while the camera is still near the Sun.
    this.build((i) => smooth(t, 1.5 + i * 0.3, 3.5 + i * 0.36))
    this.eye(t, v)
    const c = this.camera
    c.position.set(v[0], v[1], v[2])
    const dir = this.tmp.set(0, 0, 0)
    for (const l of this.looks) {
      const w = pulse(t, l.from, l.full, l.until, l.off)
      if (w > 0) dir.addScaledVector(this.tmp2.copy(l.p).sub(c.position).normalize(), w)
    }
    c.up.set(0, 1, 0)
    c.lookAt(dir.normalize().add(c.position))
    c.rotateZ(0.14 * pulse(t, 5.4, 7, 7.6, 9) - 0.1 * pulse(t, 8, 9.2, 9.8, 11))
    this.sunU.uCorona.value = smooth(t, 0, 1.6) * 0.75 + 0.25
    this.aim()
  }

  /** Height at which Earth's whole orbit fits on this screen. */
  private get overhead() {
    const half = Math.tan((this.camera.fov * Math.PI) / 360)
    return 38 * 1.32 / (half * Math.min(1, this.aspect))
  }

  /** Leaving Earth for a view from above. t runs 0 to 1. */
  depart(t: number) {
    this.calmYear()
    this.settle(0)
    this.build(() => 1)
    this.lens()
    const e = this.planets[2].at, H = this.overhead
    const k = smoother(t, 0, 1), d = HANDOVER * SPECS[2].r
    const c = this.camera
    // Distance grows geometrically, so the pull-back feels steady at every scale.
    const far = d * Math.pow(H / d, k)
    const dir = this.tmp.copy(this.earthOffset).lerp(this.tmp2.set(0, 1, 0.0001), smooth(t, 0.1, 0.9)).normalize()
    const focus = new THREE.Vector3().copy(e).lerp(this.tmp2.set(0, 0, 0), smoother(t, 0.35, 1))
    c.position.copy(focus).addScaledVector(dir, far)
    c.up.set(0, 1, 0).lerp(this.tmp2.set(0, 0, -1), smooth(t, 0.1, 0.8)).normalize()
    c.lookAt(focus)
    this.aim()
  }
  /** The whole system shrinking to one star. t runs 0 to 1. */
  leave(t: number) {
    this.calmYear()
    this.settle(0)
    this.build(() => 1)
    const c = this.camera
    c.position.set(0.25, 0.62, 0.74).setLength(95 * Math.pow(17, smoother(t * 0.5 + 0.5) * 2 - 1))
    c.up.set(0, 1, 0)
    c.lookAt(0, 0, 0)
    this.orbitU.uOrbits.value = 1 - smooth(t, 0.4, 0.9)
    this.aim()
  }
  private above(h = this.overhead) {
    const c = this.camera
    c.position.set(0, h, 0)
    c.up.set(0, 0, -1)
    c.lookAt(0, 0, 0)
    this.aim()
  }

  /** Arranges the four digits: one row on a wide screen, two rows on a tall one. */
  private layout() {
    const H = this.overhead - 10
    const hh = Math.tan((this.camera.fov * Math.PI) / 360) * H, hw = hh * this.aspect
    const L = this.yearU.uLay.value
    if (this.tall) {
      const s = Math.min(hw * 0.86, hh * 0.52)
      L.forEach((l, i) => l.set((i % 2 ? 0.5 : -0.5) * s * 0.92, (i < 2 ? 0.58 : -0.58) * s + hh * 0.16, 10, s))
    } else {
      const s = Math.min(hw * 0.46, hh * 0.98)
      L.forEach((l, i) => l.set((i - 1.5) * s * 0.86, hh * 0.1, 10, s))
    }
    const px = this.engine.shared.uRes.value.y / this.engine.shared.uPx.value
    // Characters are sized so the strokes just close up, at any particle count.
    const digit = (L[0].w / (2 * hh)) * px
    this.yearU.uPop.value = clamp(digit * 0.034 * Math.sqrt(YEAR_N / this.drawn), 4.5, 20)
    return { hh, hw }
  }
  private drawn = YEAR_N

  /** Earth goes once around the Sun, writing as it goes. t runs 0 to 1. */
  orbit(t: number, particles: number) {
    this.calmYear()
    this.lens()
    const sweep = easeInOut(t, 2.1)
    this.settle(sweep * TAU)
    this.build(() => 1)
    this.above()
    this.startYear(particles)
    const y = this.yearU
    y.uSweep.value = sweep
    y.uForm.value = y.uStir.value = y.uMorph.value = y.uGold.value = y.uGone.value = 0
    this.planets[2].u.uGlow.value = smooth(t, 0.1, 0.6)
    const s = 1 + 0.9 * pulse(t, 0, 0.2, 0.85, 1)
    this.planets[2].mesh.scale.setScalar(SPECS[2].r * s)
  }
  private startYear(particles: number) {
    this.year.visible = true
    this.drawn = Math.floor((YEAR_N * Math.max(0.4, particles)) / 4) * 4
    this.year.geometry.setDrawRange(0, this.drawn)
    this.yearU.uStart.value = this.planets[2].angle
    this.layout()
  }

  /** The trail becomes 2026, and 2026 becomes 2027. t in seconds, 0 to 16. */
  turn(t: number, particles: number, calm: boolean) {
    this.calmYear()
    this.lens()
    this.settle(0)
    this.build(() => 1)
    this.planets[2].mesh.scale.setScalar(SPECS[2].r)
    this.above()
    this.startYear(particles)
    const y = this.yearU, { hh, hw } = this.layout()
    y.uSweep.value = 1.01
    y.uForm.value = span(t, 0.1, 2.6)
    y.uStir.value = smooth(t, 3.4, 5.6)
    y.uMorph.value = span(t, 5, 8.4)
    y.uGold.value = smooth(t, 7.8, 9.4)
    y.uGone.value = span(t, 14.2, 17.2)
    y.uTilt.value = Math.sin(t * 0.55 - 0.6) * (calm ? 0.1 : 0.24)
    // The Sun and the planets step back, and become the light behind the year.
    const back = smoother(t, 0, 2.4), dawn = smooth(t, 8, 9.6)
    this.sunU.uSun.value = lerp(1, 0.14 + 0.2 * dawn, back) * (1 - smooth(t, 14, 16.5))
    this.sunU.uScale.value = lerp(1, 0.4, back)
    this.sunU.uCorona.value = 1 + dawn * 0.8
    this.orbitU.uOrbits.value = (1 - back * 0.8) * (1 - smooth(t, 14, 16))
    this.planets.forEach((p, i) => { if (i !== 2) p.mesh.visible = back < 0.98 && ((p.u.uBuild.value = 1 - back), true) })
    this.ringU.uBuild.value = 1 - back
    this.ringsU.uBuild.value = 0
    // Earth comes to rest beneath the figure and glows.
    const e = this.planets[2], er = Math.min(hw, hh) * 0.13
    e.at.lerp(this.tmp.set(0, 6, hh * 0.72), smoother(t, 0.6, 3.4))
    e.mesh.scale.setScalar(lerp(SPECS[2].r, er, smoother(t, 0.6, 3.4)))
    e.mesh.rotation.y += t * 0.12
    e.mesh.updateMatrixWorld()
    e.u.uGlow.value = 0.5 + 0.5 * dawn
    e.u.uLightObj.value.set(-0.45, 0.75, -0.5).normalize().applyQuaternion(this.tmpQ.copy(e.mesh.quaternion).invert())
    this.works.points.visible = this.farStars.visible = t > 7
    this.far.uDawn.value = smooth(t, 7.6, 10.4) * (1 - smooth(t, 14.6, 16.4))
    this.far.uSpan.value.set(hw * 1.18, hh * 1.18)
    this.works.u.uSpread.value.set(hw * 0.95, 1, hh * 0.95)
    this.works.u.uSize.value = Math.min(hw, hh * 1.2)
    this.works.u.uClock.value = t - 8.2
    this.works.u.uDark.value = 1 - smooth(t, 14.4, 16)
    this.starAlpha.value = 0.7 + 0.6 * dawn
  }
  private tmpQ = new THREE.Quaternion()
}
