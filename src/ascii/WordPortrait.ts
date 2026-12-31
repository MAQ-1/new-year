import * as THREE from 'three'
import { NOISE, PALETTE } from '../shaders/common.ts'
import { Simulation } from '../systems/Simulation.ts'
import { clamp, damp, rng } from '../utils/math.ts'
import { MIRROR } from '../worlds/City.ts'
import type { ASCIIEngine } from './ASCIIEngine.ts'
import { CELL_ASPECT, FIRST, portraitAtlas } from './GlyphAtlas.ts'
import { Pass } from './pass.ts'

const WORDS = ['COURAGE', 'LOVE', 'HOPE', 'GROWTH', 'DREAMS', 'STRENGTH', 'PATIENCE', 'HAPPINESS', 'KINDNESS', 'PROGRESS', 'PEACE', 'MEMORIES', 'BELIEVE', 'LIFE', 'YOU']

/** Source picture, cropped to the mirror's shape, flipped like a mirror, as plain light. */
const LIGHT = /* glsl */ `
uniform sampler2D uSrc; uniform vec2 uCrop,uShift; uniform float uFlip; out vec4 o;
void main(){
  vec2 p=vUv; if(uFlip>.5) p.x=1.-p.x;
  vec3 c=texture(uSrc,(p-.5)*uCrop+.5+uShift).rgb;
  o=vec4(vec3(dot(c,vec3(.299,.587,.114))),1.);
}
`
/**
 * One value per letter: brightness with contrast raised relative to its surroundings, plus edges,
 * eased over time so letters glow and dim instead of flickering.
 */
