import * as THREE from 'three'
import type { ASCIIEngine } from '../ascii/ASCIIEngine.ts'
import { spriteCloud, spriteMaterial } from '../ascii/Sprites.ts'
import { EARTH_MAP, PLANETS } from '../shaders/planets.ts'
import { TAU, angleTo, clamp, damp, lerp, rng, smooth, smoother } from '../utils/math.ts'
import { BaseWorld } from './base.ts'
import { HANDOVER } from './Solar.ts'

const GLOBE = /* glsl */ `
uniform float uTime,uAlt,uNight,uLocalOn,uVeil,uDim,uMoon,uWarm; uniform vec3 uSun,uSpot,uEast,uNorth,uMoonAt; uniform vec2 uLocal; uniform sampler2D uRegion;
uniform mat4 projP,viewP;
#define KIND 8
${EARTH_MAP}${PLANETS}
/** Detail that is always the size of the view: octaves fade in as the camera drops and out once they are too fine. */
float terrain(vec2 q, float km){
  float s=0., n=0.;
  for(int i=0;i<9;i++){
    float size=1500./pow(2.6,float(i));
    float w=smoothstep(.012,.05,size/km)*smoothstep(2.4,.7,size/km);
    if(w>0.) s+=w*(vnoise(vec3(q/size+float(i)*17.,float(i)))-.5);
    n+=w;
  }
  return n>0. ? s/max(n,.6)+.5 : .5;
}
float lines(vec2 q, float size, float wide){
  vec2 w=q/size+.5*vec2(vnoise(vec3(q/size*.35,2.)),vnoise(vec3(q/size*.35,7.)));
  vec2 g=abs(fract(w)-.5);
  return 1.-smoothstep(wide,wide*2.4,min(g.x,g.y));
}
/** A town seen from above at night: main roads first, then avenues, then streets. */
float town(vec2 q, float km){
  float r=length(q);
  float body=exp(-r/22.)+.55*exp(-length(q-vec2(38.,-21.))/8.)+.4*exp(-length(q-vec2(-30.,33.))/7.)+.35*exp(-length(q-vec2(-52.,-18.))/6.);
  float blocks=vnoise(vec3(q*1.1,4.));
  body*=.55+.8*blocks;
  float l=0.;
  l+=lines(q,14.,.03)*smoothstep(700.,160.,km);
  l+=lines(rot(.35)*q,4.,.045)*smoothstep(190.,50.,km)*.9;
  l+=lines(rot(.35)*q,1.1,.06)*smoothstep(48.,14.,km)*.8;
  l+=lines(rot(.35)*q,.3,.08)*smoothstep(12.,4.,km)*.7;
  float a=atan(q.y,q.x); 
  l+=(1.-smoothstep(.0,.035,abs(fract(a*5./6.2832+.03*sin(r*.12))-.5)*r*.12))*smoothstep(900.,120.,km)*.8*smoothstep(1.,6.,r);
  float speck=step(.72,vnoise(vec3(floor(q/km*70.),floor(uTime*.4))));
  // Close to the streets the light is lamps and gaps, not a solid glow.
  float close=smoothstep(60.,6.,km); body=mix(body,min(body,.62),close);
  l*=1.-close*.55*(1.-vnoise(vec3(q/km*42.,1.)));
  return body*mix(.35+l*1.15,.06+min(l,1.5)*.62,close)+body*speck*.22;
}
void shade(vec3 ro, vec3 rd){
  float b=-dot(ro,rd); vec3 q=ro+rd*b; float d2=dot(q,q), d=sqrt(d2);
  vec3 col=vec3(0.); float fam=INK_SOFT; gl_FragDepth=1.;
  // Moon first: Earth may pass in front of it.
  if(uMoon>0.){
    vec3 m=ro-uMoonAt; float mb=-dot(m,rd); vec3 mq=m+rd*mb; float md=dot(mq,mq); const float MR=.27;
    if(md<MR*MR&&mb>0.){ vec3 n=(m+rd*(mb-sqrt(MR*MR-md)))/MR; col=planetLook(n,uTime,fam)*(.04+smoothstep(-.1,.9,dot(n,uSun)))*uMoon; gl_FragDepth=.9998; }
  }
  if(d2<1.&&b>0.){
    float t=b-sqrt(1.-d2);
    vec3 p=ro+rd*t, n=normalize(p);
    vec3 sun=uSun;
    col=earthLook(n,sun,uTime,fam);
    float km=uAlt*6371.;
    float near=smoothstep(9000.,2200.,km);
    if(near>0.){
      // Flat coordinates around the destination, in kilometres. Small numbers keep their precision.
      vec3 r=p-uSpot; vec2 k=vec2(dot(r,uEast),dot(r,uNorth))*6371.;
      vec3 m=earthMap(n);
      vec2 uv=vec2(k.x/(uLocal.x*111.2*.996),k.y/(uLocal.x*111.2))*.5+.5;
      float in1=smoothstep(.5,.4,max(abs(uv.x-.5),abs(uv.y-.5)))*uLocalOn;
      m=mix(m,textureLod(uRegion,uv,0.).rgb,in1);
      float land=smoothstep(.42,.58,m.r);
      // The place itself is always on solid ground.
      land=max(land,smoothstep(60.,25.,length(k)));
      float h=smoothstep(.22,.78,terrain(k,km)); h=mix(h,h*fbm(n*7.)*1.9,.6);
      float s=dot(n,sun), day=smoothstep(-.12,.3,s);
      float ridge=pow(1.-abs(h*2.-1.),3.);
      vec3 c=mix(SILVER*(.09+.05*vnoise(vec3(k/km*30.,uTime*.4))), mix(IVORY,GOLD,.15)*(.13+.75*h+.2*ridge*h), land);
      float coast=smoothstep(.0,.5,m.r)*smoothstep(1.,.5,m.r);
      c+=IVORY*coast*.34;
      c=mix(c,IVORY*.75,smoothstep(.3,.8,m.g)*land*.55*smoothstep(150.,900.,km));
      float dark=mix(1.-day,1.,uNight);
      vec3 l=c*mix(.05+1.05*day,.16,uNight);
      l+=GOLD*town(k,km)*dark*land*smoothstep(3200.,700.,km)*1.05;
      l+=GOLD*m.b*dark*.8*smoothstep(500.,2500.,km);
      float cl=clouds(n,uTime)*smoothstep(80.,1600.,km);
      l=mix(l,vec3(.9)*mix(day,.18,uNight),cl*.6);
      col=mix(col,l,near); fam= land>.5 ? INK_ANY : INK_SOFT; if(cl>.5) fam=INK_SOFT;
    }
    float rim=pow(1.-max(dot(n,-rd),0.),2.6);
    float sl=smoothstep(-.35,.5,dot(n,sun));
    col+=mix(vec3(.72,.78,.88),GOLD,uWarm*.8)*rim*(.1+.75*sl)*smoothstep(.02,.4,uAlt);
    vec4 c=projP*viewP*vec4(p,1.); gl_FragDepth=clamp(c.z/c.w*.5+.5,0.,.9997);
  } else if(b>0.||uAlt<.3) {
    float h=max(d-1.,0.); vec3 n=q/max(d,.001);
    float sl=smoothstep(-.5,.5,dot(n,uSun));
    float air=(exp(-h*26.)*.62+exp(-h*7.)*.2)*(.06+.94*sl);
    col+=mix(vec3(.75,.8,.9),GOLD,uWarm*.85)*air;
  }
  // Falling through cloud: the last thing before the city, the first thing after leaving it.
  if(uVeil>0.){
    vec2 s=(vUv-.5)*vec2(1.6,1.);
    float f=fbm(vec3(s*(3.2-uVeil*1.4),uTime*.5))*.62+.38*fbm(vec3(s*7.,uTime*.9+4.));
    float w=smoothstep(1.-uVeil*1.05,1.32-uVeil*.95,f+.32);
    col=mix(col,vec3(.5,.52,.56)*(.35+f*.95),w); if(w>.5) fam=INK_SOFT;
  }
  col*=1.+uWarm*vec3(.12,.02,-.14);
  o=vec4(col*uDim,fam);
}
`
/** Leaves the column where the letter is written empty, whole characters at a time. */
const COLUMN = /* glsl */ `
uniform float uColumn;
float aside(vec4 c){ return 1.-uColumn*(1.-smoothstep(375.,440.,abs(c.x/c.w)*.5*uRes.x/uPx)); }
`
const STARS = /* glsl */ `
in vec3 position; in vec3 aSeed; uniform float uFew,uRise;
void main(){
  vec4 c=projectionMatrix*viewMatrix*vec4(cameraAt()+position*80.,1.);
  float tw=.55+.45*sin(uTime*(.3+aSeed.x*1.4)+aSeed.y*50.);
  float keep=step(aSeed.x,uFew);
  put(c,5.+aSeed.z*aSeed.z*8.,glyph(aSeed.x*9.,aSeed.z>.9?1:0),mix(SILVER,mix(IVORY,GOLD,step(.8,aSeed.y)*.8),aSeed.z),keep*tw*(.35+.65*aSeed.z)*seen(c,1e6)*aside(c),0.);
}
`
const DUST = /* glsl */ `
in vec3 position; in vec3 aSeed; uniform float uGold,uAspect;
void main(){
  // Warm motes drifting up the screen, in no hurry.
  float y=fract(position.y+uTime*(.008+.016*aSeed.x));
  float x=position.x*2.-1.+sin(uTime*.16*(.5+aSeed.y)+aSeed.z*30.)*.07;
  float a=sin(y*3.1416)*(.25+.75*aSeed.y)*(.6+.4*sin(uTime*.9+aSeed.z*40.));
  vec4 c=vec4(x,y*2.2-1.1,0.,1.);
  put(c,5.+aSeed.x*aSeed.x*8.,glyph(aSeed.z*11.,aSeed.x>.8?1:0),mix(GOLD,AMBER,aSeed.y*.7),a*uGold*.62*aside(c),uTime*.3*(aSeed.x-.5));
}
`
const PIN = /* glsl */ `
in vec3 position; uniform vec3 uSpot; uniform float uPin;
void main(){
  vec4 c=projectionMatrix*viewMatrix*vec4(uSpot,1.);
  int i=int(position.x);
  float beat=fract(uTime*.62);
  if(i==0){ put(c,(15.+4.*sin(uTime*3.9))*uPin,32.,mix(GOLD,IVORY,.3),uPin,0.); return; }
  float th=position.y*6.2832+uTime*.3; float r=(12.+34.*beat)*uPx;
  c.xy+=vec2(cos(th),sin(th))*r/uRes*2.*c.w;
  put(c,7.,glyph(position.z,0),GOLD,uPin*(1.-beat)*.9,0.);
}
`

