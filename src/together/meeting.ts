import * as THREE from 'three'
import type { Shot, Stage } from '../core/stage.ts'
import { distanceFor } from '../core/stage.ts'
import { tall } from '../core/shots.ts'
import { U, paper } from '../core/materials.ts'
import type { Sound } from '../core/audio.ts'
import type { Desk } from '../desk/desk.ts'
import { type V2, RAD, arc, clamp, mix, smooth, spring } from '../core/math.ts'
import { type Pip, type Pose, blend } from '../pip/pip.ts'
import * as P from '../pip/poses.ts'
import { flower } from '../world/kit.ts'
import { SMALL } from '../film.ts'
import { Airplane, Bridge, LEAF } from './bridge.ts'
import { type Orb, ground } from './globe.ts'

export type Cue = { /** the envelope sets off towards the camera, from here */ letter(from: THREE.Vector3): void; words(n: number): void; over(): void }
/** Seconds. The meeting itself is over at `end`; the words belong to the quiet moment after it. */
export const M = { near: 1.7, notice: 1.15, wave: 1.6, back: 2.15, fetch: 2.5, fly: 2.5 + P.FETCHED, open: 4.45, out: 4.8, rail: 5.35, walk: 5.35, meet: 7.15, party: 7.45, words: 8.9, letter: 8.55, apart: 9.3, end: 9.8, words2: 11.7, over: 14.4 }
const FACE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -7 * RAD), Z = 0.07
type Side = { orb: Orb; pip: Pip; dir: 1 | -1; size: number; at: THREE.Vector3; from: THREE.Vector3; /** the way to the middle, as points */ way: THREE.Vector3[]; mark: number[]; hill: number; long: number; foot: number }

/** Two worlds meet. Like the film, everything is a function of one clock, so any moment can be shown on its own. */
export class Meeting {
  t = 0
  private a: Side; private b: Side; private span = new Bridge(); private plane = new Airplane(); private blooms: { m: THREE.Mesh; s: number; z: number }[] = []; private stage: Stage; private desk: Desk; private sound: Sound; private cue: Cue; private said = new Set<string>()
  private start: Shot; private high = false; private v = new THREE.Vector3(); private w = new THREE.Vector3(); private hand = new THREE.Vector3(); private junk: { dispose(): void }[] = []; private still = false

