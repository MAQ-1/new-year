import * as THREE from 'three'
import { CELL_ASPECT, COUNT, glyphShapes, gridAtlas, spriteAtlas } from './GlyphAtlas.ts'
import { Pass } from './pass.ts'
import type { SpriteShared } from './Sprites.ts'
import { NOISE } from '../shaders/common.ts'

/** Something the camera can be inside of. */
export interface World {
  /** Solid, lit imagery. Rendered small, then rebuilt out of characters. */
  readonly scene: THREE.Scene
  /** Characters that move freely through the same space. Drawn at full resolution. */
  readonly glyphs: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  resize(aspect: number): void
}

type Look = {
  /** Darkens cells that sit just behind a nearer edge, so silhouettes read clearly. */
  halo: number
  bloom: number
  /** How restless the characters are. */
  live: number
  gain: number
}
export const LOOK: Look = { halo: 0, bloom: 0.3, live: 0.05, gain: 1 }

export type Frame = {
  a: World | null
  b: World | null
  mix: number
  look: Look
  time: number
}

const PICK = /* glsl */ `
uniform sampler2D uA,uB,uDepthA,uDepthB,uShapes,uPrev;
uniform vec2 uGrid; uniform vec4 uClips;
uniform float uMix,uTime,uHalo,uLive,uGain;
layout(location=0) out vec4 oCell;
layout(location=1) out vec4 oCol;
${NOISE}
float lin(float d, vec2 c){ return c.x*c.y/(c.y-d*(c.y-c.x)); }
float depthAt(vec2 uv){
  float d=uMix<.5 ? texture(uDepthA,uv).r : texture(uDepthB,uv).r;
  return lin(d, uMix<.5 ? uClips.xy : uClips.zw);
}
void main(){
  vec2 c=floor(gl_FragCoord.xy);
  float v[6]; vec3 sum=vec3(0.); float fam=0., peak=0.;
  // The handover between two places happens character by character, never as a flat fade.
  float n=hash2(c)*.5+.5*vnoise(vec3(c*.07,3.));
  float w=smoothstep(n*.72,n*.72+.28,uMix);
  for(int i=0;i<6;i++){
    vec2 uv=(c+vec2((float(i%2)+.5)*.5,1.-(float(i/2)+.5)/3.))/uGrid;
    vec4 s= w<=0. ? texture(uA,uv) : w>=1. ? texture(uB,uv) : mix(texture(uA,uv),texture(uB,uv),w);
    s.rgb*=uGain;
    float l=max(max(s.r,s.g),s.b)*.6+dot(s.rgb,vec3(.3,.5,.2))*.4;
    v[i]=min(l,1.); sum+=s.rgb; peak=max(peak,v[i]); fam=max(fam,s.a);
  }
  if(uHalo>0.){
    vec2 e=1./uGrid, uv=(c+.5)*e;
    float d=depthAt(uv);
    float m=min(min(depthAt(uv+vec2(e.x,0.)),depthAt(uv-vec2(e.x,0.))),min(depthAt(uv+vec2(0.,e.y)),depthAt(uv-vec2(0.,e.y))));
    float h=1.-uHalo*smoothstep(.12,.5,(d-m)/max(m,.001));
    for(int i=0;i<6;i++) v[i]*=h;
    sum*=h; peak*=h;
  }
  // Faint light becomes sparse characters instead of an even carpet of them, and the pattern slowly breathes.
  float seedC=hash2(c+.5), turn=floor(uTime*(.25+.35*seedC)+seedC*9.);
  const float FLOOR=.2;
  if(peak<FLOOR){
    float keepIt=hash3(vec3(c,turn));
    if(peak<.012||keepIt>pow(peak/FLOOR,1.25)){ oCell=vec4(0.); oCol=vec4(sum/6.,1.); return; }
    float up=mix(FLOOR,peak,.45)/peak; sum*=up; peak*=up;
    const int DUST[8]=int[8](14,14,7,12,26,14,64,13);
    vec3 dust=sum/6.; float top=max(max(dust.r,dust.g),max(dust.b,.001));
    oCell=vec4(float(DUST[int(fract(keepIt*91.7+seedC)*7.99)])/255.,peak,0.,1.);
    oCol=vec4(dust/top*mix(.3,.62,peak/FLOOR),1.); return;
  }
  float low=1.; for(int i=0;i<6;i++) low=min(low,v[i]);
  float flatness=smoothstep(.55,.05,(peak-low)/peak);
  // Contrast is raised within the cell, relative to its own peak, so faint cells keep their shape.
  float tick=floor(uTime*3.+hash2(c)*7.);
  vec4 t0; vec2 t1;
  for(int i=0;i<6;i++){
    float s=pow(v[i]/peak,1.7)*peak;
    s+= (hash3(vec3(c,tick+float(i)))-.5)*uLive*peak;
    if(i<4) t0[i]=s; else t1[i-4]=s;
  }
  int want= fam<.17 ? 7 : fam<.5 ? 1 : fam<.84 ? 2 : 4;
  int prev=int(texelFetch(uPrev,ivec2(c),0).r*255.+.5);
  float best=1e9, keep=1e9; int g=0;
  for(int i=1;i<${COUNT};i++){
    vec4 a=texelFetch(uShapes,ivec2(i,0),0), b=texelFetch(uShapes,ivec2(i,1),0);
    vec4 d0=a-t0; vec2 d1=b.xy-t1;
    float d=dot(d0,d0)+dot(d1,d1);
    if((int(b.w*255.+.5)&want)==0) d+=.12;
    // On even surfaces many characters fit equally well: let each cell have its own favourites.
    d+=hash3(vec3(c+turn*.37,float(i)))*(.012+.17*flatness)*(.35+peak);
    if(d<best){ best=d; g=i; }
    if(i==prev) keep=d;
  }
  // Keep last frame's character unless the new one is clearly better: this is what stops flicker.
  if(prev>0&&keep<best+.035) g=prev;
  vec3 col=sum/6.;
  float m=max(max(col.r,col.g),max(col.b,.001));
  float light=mix(.34,1.,smoothstep(.02,.72,peak));
  oCell=vec4(float(g)/255.,peak,0.,1.);
  oCol=vec4(col/m*light,1.);
}
`

