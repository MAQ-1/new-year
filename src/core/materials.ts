import * as THREE from 'three'
import { STUDIO } from './glsl.ts'

/** Values every paper surface shares. */
export const U = {
  uTime: { value: 0 }, uWind: { value: 1 }, uPaper: { value: null as THREE.Texture | null },
  /** Window light falling through leaves: 1 at the desk, 0 in the studio. */
  uLeaves: { value: 1 }, uRim: { value: 0 },
  /** Advances from 0 while the planet's things pop up. */
  uGrow: { value: 9 }, uHome: { value: 0 },
}

const LEAVES = /* glsl */ `
float leafShade(vec3 w){
  if(uLeaves<.01) return 1.;
  vec2 p=w.xz+w.y*vec2(.8,.45); float t=uTime*.35, s=1.;
  // window bars, very soft
  vec2 b=mat2(.94,.34,-.34,.94)*p; float bar=smoothstep(.0,.55,abs(fract(b.x/5.2+.18)-.5)*5.2-.16);
  // leaves on two slow branches
  float l=0.; for(int i=0;i<2;i++){ float k=float(i); vec2 q=mat2(.8,.6,-.6,.8)*(p+vec2(.09*sin(t+k*2.),.07*cos(t*1.3+k)))*(1.5+.6*k)+k*3.7; vec2 c=floor(q),f=fract(q)-.5; float h=fract(sin(dot(c,vec2(12.98,78.23)))*43758.5); float a=h*6.28+.18*sin(t*2.+h*9.); f+=.22*vec2(sin(h*40.),cos(h*57.)); f=mat2(cos(a),sin(a),-sin(a),cos(a))*f; float e=length(vec2(f.x*2.5,f.y*(1.05+.5*abs(f.y)))); l=max(l,smoothstep(.52,.20,e)*step(.36,h)); }
  float away=smoothstep(-5.5,.5,p.x-p.y*.4);
  s=mix(.58,1.,bar)*(1.-.36*l*(1.-away*.45))*mix(1.12,.90,away);
  return mix(1.,s,uLeaves);
}`

export type PaperOptions = { grow?: boolean; sway?: number; color?: THREE.ColorRepresentation; double?: boolean; grain?: number; vertex?: string; vertexPars?: string; fragment?: string; fragmentPars?: string; late?: string; /** 0..1 glaze, for the few things that are not paper */ gloss?: number; /** dissolves into the studio wall */ studio?: Record<string, THREE.IUniform>; uniforms?: Record<string, THREE.IUniform>; key?: string; smooth?: boolean; vertexColors?: boolean; transparent?: boolean }

const GROW_PARS = /* glsl */ `attribute vec4 aLife; uniform float uGrow; varying float vSeed;`
const GROW = /* glsl */ `
  vSeed=aLife.y;
  { float g=clamp((uGrow-aLife.x)*4.2,0.,1.), u=g-1., s=g<=0.?0.:1.+2.3*u*u*u+1.3*u*u, tw=(1.-g)*(1.-g)*1.7;
    transformed.xz=mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*transformed.xz*mix(.35,1.,min(1.,g*1.6))*step(.0001,g); transformed.y*=s;
    float y=max(0.,transformed.y), poke=exp(-max(0.,uTime-aLife.z)*2.4)*step(aLife.z,uTime)*step(.001,aLife.z);
    transformed.x+=(SWAY)*y*y*uWind*(.045*sin(uTime*1.35+aLife.y*6.3)+.02*sin(uTime*3.1+aLife.y*19.))+(SWAY)*poke*.16*y*sin(uTime*19.);
    transformed.y*=1.-poke*.12*sin(uTime*15.)*step(.01,SWAY); }`

function hook(m: THREE.Material, o: PaperOptions, depth: boolean) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.studio, o.uniforms)
    const sway = (o.sway ?? 0).toFixed(3)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime,uWind; varying vec3 vWorld,vLocal; ${o.grow ? GROW_PARS : ''} ${o.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLocal=transformed; ${o.grow ? GROW.replaceAll('SWAY', sway) : ''} ${o.vertex ?? ''}\n{ vec4 w=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n w=instanceMatrix*w;\n#endif\n vWorld=(modelMatrix*w).xyz; }`)
    if (depth) return
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime,uLeaves,uRim,uHome; uniform sampler2D uPaper; varying vec3 vWorld,vLocal; ${o.grow ? 'varying float vSeed;' : ''} ${LEAVES} ${o.studio ? `uniform float uStudio; uniform vec2 uRes; ${STUDIO}` : ''} ${o.fragmentPars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec4 tooth=texture2D(uPaper,vLocal.xy*${(o.grain ?? 1.1).toFixed(2)}+vLocal.zx*${((o.grain ?? 1.1) * 0.83).toFixed(2)}); diffuseColor.rgb*=.93+.07*tooth.g+.055*(tooth.a-.5)+.05*tooth.r; ${o.fragment ?? ''}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/(getShadow\( directionalShadowMap[^;]*: 1\.0;)/, '$1\n directLight.color*=leafShade(vWorld);'))
      .replace('#include <opaque_fragment>', `{ float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.)*uRim; outgoingLight+=diffuseColor.rgb*vec3(1.,.86,.66)*rim*.42; }\n${o.gloss ? `{ vec3 hv=normalize(directionalLights[0].direction+normalize(vViewPosition)); float nh=max(dot(normal,hv),0.); outgoingLight+=vec3(1.,.95,.86)*(${o.gloss.toFixed(2)}*(pow(nh,90.)*1.1+pow(nh,14.)*.16)); outgoingLight+=vec3(.9,.95,1.)*${(o.gloss * 0.16).toFixed(3)}*pow(1.-max(dot(normal,normalize(vViewPosition)),0.),4.); }` : ''}\n${o.late ?? ''}\n#include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', o.studio && o.key !== 'desk' ? 'gl_FragColor.rgb=mix(gl_FragColor.rgb,studio(gl_FragCoord.xy/uRes),uStudio);' : '#include <dithering_fragment>')
  }
  m.customProgramCacheKey = () => `${depth ? 'd' : 'c'}|${o.key ?? ''}|${o.grow ? 1 : 0}|${o.sway ?? 0}|${o.grain ?? 1.1}|${o.gloss ?? 0}|${o.studio ? 1 : 0}`
}

/** Dead-matte card. Every handmade thing on screen is cut from this. */
export function paper(o: PaperOptions = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color: o.color ?? 0xffffff, vertexColors: o.vertexColors ?? true, flatShading: !o.smooth, side: o.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.transparent })
  hook(m, o, false)
  return m
}
/** Matching shadow caster, for surfaces whose shape is changed in the vertex shader. */
export function paperShadow(o: PaperOptions = {}): THREE.MeshDepthMaterial { const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); hook(m, o, true); return m }
