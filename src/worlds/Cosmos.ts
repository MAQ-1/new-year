import * as THREE from 'three'
import type { ASCIIEngine } from '../ascii/ASCIIEngine.ts'
import { spriteCloud, spriteMaterial } from '../ascii/Sprites.ts'
import { TAU, easeIn, gauss, path, rng, smooth, smoother, type V3 } from '../utils/math.ts'
import { BaseWorld } from './base.ts'

const N = 52000
const HOME = new THREE.Vector3(18, -10, -215)
const TILT: [number, number] = [0.95, 0.24]
const RADIUS = 52
/** The arm the Sun lives in, as angle and distance inside the galaxy. */
const SUN: [number, number] = [2.3, 27]
const PITCH = 2.55

const STARS = /* glsl */ `
in vec3 position; // seeds
in vec3 aLocal,aCentre; in vec4 aKind; // tilt x, tilt z, spin, brightness
uniform float uBang,uBlast,uCalm;
void main(){
  float q=position.x,k=position.y,w=position.z;
  float a=min(uBang,12.)*aKind.z/(1.+length(aLocal.xz)*.12);
  vec3 h=aLocal;
  h.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*h.xz;
  h.yz=rot(aKind.x)*h.yz; h.xy=rot(aKind.y)*h.xy;
  h+=aCentre;
  // The blast: three shells at different speeds, all slowing as they go.
  float th=q*6.2832, z=k*2.-1.; vec3 dir=vec3(sqrt(1.-z*z)*vec2(cos(th),sin(th)),z);
  float shell=w<.34?1.:w<.7?.66:.36;
  float grow=1.-exp(-uBang*(.9+.5*shell));
  float R=uBlast*shell*(.82+.3*hash1(q*91.+w))*grow;
  vec3 turb=vec3(vnoise(dir*3.+uBang*.4),vnoise(dir.yzx*3.+9.+uBang*.4),vnoise(dir.zxy*3.+21.))-.5;
  vec3 e=dir*R+turb*R*.42*smoothstep(.2,2.,uBang)*uCalm;
  float sp=.7*smoothstep(0.,3.,uBang)*(1.2-shell)*uCalm;
  e.xz=rot(sp)*e.xz;
  // Gravity gathers the debris into galaxies, each star in its own time.
  float form=smoothstep(1.3+q*1.7,4.2+q*2.,uBang);
  form=form*form*(3.-2.*form);
  vec3 p=mix(e,h,form);
  p+=turb*22.*form*(1.-form)*4.*uCalm;
  vec4 mv=viewMatrix*vec4(p,1.);
  vec4 c=projectionMatrix*mv;
  float d=max(-mv.z,.01);
  float hot=exp(-uBang*.8);
  float front=exp(-abs(length(p)-uBlast*grow*.98)/7.)*exp(-uBang*.55);
  float bright=aKind.w*mix(1.,1.15,form)+hot*1.3+front;
  vec3 col=k<.16?mix(IVORY,GOLD,.75):k<.62?IVORY:SILVER;
  col=mix(col,mix(IVORY,GOLD,q),hot*.8);
  float tw=.75+.25*sin(uTime*(1.+q*3.)+k*40.);
  float fade=smoothstep(.6,5.,d)*(1.-smoothstep(330.,620.,d))*smoothstep(0.,.12,uBang);
  float size=(190.+380.*w*w)/d*(1.+hot*1.2);
  size=max(size,4.2);
  int set=bright>1.15?2:w>.93?1:w>.8?3:0;
  put(c,size*(uMaxSize/46.),glyph(q*17.+floor(uTime*.6+k*20.)*.31*step(.6,w),set),col,bright*tw*fade,(q-.5)*(hot*8.+uTime*.15));
}
`