const BLUR = /* glsl */ `
uniform sampler2D uSrc; uniform vec2 uStep; uniform float uFirst; out vec4 o;
void main(){
  vec3 s=vec3(0.); float n=0.;
  for(int i=-5;i<=5;i++){
    float w=exp(-float(i*i)/11.);
    vec3 c=texture(uSrc,vUv+uStep*float(i)).rgb;
    if(uFirst>.5) c*=smoothstep(.35,1.,max(c.r,max(c.g,c.b)));
    s+=c*w; n+=w;
  }
  o=vec4(s/n,1.);
}
`

const DRAW = /* glsl */ `
uniform sampler2D uCells,uCol,uBloom,uAtlas;
uniform vec2 uCell,uGrid,uOff,uRes; uniform float uBloomK,uFade; uniform vec4 uLens,uScrim; uniform float uScrimK;
out vec4 o;
void main(){
  vec2 px=gl_FragCoord.xy;
  // Gravitational lens: light from behind the mass is bent around it.
  if(uLens.w>0.){
    vec2 d=px-uLens.xy; float r=length(d)+1.;
    px-=d/r*uLens.w*uLens.z*uLens.z/(r+uLens.z*.35)*.5;
  }
  vec2 q=px-uOff; vec2 c=floor(q/uCell);
  vec3 col=vec3(0.);
  if(c.x>=0.&&c.y>=0.&&c.x<uGrid.x&&c.y<uGrid.y){
    int g=int(texelFetch(uCells,ivec2(c),0).r*255.+.5);
    if(g>0){
      vec2 i=floor(q-c*uCell);
      ivec2 t=ivec2(float(g%16)*uCell.x+i.x, float(g/16)*uCell.y+uCell.y-1.-i.y);
      col=texelFetch(uCol,ivec2(c),0).rgb*texelFetch(uAtlas,t,0).r;
    }
  }
  col+=texture(uBloom,q/(uCell*uGrid)).rgb*uBloomK;
  vec2 s=abs(gl_FragCoord.xy-uScrim.xy)/uScrim.zw;
  col*=1.-uScrimK*(1.-smoothstep(.35,1.25,length(s)));
  o=vec4(col*uFade,1.);
}
`

