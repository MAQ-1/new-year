import * as THREE from 'three'
import { STUDIO } from './glsl.ts'
import { paperTexture } from './textures.ts'
import { U } from './materials.ts'
import { RAD, clamp } from './math.ts'

export type Tier = 0 | 1 | 2
export type Shot = { x: number; y: number; z: number; /** degrees above the horizon */ el: number; az: number; dist: number; /** where the subject sits, as a fraction of the screen from the centre */ sx: number; sy: number }
export const FOV = 28
const HALF = Math.tan((FOV / 2) * RAD)
/** Distance at which `units` fill the whole view height. */
export const distanceFor = (units: number) => units / 2 / HALF

export class Stage {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 60)
  sun = new THREE.DirectionalLight(0xfff0dc, 3.0)
  sky = new THREE.HemisphereLight(0xf6f6f2, 0xcdb091, 1.5)
  shot: Shot = { x: 0, y: 0, z: 0, el: 75, az: 0, dist: 9, sx: 0, sy: 0 }
  tier: Tier
  w = 1; h = 1; ratio = 1
  /** 0 = wooden desk, 1 = photographer's studio */
  studio = { uStudio: { value: 0 }, uGlowAt: { value: new THREE.Vector4(0.5, 0.5, 0.7, 1) }, uRes: { value: new THREE.Vector2(1, 1) } }
  private wall: THREE.Mesh
  private slow = 0; private quick = 0; private cap = 2

  constructor(canvas: HTMLCanvasElement) {
    const phone = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency ?? 4, mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4
    this.tier = phone ? (cores <= 4 || mem <= 3 ? 0 : 1) : cores <= 4 && mem <= 4 ? 1 : 2
    const force = new URLSearchParams(location.search).get('quality'); if (force) this.tier = clamp(+force, 0, 2) as Tier
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.tier > 0 || devicePixelRatio < 2, powerPreference: 'high-performance', stencil: false })
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 0.94
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap
    r.info.autoReset = false; r.debug.checkShaderErrors = import.meta.env.DEV
    U.uPaper.value = paperTexture(r)
    const s = this.sun; s.castShadow = true; const size = [1024, 1536, 2048][this.tier]!
    s.shadow.mapSize.set(size, size); s.shadow.radius = 3.4 * (size / 2048) + 0.6; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.012
    s.shadow.camera.near = 1; s.shadow.camera.far = 24
    this.light([-4.6, 6.2, -2.6], [0, 0, 0], 4.4)
    const fill = new THREE.DirectionalLight(0xdfeaf0, 0.35); fill.position.set(5, 3, 4)
    this.scene.add(s, s.target, this.sky, fill)
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: this.studio, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,1.,1.); }', fragmentShader: `varying vec2 v; ${STUDIO} void main(){ gl_FragColor=vec4(studio(v),1.); }` }))
    this.wall.frustumCulled = false; this.wall.renderOrder = -10; this.scene.add(this.wall)
    this.cap = [1.25, 1.75, 2][this.tier]!
    this.resize()
  }
  light(from: [number, number, number], at: [number, number, number], half: number) {
    const s = this.sun; s.position.set(at[0] + from[0], at[1] + from[1], at[2] + from[2]); s.target.position.set(...at); s.target.updateMatrixWorld()
    const c = s.shadow.camera; if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.updateProjectionMatrix() }
  }
  get aspect() { return this.w / this.h }
  get portrait() { return this.aspect < 0.95 }
  resize() {
    const el = this.renderer.domElement.parentElement!; this.w = Math.max(1, el.clientWidth); this.h = Math.max(1, el.clientHeight)
    this.ratio = Math.min(devicePixelRatio || 1, this.cap); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(this.w, this.h, false)
  }
  /** Points the camera. sx/sy slide the picture without bending perspective. */
  aim(cam = this.camera, s = this.shot, w = this.w, h = this.h) {
    const e = s.el * RAD, a = s.az * RAD
    cam.position.set(s.x + s.dist * Math.cos(e) * Math.sin(a), s.y + s.dist * Math.sin(e), s.z + s.dist * Math.cos(e) * Math.cos(a)); cam.up.set(0, 1, 0); cam.lookAt(s.x, s.y, s.z)
    cam.aspect = w / h; cam.setViewOffset(w, h, -s.sx * w, s.sy * h, w, h); cam.updateMatrixWorld()
    this.studio.uGlowAt.value.set(0.5 + s.sx, 0.5 + s.sy, w / h < 1 ? 0.42 : 0.62, w / h)
  }
  render() {
    this.aim(); this.renderer.getDrawingBufferSize(this.studio.uRes.value); this.wall.visible = this.studio.uStudio.value > 0.001
    this.renderer.info.reset(); this.renderer.render(this.scene, this.camera)
  }
  /** Trades resolution for smoothness, and only gives it back when there is clear headroom. */
  pace(ms: number) {
    if (document.hidden || ms > 200) return
    if (ms > 24) { this.slow++; this.quick = 0 } else { this.quick++; this.slow = Math.max(0, this.slow - 0.5) }
    if (this.slow > 26 && this.cap > 0.8) { this.cap = Math.max(0.8, Math.min(this.cap, this.ratio) * 0.84); this.slow = 0; this.resize() }
    else if (this.quick > 900 && this.cap < [1.25, 1.75, 2][this.tier]!) { this.cap = Math.min([1.25, 1.75, 2][this.tier]!, this.cap * 1.1); this.quick = 0; this.resize() }
  }
}
