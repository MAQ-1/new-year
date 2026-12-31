import * as THREE from 'three'
import { NOISE, PALETTE } from '../shaders/common.ts'
import type { Uniforms } from './pass.ts'

/**
 * Free-flying characters. Each point is one glyph with its own position, size, rotation and light.
 * A world supplies the body of main(); it calls put() once per character.
 */
const VERT_HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
uniform float uTime, uPx, uAlpha, uMaxSize;
uniform vec2 uRes, uClip;
uniform sampler2D uDepth;
out vec3 vCol; out float vA; out float vG; out vec2 vR;
${NOISE}${PALETTE}
const int SOFT[8]=int[8](46,44,39,96,58,59,45,46);
const int MID[12]=int[12](43,61,126,42,94,47,92,124,40,41,60,62);
const int HARD[10]=int[10](35,37,38,64,36,56,87,77,66,48);
float glyph(float seed, int set){
  int k=int(floor(fract(seed)*120.));
  int c= set==0 ? SOFT[k%8] : set==1 ? MID[k%12] : set==2 ? HARD[k%10] : (k%36<10 ? 48+k%36 : 55+k%36);
  return float(c-32);
}
/** 0 when a solid surface in the ASCII scene stands in front of this point. */
float seen(vec4 clip, float slack){
  vec2 uv=clip.xy/clip.w*.5+.5;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return 1.;
  float d=textureLod(uDepth,uv,0.).r;
  if(d>=.99999) return 1.;
  float z=uClip.x*uClip.y/(uClip.y-d*(uClip.y-uClip.x));
  return clip.w<z*(1.+slack)+slack ? 1. : 0.;
}
/** size is in CSS pixels. */
void put(vec4 clip, float size, float g, vec3 col, float a, float spin){
  float s=min(size,uMaxSize)*uPx;
  a*=uAlpha;
  // Below a few pixels a glyph is only a speck: keep it drawable and trade size for light.
  float low=5.*uPx;
  if(s<low){ a*=max(s/low,.12); s=low; }
  if(a<.004||clip.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; vA=0.; vG=0.; vCol=vec3(0.); vR=vec2(1.,0.); return; }
  gl_Position=clip; gl_PointSize=s;
  vCol=col; vA=a; vG=g; vR=vec2(cos(spin),sin(spin));
}
`

const FRAG = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D uSprites; uniform float uFade,uScrimK; uniform vec4 uScrim;
in vec3 vCol; in float vA; in float vG; in vec2 vR;
out vec4 o;
void main(){
  vec2 p=gl_PointCoord-.5;
  p=vec2(p.x*vR.x-p.y*vR.y,p.x*vR.y+p.y*vR.x)+.5;
  if(p.x<0.||p.y<0.||p.x>1.||p.y>1.) discard;
  float g=floor(vG+.5);
  vec2 cell=vec2(mod(g,16.),floor(g/16.));
  float a=texture(uSprites,(cell+clamp(p,.03,.97))/vec2(16.,6.),-.6).r;
  a=smoothstep(.12,.75,a)*vA*uFade;
  // Nothing speaks over the words.
  a*=1.-uScrimK*(1.-smoothstep(.45,1.2,length((gl_FragCoord.xy-uScrim.xy)/uScrim.zw)));
  if(a<.004) discard;
  o=vec4(vCol*a,a);
}
`

export type SpriteShared = {
  uTime: THREE.IUniform<number>
  uPx: THREE.IUniform<number>
  uFade: THREE.IUniform<number>
  uScrim: THREE.IUniform<THREE.Vector4>
  uScrimK: THREE.IUniform<number>
  uRes: THREE.IUniform<THREE.Vector2>
  uSprites: THREE.IUniform<THREE.Texture | null>
  uDepth: THREE.IUniform<THREE.Texture | null>
  uClip: THREE.IUniform<THREE.Vector2>
}

export const spriteMaterial = (shared: SpriteShared, body: string, uniforms: Uniforms = {}) =>
  new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT_HEAD + body,
    fragmentShader: FRAG,
    uniforms: { uAlpha: { value: 1 }, uMaxSize: { value: 46 }, ...shared, ...uniforms },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquation: THREE.AddEquation,
  })

type Attr = [name: string, data: Float32Array, size: number]
export const spriteCloud = (count: number, attrs: Attr[], material: THREE.Material) => {
  const g = new THREE.BufferGeometry()
  // three needs a position attribute to know the draw count; worlds use it as the main seed or location.
  for (const [n, d, s] of attrs) g.setAttribute(n, new THREE.BufferAttribute(d, s))
  g.setDrawRange(0, count)
  const p = new THREE.Points(g, material)
  p.frustumCulled = false
  return p
}