const CELLS = /* glsl */ `
uniform sampler2D uLight,uPrev; uniform vec2 uGrid; uniform float uEase,uLod; out vec4 o;
float L(vec2 uv,float l){ return textureLod(uLight,uv,l).r; }
void main(){
  vec2 e=1./uGrid; float l=L(vUv,uLod);
  float all=L(vec2(.5),7.)*.45+L(vec2(.5,.55),6.)*.55, around=L(vUv,uLod+3.4);
  float gx=L(vUv+vec2(e.x,0.),uLod)-L(vUv-vec2(e.x,0.),uLod), gy=L(vUv+vec2(0.,e.y),uLod)-L(vUv-vec2(0.,e.y),uLod);
  float edge=length(vec2(gx,gy));
  // How much light and shade there is to work with here: dim rooms get more help than bright ones.
  float spread=.5*(abs(L(vUv+e*9.,uLod+2.)-all)+abs(L(vUv-e*9.,uLod+2.)-all))+.16;
  float gain=clamp(.34/spread,.95,2.4);
  float v=.43+(l-mix(all,around,.42))*gain*1.25;
  // Fine detail - eyes, lips, the line of a jaw - is what makes a face somebody's.
  v+=(l-L(vUv,uLod+1.5))*2.3*gain; v-=edge*.35;
  v=clamp(v,0.,1.); v=v*v*(3.-2.*v);
  vec2 was=texture(uPrev,vUv).rg;
  o=vec4(mix(was.r,v,uEase),mix(was.g,clamp(edge*3.,0.,1.),uEase),0.,1.);
}
`
/** Each letter is a small weight on a spring. */
const PHYSICS = /* glsl */ `
uniform vec2 uGrid,uTouch,uDrag; uniform float uPress,uTime,uRise,uReach,uScatter;
${NOISE}
void main(){
  ivec2 id=ivec2(gl_FragCoord.xy); vec2 c=vec2(id)+.5;
  float s=hash2(c), s2=hash2(c+91.);
  if(uReset>.5){ float a=s*6.2832; o=vec4(vec2(cos(a),sin(a))*uGrid.y*(.25+.9*s2),0.,0.); return; }
  vec4 q=texelFetch(uState,id,0); vec2 p=q.xy,v=q.zw;
  vec2 at=(c+p)*vec2(${CELL_ASPECT},1.), t=uTouch*vec2(${CELL_ASPECT},1.);
  vec2 d=at-t; float r=length(d)+.01; float f=exp(-r*r/(uReach*uReach));
  v+=uDrag*f*uPress*7.*(.6+.8*s);                             // pulled along, like liquid
  v+=d/r*f*uScatter*(60.+170.*s2);                             // thrown outwards
  v+=vec2(-d.y,d.x)/r*f*uPress*length(uDrag)*2.*(s-.35);
  if(uRise>0.){
    float go=smoothstep(s*.55+.25*(1.-c.y/uGrid.y),s*.55+.25*(1.-c.y/uGrid.y)+.2,uRise);
    vec2 w=vec2(vnoise(vec3(c*.05,uTime*.7))-.5,vnoise(vec3(c.yx*.05+7.,uTime*.7))-.35);
    v+=(vec2(0.,1.)*(26.+44.*s2)+w*70.)*go*uDt; v*=exp(-uDt*mix(5.,.7,go)); v-=p*22.*(1.-go)*uDt;
  } else {
    v-=p*(17.+16.*s)*uDt*(1.-.72*uPress*f); v*=exp(-uDt*(5.2+2.*s2));
  }
  o=vec4(p+v*uDt,v);
}
`
const VERT = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uCells,uState,uWords; uniform vec2 uGrid,uHalf,uMid,uPan; uniform float uZoom,uShow,uGold,uStill,uTime,uHush; uniform vec4 uQuiet;
in vec3 position; in float iId;
out vec2 vT; out vec3 vC; out float vA;
${NOISE}${PALETTE}
void main(){
  int W=int(uGrid.x); ivec2 id=ivec2(int(iId)%W,int(iId)/W); vec2 c=vec2(id);
  vec4 cell=texelFetch(uCells,id,0); vec4 w=texelFetch(uWords,id,0);
  vec2 off=uStill>.5?vec2(0.):texelFetch(uState,id,0).xy;
  float l=cell.r, s=hash2(c+.5);
  vec2 n=(c+.5)/uGrid*2.-1.; float oval=length(n);
  float inside=1.-smoothstep(.93,.985,oval);
  float loose=clamp(length(off)/14.,0.,1.);
  // Heavier, larger letters for light; thin small ones for shade. Up close everything becomes legible.
  float near=smoothstep(1.6,4.,uZoom);
  float size=mix(.62,1.13,smoothstep(.05,.9,l)); size=mix(size,max(size,.92),near);
  int weight=l>.62?2:l>.3?1:0;
  vec2 q=(position.xy*size+.5+c+off)/uGrid*2.-1.;
  vec2 g=(q*uHalf-uPan)*uZoom+uPan; gl_Position=vec4(g+uMid,0.,1.);
  int gi=int(w.r*255.+.5); vec2 a=vec2(float(gi%16),float(gi/16)+float(weight)*6.);
  vT=(a+vec2(position.x+.5,.5-position.y))/vec2(16.,18.);
  float tone=w.g; // neighbouring words differ very slightly, so they can be told apart
  float b=mix(.09,1.,l); b=mix(b,max(b,.2),near); b*=mix(.86,1.08,tone);
  b+=.12*cell.g+.05*sin(uTime*1.3+s*40.)*l;
  vC=mix(mix(SILVER,IVORY,smoothstep(.1,.6,l)),GOLD,.1+.22*tone*smoothstep(.5,1.,l));
  vC=mix(vC,mix(GOLD,AMBER,s*.7),clamp(uGold*(.4+.8*s)+loose*.55,0.,1.));
  vA=clamp(b+loose*.35,0.,1.)*inside*uShow;
  // Letters behind a line of text lower their voice.
  vA*=1.-uHush*(1.-uStill)*(1.-smoothstep(.45,1.2,length((gl_Position.xy-uQuiet.xy)/uQuiet.zw)));
  if(vA<.012) gl_Position=vec4(2.,2.,2.,1.);
}
`
const FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uAtlas; uniform float uSharp; in vec2 vT; in vec3 vC; in float vA; out vec4 o;
void main(){ float a=smoothstep(.16,.78,texture(uAtlas,vT,uSharp).r)*vA; if(a<.004) discard; o=vec4(vC*a,a); }
`
const BACK = /* glsl */ `
precision highp float; uniform float uShow; in vec2 vP; out vec4 o;
void main(){ float a=(1.-smoothstep(.93,1.06,length(vP)))*.94*uShow; o=vec4(0.,0.,0.,a); }
`