  constructor(stage: Stage, desk: Desk, sound: Sound, sender: { orb: Orb; pip: Pip }, mine: { orb: Orb; pip: Pip }, cue: Cue) {
    this.stage = stage; this.desk = desk; this.sound = sound; this.cue = cue; this.start = { ...stage.shot }
    const side = (o: { orb: Orb; pip: Pip }, dir: 1 | -1): Side => ({ ...o, dir, size: SMALL, at: new THREE.Vector3(), from: o.orb.group.position.clone(), way: [], mark: [], hill: 0, long: 0, foot: 0 }); this.a = side(sender, 1); this.b = side(mine, -1)
    const mat = paper({ key: 'posy' }); this.junk.push(mat); const G = [['#EBC366', 0], ['#E6AA9E', 1], ['#73A7B4', 2]].map(([c, v]) => flower(v as number, c as string)); this.junk.push(...G)
    for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(G[i % 3]!, mat), s = (i + 0.5) / 12; m.castShadow = true; m.frustumCulled = false; m.visible = false; stage.scene.add(m); this.blooms.push({ m, s, z: i % 2 ? LEAF[1] + 0.012 : -LEAF[1] - 0.012 }) }
    stage.scene.add(this.span.mesh, this.plane.mesh); sender.pip.group.visible = mine.pip.group.visible = true; stage.scene.add(sender.pip.group, mine.pip.group); sender.pip.facing = 1; sender.pip.turnNow(); this.a.from.set(-99, 0, 0)
    const p = sender.orb.planet, q = mine.orb.planet; p.lights = q.lights = p.mill = q.mill = 1
    this.arrange()
  }
  /** Side by side on wide screens; on tall ones the worlds stand diagonally, larger, and the bridge climbs. */
  arrange(high = tall(this.stage.aspect)) {
    this.high = high; const { a, b } = this, S = this.bridge()
    a.at.set(high ? -1.17 : -1.43, high ? 1.44 : 1.8, 0); b.at.set(high ? 1.17 : 1.43, high ? 2.24 : 1.8, 0); a.size = b.size = high ? 0.56 : 0.52
    if (a.from.x < -90) a.from.set(a.at.x - (high ? 2.6 : 4.2), a.at.y - (high ? 0.9 : 0.25), -0.4)
    const end = (s: Side) => ground(s.orb, s.dir * 0.2, Z, new THREE.Vector3()).add(s.at); S.set({ a: end(a), b: end(b), arch: high ? 0.1 : 0.24 })
    for (const s of [a, b]) {
      s.way = []; s.mark = [0]; const top = s.dir > 0 ? -0.045 : 0.03; for (let i = 0; i <= 8; i++) s.way.push(ground(s.orb, mix(top, s.dir * 0.2, i / 8), Z, new THREE.Vector3()).add(s.at)); for (let i = 1; i < s.way.length; i++) s.mark.push(s.mark[i - 1]! + s.way[i]!.distanceTo(s.way[i - 1]!)); s.hill = s.mark.at(-1)!; s.long = s.hill + S.length / 2
    }
    // rockets open above the outer shoulders, never in front of the two in the middle
    a.orb.planet.aim([[-0.95, 1.12, 0, 0.33], [-0.2, 1.75, -0.45, 0.27], [0.62, 2.12, -0.7, 0.24]]); b.orb.planet.aim([[0.95, 1.12, 0, 0.33], [0.3, 1.72, -0.45, 0.27], [-0.5, 1.98, -0.7, 0.24]])
  }
  private bridge() { return this.span }
  /** A place on somebody's way to the middle, `d` from where they started. */
  private step(s: Side, d: number, out: THREE.Vector3) {
    if (d < s.hill) { let i = 1; while (i < s.mark.length - 1 && s.mark[i]! < d) i++; return out.copy(s.way[i - 1]!).lerp(s.way[i]!, clamp((d - s.mark[i - 1]!) / (s.mark[i]! - s.mark[i - 1]! || 1))) }
    const u = this.span.along(s.dir > 0 ? d - s.hill : this.span.length - (d - s.hill)), p = this.span.at(u); return out.set(p[0], p[1] + 0.006, p[2])
  }
  private shot(which: 'wide' | 'close' | 'last' | 'face'): Shot {
    const a = this.stage.aspect, h = this.high, top = this.span.at(0.5, true)[1], fit = (w: number, tallest: number) => distanceFor(Math.max(w / a, tallest))
    if (which === 'face') return { x: 0, y: top + 0.28, z: 0, el: 11, az: 0, dist: distanceFor(1.1), sx: 0, sy: 0 }
    if (which === 'close') return { x: 0, y: top + 0.12, z: 0, el: 11, az: 0, dist: h ? fit(2.15, 3) : fit(3.4, 2.7), sx: 0, sy: h ? 0.1 : 0.06 }
    const last = which === 'last'; return { x: 0, y: h ? 2.25 : 2.3, z: 0, el: 13, az: 0, dist: h ? fit(last ? 4.85 : 4.6, last ? 5.9 : 5.2) : fit(5.7, last ? 5.0 : 4.15), sx: 0, sy: h ? (last ? 0.145 : 0.06) : last ? 0.135 : 0.0 }
  }
  private once(k: string, f: () => void) { if (this.said.has(k) || this.still) return; this.said.add(k); f() }

  /** What each of them is doing. `d` is how far they have walked. */
  private act(s: Side, T: number, d: number, e: number): Pose {
    const now = U.uTime.value, lead = s.dir > 0, wave = lead ? M.wave : M.back; let p = P.breathe(now)
    p = blend(p, P.notice(T - M.notice - (lead ? 0 : 0.18)), smooth(0, 0.08, T - M.notice - (lead ? 0 : 0.18)))
    if (T > wave) p = blend(p, P.greet(T - wave), smooth(0, 0.15, T - wave) * (1 - smooth(0.85, 1.05, T - wave)))
    if (lead && T > M.fetch) p = blend(p, P.fetchAndToss(T - M.fetch, 'plane'), smooth(0, 0.12, T - M.fetch))
    // both follow the airplane with their eyes
    if (T > M.fly + 0.2) { const g = P.gaze(T - M.fly); g.lookX = 0.95; g.lookY = 0.75 - 0.6 * smooth(M.out, M.rail + 0.3, T); g.mouth = T > M.out ? 'grin' : 'oh'; p = blend(p, g, smooth(M.fly + 0.2, M.fly + 0.45, T)) }
    const cycle = 0.36, size = s.size, walk = smooth(0, 0.07, e) * (1 - smooth(0.93, 1, e)), here = this.w.copy(s.pip.group.position)
    if (walk > 0) { const at = (x: number): V2 => { const q = this.step(s, clamp(d + x * size, 0, s.long + 0.2), this.v); return { x, y: (q.y - here.y) / size } }, w = P.stride(d / cycle, cycle / 4 / size, at, 0.95); w.lookX = 0.95; w.mouth = 'grin'; w.brow = 0.5; w.armA[0] += 0.5 * smooth(0.8, 1, e); w.armB[0] += 0.5 * smooth(0.8, 1, e); p = blend(p, w, walk) }
    const f = Math.floor((d / cycle) * 2); if (walk > 0.4 && f !== s.foot) { s.foot = f; if (!this.still) this.sound.step(0.7) }
    if (T > M.meet - 0.25) { p = blend(p, P.hug(T - M.meet, lead), smooth(M.meet - 0.25, M.meet + 0.22, T)) }
    if (T > M.apart) { const r = (now * 0.13 + (lead ? 0 : 0.5)) % 1, hello = this.still ? 1 : Math.max(smooth(0.35, 0.6, T - M.apart) * (1 - smooth(1.9, 2.2, T - M.apart)), T > M.apart + 4 ? arc((r - 0.1) / 0.22) ** 0.5 : 0); p = blend(p, P.beside(now, hello), smooth(M.apart, M.apart + 0.5, T)) }
    return p
  }
  /** Between their middles, in Pip-heights: apart, hugging, then side by side. */
  private gap(T: number) { return mix(mix(0.56, 0.38, smooth(M.meet - 0.2, M.meet + 0.25, T)), 0.62, smooth(M.apart, M.apart + 0.55, T)) }

  update(dt: number) {
    const before = this.t; this.t += dt; const T = this.t, time = U.uTime.value, { a, b, span } = this, st = this.stage, near = smooth(0, M.near, T)
    // the worlds: each arrives with a slow turn and then only breathes
    const bob = 0.018 * Math.sin(time * 0.9) * (this.still ? 0 : 1)
    for (const s of [a, b]) { const g = s.orb.group; g.position.lerpVectors(s.from, s.at, near); g.position.y += bob * near; s.orb.planet.air.position.copy(g.position); this.turn(s, (1 - near) * (s.dir > 0 ? -0.55 : 0.4)) }
    // bridge
    const out = this.ease((T - M.out) / 0.95), landed = T - M.out - 0.95; span.give = landed > 0 ? -0.05 * Math.exp(-landed * 3.4) * Math.sin(landed * 13) : 0; const e = clamp((T - M.walk) / (M.meet - M.walk)), go = mix(e, smooth(0, 1, e), 0.55), reach = (s: Side) => go * (s.long - (this.gap(T) * s.size) / 2)
    span.loads = go > 0.12 ? [a, b].map((s) => { const u = (reach(s) - s.hill) / span.length; return s.dir > 0 ? u : 1 - u }) : []
    span.mesh.visible = T > M.out; if (span.mesh.visible) { span.mesh.position.y = bob; span.shape(out, smooth(M.out, M.out + 0.16, T), clamp((T - M.rail) / 0.75), time) }
    this.blooms.forEach((f) => { const k = f.z > 0 && Math.abs(f.s - 0.5) < 0.16 ? 0 : spring(clamp((T - M.party - Math.abs(f.s - 0.5) * 1.3) / 0.45), 1.6); f.m.visible = k > 0.01; if (k > 0.01) { const p = span.at(f.s); f.m.position.set(p[0], p[1] - 0.01 + bob, p[2] + f.z); f.m.scale.setScalar(0.155 * Math.max(0.001, k)); f.m.rotation.set(f.z > 0 ? 0.25 : -0.1, f.s * 9, 0.1 * Math.sin(time * 1.4 + f.s * 20)) } })
    // the two of them
    for (const s of [a, b]) {
      const d = reach(s), g = s.pip.group, size = mix(s === a ? s.size : SMALL, s.size, near), before = s.size; s.size = size
      this.step(s, d, this.v); if (d < s.hill) this.v.sub(s.at).add(s.orb.group.position); else this.v.y += bob
      // one stands a little nearer, so arms and faces overlap the way cut paper does
      g.position.copy(this.v); g.position.z += (s.dir > 0 ? 0.034 : -0.02) * smooth(0.3, 1, e); g.quaternion.copy(FACE); g.scale.setScalar(size); s.pip.facing = s.dir; g.updateMatrixWorld(); s.pip.apply(this.act(s, T, d, e), Math.min(dt, 0.05)); s.size = before
    }
    this.fly(T, bob)
    if (T > M.party) this.once('party', () => { a.orb.planet.celebrate(); b.orb.planet.celebrate(); this.sound.cheer() })
    if (before < M.notice && T >= M.notice) this.once('notice', () => this.sound.hop()); if (T >= M.wave) this.once('wave', () => this.sound.giggle()); if (T >= M.fly) this.once('fly', () => this.sound.whoosh()); if (T >= M.open) this.once('open', () => this.sound.rustle()); if (T >= M.out + 0.9) this.once('land', () => { this.sound.step(2); this.sound.chime(4) })
    if (T >= M.out && T < M.out + 0.95 && dt > 0 && !this.still) this.sound.crumple(0.3 * arc((T - M.out) / 0.95), dt)
    if (T >= M.words) this.once('w1', () => this.cue.words(1)); if (T >= M.words2) this.once('w2', () => this.cue.words(2)); if (T >= M.letter) this.once('letter', () => this.cue.letter(this.middle(new THREE.Vector3()))); if (T >= M.over) this.once('over', () => this.cue.over())
    for (const s of [a, b]) s.orb.planet.update(dt, 1, st.shot.az * RAD)
    // room, light, camera: one slow move out, one in, one out
    st.studio.uStudio.value = 1; U.uLeaves.value = 0; U.uRim.value = 1; U.uWind.value = 0.9 + 0.35 * Math.sin(time * 0.4); st.light([-2.9, 6.6, 3.5], [0, mix(1.3, 1.9, near), 0], mix(3.35, 3.95, near)); this.desk.pool(a.orb.group.position.x, 0, near); this.desk.pool2(b.orb.group.position.x, 0, 1)
    if (!this.still) { const w = this.shot('wide'), c = this.shot('close'), l = this.shot('last'), i = smooth(M.walk - 0.3, M.meet + 0.1, T), o = smooth(M.party + 0.25, M.party + 2.1, T), s = st.shot, m = (k: keyof Shot) => mix(mix(mix(this.start[k], w[k], smooth(0, M.near + 0.35, T)), c[k], i), l[k], o); for (const k of ['x', 'y', 'z', 'el', 'az', 'dist', 'sx', 'sy'] as const) s[k] = m(k) }
  }
  private ease(t: number) { const c = clamp(t); return c < 0.5 ? 2 * c * c : 1 - (2 - 2 * c) ** 2 / 2 }
  private q = new THREE.Quaternion(); private turned: [number, number] = [0, 0]
  /** Turns a globe about the upright axis by so much, on top of how it already stands. */
  private turn(s: Side, r: number) { const i = s.dir > 0 ? 0 : 1, d = r - this.turned[i]!; if (Math.abs(d) < 1e-6) return; this.turned[i] = r; s.orb.group.quaternion.premultiply(this.q.setFromAxisAngle(this.w.set(0, 1, 0), d)) }

  private lean = 0
  private fly(T: number, bob: number) {
    const o = this.plane.mesh, len = M.out - M.fly, u = clamp((T - M.fly) / len); o.visible = T >= M.fly && T < M.out; if (T < M.fly) { const g = this.a.pip.group; this.hand.set(0.42, 0.62, 0.1).applyMatrix4(g.matrixWorld) } if (!o.visible) return
    const c = this.span.at(0.5, true), from = this.hand, to = this.v.set(c[0], c[1] + bob, c[2]), p1 = [from.x + 0.35, Math.max(from.y, to.y) + 0.75], p2 = [to.x - 0.5, to.y + 0.42], at = (t: number): [number, number] => { const i = 1 - t; return [i * i * i * from.x + 3 * i * i * t * p1[0]! + 3 * i * t * t * p2[0]! + t * t * t * to.x, i * i * i * from.y + 3 * i * i * t * p1[1]! + 3 * i * t * t * p2[1]! + t * t * t * to.y] }
    const e = mix(u, 1 - (1 - u) ** 2, 0.35), here = at(e), next = at(Math.min(1, e + 0.02)), open = clamp((T - M.open) / (M.out - M.open)), dir = Math.atan2(next[1] - here[1], next[0] - here[0]); this.lean = open > 0 ? dir * (1 - smooth(0, 0.8, open)) : dir
    o.position.set(here[0], here[1], mix(from.z, c[2], u) + 0.12 * arc(u)); o.rotation.set(0.42 * arc(u * 1.1) * (1 - open), 0, this.lean); o.scale.setScalar(mix(0.42, 1, smooth(0, 0.45, u))); this.plane.shape(open)
  }

  /** Jumps to a moment, skipping what would have been said on the way. */
  seek(t: number) { this.t = t; for (const [k, at] of [['party', M.party], ['notice', M.notice], ['wave', M.wave], ['fly', M.fly], ['open', M.open], ['land', M.out + 0.9]] as const) if (t > at) this.said.add(k) }
  /** Composes the tall postcard, calls `take`, and puts everything back, all within one frame. */
  photograph<T>(take: (shot: (aspect: number) => Shot) => T): T {
    const { a, b } = this, was = this.high, t = this.t, shot = { ...this.stage.shot }, back = [a, b].map((s) => s.orb.planet.pose()); this.still = true
    const pose = (high: boolean, at: number) => { this.arrange(high); this.t = at; for (let i = 0; i < 24; i++) this.update(i ? 0.016 : 0); this.t = at; this.update(0) }
    try { pose(true, 40); return take((aspect) => ({ x: 0, y: 2.25, z: 0, el: 13, az: 0, dist: distanceFor(5.35 / aspect), sx: 0, sy: 0.1 })) }
    finally { pose(was, t); this.still = false; back.forEach((f) => f()); Object.assign(this.stage.shot, shot); this.update(0) }
  }
  /** The envelope waits here on the screen: in the space under the bridge. */
  slot() { const st = this.stage, m = this.span.at(0.5, true); this.v.set(this.high ? 0.72 : 0, m[1] - (this.high ? 2.12 : 0.82), 0.4); st.aim(); this.v.project(st.camera); return { x: ((this.v.x + 1) / 2) * st.w, y: ((1 - this.v.y) / 2) * st.h, w: this.high ? st.w * 0.2 : Math.min(st.w * 0.075, 120) } }
  /** Between the two of them, at arm height. */
  middle(out: THREE.Vector3) { const p = this.span.at(0.5, true); return out.set(p[0], p[1] + 0.45, p[2] + 0.25) }
  dispose() { this.span.dispose(); this.plane.dispose(); this.blooms.forEach((f) => f.m.removeFromParent()); this.junk.forEach((j) => j.dispose()) }
}