export type EngineSize = { width: number; height: number; dpr: number; cell: number; fine: boolean }

/**
 * Turns 3D worlds into characters, entirely on the GPU:
 *  1. each world renders to a small target (a few samples per character cell);
 *  2. a pass the size of the character grid finds, for every cell, the glyph whose shape fits best;
 *  3. a full-screen pass prints those glyphs from the atlas;
 *  4. free-flying glyphs are added on top.
 */
export class ASCIIEngine {
  /** Where the words are: centre and half-size, in device pixels. */
  readonly scrim = new THREE.Vector4(0, 0, 1, 1)
  readonly shared: SpriteShared
  readonly renderer: THREE.WebGLRenderer
  grid = new THREE.Vector2(1, 1)
  /** Additional state worlds can drive directly. */
  readonly lens = new THREE.Vector4(0, 0, 1, 0)
  shake = new THREE.Vector2()
  /** Characters fixed to the screen instead of to a place. */
  readonly overlay = new THREE.Scene()

  private a: THREE.WebGLRenderTarget
  private b: THREE.WebGLRenderTarget
  private cells: THREE.WebGLRenderTarget[]
  private glow: THREE.WebGLRenderTarget[]
  private pick: Pass
  private blur: Pass
  private draw: Pass
  private flat = new THREE.Camera()
  private flip = 0
  private atlas: THREE.Texture | null = null
  private atlasKey = ''
  private off = new THREE.Vector2()

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer
    renderer.autoClear = false
    const target = () => {
      const t = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })
      t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
      t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter
      return t
    }
    this.a = target()
    this.b = target()
    const cell = () => new THREE.WebGLRenderTarget(4, 4, { count: 2, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
    this.cells = [cell(), cell()]
    this.cells.forEach((c) => { c.textures[1].minFilter = c.textures[1].magFilter = THREE.LinearFilter })
    const glow = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
    this.glow = [glow(), glow()]
    this.shared = {
      uTime: { value: 0 }, uPx: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) },
      uFade: { value: 1 }, uScrim: { value: this.scrim }, uScrimK: { value: 0 }, uSprites: { value: spriteAtlas() }, uDepth: { value: null }, uClip: { value: new THREE.Vector2(0.1, 100) },
    }
    const grid = { value: this.grid }
    this.pick = new Pass(PICK, {
      uA: { value: null }, uB: { value: null }, uDepthA: { value: null }, uDepthB: { value: null },
      uShapes: { value: glyphShapes() }, uPrev: { value: null }, uGrid: grid, uClips: { value: new THREE.Vector4(0.1, 100, 0.1, 100) },
      uMix: { value: 0 }, uTime: this.shared.uTime, uHalo: { value: 0 }, uLive: { value: 0 }, uGain: { value: 1 },
    })
    this.blur = new Pass(BLUR, { uSrc: { value: null }, uStep: { value: new THREE.Vector2() }, uFirst: { value: 1 } })
    this.draw = new Pass(DRAW, {
      uCells: { value: null }, uCol: { value: null }, uBloom: { value: null }, uAtlas: { value: null },
      uCell: { value: new THREE.Vector2(8, 13) }, uGrid: grid, uOff: { value: new THREE.Vector2() }, uRes: this.shared.uRes,
      uBloomK: { value: 0.3 }, uFade: this.shared.uFade, uLens: { value: this.lens }, uScrim: this.shared.uScrim, uScrimK: this.shared.uScrimK,
    })
  }

  setSize({ width, height, dpr, cell, fine }: EngineSize) {
    const r = this.renderer
    r.setPixelRatio(dpr)
    r.setSize(width, height, false)
    const W = r.domElement.width, H = r.domElement.height
    const cw = Math.max(4, Math.round(cell * dpr)), ch = Math.round(cw / CELL_ASPECT)
    // One spare cell all around, so shake and lensing never expose an empty edge.
    const gx = Math.ceil(W / cw) + 2, gy = Math.ceil(H / ch) + 2
    this.grid.set(gx, gy)
    this.off.set(Math.round((W - gx * cw) / 2), Math.round((H - gy * ch) / 2))
    const key = `${cw}x${ch}`
    if (key !== this.atlasKey) {
      this.atlas?.dispose()
      this.atlas = gridAtlas(cw, ch)
      this.atlasKey = key
    }
    const sx = fine ? 4 : 2, sy = fine ? 6 : 3
    this.a.setSize(gx * sx, gy * sy)
    this.b.setSize(gx * sx, gy * sy)
    this.cells.forEach((c) => c.setSize(gx, gy))
    this.glow.forEach((c) => c.setSize(gx, gy))
    const u = this.draw.u
    u.uCell.value.set(cw, ch)
    u.uAtlas.value = this.atlas
    this.shared.uPx.value = dpr
    this.shared.uRes.value.set(W, H)
  }

  set fade(v: number) { this.shared.uFade.value = v }
  get scrimStrength() { return this.shared.uScrimK.value }
  set scrimStrength(v: number) { this.shared.uScrimK.value = v }
  get aspect() {
    const c = this.draw.u.uCell.value as THREE.Vector2
    return (this.grid.x * c.x) / (this.grid.y * c.y)
  }

  render(f: Frame) {
    const r = this.renderer
    const mix = f.a && f.b ? f.mix : f.b ? 1 : 0
    this.shared.uTime.value = f.time
    const showA = f.a && mix < 1, showB = f.b && mix > 0
    if (showA) this.world(f.a!, this.a)
    if (showB) this.world(f.b!, this.b)
    if (!showA && !showB) this.clear(this.a)

    const p = this.pick.u, next = this.cells[this.flip], prev = this.cells[1 - this.flip]
    this.flip = 1 - this.flip
    p.uA.value = this.a.texture; p.uB.value = this.b.texture
    p.uDepthA.value = this.a.depthTexture; p.uDepthB.value = this.b.depthTexture
    if (f.a) p.uClips.value.x = f.a.camera.near, p.uClips.value.y = f.a.camera.far
    if (f.b) p.uClips.value.z = f.b.camera.near, p.uClips.value.w = f.b.camera.far
    p.uPrev.value = prev.textures[0]
    p.uMix.value = mix
    p.uHalo.value = f.look.halo; p.uLive.value = f.look.live; p.uGain.value = f.look.gain
    this.pick.render(r, next)

    const g = this.blur.u
    g.uSrc.value = next.textures[1]; g.uFirst.value = 1; g.uStep.value.set(1.3 / this.grid.x, 0)
    this.blur.render(r, this.glow[0])
    g.uSrc.value = this.glow[0].texture; g.uFirst.value = 0; g.uStep.value.set(0, 0.8 / this.grid.y)
    this.blur.render(r, this.glow[1])

    const d = this.draw.u
    d.uCells.value = next.textures[0]; d.uCol.value = next.textures[1]; d.uBloom.value = this.glow[1].texture
    d.uBloomK.value = f.look.bloom;
    d.uOff.value.copy(this.off).add(this.shake)
    this.draw.render(r, null)

    if (showA) this.free(f.a!, this.a)
    if (showB) this.free(f.b!, this.b)
    r.setRenderTarget(null)
    r.render(this.overlay, this.flat)
  }

  private clear(t: THREE.WebGLRenderTarget) {
    this.renderer.setRenderTarget(t)
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.clear(true, true, false)
  }
  private world(w: World, t: THREE.WebGLRenderTarget) {
    this.clear(t)
    this.renderer.render(w.scene, w.camera)
  }
  private free(w: World, t: THREE.WebGLRenderTarget) {
    this.shared.uDepth.value = t.depthTexture
    this.shared.uClip.value.set(w.camera.near, w.camera.far)
    this.renderer.setRenderTarget(null)
    this.renderer.render(w.glyphs, w.camera)
  }

  /** Compiles a world's shaders ahead of time, without blocking the page. */
  async warm(w: World) {
    await this.renderer.compileAsync(w.scene, w.camera)
    await this.renderer.compileAsync(w.glyphs, w.camera)
    // Draw once where nobody can see it, so buffers and textures are uploaded before they are needed.
    this.world(w, this.b)
    this.shared.uDepth.value = this.a.depthTexture
    this.renderer.setRenderTarget(this.glow[1])
    this.renderer.render(w.glyphs, w.camera)
    this.renderer.setRenderTarget(null)
  }
}
