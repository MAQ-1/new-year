import * as THREE from 'three'
import gsap from 'gsap'
import type { Stage, Shot } from './core/stage.ts'
import { U } from './core/materials.ts'
import type { Sheet } from './paper/sheet.ts'
import type { Desk } from './desk/desk.ts'
import type { Pip, Pose } from './pip/pip.ts'
import { blend } from './pip/pip.ts'
import * as P from './pip/poses.ts'
import { Journey, TALL } from './pip/journey.ts'
import { type Path, type Traits, pageSize } from './draw/path.ts'
import { type World, TILT, imagine, toPage } from './world/layout.ts'
import { Planet } from './world/planet.ts'
import type { Sound } from './core/audio.ts'
import { FLOAT, ballShot, deskShot, foldShot, growShot, walkShot, worldShot } from './core/shots.ts'
import { type V3, RAD, arc, clamp, damp, mix, smooth, spring } from './core/math.ts'

export type Cue = { caption(text: string | null): void; greeting(step: number): void; arrived(): void }
/** Pip's height once standing on the planet. */
export const SMALL = 0.42
const X = new THREE.Vector3(1, 0, 0)

/**
 * The film. One clock drives everything: camera, light, folding, growth and Pip are all functions of `t`,
 * so any moment can be shown on its own and the frame rate never changes the story.
 */
export class Film {
  t = 0; done = false; dur = 0
  planet: Planet; world: World; journey: Journey
  globe = new THREE.Group()
  /** What the visitor has turned the planet by. */
  spin = new THREE.Quaternion()
  mark: Record<'fold' | 'ball' | 'grow' | 'plant' | 'end', number>
  private s = { fold: 0, lift: 0, open: 0, paint: 0, grow: 0, tilt: 0, glow: 0, studio: 0, light: 0, soft: 1, wrinkle: 0.12, write: 0, erase: 0, erase2: 0, lights: 0, mill: 0, flag: 0, size: TALL }
  private tl = gsap.timeline({ paused: true }); private cam: Shot
  private stage: Stage; private sheet: Sheet; private desk: Desk; private pip: Pip; private sound: Sound; private cue: Cue
  private at = new THREE.Vector3(); private ground = new THREE.Vector3(); private started = false; private footfall = 0; private lastFold = 0; private follow = { x: 0, y: 0 }
  /** Set by the app once the film is over: replaces Pip's pose. */
  act: ((t: number) => Pose) | null = null
  private size: [number, number]
  /** Set when this world goes to meet another: from then on someone else moves the globe, Pip, light and camera. */
  still = false

