import * as THREE from 'three'
import { type V3, arc, clamp, cross, dot, gap, mix, norm, rng, smooth, spring } from '../core/math.ts'
import { type PaperOptions, U, paper, paperShadow } from '../core/materials.ts'
import type { Sheet } from '../paper/sheet.ts'
import { canvasTexture } from '../core/textures.ts'
import { type Item, type Kind, type World, FRONT, SEA, SUMMIT, toPage } from './layout.ts'
import * as K from './kit.ts'

type Crowd = { mesh: THREE.InstancedMesh; items: Item[]; life: THREE.InstancedBufferAttribute; kind: Kind }
const Y = new THREE.Vector3(0, 1, 0)
const NEVER = 0

export class Planet {
  /** Turns with the planet. */
  root = new THREE.Group()
  /** Stays level: clouds, birds, fireworks. */
  air = new THREE.Group()
  crowds: Crowd[] = []
  summit = new THREE.Vector3(); flagAt = new THREE.Vector3()
  flag = new THREE.Group(); flagU = { uOpen: { value: 0 }, uFlag: { value: null as THREE.Texture | null } }
  /** All windows, 0..1, on top of each house's own switch. */
  lights = 0; mill = 0; private millBoost = 0
  private blades: { m: THREE.Object3D; s: number }[] = []; private clouds: { m: THREE.Mesh; a: number; y: number; r: number; s: number; when: number }[] = []
  private puffs: THREE.InstancedMesh | null = null; private chimneys: { p: THREE.Vector3; up: THREE.Vector3; s: number; seed: number; when: number }[] = []
  private birds!: THREE.InstancedMesh; private flock: { r: number; y: number; a: number; v: number; s: number; from: THREE.Vector3 }[] = []; birdsAt = -1
  private works: { g: THREE.Group; open: { value: number }; at: number }[] = []; private confetti!: THREE.InstancedMesh; private party = -1; private junk: { dispose(): void }[] = []
  /** The bird that sometimes lands on Pip's head: 0 away, 1 perched. */
  perch = 0; perchAt = new THREE.Vector3(); private fade = { value: 1 }
  private seaMesh!: THREE.Mesh; private world: World; private sheet: Sheet

  constructor(w: World, sheet: Sheet, tier: number) {
    this.world = w; this.sheet = sheet
    this.locate(SUMMIT, this.summit); this.locate(norm([0.135, SUMMIT[1], SUMMIT[2] + 0.02]), this.flagAt)
    // built a piece at a time, one piece a frame, so drawing never stutters
    this.steps = [() => { this.seaMesh = this.sea(tier); this.root.add(this.seaMesh) }, () => { for (const r of w.rivers) this.root.add(this.river(r)) }, () => this.woods(), () => this.places(), () => this.details(),
      () => { this.makeClouds(); this.makeFlag() }, () => { this.birds = this.makeBirds(); this.makeFireworks(); this.confetti = this.makeConfetti(tier); this.makeSmoke(); for (const g of [this.root, this.air]) g.traverse((o) => { if (o instanceof THREE.Mesh) o.frustumCulled = false }) }]
  }
  steps: (() => void)[]
  finish() { while (this.steps.length) this.steps.shift()!() }
  /** The real surface under a direction, so nothing floats and nothing sinks. */
  private locate(d: V3, out: THREE.Vector3): number { const p = toPage(d, this.world.portrait); if (this.sheet.locate(p.x, p.y, out, undefined, true)) out.sub(this.sheet.centre); else out.set(...d).multiplyScalar(1 + this.world.height(d)); const r = out.length(); out.set(...d).multiplyScalar(r); return r }
  private keep<T extends { dispose(): void }>(x: T) { this.junk.push(x); return x }