type Source = { texture: THREE.Texture; width: () => number; height: () => number; flip: boolean; shiftY?: number }

/** A reflection written in words. */
export class WordPortrait {
  readonly group = new THREE.Group()
  zoom = 1
  private goal = 1
  private pan = new THREE.Vector2()
  private engine: ASCIIEngine
  private source: Source | null = null
  private light: THREE.WebGLRenderTarget
  private lightPass: Pass
  private cells: THREE.WebGLRenderTarget[] = []
  private cellPass: Pass
  private at = 0
  private sim: Simulation | null = null
  private mesh: THREE.Mesh | null = null
  private u
  private cols = 0
  private rows = 0
  private last = new THREE.Vector2()
  private drag = new THREE.Vector2()
  private pressing = 0
  private scatter = 0
  private seen = 0

  constructor(engine: ASCIIEngine) {
    this.engine = engine
    this.light = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
    this.lightPass = new Pass(LIGHT, { uSrc: { value: null }, uCrop: { value: new THREE.Vector2(1, 1) }, uShift: { value: new THREE.Vector2() }, uFlip: { value: 1 } })
    this.cellPass = new Pass(CELLS, { uLight: { value: this.light.texture }, uPrev: { value: null }, uGrid: { value: new THREE.Vector2() }, uEase: { value: 1 }, uLod: { value: 1 } })
    this.u = {
      uCells: { value: null as THREE.Texture | null }, uState: { value: null as THREE.Texture | null }, uWords: { value: null as THREE.Texture | null }, uAtlas: { value: portraitAtlas() },
      uGrid: { value: new THREE.Vector2(1, 1) }, uHalf: { value: new THREE.Vector2(0.5, 0.5) }, uMid: { value: new THREE.Vector2() }, uPan: { value: this.pan }, uZoom: { value: 1 },
      uShow: { value: 0 }, uGold: { value: 0 }, uStill: { value: 0 }, uTime: engine.shared.uTime, uSharp: { value: -0.7 }, uQuiet: { value: new THREE.Vector4(0, 0, 1, 1) }, uHush: { value: 0 },
    }
    this.group.visible = false
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.u, fragmentShader: BACK, depthTest: false, depthWrite: false, transparent: true,
      vertexShader: 'precision highp float; in vec3 position; uniform vec2 uHalf,uMid,uPan; uniform float uZoom; out vec2 vP; void main(){ vP=position.xy; gl_Position=vec4((position.xy*uHalf-uPan)*uZoom+uPan+uMid,0.,1.); }',
    }))
    back.frustumCulled = false
    back.renderOrder = 5
    this.group.add(back)
  }

  /** Fits the letters to the mirror as the camera sees it. */
  resize(width: number, height: number, aspect: number, density: number) {
    const T = Math.tan((MIRROR.fov * Math.PI) / 360) * Math.max(1, Math.pow(0.8 / aspect, 0.72))
    const hy = MIRROR.y / (MIRROR.away * T), hx = MIRROR.x / (MIRROR.away * T * aspect)
    this.u.uHalf.value.set(hx, hy)
    const h = hy * height, short = Math.min(width, height)
    const cell = (short < 500 ? 4.3 : short < 900 ? 5.4 : 6.4) * (density < 0.4 ? 1.25 : 1)
    const cols = Math.round(clamp((hx * width) / cell, 56, 150)), rows = Math.round((h / (hx * width)) * cols * CELL_ASPECT)
    if (cols === this.cols && rows === this.rows) return
    this.cols = cols
    this.rows = rows
    this.u.uGrid.value.set(cols, rows)
    this.words(cols, rows)
    this.cells.forEach((c) => c.dispose())
    this.cells = [0, 1].map(() => new THREE.WebGLRenderTarget(cols, rows, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }))
    this.cellPass.u.uGrid.value.set(cols, rows)
    this.cellPass.u.uLod.value = Math.max(0, Math.log2(256 / cols) - 0.35)
    this.sim?.dispose()
    this.sim = new Simulation(this.engine.renderer, cols, rows, PHYSICS, {
      uGrid: this.u.uGrid, uTouch: { value: new THREE.Vector2(-99, -99) }, uDrag: { value: this.drag }, uPress: { value: 0 }, uTime: this.engine.shared.uTime, uRise: { value: 0 }, uReach: { value: rows * 0.1 }, uScatter: { value: 0 },
    })
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose() }
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1)
    g.setAttribute('position', quad.getAttribute('position'))
    g.setIndex(quad.getIndex())
    g.setAttribute('iId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: cols * rows }, (_, i) => i), 1))
    g.instanceCount = cols * rows
    const material = (this.mesh?.material as THREE.Material) ?? new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    })
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    this.group.add(this.mesh)
  }

  /** Writes the words row by row, never starting two rows alike. */
  private words(cols: number, rows: number) {
    const r = rng(15), d = new Uint8Array(cols * rows * 4)
    let k = 0
    for (let y = 0; y < rows; y++) {
      let x = -Math.floor(r() * 7)
      while (x < cols) {
        const w = WORDS[(k = (k + 1 + Math.floor(r() * 13)) % WORDS.length)], tone = r() < 0.5 ? 0 : 255
        for (const ch of w + '.') {
          if (x >= 0 && x < cols) d.set([ch.charCodeAt(0) - FIRST, tone, 0, 255], ((rows - 1 - y) * cols + x) * 4)
          x++
        }
      }
    }
    const t = new THREE.DataTexture(d, cols, rows)
    t.needsUpdate = true
    this.u.uWords.value?.dispose()
    this.u.uWords.value = t
  }

  watch(s: Source | null) {
    if (this.source && this.source.texture !== s?.texture && !(this.source.texture as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) this.source.texture.dispose()
    this.source = s
    this.seen = 0
  }
  /** Letters fly in from everywhere and find their places. */
  gather() {
    this.sim?.reset()
    this.zoom = this.goal = 1
    this.pan.set(0, 0)
    this.u.uGold.value = this.u.uShow.value = 0
    if (this.sim) this.sim.u.uRise.value = 0
    this.group.visible = true
  }
  hide() { this.group.visible = false }

  /** Position in letter coordinates, from CSS pixels. */
  private locate(x: number, y: number, out: THREE.Vector2) {
    const u = this.u, nx = (x / innerWidth) * 2 - 1, ny = 1 - (y / innerHeight) * 2
    const px = (nx - this.pan.x) / this.zoom + this.pan.x, py = (ny - this.pan.y) / this.zoom + this.pan.y
    return out.set(((px / u.uHalf.value.x) * 0.5 + 0.5) * this.cols, ((py / u.uHalf.value.y) * 0.5 + 0.5) * this.rows)
  }
  press(x: number, y: number) {
    this.locate(x, y, this.last)
    this.pressing = 1
    this.scatter = 1
  }
  release() { this.pressing = 0 }
  pinch(scale: number, x: number, y: number) {
    this.goal = clamp(this.goal * scale, 1, 9)
    const nx = (x / innerWidth) * 2 - 1, ny = 1 - (y / innerHeight) * 2
    // Zoom towards the fingers, and come home when zoomed all the way out.
    const k = 1 - Math.pow(0.86, Math.abs(Math.log(scale)) * 12)
    this.pan.x += (nx * 1.02 - this.pan.x) * k * (this.goal > 1.05 ? 1 : 0)
    this.pan.y += (ny * 1.02 - this.pan.y) * k * (this.goal > 1.05 ? 1 : 0)
  }

  update(dt: number, x: number, y: number, show: number, rise = 0) {
    const r = this.engine.renderer, sim = this.sim
    if (!sim || !this.group.visible) return
    const s = this.source
    if (s && s.width() > 0) {
      const L = this.lightPass.u, want = (this.cols / this.rows) * CELL_ASPECT, have = s.width() / s.height()
      L.uSrc.value = s.texture
      L.uFlip.value = s.flip ? 1 : 0
      L.uCrop.value.set(have > want ? want / have : 1, have > want ? 1 : have / want)
      L.uShift.value.set(0, (1 - L.uCrop.value.y) * (s.shiftY ?? 0))
      this.lightPass.render(r, this.light)
      const c = this.cellPass.u, from = this.cells[this.at]
      this.at = 1 - this.at
      c.uPrev.value = from.texture
      c.uEase.value = this.seen < 2 ? 1 : 1 - Math.exp(-dt * 13)
      this.cellPass.render(r, this.cells[this.at])
      this.seen++
    }
    this.zoom = damp(this.zoom, this.goal, 8, dt)
    if (this.goal === 1) this.pan.multiplyScalar(Math.exp(-dt * 5))
    const p = this.locate(x, y, new THREE.Vector2()), u = sim.u
    if (this.pressing) this.drag.set(clamp(p.x - this.last.x, -9, 9), clamp(p.y - this.last.y, -9, 9))
    else this.drag.multiplyScalar(0.8)
    this.last.copy(p)
    u.uTouch.value.copy(p)
    u.uPress.value = damp(u.uPress.value, this.pressing, 14, dt)
    u.uScatter.value = this.scatter
    u.uReach.value = (this.rows * 0.105) / Math.sqrt(this.zoom)
    u.uRise.value = rise
    this.scatter = 0
    const q = this.engine.scrim, res = this.engine.shared.uRes.value
    this.u.uQuiet.value.set((q.x / res.x) * 2 - 1, (q.y / res.y) * 2 - 1, (q.z / res.x) * 2, (q.w / res.y) * 2)
    this.u.uHush.value = this.engine.scrimStrength
    sim.advance(dt)
    this.u.uCells.value = this.cells[this.at].texture
    this.u.uState.value = sim.texture
    this.u.uZoom.value = this.zoom
    this.u.uShow.value = show
    this.u.uGold.value = clamp(rise * 2.2)
  }

  /** The portrait on its own, at poster size. Drawn and encoded on this device. */
  async picture() {
    const W = 1620, H = Math.round((W / this.cols) * this.rows / CELL_ASPECT) + 240, r = this.engine.renderer, u = this.u
    const t = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false })
    const keep = { half: u.uHalf.value.clone(), zoom: u.uZoom.value, show: u.uShow.value, pan: this.pan.clone(), sharp: u.uSharp.value }
    u.uHalf.value.set(0.94, 1 - 240 / H); u.uZoom.value = 1; u.uShow.value = 1; u.uStill.value = 1; this.pan.set(0, 0); u.uSharp.value = -1
    const scene = new THREE.Scene(), at = this.mesh!
    scene.add(at)
    r.setRenderTarget(t)
    r.setClearColor(0, 1)
    r.clear()
    r.render(scene, new THREE.Camera())
    const px = new Uint8Array(W * H * 4)
    await r.readRenderTargetPixelsAsync(t, 0, 0, W, H, px)
    this.group.add(at)
    u.uHalf.value.copy(keep.half); u.uZoom.value = keep.zoom; u.uShow.value = keep.show; u.uStill.value = 0; this.pan.copy(keep.pan); u.uSharp.value = keep.sharp
    r.setRenderTarget(null)
    t.dispose()
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d')!, img = g.createImageData(W, H)
    for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4)
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255
    g.putImageData(img, 0, 0)
    return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('encoding failed'))), 'image/png'))
  }
}