  constructor(stage: Stage, sheet: Sheet, desk: Desk, pip: Pip, sound: Sound, path: Path, traits: Traits, cue: Cue, world = imagine(path, traits)) {
    this.stage = stage; this.sheet = sheet; this.desk = desk; this.pip = pip; this.sound = sound; this.cue = cue; this.world = world; this.journey = new Journey(path, traits); this.size = pageSize(path.portrait)
    sheet.setWorld(world); this.planet = new Planet(world, sheet, stage.tier); this.globe.add(this.planet.root); this.globe.add(sheet.mesh); stage.scene.add(this.globe, this.planet.air, pip.group)
    this.cam = { ...stage.shot }; const J = this.journey.dur, fold = J - 0.15, ball = fold + 4.5, grow = ball + 0.55, plant = grow + 4.75; this.mark = { fold, ball, grow, plant, end: plant + 6.9 }; this.dur = this.mark.end; this.shoot()
  }
  /** Lays out the whole timeline. Called again if the screen changes shape, keeping the current time. */
  shoot() {
    const { fold: F, ball: B, grow: G, plant: C } = this.mark, a = this.stage.aspect, [w, h] = this.size, tl = this.tl, s = this.s, J = this.journey
    tl.clear(true); tl.pause(0, true); const c = this.cam, desk = deskShot(a, w, h); Object.assign(c, { x: desk.x, y: desk.y, z: desk.z, el: desk.el, az: 0, dist: desk.dist, sx: 0, sy: desk.sy }); Object.assign(s, { fold: 0, lift: 0, open: 0, paint: 0, grow: 0, tilt: 0, glow: 0, studio: 0, light: 0, soft: 1, wrinkle: 0.12, write: 0, erase: 0, erase2: 0, lights: 0, mill: 0, flag: 0, size: TALL })
    const cam = (shot: Shot, at: number, d: number, ease = 'sine.inOut') => { const { x, y, z, el, az, dist, sx, sy } = shot; tl.to(c, { x, y, z, el, az, dist, sx, sy, duration: d, ease }, at) }, cap = (t: string | null, at: number) => tl.call(() => this.cue.caption(t), [], at)
    cam(walkShot(a, w, h), 0, 2.4); tl.to(s, { erase: 1, duration: 0.9 }, 0.1)
    tl.to(s, { write: 1.12, duration: 0.95, ease: 'none' }, J.arriveAt + 0.55)
    // the fold: slow to begin, as if the paper needs persuading
    tl.to(s, { fold: 1, duration: B - F, ease: 'sine.in' }, F); tl.to(s, { soft: 0.18, duration: 1.7 }, F + 0.7); tl.to(s, { wrinkle: 1, duration: 3 }, F + 0.6); tl.to(s, { erase2: 1, duration: 0.8 }, F + 2.4)
    cam(foldShot(a, w, h), F + 0.15, 2.3); cam(ballShot(a), F + 2.45, 2.2)
    cap('The mistakes.', F + 0.75); cap('The unexpected turns.', F + 1.75); cap('The little victories.', F + 2.75); cap('The memories.', F + 3.75); cap(null, B + 0.6)
    // the ball becomes a world
    tl.to(s, { size: SMALL, duration: 2.2, ease: 'sine.inOut' }, F + 1.2)
    tl.to(s, { glow: 1, duration: 0.9, ease: 'sine.out' }, B + 0.05); tl.to(s, { glow: 0, duration: 1.9, ease: 'sine.inOut' }, G + 1.0)
    tl.to(s, { lift: 1, duration: 2.5, ease: 'sine.inOut' }, B + 0.1); tl.to(s, { studio: 1, light: 1, duration: 2.5, ease: 'sine.inOut' }, B - 0.15)
    tl.to(s, { tilt: 1, duration: 3.1, ease: 'sine.inOut' }, G + 0.25); tl.to(s, { open: 1, duration: 2.7, ease: 'sine.inOut' }, G); tl.to(s, { paint: 1, duration: 3.0, ease: 'none' }, G + 0.75); tl.to(s, { grow: 1.42, duration: 3.7, ease: 'none' }, G + 1.35); tl.to(s, { wrinkle: 0.3, duration: 2.5 }, G + 0.4)
    cam(growShot(a), B + 0.05, 3.0); cam(worldShot(a), G + 2.6, 3.4)
    for (let i = 0; i < 9; i++) tl.call(() => this.sound.chime(i), [], G + 0.5 + i * 0.33)
    // celebration
    tl.to(s, { flag: 1, duration: 0.75, ease: 'back.out(1.5)' }, C + 0.62); tl.call(() => { this.sound.step(2); this.planet.celebrate(); this.sound.cheer() }, [], C + 1.55); tl.to(s, { lights: 1, duration: 1.4 }, C + 1.6); tl.to(s, { mill: 1, duration: 0.3 }, C + 1.6)
    tl.call(() => this.cue.greeting(1), [], C + 1.9); tl.call(() => this.cue.greeting(2), [], C + 3.7); tl.call(() => this.cue.greeting(3), [], C + 5.5); tl.call(() => this.cue.arrived(), [], this.mark.end)
    tl.to({}, { duration: 0.01 }, this.mark.end + 0.02)
    if (this.t > 0) tl.time(this.t, true)
  }

  /** Jumps to any moment; used by the skip button and by the tests. */
  seek(t: number) { this.t = Math.min(t, this.dur); this.tl.time(this.t, false); if (this.t >= this.dur) this.done = true; this.lastFold = this.s.fold; this.settled = false }
  private settled = false; private hopFrom = new THREE.Vector3(); private q1 = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private m = new THREE.Matrix4(); private v = new THREE.Vector3(); private n = new THREE.Vector3(); private fwd = new THREE.Vector3(); private up = new THREE.Vector3(); private right = new THREE.Vector3()