const SPACE = /* glsl */ `
uniform float uTime,uBang,uBlast,uDim,uStar,uCalm; uniform vec3 uHome,uSunAt; uniform vec2 uTilt; uniform float uR;
float disc(vec3 ro, vec3 rd, out float warm){
  // Bring the ray into the galaxy's own plane.
  vec3 p=ro-uHome, d=rd;
  p.xy=rot(-uTilt.y)*p.xy; d.xy=rot(-uTilt.y)*d.xy;
  p.yz=rot(-uTilt.x)*p.yz; d.yz=rot(-uTilt.x)*d.yz;
  warm=0.; float sum=0.;
  // Three thin sheets give the disc some thickness when seen from inside.
  for(int i=-1;i<=1;i++){
    float t=(float(i)*1.1-p.y)/d.y; if(t<0.) continue;
    vec3 h=p+d*t; float r=length(h.xz); if(r>uR*1.35) continue;
    float a=atan(h.z,h.x)-min(uBang,12.)*.35/(1.+r*.12);
    float arm=.5+.5*cos(2.*(a-log(1.+r*.35)*${PITCH.toFixed(3)}));
    float clump=fbm(vec3(h.xz*.14,float(i)*3.+uTime*.02));
    float dust=smoothstep(.42,.7,fbm(vec3(h.xz*.23+40.,1.)));
    float dens=pow(arm,2.8)*exp(-r/(uR*.5))*1.7*smoothstep(.3,.75,clump+.12)*(1.-.85*dust)*smoothstep(3.,14.,r);
    float core=exp(-r*r/38.);
    float g=(dens+core*.95)*smoothstep(uR*1.35,uR*.7,r)*smoothstep(1.5,30.,t);
    sum+=g*.34; warm=max(warm,core);
  }
  return sum;
}
void shade(vec3 ro, vec3 rd){
  vec3 col=vec3(0.); float fam=INK_ANY;
  float near=dot(-ro,rd); float b=length(ro+rd*near);
  if(uBang<7.){
    // Expanding shells of light, thickest at the limb.
    float n=fbm(rd*7.+vec3(0.,0.,uBang*.3));
    for(int i=0;i<3;i++){
      float s=i==0?1.:i==1?.66:.36;
      float R=uBlast*s*(1.-exp(-uBang*(.9+.5*s)));
      float w=1.4+R*(.05+.05*n);
      float l=exp(-sq((b-R*(.92+.16*n))/w))*step(0.,near+R);
      col+=mix(GOLD,IVORY,s)*l*(.45+n)*exp(-uBang*(.72-.3*s))*1.7;
    }
    float heat=exp(-uBang*1.05);
    col+=mix(IVORY,GOLD,.4)*exp(-b*b/(14.+uBang*uBang*420.))*heat*(.35+1.5*n*n*1.6);
  }
  // Nebulae: faint, wide, mostly emptiness.
  float form=smoothstep(1.9,4.4,uBang);
  float neb=fbm(rd*2.6+vec3(3.,uTime*.006,0.));
  float veil=smoothstep(.5,.82,neb+.12*fbm(rd*9.+uTime*.01));
  col+=mix(DIM,SILVER,neb)*veil*.34*form;
  float warm; float g=disc(ro,rd,warm)*form;
  col+=mix(mix(SILVER,IVORY,clamp(g*1.5,0.,1.)),GOLD,warm*.7)*g;
  // The one star we are going to.
  vec3 ts=uSunAt-ro; float ds=length(ts); float ang=acos(clamp(dot(ts/ds,rd),-1.,1.));
  col+=GOLD*exp(-pow(ang*ds/(uStar*.9+.001),1.2))*uStar*1.3;
  if(max(col.r,col.g)<.2) fam=INK_SOFT;
  o=vec4(col*uDim,fam);
}
`

const v: V3 = [0, 0, 0]

/** The universe: one explosion, everything it scattered, and a galaxy worth flying to. */
export class Cosmos extends BaseWorld {
  readonly sun = new THREE.Vector3()
  private u
  private su
  private cloud: THREE.Points
  private eye
  private at
  private target = new THREE.Vector3()

