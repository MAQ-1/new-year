import * as THREE from 'three'
import type { V2 } from '../core/math.ts'
import { clamp, mix } from '../core/math.ts'
import { type Stroke, pageSize } from '../draw/path.ts'
import { NOISE } from '../core/glsl.ts'

const MAX = 6000, WIDTH = 0.03, ROAD = 0.105
/**
 * Graphite on the page. Dabs are stamped straight into a texture on the graphics card, so a line appears with no upload delay.
 * Red holds the pencil line, green a wide soft band that later becomes the road beside it.
 */
export class Ink {
  target: THREE.WebGLRenderTarget
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private geo = new THREE.InstancedBufferGeometry(); private dabs = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); private n = 0
  private r: THREE.WebGLRenderer; private page = { value: new THREE.Vector2() }
  private pen: { p: V2; q: V2; w: number; run: number; left: number; t: number } | null = null
  private wipe = true

  constructor(renderer: THREE.WebGLRenderer, density: number, portrait: boolean) {
    this.r = renderer; const [w, h] = pageSize(portrait); this.page.value.set(w, h)
    this.target = new THREE.WebGLRenderTarget(Math.round(w * density), Math.round(h * density), { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.target.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); this.dabs.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('aDab', this.dabs)
    const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uPage: this.page },
      vertexShader: /* glsl */ `attribute vec4 aDab; uniform vec2 uPage; varying vec2 v,vP; varying vec2 vK; void main(){ float r=max(aDab.z,${ROAD.toFixed(3)}); vec2 p=aDab.xy+position.xy*r; v=position.xy*r; vP=p; vK=aDab.zw; gl_Position=vec4(p/uPage*2.,0.,1.); }`,
      fragmentShader: /* glsl */ `varying vec2 v,vP,vK; ${NOISE} void main(){ float d=length(v), n=.6*tn(vP*64.,vec2(4096.))+.4*tn(vP*150.,vec2(4096.)), r=vK.x*(.84+.3*n), a=smoothstep(r,r*.52,d)*vK.y*(.70+.42*n); float g=smoothstep(${ROAD.toFixed(3)},.02,d)*step(.02,vK.y); gl_FragColor=vec4(a,g,0.,1.); }` })
    const q = new THREE.Mesh(this.geo, m); q.frustumCulled = false; this.scene.add(q)
  }
  resize(portrait: boolean) { const [w, h] = pageSize(portrait), d = Math.max(this.target.width, this.target.height) / 4; this.page.value.set(w, h); this.target.setSize(Math.round(w * d), Math.round(h * d)); this.clear() }
  clear() { this.wipe = true; this.n = 0; this.pen = null }

  private dab(x: number, y: number, r: number, a: number) { if (this.n >= MAX) this.flush(); this.dabs.setXYZW(this.n++, x, y, r, a) }
  private line(a: V2, b: V2, w0: number, w1: number) {
    const p = this.pen!, l = Math.hypot(b.x - a.x, b.y - a.y); if (!l) return
    let at = p.left; while (at <= l) { const t = at / l, start = clamp((p.run + at) / 0.14), w = mix(w0, w1, t) * mix(0.4, 1, start); this.dab(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, (WIDTH / 2) * w, clamp(0.62 + 0.32 * w)); at += Math.max(0.0028, WIDTH * w * 0.13) }
    p.left = at - l; p.run += l
  }
  begin(p: V2) { this.pen = { p, q: p, w: 0.9, run: 0, left: 0, t: 0 }; this.dab(p.x, p.y, WIDTH * 0.3, 0.7) }
  /** `speed` in page units a second: slower strokes press harder. */
  move(p: V2, speed: number) {
    const s = this.pen; if (!s) return; const m = { x: (s.p.x + p.x) / 2, y: (s.p.y + p.y) / 2 }, w = mix(s.w, clamp(1.24 - speed * 0.05, 0.66, 1.24), 0.25)
    // a quadratic through the midpoints: smooth, and never more than half a segment behind the finger
    let a = s.q; const n = Math.max(1, Math.ceil(Math.hypot(m.x - a.x, m.y - a.y) / 0.03)); for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t, b = { x: u * u * s.q.x + 2 * u * t * s.p.x + t * t * m.x, y: u * u * s.q.y + 2 * u * t * s.p.y + t * t * m.y }; this.line(a, b, mix(s.w, w, (i - 1) / n), mix(s.w, w, t)); a = b }
    s.q = m; s.p = p; s.w = w
  }
  end() { const s = this.pen; if (!s) return; this.line(s.q, s.p, s.w, s.w * 0.35); this.pen = null }
  draw(strokes: Stroke[]) { for (const s of strokes) { if (!s.length) continue; this.begin(s[0]!); for (let i = 1; i < s.length; i++) this.move(s[i]!, 4 + 3 * Math.sin(i * 0.21)); this.end() } }

  flush() {
    if (!this.n && !this.wipe) return
    const r = this.r, old = r.getRenderTarget(), auto = r.autoClear, col = new THREE.Color(); r.getClearColor(col); const al = r.getClearAlpha()
    r.setRenderTarget(this.target); r.autoClear = false; if (this.wipe) { r.setClearColor(0, 1); r.clear(true, false, false); this.wipe = false }
    this.dabs.clearUpdateRanges(); this.dabs.addUpdateRange(0, this.n * 4); this.dabs.needsUpdate = true; this.geo.instanceCount = this.n; r.render(this.scene, this.cam)
    this.n = 0; r.setRenderTarget(old); r.autoClear = auto; r.setClearColor(col, al)
  }
}
