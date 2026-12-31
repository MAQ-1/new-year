import * as THREE from 'three'
import { spriteCloud, spriteMaterial, type SpriteShared } from '../ascii/Sprites.ts'
import { rng, type V3 } from '../utils/math.ts'

export type Burst = { at: number; p: V3; size: number; warm: number; kind: 0 | 1 | 2 }

/** Each burst rises as a thread of light, opens, hangs, and falls. kind: 0 sphere, 1 ring, 2 willow. */
const VERT = /* glsl */ `
in vec3 position; in vec4 aBurst; in vec4 aStyle; // xyz + start, size + warmth + kind + id
uniform float uClock,uScale,uDark,uSize; uniform vec3 uUp,uSpread;
void main(){
  float q=position.x,k=position.y,w=position.z;
  float rise=.9, t=uClock-aBurst.w;
  vec3 c=aBurst.xyz*uSpread; float S=aStyle.x*uSize;
  vec3 p; float a, size=11.;
  if(t<0.){ // the climb
    float u=1.+t/rise; float lead=u-q*.16;
    a=(u>0.&&k<.1)?(1.-q)*smoothstep(0.,.1,lead):0.;
    p=c-uUp*S*3.2*pow(1.-clamp(lead,0.,1.),1.6)+(vec3(w,q,k)-.5)*S*.03;
  } else {
    float th=q*6.2832,z=k*2.-1.; vec3 d=vec3(sqrt(1.-z*z)*vec2(cos(th),sin(th)),z);
    if(aStyle.z>.5&&aStyle.z<1.5) d=normalize(vec3(cos(th),sin(th)*.35+(k-.5)*.1,sin(th)));
    float life=aStyle.z>1.5?3.4:2.3; float lag=floor(w*4.)*.05; float s=max(t-lag,0.);
    float e=1.-exp(-s*2.6);
    p=c+d*S*e*(.86+.14*w)-uUp*S*(aStyle.z>1.5?.17:.085)*s*s;
    a=1.25*exp(-s*.72)*smoothstep(life,life*.55,s)*(1.-lag*3.4)*step(lag,t);
    a*=.7+.3*sin(uClock*17.+q*60.)*smoothstep(.8,1.6,s);
    size=mix(17.,10.,smoothstep(0.,1.5,s));
  }
  vec4 mv=viewMatrix*modelMatrix*vec4(p,1.);
  vec4 cl=projectionMatrix*mv;
  vec3 col=mix(IVORY,mix(GOLD,AMBER,w),aStyle.y);
  col=mix(IVORY*1.15,col,smoothstep(0.,.35,max(t,0.)));
  put(cl,size*uScale,glyph(q*31.+floor(max(t,0.)*5.+w*5.)*.13,t<.5?2:t<1.5?1:0),col,a*seen(cl,.01)*uDark,q*6.);
}
`

export const fireworks = (shared: SpriteShared, bursts: Burst[], each: number, up: THREE.Vector3) => {
  const n = bursts.length * each
  const seed = new Float32Array(n * 3), at = new Float32Array(n * 4), style = new Float32Array(n * 4)
  const r = rng(12)
  bursts.forEach((b, i) => {
    for (let j = 0; j < each; j++) {
      const o = i * each + j
      seed.set([r(), r(), r()], o * 3)
      at.set([...b.p, b.at], o * 4)
      style.set([b.size, b.warm, b.kind, i], o * 4)
    }
  })
  const u = { uClock: { value: -10 }, uScale: { value: 1 }, uDark: { value: 1 }, uSize: { value: 1 }, uSpread: { value: new THREE.Vector3(1, 1, 1) }, uUp: { value: up } }
  const points = spriteCloud(n, [['position', seed, 3], ['aBurst', at, 4], ['aStyle', style, 4]], spriteMaterial(shared, VERT, u))
  return { points, u }
}