  update(dt: number) {
    if (this.still) return
    if (!this.done) { this.t = Math.min(this.dur, this.t + dt); this.tl.time(this.t, false); if (this.t >= this.dur) this.done = true }
    const s = this.s, st = this.stage, sh = this.sheet, u = sh.u, c = sh.centre, T = this.t
    if (!this.started) { this.started = true; this.cue.caption(null) }
    // sheet
    if (s.open <= 0) sh.fold(s.fold); else sh.open(s.open, s.paint)
    u.uSoft.value = s.soft; u.uWrinkle.value = s.wrinkle; u.uGlow.value = s.glow * (0.85 + 0.15 * Math.sin(U.uTime.value * 5)) * 1.5; u.uErase.value.set(s.erase, s.erase2); u.uWrite.value.y = s.write
    if (dt > 0 && s.fold > 0 && s.open < 0.9) this.sound.crumple(clamp(Math.abs(s.fold - this.lastFold) / dt * 2.6 * smooth(0, 0.25, s.fold)) + (s.open > 0 ? 0.32 * arc(s.open) : 0), dt); this.lastFold = s.fold
    // globe: the pivot is the middle of the ball
    const float = s.lift * 1 + 0.028 * Math.sin(U.uTime.value * 0.9) * smooth(0.6, 1, s.lift)
    this.globe.position.set(mix(c.x, 0, s.lift), mix(c.y, FLOAT, s.lift) + (float - s.lift), mix(c.z, 0, s.lift)); this.globe.quaternion.setFromAxisAngle(X, TILT * s.tilt).premultiply(this.spin); sh.mesh.position.copy(c).multiplyScalar(-1); this.planet.air.position.copy(this.globe.position)
    U.uGrow.value = s.grow > 0 ? s.grow : -1; this.planet.root.visible = this.planet.air.visible = s.open > 0.02; this.planet.lights = s.lights; this.planet.mill = s.mill
    // light and room
    st.studio.uStudio.value = s.studio; U.uLeaves.value = 1 - s.studio; U.uRim.value = s.light; U.uWind.value = 0.9 + 0.35 * Math.sin(U.uTime.value * 0.4)
    const l = s.light, g = this.globe.position; st.light([mix(-4.6, -2.9, l), mix(6.2, 6.6, l), mix(-2.6, 3.5, l)], [0, mix(0, g.y * 0.72, l), 0], mix(4.4, 3.35, l)); this.desk.pool(g.x, g.z, l); st.sky.intensity = mix(1.5, 1.42, l); st.sun.intensity = mix(3.0, 2.85, l)
    this.sound.mood(smooth(this.mark.fold, this.mark.fold + 2, T) * 0.55 + 0.45 * smooth(this.mark.grow, this.mark.grow + 2, T), smooth(this.mark.grow + 1.5, this.mark.grow + 4, T))
    this.place(dt); this.planet.update(dt, s.open, st.shot.az * RAD)
    // camera, trailing gently after Pip on the page
    const e = smooth(0.4, 1.4, T) * (1 - smooth(this.mark.fold - 0.2, this.mark.fold + 1.2, T)); this.follow.x = dt ? damp(this.follow.x, this.pagePos.x, 2.2, dt) : this.pagePos.x; this.follow.y = dt ? damp(this.follow.y, this.pagePos.y, 2.2, dt) : this.pagePos.y
    const room = tallRoom(st.aspect); Object.assign(st.shot, this.cam); st.shot.x += this.follow.x * e * room; st.shot.z += -this.follow.y * e * 0.16
  }
  private pagePos = { x: 0, y: 0 }