  constructor(engine: ASCIIEngine, calm: boolean) {
    super(0.5, 900)
    this.fov = 58
    const local = new THREE.Vector3(Math.cos(SUN[0]) * SUN[1], 0, Math.sin(SUN[0]) * SUN[1])
    this.sun.copy(this.place(local))
    this.u = {
      uBang: { value: 0 }, uBlast: { value: 135 }, uAlpha: { value: 1 }, uMaxSize: { value: 46 },
      uCalm: { value: calm ? 0.25 : 1 },
    }
    this.su = {
      uTime: engine.shared.uTime, uBang: this.u.uBang, uBlast: this.u.uBlast, uDim: { value: 1 }, uStar: { value: 0 }, uCalm: this.u.uCalm,
      uHome: { value: HOME }, uSunAt: { value: this.sun }, uTilt: { value: new THREE.Vector2(...TILT) }, uR: { value: RADIUS },
    }
    this.cloud = this.build(engine)
    this.glyphs.add(this.cloud)
    this.scene.add(this.sky(SPACE, this.su))

    const s = this.sun
    const up = (d: number): V3 => {
      const p = this.place(local.clone().multiplyScalar(1).add(new THREE.Vector3(d * 0.35, d * 0.55, d * 0.75)))
      return [p.x, p.y, p.z]
    }
    this.eye = path([
      { t: 0, p: [0, 0, 64] }, { t: 1.2, p: [0, 0, 74] }, { t: 3.6, p: [-6, 5, 52] }, { t: 6.2, p: [-10, 26, -78] },
      { t: 8.4, p: up(46) }, { t: 9.7, p: up(12) }, { t: 10.8, p: up(1.6) },
    ])
    this.at = path([
      { t: 0, p: [0, 0, 0] }, { t: 2.4, p: [0, 0, 0] }, { t: 5.4, p: [HOME.x, HOME.y, HOME.z] },
      { t: 8.2, p: [s.x, s.y, s.z] }, { t: 11, p: [s.x, s.y, s.z] },
    ])
  }

  /** From the galaxy's own coordinates to the universe's. */
  private place(p: THREE.Vector3) {
    // Matches rot() in the shader, which is applied as a row-major 2D turn.
    const c1 = Math.cos(TILT[0]), s1 = Math.sin(TILT[0]), c2 = Math.cos(TILT[1]), s2 = Math.sin(TILT[1])
    const y = p.y * c1 + p.z * s1, z = -p.y * s1 + p.z * c1
    return new THREE.Vector3(p.x * c2 + y * s2, -p.x * s2 + y * c2, z).add(HOME)
  }