  private sea(tier: number) {
    const g = new THREE.IcosahedronGeometry(1, [14, 20, 26][tier]), p = g.getAttribute('position'), depth = new Float32Array(p.count)
    const seen = new Map<number, number>(); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = Math.round((x + 1) * 4096) * 67108864 + Math.round((y + 1) * 4096) * 8192 + Math.round((z + 1) * 4096); let v = seen.get(key); if (v === undefined) seen.set(key, (v = SEA - 1 - this.world.height(norm([x, y, z])))); depth[i] = v } g.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1)); this.keep(g)
    const m = paper({ vertexColors: false, key: 'sea', vertexPars: 'attribute float aDepth; varying float vDepth;', vertex: 'vDepth=aDepth; transformed*=1.+.0016*sin(uTime*1.1+position.x*9.+position.z*7.);', fragmentPars: 'varying float vDepth;', fragment: /* glsl */ `
      float n=texture2D(uPaper,vLocal.xy*.33+vLocal.z*.21).g, z=vDepth+(n-.5)*.026+.0022*sin(uTime*.9+n*30.);
      vec3 c0=vec3(.62,.775,.76),c1=vec3(.315,.545,.60),c2=vec3(.205,.42,.485),c3=vec3(.115,.275,.335);
      float a=smoothstep(.0105,.0115,z), b=smoothstep(.030,.031,z), c=smoothstep(.054,.055,z); vec3 s=mix(mix(mix(c0,c1,a),c2,b),c3,c);
      float lip=max(max(smoothstep(.0085,.0105,z)*(1.-a),smoothstep(.0285,.030,z)*(1.-b)),smoothstep(.0525,.054,z)*(1.-c)); s=mix(s,vec3(.88,.93,.90),lip*.5);
      float under=max(max(a*(1.-smoothstep(.0115,.0185,z)),b*(1.-smoothstep(.031,.038,z))),c*(1.-smoothstep(.055,.062,z))); s*=1.-.17*under;
      float wave=smoothstep(.86,.95,sin(vLocal.y*62.+sin(vLocal.x*9.+vLocal.z*7.+uTime*.22)*2.4))*smoothstep(.45,.62,texture2D(uPaper,vLocal.xz*.8+uTime*.004).g)*b; s=mix(s,vec3(.62,.775,.76),wave*.42);
      diffuseColor.rgb=s*(.94+.10*tooth.a);` })
    const o = new THREE.Mesh(g, this.keep(m)); o.scale.setScalar(SEA * 0.6); o.receiveShadow = true; o.visible = false; return o
  }
  private river(line: V3[]) {
    const g = new THREE.Group(), n = line.length, v = new THREE.Vector3()
    for (const [w0, w1, lift, kind] of [[0.034, 0.05, 0.0045, 0], [0.021, 0.036, 0.0095, 1]] as const) {
      const pos: number[] = [], uv: number[] = [], idx: number[] = []
      for (let i = 0; i < n; i++) { const d = line[i]!, a = line[Math.max(0, i - 1)]!, b = line[Math.min(n - 1, i + 1)]!, s = cross(d, norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]])), t = i / (n - 1), w = mix(w0, w1, t) * (1 + 0.12 * Math.sin(i * 1.7 + kind)) * Math.min(1, 0.35 + t * 5); let top = 0; for (let j = 0; j < 3; j++) { const k = (j - 1) * w; top = Math.max(top, this.locate(norm([d[0] + s[0] * k, d[1] + s[1] * k, d[2] + s[2] * k]), v)) } for (let j = 0; j < 3; j++) { const k = (j - 1) * w, q = norm([d[0] + s[0] * k, d[1] + s[1] * k, d[2] + s[2] * k]), r = Math.max(top, SEA + 0.002) + lift; pos.push(q[0] * r, q[1] * r, q[2] * r); uv.push(j / 2, t) } }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3) }
      const q = this.keep(new THREE.BufferGeometry()); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('aRun', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(idx); q.computeVertexNormals()
      const m = paper({ vertexColors: false, double: true, smooth: true, key: `river${kind}`, vertexPars: 'attribute vec2 aRun; varying vec2 vRun; uniform float uGrow;', vertex: 'vRun=aRun;', fragmentPars: 'varying vec2 vRun; uniform float uGrow;', fragment: /* glsl */ `
        if(vRun.y>clamp((uGrow-.22)*2.2,0.,1.)) discard; ${kind ? /* glsl */ `float f=vRun.y*26.-uTime*.55, l=smoothstep(.80,.93,sin(f*2.1+sin(vRun.x*7.+floor(f)*2.)*1.1))*smoothstep(.0,.3,vRun.x)*smoothstep(1.,.7,vRun.x); vec3 s=mix(vec3(.235,.465,.53),vec3(.315,.545,.60),tooth.g); diffuseColor.rgb=mix(s,vec3(.70,.83,.81),l*.75);` : 'diffuseColor.rgb=vec3(.62,.775,.76)*(.92+.12*tooth.g);'}` })
      const o = new THREE.Mesh(q, this.keep(m)); o.receiveShadow = true; g.add(o)
    }
    return g
  }

  private stand(i: Item, m: THREE.Matrix4, sink = 0.006) {
    const p = new THREE.Vector3(), d = new THREE.Vector3(...i.d), q = new THREE.Quaternion().setFromUnitVectors(Y, d); this.locate(i.d, p); let turn = i.turn
    const local = (t: V3) => { const v = new THREE.Vector3(...t).applyQuaternion(q.clone().invert()); return Math.atan2(v.x, v.z) }
    if (['house', 'windmill', 'lighthouse', 'heartflower', 'tent'].includes(i.kind) && dot(i.d, FRONT) > -0.2) turn = local(FRONT) + (i.seed - 0.5) * (i.kind === 'house' ? 1.0 : 0.5)
    if (i.kind === 'bicycle' || i.kind === 'boat') turn = local(FRONT) + (i.seed - 0.5) * 0.9
    if (i.kind === 'whale') turn = local(FRONT) + 0.3
    if (i.kind === 'bridge') { const r = this.world.road, a = r[Math.max(0, i.turn - 2)]!, b = r[Math.min(r.length - 1, i.turn + 2)]!; turn = local([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) - Math.PI / 2; p.setLength(Math.max(p.length(), SEA + 0.012)) }
    if (i.kind === 'boat' || i.kind === 'whale') p.setLength(SEA + 0.002)
    p.addScaledVector(d, -sink * (i.kind === 'boat' ? 0.3 : 1)); q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, turn)); return m.compose(p, q, new THREE.Vector3(i.size, i.size, i.size))
  }
  private crowd(kind: Kind, items: Item[], g: THREE.BufferGeometry, o: PaperOptions = {}, pane = false) {
    if (!items.length) { g.dispose(); return null }
    this.keep(g); const geo = g, life = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 4), 4), opt: PaperOptions = { grow: true, ...o }, m = this.keep(paper(opt)), mesh = new THREE.InstancedMesh(geo, m, items.length), M = new THREE.Matrix4(); this.keep(mesh)
    items.forEach((i, k) => { mesh.setMatrixAt(k, this.stand(i, M, kind === 'mountain' ? i.size * 0.1 : 0.006)); life.setXYZW(k, i.when, i.seed, NEVER, pane ? 1 : 0) }); geo.setAttribute('aLife', life); life.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = !pane && kind !== 'flower'; mesh.receiveShadow = !pane; if (mesh.castShadow) mesh.customDepthMaterial = this.keep(paperShadow({ ...opt, key: `d${opt.key ?? ''}` })); this.root.add(mesh); const c = { mesh, items, life, kind }; this.crowds.push(c); return c
  }
  private panes(kind: Kind, items: Item[], g: THREE.BufferGeometry) { return this.crowd(kind, items, g, { key: 'pane', vertexPars: 'varying float vLit;', vertex: 'vLit=aLife.w;', fragmentPars: 'varying float vLit; uniform float uLamp;', uniforms: { uLamp: this.lamp }, fragment: 'float on=vLit*uLamp; diffuseColor.rgb=mix(vec3(.23,.29,.31),vec3(.95,.72,.34),on); totalEmissiveRadiance+=vec3(1.,.60,.20)*on*(.62+.05*sin(uTime*3.+vSeed*40.));' }, true) }
  private lamp = { value: 0 }

  private of(k: Kind) { return this.world.items.filter((i) => i.kind === k) }
  private split(k: Kind, n: number) { const a = this.of(k); return Array.from({ length: n }, (_, v) => a.filter((i) => Math.floor(i.seed * n * 0.999) === v)) }
  private woods() {
    const w = this.world, [mid, light, deep] = w.land
    const G: [string, string][] = [['#5f8262', '#6d9069'], [deep === '#66804F' ? '#66804F' : '#55775a', '#789a6b'], ['#7f9f70', '#94b07c']]
    this.split('pine', 3).forEach((a, v) => this.crowd('pine', a, K.pine(v, G[v]!), { sway: 0.5 }))
    const L: [string, string, string][] = [[mid, light, '#a7bc86'], ['#7d9d6e', mid, '#8fae7a'], w.traits.heart ? ['#E6AA9E', '#EFC3B6', '#DE9788'] : w.bloom.includes('#EBC366') ? ['#D9B25A', '#E7C87C', '#CFA24C'] : [light, '#D5DFB0', mid]]
    this.split('leaf', 3).forEach((a, v) => this.crowd('leaf', a, K.leafTree(v, L[v]!), { sway: 0.7 }))
  }
  private places() {
    const w = this.world, of = (k: Kind) => this.of(k), [mid] = w.land
    this.split('mountain', 3).forEach((a, v) => this.crowd('mountain', a, K.mountain(v, mid)))
    this.split('house', 3).forEach((a, v) => { const h = K.house(v, v === 1 ? '#C9805F' : w.roof), c = this.crowd('house', a, h.body), p = this.panes('house', a, h.glow); if (c && p) this.twins.set(c, p) })
    for (const i of of('house')) if (i.seed < 0.75) { const M = this.stand(i, new THREE.Matrix4()), v = Math.floor(i.seed * 3 * 0.999), W = [0.78, 0.92, 0.62][v]!, D = [0.62, 0.6, 0.62][v]!, top = [0.46, 0.42, 0.74][v]! + [0.42, 0.36, 0.5][v]! * 0.82 + 0.2; this.chimneys.push({ p: new THREE.Vector3(W * 0.27, top, -D * 0.16).applyMatrix4(M), up: new THREE.Vector3(...i.d), s: i.size, seed: i.seed, when: i.when }) }
    const wm = of('windmill'); if (wm.length) { const g = K.windmill(w.roof); this.keep(g.blades); const m = this.keep(paper({ key: 'blade' })); for (const i of wm) { const h = new THREE.Group(); h.matrixAutoUpdate = false; h.matrix.copy(this.stand(i, new THREE.Matrix4())); const b = new THREE.Mesh(g.blades, m); b.position.set(...g.hub); b.castShadow = b.receiveShadow = true; h.add(b); h.userData.when = i.when; this.root.add(h); this.blades.push({ m: b, s: 0 }) } const c = this.crowd('windmill', wm, g.body), p = this.panes('windmill', wm, g.glow); if (c && p) this.twins.set(c, p) }
    const lh = K.lighthouse(w.roof), lc = this.crowd('lighthouse', of('lighthouse'), lh.body), lp = this.panes('lighthouse', of('lighthouse'), lh.glow); if (lc && lp) this.twins.set(lc, lp)
  }
  private details() {
    const w = this.world, of = (k: Kind) => this.of(k), [mid] = w.land, dark = '#5C7A58'
    this.split('flower', 3).forEach((a, v) => this.crowd('flower', a, K.flower(v, w.bloom[v % w.bloom.length]!), { sway: 0.8 })); this.crowd('heartflower', of('heartflower'), K.heartFlower(), { sway: 0.4 })
    this.crowd('bush', of('bush'), K.bush([mid, dark])); this.crowd('rock', of('rock'), K.rock()); this.crowd('bicycle', of('bicycle'), K.bicycle()); this.crowd('bridge', of('bridge'), K.bridge()); this.crowd('tent', of('tent'), K.tent())
    this.crowd('boat', of('boat'), K.boat(), { key: 'boat', vertex: '{ float r=.09*sin(uTime*1.3+aLife.y*9.); transformed.xy=mat2(cos(r),-sin(r),sin(r),cos(r))*transformed.xy; transformed.y+=.03*sin(uTime*1.7); }' })
    this.crowd('whale', of('whale'), K.whale(), { key: 'whale', vertex: '{ float dive=smoothstep(-.35,.25,sin(uTime*.33+1.)); transformed.y=transformed.y*mix(.12,1.,dive)-(1.-dive)*.1; transformed.z+=.10*sin(uTime*1.4)*transformed.y; }' })
  }
  private twins = new Map<Crowd, Crowd>()

  private makeClouds() {
    const V = [0, 1, 2].map((v) => this.keep(K.cloud(v))), m = this.keep(paper({ key: 'cloud', grain: 0.8 })), R = rng(this.world.traits.seed + 5)
    this.world.items.filter((i) => i.kind === 'cloud').forEach((i, k) => { const c = new THREE.Mesh(V[k % 3]!, m); c.castShadow = c.receiveShadow = true; c.scale.setScalar(0.001); this.air.add(c); this.clouds.push({ m: c, a: Math.atan2(i.d[0], i.d[2]), y: mix(-0.25, 0.62, (k * 0.618 + R() * 0.2) % 1), r: mix(1.34, 1.52, R()), s: i.size, when: i.when }) })
  }
  private makeFlag() {
    const tex = this.keep(canvasTexture(512, 320, (c) => { c.fillStyle = '#CB5C45'; c.fillRect(0, 0, 512, 320); c.strokeStyle = 'rgba(255,249,236,.85)'; c.lineWidth = 6; c.setLineDash([17, 12]); c.strokeRect(19, 19, 474, 282); c.setLineDash([]); c.fillStyle = '#FFF9EC'; c.font = "640 178px Fraunces, Georgia, serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('2027', 258, 172) }))
    tex.anisotropy = 8; this.flagU.uFlag.value = tex
    const pole = new THREE.Mesh(this.keep(K_pole()), this.keep(paper({ key: 'pole' }))); pole.castShadow = true; this.flag.add(pole)
    const g = this.keep(new THREE.PlaneGeometry(1, 1, 20, 4).translate(0.5, 0, 0)), o: PaperOptions = { vertexColors: false, double: true, key: 'flag', uniforms: this.flagU, vertexPars: 'uniform float uOpen; varying vec2 vF;', vertex: /* glsl */ `vF=position.xy+vec2(0.,.5); { float x=position.x, fold=(1.-uOpen); transformed.x=x*mix(.10,.40,uOpen)*(1.-.03*x); transformed.y=position.y*.25+.435; transformed.z=fold*.05*abs(fract(x*3.)-.5)*2.+uOpen*x*(.030*sin(x*7.-uTime*4.2)+.014*sin(x*12.-uTime*6.3+position.y*2.)); transformed.y-=.018*x*x*(1.+.5*sin(uTime*1.6)); }`, fragmentPars: 'uniform sampler2D uFlag; varying vec2 vF;', fragment: 'vec2 f=vec2(gl_FrontFacing?vF.x:1.-vF.x,vF.y); vec4 t=texture2D(uFlag,f); diffuseColor.rgb=t.rgb*(.93+.1*tooth.g);' }
    const cloth = new THREE.Mesh(g, this.keep(paper(o))); cloth.castShadow = true; cloth.receiveShadow = true; cloth.customDepthMaterial = this.keep(paperShadow({ ...o, key: 'flagd' })); this.flag.add(cloth); this.flag.visible = false; this.root.add(this.flag)
  }
  private makeBirds() {
    const R = rng(this.world.traits.seed + 77), n = 5, m = this.keep(paper({ double: true, key: 'bird', vertexPars: 'uniform float uFold;', uniforms: { uFold: this.fade }, vertex: '{ float ph=float(gl_InstanceID)*1.9, glide=smoothstep(-.2,.5,sin(uTime*.8+ph)); float up=gl_InstanceID==0?1.-uFold:0.; transformed.y+=abs(position.x)*mix(sin(uTime*(11.+ph*.3)+ph)*.62*(.25+.75*glide)+.18,1.15+.05*sin(uTime*2.),up); transformed.x*=1.-.45*up; transformed.y+=.03*up*max(0.,sin(uTime*5.)); }' })), o = new THREE.InstancedMesh(this.keep(K.bird('#FFF9EC')), m, n); this.keep(o)
    const tones = ['#73A7B4', '#E6AA9E', '#BFD9D9', '#EBC366', '#FFF9EC'].map((c) => new THREE.Color(c)); for (let i = 0; i < n; i++) { o.setColorAt(i, tones[i]!); o.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); this.flock.push({ r: mix(1.3, 1.62, R()), y: mix(0.35, 0.98, R()), a: R() * 6.28, v: mix(0.2, 0.32, R()) * (i % 3 === 2 ? -1 : 1), s: mix(0.075, 0.1, R()), from: new THREE.Vector3((R() - 0.5) * 0.9, 0.98, (R() - 0.3) * 0.5) }) }
    o.castShadow = true; this.air.add(o); return o
  }
  private makeSmoke() { const n = this.chimneys.length * 4; if (!n) return; const o = new THREE.InstancedMesh(this.keep(new THREE.IcosahedronGeometry(1, 0)), this.keep(paper({ vertexColors: false, color: '#FFFBF2', key: 'smoke' })), n); this.keep(o); this.puffs = o; this.root.add(o) }
  /** Rockets made of curled paper ribbon: they open like flowers and fold away again. */
  private makeFireworks() {
    const sets = [['#CE7155', '#EBC366', '#FFF9EC'], ['#73A7B4', '#BFD9D9', '#EBC366'], ['#E6AA9E', '#CA5545', '#FFF9EC']], spots = [[-0.84, 1.22, 0.1, 0.33], [1.02, 1.0, -0.25, 0.33], [0.7, 1.5, -0.55, 0.24]]
    sets.forEach((cs, k) => {
      const open = { value: 0 }, g = new THREE.Group(), strip = this.keep(new THREE.PlaneGeometry(1, 1, 1, 9).translate(0, 0.5, 0)), o: PaperOptions = { vertexColors: false, double: true, key: 'work', uniforms: { uOpen: open }, vertexPars: 'uniform float uOpen; varying float vT;', vertex: /* glsl */ `{ float t=position.y; vT=t; float len=smoothstep(0.,.55,uOpen), curl=mix(2.9,1.15,smoothstep(.15,.9,uOpen)), a=curl*t; transformed.y=len*sin(a)/curl*1.25+.02; transformed.z=len*(1.-cos(a))/curl*.75; transformed.x=position.x*.085*(.35+.9*sin(min(1.,t*1.05)*2.7))*len; }`, fragmentPars: 'varying float vT;', fragment: 'diffuseColor.rgb*=.86+.2*vT;' }
      const n = 22, m = new THREE.InstancedMesh(strip, this.keep(paper(o)), n), M = new THREE.Matrix4(); this.keep(m); m.customDepthMaterial = this.keep(paperShadow({ ...o, key: 'workd' })); m.castShadow = true
      for (let i = 0; i < n; i++) { const inner = i >= 13, a = inner ? ((i - 13) / 9) * Math.PI * 2 + 0.2 : (i / 13) * Math.PI * 2, s = inner ? 0.62 : 1; M.compose(new THREE.Vector3(0, 0, inner ? 0.05 : 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(inner ? 0.5 : 0.12, 0, 0))), new THREE.Vector3(s, s, s)); m.setMatrixAt(i, M); m.setColorAt(i, new THREE.Color(inner ? cs[1] : cs[i % 2 ? 2 : 0])) }
      const heart = new THREE.Mesh(this.keep(new THREE.IcosahedronGeometry(0.075, 0)), this.keep(paper({ vertexColors: false, color: cs[1], key: 'plain' }))); g.add(m, heart); g.position.set(spots[k]![0]!, spots[k]![1]!, spots[k]![2]!); g.userData.size = spots[k]![3]; g.visible = false; this.air.add(g); this.works.push({ g, open, at: -1 })
    })
  }
  private makeConfetti(tier: number) {
    const n = [26, 40, 54][tier]!, g = this.keep(new THREE.PlaneGeometry(0.034, 0.05, 1, 2)), a = new Float32Array(n * 4), R = rng(3); for (let i = 0; i < n * 4; i++) a[i] = R(); g.setAttribute('aC', new THREE.InstancedBufferAttribute(a, 4))
    const m = this.keep(paper({ vertexColors: false, double: true, key: 'conf', uniforms: { uParty: this.partyU }, vertexPars: 'attribute vec4 aC; uniform float uParty;', vertex: /* glsl */ `{ float t=uParty-aC.w*2.2, k=smoothstep(0.,.5,t)*(1.-smoothstep(6.5,8.5,t)); float a=aC.x*6.283+t*.12, r=mix(.45,1.55,sqrt(aC.y)); vec3 p=vec3(cos(a)*r+.08*sin(t*1.7+aC.z*20.), 1.95-t*(.17+.11*aC.z)+.03*sin(t*2.3+aC.x*30.), sin(a)*r*.7);
      float s=t*(1.6+aC.z*2.)+aC.x*20.; transformed*=k; transformed.z+=.012*sin(transformed.y*60.)*k; transformed.yz=mat2(cos(s),-sin(s),sin(s),cos(s))*transformed.yz; float q=aC.y*6.283+t; transformed.xz=mat2(cos(q),-sin(q),sin(q),cos(q))*transformed.xz; transformed+=p; }` })), o = new THREE.InstancedMesh(g, m, n); this.keep(o)
    const cs = ['#CE7155', '#EBC366', '#73A7B4', '#E6AA9E', '#91A77B', '#FFF9EC'].map((c) => new THREE.Color(c)); for (let i = 0; i < n; i++) { o.setMatrixAt(i, new THREE.Matrix4()); o.setColorAt(i, cs[i % cs.length]!) } o.visible = false; this.air.add(o); return o
  }
  private partyU = { value: -9 }

  celebrate(big = true) { const t = U.uTime.value; this.party = t; this.works.forEach((w, i) => { w.at = t + 0.25 + i * 0.75 }); if (big && this.birdsAt < 0) this.birdsAt = t; for (const c of this.crowds) if (c.kind === 'flower' || c.kind === 'heartflower') { for (let i = 0; i < c.items.length; i++) c.life.setZ(i, t + 0.5 * c.items[i]!.seed); c.life.needsUpdate = true } }

  /** Moves the three rockets, so they never open in front of someone. Each: x, y, z, size. */
  aim(spots: [number, number, number, number][]) { this.works.forEach((w, i) => { const s = spots[i]!; w.g.position.set(s[0], s[1], s[2]); w.g.userData.size = s[3] }) }
  /** Holds the celebration at its best moment for a photograph; returns a way back. */
  pose() { const at = this.works.map((w) => w.at), party = this.party, t = U.uTime.value; this.party = t - 3.2; this.works.forEach((w) => { w.at = t - 1.8 }); return () => { this.party = party; this.works.forEach((w, i) => { w.at = at[i]! }) } }

  /** What was touched, if anything; tells the caller so it can make the right little sound. */
  poke(ray: THREE.Raycaster): Kind | 'sea' | null {
    let best: { c: Crowd; i: number; d: number } | null = null
    for (const c of this.crowds) { const h = ray.intersectObject(c.mesh, false)[0]; if (h && h.instanceId !== undefined && (!best || h.distance < best.d)) best = { c, i: h.instanceId, d: h.distance } }
    const s = ray.intersectObject(this.seaMesh, false)[0]; if (!best || (s && s.distance < best.d - 0.03)) return null
    const { c, i } = best, t = U.uTime.value, body = [...this.twins].find(([a, b]) => a === c || b === c)
    for (const x of body ?? [c]) { x.life.setZ(i, t); x.life.needsUpdate = true }
    if (body && c.kind !== 'windmill') { const p = body[1]; p.life.setW(i, p.life.getW(i) > 0.5 ? 0 : 1); p.life.needsUpdate = true }
    if (c.kind === 'windmill') this.millBoost = 1
    if (c.kind === 'pine' || c.kind === 'leaf') for (const x of this.crowds) if (x.kind === 'pine' || x.kind === 'leaf') { x.items.forEach((o, k) => { const g = gap(o.d, c.items[i]!.d); if (g < 0.28 && o !== c.items[i]) x.life.setZ(k, t + g * 0.9) }); x.life.needsUpdate = true }
    return c.kind
  }

  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private w = new THREE.Vector3(); private sc = new THREE.Vector3()
  /** `open` is how far the sheet has become a planet; `yaw` faces the flat things to the camera. */
  update(dt: number, open: number, yaw: number) {
    const t = U.uTime.value, g = U.uGrow.value, pop = (when: number) => spring(clamp((g - when) * 3.6), 1.3)
    this.seaMesh.visible = open > 0.3; this.seaMesh.scale.setScalar(SEA * mix(0.62, 1, smooth(0.3, 0.92, open))); this.lamp.value = this.lights
    this.millBoost *= Math.exp(-dt * 0.45); for (const b of this.blades) { b.s += ((0.5 + 0.9 * this.mill) * (this.mill > 0 ? 1 : 0) + this.millBoost * 7 - b.s) * (1 - Math.exp(-dt * 2)); b.m.rotation.z -= b.s * dt; const s = pop((b.m.parent!.userData.when as number) + 0.06); b.m.visible = s > 0.01; b.m.scale.setScalar(Math.max(0.001, s)) }
    for (const c of this.clouds) { const s = pop(c.when), a = c.a + t * 0.026; c.m.visible = s > 0.01; const front = Math.max(0, Math.cos(a - yaw)); c.m.position.set(Math.sin(a) * c.r, c.y * (1 - 0.35 * front) - 0.10 * front + 0.02 * Math.sin(t * 0.5 + c.a * 3), Math.cos(a) * c.r); c.m.rotation.y = yaw; c.m.scale.setScalar(Math.max(0.001, s * c.s * (1 - 0.28 * front))) }
    if (this.puffs) { let k = 0; for (const c of this.chimneys) for (let i = 0; i < 4; i++) { const u = (t * 0.16 + i / 4 + c.seed) % 1, on = smooth(0, 0.2, this.lights) * clamp((g - c.when) * 3 - 1), s = c.s * 0.075 * (0.4 + 1.5 * u) * smooth(0, 0.12, u) * (1 - smooth(0.7, 1, u)) * on; this.v.copy(c.p).addScaledVector(c.up, u * 0.17); this.v.x += 0.035 * u * u + 0.006 * Math.sin(u * 9 + i); this.q.setFromAxisAngle(Y, u * 3 + i); this.puffs.setMatrixAt(k++, this.m.compose(this.v, this.q, this.sc.setScalar(Math.max(s, 1e-5)))) } this.puffs.instanceMatrix.needsUpdate = true }
    this.birds.visible = this.birdsAt >= 0
    if (this.birdsAt >= 0) { this.flock.forEach((b, i) => { const e = smooth(0, 2.4, t - this.birdsAt - i * 0.16), a = b.a + (t - this.birdsAt) * b.v; let s = b.s * smooth(0, 0.25, t - this.birdsAt - i * 0.16); this.v.set(Math.sin(a) * b.r, b.y + 0.08 * Math.sin(t * 0.7 + b.a), Math.cos(a) * b.r); this.w.set(Math.cos(a) * Math.sign(b.v), 0.1 * Math.cos(t * 0.7 + b.a), -Math.sin(a) * Math.sign(b.v)); this.v.lerpVectors(b.from, this.v, e); this.v.y += 0.35 * arc(e); if (e < 1) this.w.y += 0.9 * (1 - e)
      if (i === 0 && this.perch > 0) { this.v.lerp(this.perchAt, smooth(0, 1, this.perch)); this.w.lerp(new THREE.Vector3(0.95, 0.1, 0.3), smooth(0.6, 1, this.perch)); this.v.y -= 0.035 * smooth(0.6, 1, this.perch); s *= 1 + 0.75 * smooth(0.3, 1, this.perch) }
      if (i === 0) this.fade.value = 1 - smooth(0.8, 0.99, this.perch)
      this.m.lookAt(this.w, new THREE.Vector3(), Y); this.q.setFromRotationMatrix(this.m); this.birds.setMatrixAt(i, this.m.compose(this.v, this.q, this.sc.setScalar(Math.max(s, 1e-5)))) }); this.birds.instanceMatrix.needsUpdate = true }
    for (const w of this.works) { const s = t - w.at, on = w.at > 0 && s > -0.5 && s < 4.6; w.g.visible = on; if (!on) continue; const rise = smooth(-0.5, 0.1, s), away = smooth(3.4, 4.6, s); w.open.value = smooth(0, 1.15, s) * (1 - away * 0.85); w.g.scale.setScalar((w.g.userData.size as number) * mix(0.25, 1, rise) * (1 - 0.7 * away)); w.g.rotation.set(0.25, yaw, 0.18 * Math.sin(s * 0.8)); w.g.children[0]!.position.y = -(1 - rise) * 2.2 - away * 0.9; w.g.children[1]!.position.y = w.g.children[0]!.position.y; w.g.children[1]!.scale.setScalar(1 - away) }
    this.partyU.value = this.party > 0 ? t - this.party : -9; this.confetti.visible = this.party > 0 && t - this.party < 11
  }
  dispose() { for (const j of new Set(this.junk)) j.dispose(); this.root.removeFromParent(); this.air.removeFromParent() }
}
import { merge, tint } from '../core/shape.ts'
const K_pole = () => merge([tint(new THREE.CylinderGeometry(0.0085, 0.0105, 0.6, 7).translate(0, 0.27, 0), '#8a6244'), tint(new THREE.SphereGeometry(0.018, 8, 6).translate(0, 0.578, 0), '#EBC366')])