  /** Where Pip is and what Pip is doing. */
  private place(dt: number) {
    const T = this.t, { fold: F, ball: B, grow: G, plant: C } = this.mark, pip = this.pip, g = pip.group, J = this.journey, s = this.s; let pose: Pose
    g.scale.setScalar(s.size)
    // lying on the page, seen from above
    this.q1.setFromAxisAngle(X, (-90 + 15) * RAD)
    if (T < F + 0.45) {
      const j = J.at(Math.min(T, J.dur)); this.pagePos.x = j.x; this.pagePos.y = j.y; this.sheet.locate(j.x, j.y, this.at); this.toWorld(this.at); g.position.set(this.at.x, this.at.y + 0.034 + j.lift, this.at.z); g.quaternion.copy(this.q1).multiply(this.q2.setFromAxisAngle(this.v.set(0, 0, 1), j.rot)); pip.facing = j.facing; pose = j.pose
      if (T < 0.02) pip.turnNow(); if (T > F) pose = blend(pose, P.startled(T - F), smooth(0, 0.06, T - F))
      const f = Math.floor(j.step + 0.25); if (f !== this.footfall && !j.air && j.step > 0) { this.footfall = f; this.sound.step() }
      this.hopFrom.copy(g.position); this.settled = false
    } else {
      // on top of whatever the paper has become
      const k = s.tilt, a = TILT * k; let bx = 0, by = 0
      if (s.open > 0) { const d: V3 = [-0.045 * smooth(0.6, 1, k), Math.cos(a), -Math.sin(a)], p = toPage(d, this.world.portrait); bx = p.x; by = p.y; this.sheet.locate(bx, by, this.at) }
      else { let top = -9; for (let i = 0; i < 9; i++) { const r = i ? 0.17 : 0, an = i * 0.785, px = Math.cos(an) * r, py = Math.sin(an) * r; if (this.sheet.locate(px, py, this.v) && this.v.y > top) { top = this.v.y; this.at.set(this.v.x * 0.3, this.v.y, this.v.z * 0.3) } } }
      this.toWorld(this.at); if (!this.settled || !dt) { this.ground.copy(this.at); this.settled = true } else { const r = 1 - Math.exp(-(s.open > 0 ? 13 : 16) * dt); this.ground.lerp(this.at, r) }
      this.fwd.copy(this.stage.camera.position).sub(this.ground).normalize(); this.up.copy(this.ground).sub(this.globe.position).normalize().lerp(this.v.set(0, 1, 0), 1 - smooth(0, 1, s.open)).normalize(); if (this.done) this.up.copy(this.v.set(0, 1, 0).applyQuaternion(this.spin))
      // paper puppets are seen best face on, so lean back a little towards a high camera
      this.v.set(0, 1, 0).projectOnPlane(this.fwd).normalize(); this.up.lerp(this.v, 0.45).normalize(); this.n.copy(this.fwd).projectOnPlane(this.up).normalize(); this.right.crossVectors(this.up, this.n); this.m.makeBasis(this.right, this.up, this.n); this.q2.setFromRotationMatrix(this.m)
      const h = clamp((T - F - 0.45) / 0.72), hop = h < 1
      if (hop) { const e = smooth(0, 1, h); g.position.lerpVectors(this.hopFrom, this.ground, e); g.position.y += arc(h) * 0.62; g.quaternion.slerpQuaternions(this.q1, this.q2, smooth(0.1, 0.9, h)); pip.facing = this.ground.x >= this.hopFrom.x ? 1 : -1; pose = P.leap(h) }
      else { g.position.copy(this.ground); g.quaternion.copy(this.q2); const w = T - F - 1.17
        if (T < B + 0.1) { const rough = 1 - 0.35 * smooth(B - 0.9, B, T); pose = blend(P.leap(1), P.wobble(w, rough), smooth(0, 0.25, w)); pip.facing = 1 }
        else if (T < G + 0.2) pose = blend(P.wobble(w, 0.65), P.sit(T), smooth(B + 0.1, B + 0.4, T))
        else if (T < C) { const walk = smooth(0.02, 0.1, k) * (1 - smooth(0.955, 0.995, k)), ph = k * 4.6; pose = blend(P.sit(T), P.startled(T - G - 0.2), smooth(G + 0.2, G + 0.32, T)); pose = blend(pose, P.gaze(T - G - 0.5), smooth(G + 0.6, G + 0.75, T)); const m = P.stride(ph, 0.1, (d) => ({ x: d, y: 0 }), 0.8); m.lookY = 0.3; m.mouth = 'grin'; pose = blend(pose, m, walk); if (walk > 0.5) { const f = Math.floor(ph * 2); if (f !== this.footfall) { this.footfall = f; this.sound.step(0.6) } } }
        else if (T < C + 2.0) pose = blend(P.gaze(T - G - 0.5), P.plant(T - C), smooth(0, 0.16, T - C))
        else if (!this.act) pose = blend(P.plant(T - C), T < C + 3.9 ? P.cheer(T - C - 2.0) : blend(P.cheer(9), P.breathe(T), smooth(C + 3.9, C + 4.3, T)), smooth(2.0, 2.12, T - C))
        else pose = this.act(U.uTime.value)
      }
    }
    pip.apply(pose, Math.min(dt, 0.05)); this.waveFlag(T - C)
  }
  private waveFlag(t: number) {
    const f = this.planet.flag, pl = this.planet; f.visible = t > 0.36; if (!f.visible) return
    // out of the backpack, up, and down into the hill
    const out = smooth(0.36, 0.95, t), down = smooth(1.32, 1.55, t), hold = this.pip.group, size = 1.04
    this.v.set(mix(-0.2, 0.34, out), mix(0.42, 0.36, out), 0.1).multiplyScalar(this.s.size); this.v.applyQuaternion(hold.quaternion).add(hold.position); f.parent!.worldToLocal(this.v)
    f.position.copy(this.v).lerp(this.at.copy(pl.flagAt).setLength(pl.flagAt.length() - 0.015), down); f.scale.setScalar(size * spring(clamp((t - 0.36) / 0.4), 1.2))
    this.q1.copy(this.globe.quaternion).invert().multiply(this.done ? this.spin : hold.quaternion); this.q2.setFromAxisAngle(this.fwd.set(0, 0, 1), mix(0.9, 0, out) + 0.09 * Math.exp(-Math.max(0, t - 1.55) * 5) * Math.sin(t * 28) * (t > 1.55 ? 1 : 0) - 0.04 * down); f.quaternion.copy(this.q1).multiply(this.q2); pl.flagU.uOpen.value = this.s.flag
  }
  private toWorld(v: THREE.Vector3) { return v.sub(this.sheet.centre).applyQuaternion(this.globe.quaternion).add(this.globe.position) }
  dispose() { this.tl.kill(); this.planet.dispose(); this.globe.remove(this.sheet.mesh); this.globe.removeFromParent(); this.pip.group.removeFromParent(); this.sheet.mesh.position.set(0, 0, 0) }
}
const tallRoom = (a: number) => (a < 0.95 ? 0.05 : 0.2)