  private build(engine: ASCIIEngine) {
    const r = rng(2027)
    const seed = new Float32Array(N * 3), local = new Float32Array(N * 3), centre = new Float32Array(N * 3), kind = new Float32Array(N * 4)
    const others = Array.from({ length: 26 }, () => ({
      c: [(r() - 0.5) * 520, (r() - 0.5) * 300, -20 - r() * 420], R: 9 + r() * r() * 34, arms: r() < 0.3 ? 0 : 2 + ((r() * 2) | 0),
      tx: (r() - 0.5) * 3, tz: (r() - 0.5) * 2, spin: 0.2 + r() * 0.5,
    }))
    const spiral = (R: number, arms: number, pitch: number, thin: number): V3 => {
      const rad = Math.pow(r(), 0.72) * R
      if (arms === 0 || r() < 0.14) {
        const g = R * 0.16
        return [gauss(r) * g, gauss(r) * g * 0.6, gauss(r) * g]
      }
      const a = (Math.floor(r() * arms) / arms) * TAU + Math.log(1 + rad * (18 / R)) * pitch + gauss(r) * (0.16 + 0.12 * r())
      return [Math.cos(a) * rad, gauss(r) * R * thin * (1 - (rad / R) * 0.6), Math.sin(a) * rad]
    }
    for (let i = 0; i < N; i++) {
      seed.set([r(), r(), r()], i * 3)
      const u = r()
      if (u < 0.5) {
        const p = spiral(RADIUS, 2, PITCH, 0.022)
        // The Sun's own neighbourhood is kept clear.
        local.set(p, i * 3)
        centre.set([HOME.x, HOME.y, HOME.z], i * 3)
        kind.set([TILT[0], TILT[1], -0.35, 0.4 + r() * 0.6], i * 4)
      } else if (u < 0.78) {
        const g = others[(r() * others.length) | 0]
        local.set(spiral(g.R, g.arms, 2.2, 0.03), i * 3)
        centre.set(g.c, i * 3)
        kind.set([g.tx, g.tz, g.spin, 0.35 + r() * 0.55], i * 4)
      } else if (u < 0.86) {
        const k = (r() * 14) | 0, q = rng(k * 77 + 5)
        const s = 3 + q() * 5
        local.set([gauss(r) * s, gauss(r) * s, gauss(r) * s], i * 3)
        centre.set([(q() - 0.5) * 420, (q() - 0.5) * 220, 30 - q() * 380], i * 3)
        kind.set([0, 0, 0.1, 0.6], i * 4)
      } else {
        local.set([(r() - 0.5) * 620, (r() - 0.5) * 380, 60 - r() * 520], i * 3)
        kind.set([0, 0, 0, 0.3 + r() * 0.7], i * 4)
      }
    }
    return spriteCloud(N, [['position', seed, 3], ['aLocal', local, 3], ['aCentre', centre, 3], ['aKind', kind, 4]], spriteMaterial(engine.shared, STARS, this.u))
  }

  private count(particles: number) {
    this.cloud.geometry.setDrawRange(0, Math.floor(N * particles))
  }

  /** From the first light to the doorstep of the Sun. t runs 0 to 10.8. */
  arrive(t: number, origin: THREE.Vector2, particles: number) {
    this.count(particles)
    this.u.uBang.value = t
    this.u.uAlpha.value = 1
    this.su.uDim.value = 1
    this.su.uStar.value = easeIn((t - 7) / 3.8, 2) * 1.0
    const e = this.eye(t, v)
    this.camera.position.set(e[0], e[1], e[2])
    this.at(t, v)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(this.target.set(v[0], v[1], v[2]))
    this.camera.rotateZ(Math.sin(smoother(t, 2, 8.5) * Math.PI) * 0.16)
    // The universe begins under the visitor's hand, then the camera re-centres on it.
    const k = 1 - smoother(t, 0.3, 3.2)
    this.lens(this.fov + 16 * Math.exp(-t * 1.6) * smooth(t, 0, 0.2) + 10 * smooth(t, 8, 10) * (1 - smooth(t, 10, 10.8)), origin.x * k, origin.y * k)
  }

  /** The way back out: the galaxy shrinks behind us until nothing is left. t runs 0 to 1. */
  leave(t: number, particles: number) {
    this.count(particles)
    this.u.uBang.value = 30
    const d = 3 * Math.pow(260, easeIn(t, 0.85))
    const dir = this.target.set(0.25, 0.62, 0.74).normalize()
    const s = smoother(t, 0.12, 0.6)
    const look = new THREE.Vector3().lerpVectors(this.sun, HOME, s)
    this.camera.up.set(0, 1, 0)
    this.camera.position.copy(look).addScaledVector(dir, d)
    this.camera.lookAt(look)
    const gone = 1 - smooth(t, 0.58, 0.94)
    this.u.uAlpha.value = gone * smooth(t, 0, 0.08)
    this.su.uDim.value = gone
    this.su.uStar.value = 0.8 * (1 - smooth(t, 0, 0.2))
    this.lens(this.fov)
  }
}
