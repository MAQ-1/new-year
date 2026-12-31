import * as THREE from 'three'
import { type V3, clamp, mix, smooth, gap } from '../core/math.ts'
import { paper, paperShadow } from '../core/materials.ts'
import { pageSize } from '../draw/path.ts'
import { type World, toSphere, SUMMIT } from '../world/layout.ts'
import type { MotionData, SheetData } from './data.ts'

export const THICK = 0.013
const TEX = 64

/** One sheet of paper from beginning to end: the page, the crumpled ball and the skin of the planet are the same triangles. */
export class Sheet {
  mesh: THREE.Mesh
  portrait: boolean
  /** Middle of the crumpled ball, which becomes the middle of the planet. */
  centre = new THREE.Vector3(0, 0.75, 0)
  u = {
    uPos: { value: null as unknown as THREE.DataTexture }, uNrm: { value: null as unknown as THREE.DataTexture },
    uInk: { value: null as THREE.Texture | null }, uText: { value: null as THREE.Texture | null },
    uWrite: { value: new THREE.Vector2(0, 0) }, uErase: { value: new THREE.Vector2(0, 0) },
    uSoft: { value: 1 }, uWrinkle: { value: 0.12 }, uGlow: { value: 0 }, uPage: { value: new THREE.Vector2(4, 3) }, uRoad: { value: new THREE.Color('#E6D3AC') },
  }
  page!: Float32Array
  private d: SheetData
  private motion: MotionData | null = null
  private pos: Float32Array; private nrm: Float32Array; private ao: Float32Array; private paint: Float32Array
  private target: Float32Array; private delay: Float32Array
  private grid = new Map<number, number[]>()
  private last = ''

