import * as THREE from 'three'
import gsap from 'gsap'
import type { Stage } from '../core/stage.ts'
import { FOV } from '../core/stage.ts'
import { paper } from '../core/materials.ts'
import { card, merge, move, shape, tint } from '../core/shape.ts'
import { RAD, mix, smooth, spring } from '../core/math.ts'

const DIST = 2.6, W = 0.24, H = 0.16
/** A real envelope that Pip throws at the lens, and the folded sheet inside it. Lives in front of the camera. */
export class Letter {
  get group() { return this.g }
  private g = new THREE.Group(); private env = new THREE.Group(); private flap = new THREE.Group(); private sheet = new THREE.Group(); private folds: THREE.Group[] = []; private stage: Stage; private s = { fly: 0, flap: 0, out: 0, drop: 0, unfold: 0, grow: 0 }
  private from = new THREE.Vector3(); private box: DOMRect | null = null; private tl: gsap.core.Timeline | null = null; private live = false; private v = new THREE.Vector3(); private inv = new THREE.Matrix4()
  constructor(stage: Stage) {
    this.stage = stage; const m = paper({ grain: 4, double: true, key: 'env' }), mesh = (g: THREE.BufferGeometry, p: THREE.Object3D, z = 0) => { const o = new THREE.Mesh(g, m); o.position.z = z; o.frustumCulled = false; p.add(o); return o }, cream = '#FBF3E2', T = 0.0022
    mesh(tint(new THREE.BoxGeometry(W, H, T), '#EFE2C8'), this.env, -0.004); mesh(merge([tint(card(shape([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [0, -0.006], [-W / 2, H / 2]]), T, 0.0004, 1), cream), tint(new THREE.PlaneGeometry(0.0012, 0.145).rotateZ(-0.99).translate(-0.062, -0.043, 0.0016), '#D8C9AD'), tint(new THREE.PlaneGeometry(0.0012, 0.145).rotateZ(0.99).translate(0.062, -0.043, 0.0016), '#D8C9AD')]), this.env, 0.004)
    this.flap.position.set(0, H / 2, 0.0055); this.env.add(this.flap); mesh(merge([tint(card(shape([[-W / 2, 0], [W / 2, 0], [0.012, -0.092], [-0.012, -0.092]]), T, 0.0004, 1), '#F7ECD6'), tint(move(new THREE.CylinderGeometry(0.0135, 0.0145, 0.004, 18), 0, -0.078, 0.003, Math.PI / 2), '#CA5545')]), this.flap)
    for (let i = 0; i < 3; i++) { const f = new THREE.Group(); mesh(tint(new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, -0.5, 0), '#FFFAEE'), f); this.folds.push(f) } this.sheet.add(this.folds[0]!); this.folds[0]!.add(this.folds[1]!); this.folds[1]!.position.y = -1; this.folds[1]!.add(this.folds[2]!); this.folds[2]!.position.y = -1
    this.g.add(this.env, this.sheet); this.g.visible = false; stage.scene.add(this.g)
  }
  open(from: THREE.Vector3, box: DOMRect, rustle: () => void, shown: () => void) {
    this.from.copy(from); this.box = box; this.live = this.g.visible = true; Object.assign(this.s, { fly: 0, flap: 0, out: 0, drop: 0, unfold: 0, grow: 0 }); this.tl?.kill()
    this.tl = gsap.timeline().to(this.s, { fly: 1, duration: 0.95, ease: 'power2.inOut' }, 0).to(this.s, { flap: 1, duration: 0.45, ease: 'power1.inOut' }, 0.98).to(this.s, { out: 1, duration: 0.5, ease: 'power2.out' }, 1.3).call(rustle, [], 1.35).to(this.s, { drop: 1, duration: 0.7, ease: 'power2.in' }, 1.62).to(this.s, { grow: 1, duration: 0.85, ease: 'power2.inOut' }, 1.62).to(this.s, { unfold: 1, duration: 0.95, ease: 'power1.inOut' }, 1.66).call(shown, [], 2.45).call(() => { this.g.visible = false }, [], 3.0)
  }
  close(done: () => void) { this.tl?.kill(); this.g.visible = true; this.tl = gsap.timeline().to(this.s, { unfold: 0, duration: 0.6, ease: 'power1.inOut' }, 0.12).to(this.s, { grow: 0, drop: 0, duration: 0.65, ease: 'power2.inOut' }, 0.2).to(this.s, { out: 0, duration: 0.35, ease: 'power2.in' }, 0.82).to(this.s, { flap: 0, duration: 0.3 }, 1.08).to(this.s, { fly: 0, duration: 0.7, ease: 'power2.in' }, 1.28).call(() => { this.live = this.g.visible = false; done() }, [], 1.95) }
  update() {
    if (!this.live) return; const cam = this.stage.camera, s = this.s, { w, h } = this.stage, view = 2 * Math.tan((FOV / 2) * RAD), px = (view * DIST) / h
    this.stage.aim(); this.g.position.copy(cam.position); this.g.quaternion.copy(cam.quaternion); this.g.updateMatrixWorld(); const sh = this.stage.shot, cx = -sh.sx * w * px, cy = -sh.sy * h * px
    this.v.copy(this.from).applyMatrix4(this.inv.copy(this.g.matrixWorld).invert()); const f = s.fly, big = mix(0.37, Math.min(2.6, (0.62 * w * px) / W, (0.4 * h * px) / H), smooth(0, 1, f))
    this.env.position.set(mix(this.v.x, cx, f), mix(this.v.y, cy - 0.03, f) + Math.sin(f * Math.PI) * 0.35 - s.drop * h * px * 0.95, mix(this.v.z, -DIST, f)); this.env.rotation.set((1 - f) * 0.5 - s.drop * 0.5, Math.sin(f * Math.PI) * 0.5, (1 - f) * -0.5 + Math.sin(f * Math.PI * 2) * 0.25); this.env.scale.setScalar(big * (f < 0.12 ? spring(f / 0.12, 0.5) : 1))
    this.flap.rotation.x = s.flap * Math.PI * 0.97; this.flap.position.z = mix(0.0055, -0.003, s.flap)
    const b = this.box!, bw = b.width * px, bh = b.height * px, fx = (b.left + b.width / 2 - w / 2) * px + cx, top = -(b.top - h / 2) * px + cy, g = s.grow, w0 = W * 0.92 * big, h0 = H * 0.86 * big, e = smooth(0, 1, g)
    this.sheet.visible = f > 0.98 && s.flap > 0.5; const sw = mix(w0, bw, e), ph = mix(h0, bh / 3, e); this.sheet.scale.set(sw, ph, ph); this.sheet.position.set(mix(this.env.position.x, fx, e), mix(cy - 0.03 + h0 / 2 + s.out * h0 * 0.95, top, e), -DIST + 0.03 * e)
    const u = smooth(0, 0.72, s.unfold), u2 = smooth(0.3, 1, s.unfold); this.folds[0]!.rotation.x = 0.35 * Math.sin(s.unfold * Math.PI) * -0.4; this.folds[1]!.rotation.x = -(1 - u) * Math.PI * 0.998; this.folds[2]!.rotation.x = (1 - u2) * Math.PI * 0.998
  }
}