export type Place = { lat: number; lon: number }
/** Where the camera goes when nobody has told it where to look. Somewhere on Earth, no one in particular. */
export const ANYWHERE: Place = { lat: 21, lon: 78 }

export class Earth extends BaseWorld {
  private u
  private stars
  private dust
  private pin
  private lon: number
  private lat = 0
  private sunCam = new THREE.Vector3(0.7, 0.2, 0.4)
  private spot: Place | null = null
  private from = { lat: 0, lon: 0 }
  private veil = 0
  private column = { value: 0 }

  constructor(engine: ASCIIEngine, map: THREE.IUniform<THREE.Texture | null>, startLon: number) {
    super(0.0004, 120)
    this.fov = 48
    this.lon = startLon
    const c = this.camera, blank = new THREE.DataTexture(new Uint8Array(4), 1, 1)
    blank.needsUpdate = true
    this.u = {
      uTime: engine.shared.uTime, uMap: map, uAlt: { value: 2 }, uNight: { value: 0 }, uLocalOn: { value: 0 }, uVeil: { value: 0 }, uDim: { value: 1 }, uMoon: { value: 0 }, uWarm: { value: 0 },
      uSun: { value: new THREE.Vector3(1, 0, 0) }, uSpot: { value: new THREE.Vector3(1, 0, 0) }, uEast: { value: new THREE.Vector3() }, uNorth: { value: new THREE.Vector3() }, uMoonAt: { value: new THREE.Vector3(9, 1, 0) },
      uLocal: { value: new THREE.Vector2(10, 1) }, uRegion: { value: blank as THREE.Texture }, projP: { value: c.projectionMatrix }, viewP: { value: c.matrixWorldInverse },
    }
    this.scene.add(this.sky(GLOBE, this.u, { depthWrite: true, depthTest: true, depthFunc: THREE.AlwaysDepth }))
    const r = rng(5), N = 1500
    const dir = new Float32Array(N * 3), seed = new Float32Array(N * 3), pos = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      const z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z)
      dir.set([Math.cos(a) * s, z, Math.sin(a) * s], i * 3)
      seed.set([r(), r(), r()], i * 3)
      pos.set([r(), r(), r()], i * 3)
    }
    this.stars = { uColumn: this.column, uFew: { value: 1 }, uAlpha: { value: 1 }, uEyeAt: { value: c.position } }
    this.glyphs.add(spriteCloud(N, [['position', dir, 3], ['aSeed', seed, 3]], spriteMaterial(engine.shared, COLUMN + STARS.replace('void main', 'uniform vec3 uEyeAt; vec3 cameraAt(){ return uEyeAt; }\nvoid main'), this.stars)))
    this.dust = { uColumn: this.column, uGold: { value: 0 }, uAspect: { value: 1 } }
    this.glyphs.add(spriteCloud(170, [['position', pos, 3], ['aSeed', seed, 3]], spriteMaterial(engine.shared, COLUMN + DUST, this.dust)))
    this.pin = { uSpot: this.u.uSpot, uPin: { value: 0 } }
    const ring = new Float32Array(23 * 3)
    for (let i = 0; i < 23; i++) ring.set([i, i / 22, r()], i * 3)
    this.glyphs.add(spriteCloud(23, [['position', ring, 3]], spriteMaterial(engine.shared, PIN, this.pin)))
  }

  /** Continue from exactly what the solar system was showing. */
  begin(lat: number, lon: number, sunInView: THREE.Vector3) {
    this.lat = lat
    this.lon = lon
    this.sunCam.copy(sunInView)
    this.spot = null
    this.u.uLocalOn.value = 0
  }
  private frame(lat: number, lon: number, dist: number, shiftY = 0) {
    const c = this.camera
    const n = this.dir(lat, lon, c.position).clone()
    c.position.multiplyScalar(dist)
    c.near = Math.max(0.0002, (dist - 1) * 0.3)
    c.far = 120
    c.up.set(0, 1, 0)
    c.lookAt(0, 0, 0)
    this.lens(this.fov, 0, shiftY)
    this.u.uAlt.value = Math.max(dist - 1, 0.0001)
    // Light that belongs to the camera, turned into the planet's own coordinates.
    this.u.uSun.value.copy(this.sunCam).applyQuaternion(c.quaternion).normalize()
    return n
  }
  private dir(lat: number, lon: number, out: THREE.Vector3) {
    return out.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))
  }
  private plain() {
    this.u.uNight.value = this.u.uVeil.value = this.u.uMoon.value = this.u.uWarm.value = this.dust.uGold.value = this.pin.uPin.value = this.column.value = 0
    this.u.uDim.value = this.stars.uFew.value = this.stars.uAlpha.value = 1
  }
  /** Turning slowly, waiting. */
  wait(dt: number) {
    this.plain()
    this.lon -= dt * 0.075
    this.frame(this.lat, this.lon, HANDOVER)
  }
  /** Chooses the destination, and remembers where we are looking now. */
  aim(p: Place) {
    this.spot = p
    this.from = { lat: this.lat, lon: this.lon }
    const lat = (p.lat * Math.PI) / 180, lon = (p.lon * Math.PI) / 180
    this.dir(lat, lon, this.u.uSpot.value)
    this.u.uEast.value.set(-Math.sin(lon), 0, -Math.cos(lon))
    this.u.uNorth.value.set(-Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon))
    this.u.uLocalOn.value = 0
  }
  setRegion(t: THREE.Texture, half: number) {
    this.u.uRegion.value.dispose()
    this.u.uRegion.value = t
    this.u.uLocal.value.set(half, 1)
    this.u.uLocalOn.value = 1
  }
  /** Turn to face the place, then fall towards it. t runs 0 to 9.5. */
  fall(t: number) {
    this.plain()
    const s = this.spot!, lat = (s.lat * Math.PI) / 180, lon = (s.lon * Math.PI) / 180
    const k = smoother(t, 0, 2.6)
    this.lat = lerp(this.from.lat, lat, k)
    this.lon = this.from.lon + angleTo(this.from.lon, lon) * k
    const z = smoother(t, 2, 9.4)
    const alt = (HANDOVER - 1) * Math.pow(0.0011 / (HANDOVER - 1), z)
    this.u.uNight.value = smooth(t, 3.4, 6)
    this.pin.uPin.value = smooth(t, 1.4, 2.3) * (1 - smooth(t, 7.4, 8.6))
    this.stars.uAlpha.value = 1 - smooth(t, 3, 5)
    this.u.uVeil.value = smooth(t, 8, 9.4)
    this.frame(this.lat, this.lon, 1 + alt)
  }
  /** Up through the clouds and out past the Moon. t runs 0 to 1. */
  rise(t: number, sunInView: THREE.Vector3, lat: number, lon: number) {
    this.plain()
    const s = this.spot ?? ANYWHERE
    const la = (s.lat * Math.PI) / 180, lo = (s.lon * Math.PI) / 180
    const k = smoother(t, 0.35, 1)
    this.sunCam.copy(sunInView)
    const alt = 0.0016 * Math.pow((HANDOVER - 1) / 0.0016, smoother(t, 0, 1))
    this.u.uNight.value = 1 - smooth(t, 0.42, 0.72)
    this.u.uVeil.value = 1 - smooth(t, 0, 0.2)
    this.u.uMoon.value = smooth(t, 0.4, 0.6)
    this.lat = lerp(la, lat, k)
    this.lon = lo + angleTo(lo, lon) * k
    this.frame(this.lat, this.lon, 1 + alt)
    // The Moon slides by on the way out, between us and the planet's edge.
    const c = this.camera, m = this.u.uMoonAt.value as THREE.Vector3
    const p = smooth(t, 0.4, 1)
    m.set(lerp(0.75, -1.0, p) * Math.min(1, this.aspect * 1.1), lerp(0.75, 0.42, p), -lerp(1.6, 2.6, p)).applyQuaternion(c.quaternion).add(c.position)
    this.stars.uAlpha.value = smooth(t, 0.4, 0.8)
  }
  private get far() { return this.tall ? 6.4 : 4.7 }
  /** How far down the lens shifts so that only the top of the planet shows, below the last line of the letter. */
  private get low() {
    this.lens(this.fov)
    const radius = this.camera.projectionMatrix.elements[5] / Math.sqrt(this.far ** 2 - 1)
    return -0.84 - radius
  }
  /** The small Earth that keeps the last words company. show fades it in, clear keeps every particle out of the letter's column. */
  keep(dt: number, show: number, clear: number, gold = 1, glow = 1) {
    this.plain()
    this.lon += dt * 0.05
    this.sunCam.set(-0.55, 0.72, 0.42).normalize()
    this.veil = damp(this.veil, 0, 3, dt)
    // It rises over the bottom edge like something near and small.
    this.frame(0.3, this.lon, this.far, this.low)
    this.column.value = clear
    this.u.uDim.value = 0.62 * show * glow
    this.u.uWarm.value = 0.55
    this.stars.uFew.value = 0.34
    this.stars.uAlpha.value = 0.75 * show
    this.dust.uGold.value = gold * show
  }
  /** Falling away for the last time. t runs 0 to 1. */
  leave(t: number, dt: number) {
    this.keep(dt, 1, 0, 1 - smooth(t, 0, 0.4))
    const far = this.far * Math.pow(16, clamp(t) ** 1.7)
    const s = this.low * (1 - smoother(t, 0, 0.7))
    this.frame(0.3, this.lon, far, s)
    this.u.uDim.value = lerp(0.62, 0.95, smooth(t, 0, 0.4))
    this.stars.uFew.value = 0.34 + 0.66 * t
  }
  get longitude() { return this.lon }
}