  constructor(d: SheetData, portrait: boolean) {
    this.d = d; this.portrait = portrait
    const n = d.n; this.pos = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3); this.ao = new Float32Array(n).fill(1); this.paint = new Float32Array(n); this.target = new Float32Array(n * 3); this.delay = new Float32Array(n)
    const tex = () => { const t = new THREE.DataTexture(new Float32Array(TEX * TEX * 4), TEX, TEX, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t }
    this.u.uPos.value = tex(); this.u.uNrm.value = tex()
    const o = {
      vertexColors: false, key: 'sheet', uniforms: this.u as unknown as Record<string, THREE.IUniform>,
      vertexPars: /* glsl */ `attribute vec4 aV; attribute vec2 aPage; attribute vec3 aLand; uniform sampler2D uPos,uNrm; varying vec2 vPage; varying vec3 vSoft,vLand; varying vec4 vInfo;`,
      vertex: /* glsl */ `
        ivec2 at=ivec2(mod(aV.x,${TEX}.),floor(aV.x/${TEX}.)); vec4 P=texelFetch(uPos,at,0), Q=texelFetch(uNrm,at,0);
        transformed=P.xyz-Q.xyz*(aV.y*${THICK.toFixed(4)}); vLocal=vec3(aPage,0.); vPage=aPage; vLand=aLand; vSoft=normalMatrix*Q.xyz*(1.-2.*step(.5,aV.y)); vInfo=vec4(P.w,Q.w,aV.y,aV.z);`,
      fragmentPars: /* glsl */ `uniform sampler2D uInk,uText; uniform vec2 uWrite,uErase,uPage; uniform float uSoft,uWrinkle,uGlow; uniform vec3 uRoad; varying vec2 vPage; varying vec3 vSoft,vLand; varying vec4 vInfo;
        float relief(vec2 p){ vec4 t=texture2D(uPaper,p*.31); return t.b*uWrinkle*.16+t.r*.0035+texture2D(uPaper,p*1.3).a*.0022; }`,
      fragment: /* glsl */ `
        vec2 uvp=vPage/uPage+.5; vec4 big=texture2D(uPaper,vPage*.21+.3), fib=texture2D(uPaper,vPage*.62); float ao=clamp(vInfo.x,0.,1.), top=1.-step(.5,vInfo.z);
        vec3 sheet=vec3(.935,.880,.775)*(.90+.12*big.g+.06*fib.r+.05*(tooth.a-.5)); sheet=mix(sheet,vec3(.80,.66,.47),smoothstep(.66,.95,fib.r*big.g*1.9)*.16);
        vec4 ink=texture2D(uInk,uvp); vec3 say=texture2D(uText,uvp).rgb;
        float paint=smoothstep(.30,.62,vInfo.y*1.35+(big.g-.5)*.7+(tooth.a-.5)*.2-.12)*top;
        vec3 land=vLand*(.86+.22*big.g+.10*(fib.g-.5)); float band=smoothstep(.22,.5,ink.g+(tooth.a-.5)*.22+(big.g-.5)*.2); land=mix(land,uRoad*(.9+.14*big.g),band);
        sheet=mix(sheet,land,paint);
        float grain=.74+.26*tooth.a+.1*fib.r, w1=smoothstep(0.,.06,uWrite.x*1.1-uvp.x*.72-(1.-uvp.y)*.34), w2=smoothstep(0.,.06,uWrite.y*1.1-uvp.x);
        float marks=max(min(1.,ink.r*1.32)*mix(1.,.8,paint), max(say.r*w1*(1.-uErase.x),say.g*w2*(1.-uErase.y))*.96)*min(1.,grain+.08); marks*=mix(.10,1.,top);
        sheet=mix(sheet,vec3(.052,.043,.036),clamp(marks,0.,1.));
        sheet*=1.+.10*pow(clamp(vInfo.w,0.,1.),5.)*(1.-uSoft)*(1.-paint*.4); sheet*=mix(.80,1.,top);
        sheet*=mix(vec3(.40,.29,.21),vec3(1.),mix(.62,smoothstep(.0,.92,ao),top));
        diffuseColor.rgb=sheet;
        totalEmissiveRadiance+=vec3(1.,.62,.22)*uGlow*pow(1.-ao,1.6)*(.5+.7*big.g)*top;`,
    }
    const m = paper(o), prev = m.onBeforeCompile
    m.onBeforeCompile = (s, r) => { prev(s, r); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `
      normal=normalize(mix(normal,normalize(vSoft),uSoft));
      { vec2 dx=dFdx(vPage),dy=dFdy(vPage); float h0=relief(vPage); vec2 dh=vec2(relief(vPage+dx)-h0,relief(vPage+dy)-h0); vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx); float det=dot(sx,r1); normal=normalize(abs(det)*normal-sign(det)*(dh.x*r1+dh.y*r2)); }`) }
    this.mesh = new THREE.Mesh(this.build(), m)
    this.mesh.customDepthMaterial = paperShadow({ ...o, key: 'sheet-shadow' }); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false
    this.orient(portrait)
  }
  /** World x, z for a point of the lying sheet. The baked sheet is landscape; for a tall page it is simply turned a quarter. */
  private turn(x: number, z: number): [number, number] { return this.portrait ? [z, -x] : [x, z] }

  private build() {
    const { t, index, facet, loop, crease } = this.d, count = t * 6 + loop.length * 6, V = new Float32Array(count * 4), g = new THREE.BufferGeometry(); let k = 0
    const put = (v: number, side: number, f: number) => { V.set([v, side, crease[v]!, f], k * 4); k++ }
    for (let i = 0; i < t; i++) { const [a, b, c] = [index[i * 3]!, index[i * 3 + 1]!, index[i * 3 + 2]!], f = facet[i]!; put(a, 0, f); put(c, 0, f); put(b, 0, f); put(a, 1, f); put(b, 1, f); put(c, 1, f) }
    for (let i = 0; i < loop.length; i++) { const a = loop[i]!, b = loop[(i + 1) % loop.length]!; put(a, 0, 0); put(b, 0, 0); put(a, 1, 0); put(b, 0, 0); put(b, 1, 0); put(a, 1, 0) }
    g.setAttribute('aV', new THREE.BufferAttribute(V, 4)); g.setAttribute('aPage', new THREE.BufferAttribute(new Float32Array(count * 2), 2)); g.setAttribute('aLand', new THREE.BufferAttribute(new Float32Array(count * 3).fill(0.8), 3)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    return g
  }
  orient(portrait: boolean) {
    this.portrait = portrait; const { n, rest, index, t } = this.d, [w, h] = pageSize(portrait); this.u.uPage.value.set(w, h)
    this.page = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const [x, z] = this.turn(rest[i * 2]!, rest[i * 2 + 1]!); this.page[i * 2] = x; this.page[i * 2 + 1] = -z }
    const g = this.mesh.geometry, V = g.getAttribute('aV'), P = g.getAttribute('aPage') as THREE.BufferAttribute; for (let i = 0; i < V.count; i++) { const v = V.getX(i); P.setXY(i, this.page[v * 2]!, this.page[v * 2 + 1]!) } P.needsUpdate = true
    this.grid.clear(); for (let i = 0; i < t; i++) { const v = [0, 1, 2].map((e) => index[i * 3 + e]!), xs = v.map((q) => this.page[q * 2]!), ys = v.map((q) => this.page[q * 2 + 1]!); for (let a = Math.floor(Math.min(...xs) * 8); a <= Math.floor(Math.max(...xs) * 8); a++) for (let b = Math.floor(Math.min(...ys) * 8); b <= Math.floor(Math.max(...ys) * 8); b++) { const key = (a + 64) * 256 + b + 64, l = this.grid.get(key); l ? l.push(i) : this.grid.set(key, [i]) } }
    this.last = ''; this.fold(0)
  }
  setMotion(m: MotionData) {
    // keep the lowest corner on the desk in every frame, so the ball rests instead of hovering
    for (const f of m.pos) { let lo = 9; for (let i = 1; i < f.length; i += 3) lo = Math.min(lo, f[i]!); for (let i = 1; i < f.length; i += 3) f[i]! -= lo - THICK }
    this.motion = m; const F = m.pos.at(-1)!, c = [0, 0, 0]; let lo = 9, hi = -9; for (let i = 0; i < this.d.n; i++) { for (const d of [0, 2]) c[d]! += F[i * 3 + d]! / this.d.n; lo = Math.min(lo, F[i * 3 + 1]!); hi = Math.max(hi, F[i * 3 + 1]!) } const [x, z] = this.turn(c[0]!, c[2]!); this.centre.set(x, (lo + hi) / 2, z) }
  get ready() { return !!this.motion }

  /** 0 = flat page, 1 = paper ball. */
  fold(t: number) {
    const key = `f${t.toFixed(4)}${!!this.motion}`; if (key === this.last) return; this.last = key
    const { n, rest } = this.d, m = this.motion, P = this.pos, curl = 1 - smooth(0, 0.12, t)
    if (!m || t <= 0) for (let i = 0; i < n; i++) { P[i * 3] = rest[i * 2]!; P[i * 3 + 1] = THICK; P[i * 3 + 2] = rest[i * 2 + 1]!; this.ao[i] = 1 }
    else { const f = clamp(t) * (m.pos.length - 1), a = Math.min(m.pos.length - 2, Math.floor(f)), u = f - a, A = m.pos[a]!, B = m.pos[a + 1]!, p = m.ao[a]!, q = m.ao[a + 1]!; for (let i = 0; i < n * 3; i++) P[i] = A[i]! + (B[i]! - A[i]!) * u; for (let i = 0; i < n; i++) this.ao[i] = (p[i]! + (q[i]! - p[i]!) * u) / 255 }
    for (let i = 0; i < n; i++) {
      const [x, z] = this.turn(P[i * 3]!, P[i * 3 + 2]!); P[i * 3] = x; P[i * 3 + 2] = z
      if (curl > 0) { const a = this.page[i * 2]! / this.u.uPage.value.x, b = this.page[i * 2 + 1]! / this.u.uPage.value.y, c = Math.max(0, Math.abs(a) + Math.abs(b) - 0.74) / 0.26, lift = [0.075, 0.03, 0.05, 0.095][(a > 0 ? 1 : 0) + (b > 0 ? 2 : 0)]!; P[i * 3 + 1]! += curl * (lift * c * c + 0.006 * Math.max(0, Math.sin(a * 9 + 1) * Math.sin(b * 7 + 2)) + 0.012 * Math.max(0, Math.abs(a) - 0.44) / 0.06 * (0.5 + 0.5 * Math.sin(b * 11))) }
    }
    this.paint.fill(0); this.finish()
  }

  /** Works out the planet this sheet will open into, and colours its facets like cut paper. */
  setWorld(w: World) {
    const { n, t, index, facet } = this.d, dirs: V3[] = [], H = new Float32Array(n), c = this.centre
    for (let i = 0; i < n; i++) { const d = toSphere(this.page[i * 2]!, this.page[i * 2 + 1]!, this.portrait), h = w.height(d); dirs.push(d); H[i] = h; this.target[i * 3] = c.x + d[0] * (1 + h); this.target[i * 3 + 1] = c.y + d[1] * (1 + h); this.target[i * 3 + 2] = c.z + d[2] * (1 + h); this.delay[i] = gap(d, SUMMIT) / Math.PI }
    const col = (s: string) => new THREE.Color(s), [mid, light, deep] = w.land.map(col) as [THREE.Color, THREE.Color, THREE.Color], sand = col('#E3D2AE'), bare = col('#F5EDDC'), rock = [col('#C9B79B'), col('#B9A184'), col('#D8C9AD')], snow = col('#FFF9EC'), wet = col('#C9B58F'), out = new THREE.Color(), a = this.mesh.geometry.getAttribute('aLand') as THREE.BufferAttribute
    for (let i = 0; i < t; i++) {
      const v = [0, 1, 2].map((e) => index[i * 3 + e]!), h = (H[v[0]!]! + H[v[1]!]! + H[v[2]!]!) / 3, d = dirs[v[0]!]!, f = Math.abs(Math.sin(facet[i]! * 12.9898) * 43758.5453) % 1, e = Math.abs(Math.sin(i * 78.233) * 9631.77) % 1, g = w.green(d)
      out.copy(mid).lerp(light, smooth(0.35, 0.95, f)).lerp(deep, smooth(0.32, 0, f) * 0.5).lerp(bare, (1 - g) * 0.86)
      if (h < 0.012) out.copy(h < -0.02 ? wet : sand); else if (h < 0.024) out.lerp(sand, 0.55)
      for (const p of w.peaks) { const q = gap(d, p.d) / p.r; if (q < 1.25) out.lerp(rock[Math.floor(f * 3)]!, smooth(1.25, 0.75, q + (e - 0.5) * 0.3)); if (q < 0.3) out.lerp(snow, 0.5) }
      out.multiplyScalar(0.95 + 0.1 * e); for (let k = 0; k < 6; k++) a.setXYZ(i * 6 + k, out.r, out.g, out.b)
    }
    a.needsUpdate = true
  }
  /** 0 = paper ball, 1 = planet. The folds open from the hill outwards. */
  open(m: number, paintAt: number) {
    const key = `o${m.toFixed(4)}|${paintAt.toFixed(4)}`; if (key === this.last || !this.motion) return; this.last = key
    const { n } = this.d, F = this.motion.pos.at(-1)!, A = this.motion.ao.at(-1)!, P = this.pos, T = this.target, c = this.centre
    for (let i = 0; i < n; i++) {
      const [x, z] = this.turn(F[i * 3]!, F[i * 3 + 2]!), y = F[i * 3 + 1]!, k = clamp((m * 1.75 - this.delay[i]! * 0.75)), e = k * k * (3 - 2 * k), puff = 1 + 0.10 * Math.sin(k * Math.PI)
      P[i * 3] = c.x + (mix(x, T[i * 3]!, e) - c.x) * puff; P[i * 3 + 1] = c.y + (mix(y, T[i * 3 + 1]!, e) - c.y) * puff; P[i * 3 + 2] = c.z + (mix(z, T[i * 3 + 2]!, e) - c.z) * puff
      this.ao[i] = mix(A[i]! / 255, 1, smooth(0.2, 0.95, k)); this.paint[i] = smooth(0, 1, (paintAt * 1.5 - this.delay[i]!) * 2.2)
    }
    this.finish()
  }
  /** Straight to the finished planet, for a world that was folded on someone else's desk. */
  bloom() { this.last = 'bloom'; this.pos.set(this.target); this.ao.fill(1); this.paint.fill(1); this.finish() }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.customDepthMaterial?.dispose(); this.u.uPos.value.dispose(); this.u.uNrm.value.dispose() }
  private finish() {
    const { n, t, index } = this.d, P = this.pos, N = this.nrm; N.fill(0)
    for (let i = 0; i < t; i++) { const a = index[i * 3]! * 3, b = index[i * 3 + 2]! * 3, c = index[i * 3 + 1]! * 3, ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { N[k]! += x; N[k + 1]! += y; N[k + 2]! += z } }
    const A = this.u.uPos.value.image.data as Float32Array, B = this.u.uNrm.value.image.data as Float32Array
    for (let i = 0; i < n; i++) { const k = i * 3, l = 1 / (Math.sqrt(N[k]! ** 2 + N[k + 1]! ** 2 + N[k + 2]! ** 2) || 1); N[k]! *= l; N[k + 1]! *= l; N[k + 2]! *= l; const o = i * 4; A[o] = P[k]!; A[o + 1] = P[k + 1]!; A[o + 2] = P[k + 2]!; A[o + 3] = this.ao[i]!; B[o] = N[k]!; B[o + 1] = N[k + 1]!; B[o + 2] = N[k + 2]!; B[o + 3] = this.paint[i]! }
    this.u.uPos.value.needsUpdate = this.u.uNrm.value.needsUpdate = true
  }

  /** Where a point of the page is right now, in the sheet's own space, with the surface normal. */
  locate(x: number, y: number, at: THREE.Vector3, normal?: THREE.Vector3, planet = false): boolean {
    const l = this.grid.get((Math.floor(x * 8) + 64) * 256 + Math.floor(y * 8) + 64), S = planet ? this.target : this.pos; let best = -9, B: [number, number, number, number, number] | null = null
    for (const i of l ?? []) { const a = this.d.index[i * 3]!, b = this.d.index[i * 3 + 1]!, c = this.d.index[i * 3 + 2]!, p = this.page, ax = p[a * 2]!, ay = p[a * 2 + 1]!, D = (p[b * 2]! - ax) * (p[c * 2 + 1]! - ay) - (p[b * 2 + 1]! - ay) * (p[c * 2]! - ax), v = ((x - ax) * (p[c * 2 + 1]! - ay) - (y - ay) * (p[c * 2]! - ax)) / D, w = ((p[b * 2]! - ax) * (y - ay) - (p[b * 2 + 1]! - ay) * (x - ax)) / D, m = Math.min(v, w, 1 - v - w); if (m > best) { best = m; B = [a, b, c, v, w] } }
    if (!B || best < -0.2) return false
    const [a, b, c, v, w] = B, u = 1 - v - w, g = (F: Float32Array, d: number) => F[a * 3 + d]! * u + F[b * 3 + d]! * v + F[c * 3 + d]! * w
    at.set(g(S, 0), g(S, 1), g(S, 2)); if (normal) { if (planet) normal.copy(at).sub(this.centre).normalize(); else normal.set(g(this.nrm, 0), g(this.nrm, 1), g(this.nrm, 2)).normalize() }
    return true
  }
}
