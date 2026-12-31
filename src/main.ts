import * as THREE from 'three'
import './styles/main.css'
import { Stage } from './core/stage.ts'
import { U } from './core/materials.ts'
import { Sound } from './core/audio.ts'
import { FLOAT, deskShot, worldShot } from './core/shots.ts'
import { type V2, clamp, damp, smooth } from './core/math.ts'
import { Desk } from './desk/desk.ts'
import { type Drawing, type Path, type Stroke, type Traits, fromCode, littleJourney, pack, pageSize, read, strokeLength, toCode, toSaved, trace, unpack } from './draw/path.ts'
import { loadMotion, loadSheet } from './paper/data.ts'
import { Ink } from './paper/ink.ts'
import { lettering } from './paper/lettering.ts'
import { Sheet, THICK } from './paper/sheet.ts'
import { Film, SMALL } from './film.ts'
import { Planet } from './world/planet.ts'
import { type World, imagine } from './world/layout.ts'
import { Pip } from './pip/pip.ts'
import * as P from './pip/poses.ts'
import { Interface } from './ui/interface.ts'
import { Letter } from './ui/letter.ts'
import { MESSAGE } from './ui/message.ts'
import { postcard } from './ui/postcard.ts'
import { ourCard } from './ui/ourcard.ts'
import { type Arrived, Mail, MailError, fetchWorld, guestId, post, postNote } from './together/mail.ts'
import { Note } from './together/note.ts'
import { Globe, ground } from './together/globe.ts'
import { Meeting, M } from './together/meeting.ts'
import type { Left, Words } from '../shared/rules.js'

/** `post` and `sent` are for writing and having sent, either a few words for the owner or a whole world for someone else. The last five belong to being a guest in someone else's world. */
type State = 'loading' | 'desk' | 'film' | 'world' | 'letter' | 'post' | 'sent' | 'hello' | 'meet' | 'together' | 'theirs' | 'gone'
const DEV = import.meta.env.DEV || new URLSearchParams(location.search).has('dev')

class App {
  state: State = 'loading'
  stage: Stage; sheet!: Sheet; ink!: Ink; desk!: Desk; private guest = guestId(); pip = new Pip(this.guest === null ? 'terracotta' : 'ocean'); sound = new Sound(); ui: Interface; letter: Letter
  film: Film | null = null; strokes: Stroke[] = []; code = ''
  private page: [number, number] = [4, 3]; private portrait = false; private pen: { id: number; last: V2; t: number; speed: number } | null = null
  private quiet = 0; private ready = false; private going = false; private demo: { t: number; s: Stroke; i: number } | 'done' | null = null; private idle = 0; private auto: { s: Stroke; t: number; i: number } | null = null
  private ray = new THREE.Raycaster(); private nd = new THREE.Vector2(); private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -THICK); private v = new THREE.Vector3(); private words: THREE.Texture | null = null
  private drag: { x: number; y: number; x0: number; y0: number; t: number; moved: boolean } | null = null; private vel = { x: 0, y: 0 }; private touches = new Map<number, V2>(); private pinch = 0; private zoom = 1; private zoomTo = 1; private lastTouch = 0; private pips = 0; private pipAt = -9; private bird = { t: 14, on: false }; private last = 0; private jobs: (() => boolean | void)[] = []; private built = false; private building = false; private priming = false
  private ro = new ResizeObserver(() => this.fit())

  constructor(canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas); this.letter = new Letter(this.stage)
    this.ui = new Interface({ go: () => this.go(), redo: () => this.redo(), again: () => void this.again(), sound: () => this.sound.toggle(), letter: () => this.openLetter(), closeLetter: () => this.closeLetter(), card: (f) => this.card(f), link: () => `${location.origin}${location.pathname}#w=${this.code}`, compose: () => this.compose('mail'), skip: () => this.skip(), tapDraw: () => { this.sound.wake(); this.tapped({ x: 0, y: -0.3 }) }, on: this.sound.on })
    this.mail = new Mail({ submit: (w) => void this.submit(w), back: () => this.unwrite(), done: () => this.unsent(), create: () => void this.create(), close: () => this.closeTheirs(), again: () => this.openTheirs(), save: () => this.saveOurs(), original: () => this.openLetter(), toast: (t) => this.ui.toast(t) }); document.getElementById('send')!.addEventListener('click', () => this.compose('note'))
    this.note = new Note({ submit: (n) => void this.leave(n), back: () => this.unwrite(), done: () => this.unsent() })
    if (this.guest !== null) { document.documentElement.classList.add('guest'); this.visit = fetchWorld(this.guest); this.visit.catch(() => {}) }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ui.trouble() }); canvas.addEventListener('webglcontextrestored', () => location.reload())
  }
  async load() {
    const fonts = Promise.race([Promise.all(['440 20px Fraunces', '640 20px Fraunces', '500 20px Caveat'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]), [d] = await Promise.all([loadSheet(), fonts]), st = this.stage
    const shared = this.guest === null && location.hash.startsWith('#w=') ? unpack(fromCode(location.hash.slice(3)) ?? new Uint8Array()) : null
    this.portrait = shared ? shared.portrait : st.portrait; this.page = pageSize(this.portrait)
    this.desk = new Desk(st); this.sheet = new Sheet(d, this.portrait); this.ink = new Ink(st.renderer, [288, 384, 480][st.tier]!, this.portrait); this.sheet.u.uInk.value = this.ink.target.texture; st.scene.add(this.desk.group, this.sheet.mesh); this.write(); this.fit(); this.listen()
    // let the driver compile everything on the desk at once instead of one after another
    if (this.visit) { try { this.from = await this.visit; this.welcome(new Globe(st, d, this.from), this.from) } catch (e) { this.state = 'gone'; this.mail.gone(e instanceof MailError ? e.code : 'not_found'); return } }
    st.aim(); await Promise.race([st.renderer.compileAsync(st.scene, st.camera).catch(() => {}), new Promise((r) => setTimeout(r, 4000))])
    if (this.state === 'loading') this.state = 'desk'; this.ro.observe(document.getElementById('stage')!); requestAnimationFrame(this.frame); document.body.classList.add('here')
    loadMotion(d).then((m) => { this.sheet.setMotion(m); this.ready = true; this.prime(); if (DEV) (window as unknown as { ready: boolean }).ready = true }).catch(() => setTimeout(() => loadMotion(d).then((m) => { this.sheet.setMotion(m); this.ready = true }).catch(() => this.ui.trouble()), 2500))
    if (shared) this.play(shared)
  }
  private write(after: 'top' | 'bottom' = 'top') { this.words?.dispose(); this.words = this.sheet.u.uText.value = lettering(this.portrait, [300, 400, 480][this.stage.tier]!, after, this.stage.renderer, this.guest === null ? undefined : ['Now it’s your turn.', 'Draw your journey.']) }
  private fit() {
    this.stage.resize(); if (this.state === 'loading' || (this.state === 'desk' && !this.film)) { if (this.sheet && !this.strokes.length && !this.pen && !this.auto && this.stage.portrait !== this.portrait) { this.portrait = this.stage.portrait; this.page = pageSize(this.portrait); this.sheet.orient(this.portrait); this.ink.resize(this.portrait); this.demo = this.demo && 'done'; this.write() } }
    const s = deskShot(this.stage.aspect, ...this.page), { hw, hd, ...shot } = s; if (this.state === 'desk' || this.state === 'loading') Object.assign(this.stage.shot, shot); this.desk?.arrange(hw, hd, ...this.page); this.film?.shoot(); if (this.state === 'hello') Object.assign(this.stage.shot, worldShot(this.stage.aspect)); this.meeting?.arrange()
  }

  // ---- the page
  private aim(e: { clientX: number; clientY: number }) { this.nd.set((e.clientX / this.stage.w) * 2 - 1, 1 - (e.clientY / this.stage.h) * 2); this.stage.aim(); this.ray.setFromCamera(this.nd, this.stage.camera) }
  /** Screen point to page point, through the real perspective. */
  toPage(e: { clientX: number; clientY: number }): V2 | null { this.aim(e); const p = this.ray.ray.intersectPlane(this.plane, this.v); return p ? { x: p.x, y: -p.z } : null }
  private inside(p: V2, m = 0) { return Math.abs(p.x) < this.page[0] / 2 - m && Math.abs(p.y) < this.page[1] / 2 - m }
  private hold(p: V2, lift = 0) { this.desk.hold(p.x, -p.y, lift) }

  private listen() {
    const c = this.stage.renderer.domElement
    c.addEventListener('pointerdown', (e) => {
      this.sound.wake(); this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.state === 'desk' && !this.pen && !this.going && !this.auto && e.isPrimary && e.button === 0) {
        const p = this.toPage(e); if (!p || !this.inside(p, 0.03)) return; e.preventDefault(); c.setPointerCapture(e.pointerId)
        if (this.demo !== 'done') { if (this.demo) this.ink.clear(); this.demo = 'done' } this.unprepare(); this.ui.tools(false); this.pen = { id: e.pointerId, last: p, t: e.timeStamp, speed: 0 }; this.strokes.push([p]); this.ink.begin(p); this.hold(p); this.quiet = 0
      } else if (this.state === 'world') { this.lastTouch = 0; if (this.touches.size === 2) { const [a, b] = [...this.touches.values()] as [V2, V2]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y) / this.zoomTo; this.drag = null } else { this.drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, moved: false }; this.vel.x = this.vel.y = 0; try { c.setPointerCapture(e.pointerId) } catch { /* gone already */ } } }
    })
    c.addEventListener('pointermove', (e) => {
      if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.pen?.id === e.pointerId) {
        const many = e.getCoalescedEvents?.() ?? [], all = many.length ? many : [e]
        for (const q of all) { const p = this.toPage(q); if (!p) continue; p.x = clamp(p.x, -this.page[0] / 2 + 0.05, this.page[0] / 2 - 0.05); p.y = clamp(p.y, -this.page[1] / 2 + 0.05, this.page[1] / 2 - 0.05); const d = Math.hypot(p.x - this.pen.last.x, p.y - this.pen.last.y); if (d < 0.004) continue; const dt = Math.max(1, q.timeStamp - this.pen.t) / 1000; this.pen.speed = this.pen.speed * 0.6 + (d / dt) * 0.4; this.pen.last = p; this.pen.t = q.timeStamp; this.strokes.at(-1)!.push(p); this.ink.move(p, this.pen.speed) }
        this.sound.scratch(this.pen.speed); this.hold(this.pen.last); this.quiet = 0
      } else if (this.state === 'desk' && e.pointerType === 'mouse' && !this.auto && !this.going) { const p = this.toPage(e), on = !!p && this.inside(p); c.style.cursor = on ? 'none' : ''; if (on) { this.hold(p, 0.13); if (this.demo && this.demo !== 'done') { this.ink.clear(); this.demo = 'done' } } else if (!this.pen) this.desk.release() }
      else if (this.state === 'world') {
        if (this.touches.size === 2 && this.pinch) { const [a, b] = [...this.touches.values()] as [V2, V2]; this.zoomTo = clamp(Math.hypot(a.x - b.x, a.y - b.y) / this.pinch, 0.8, 1.7) }
        else if (this.drag) { const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y; if (Math.hypot(e.clientX - this.drag.x0, e.clientY - this.drag.y0) > 7) this.drag.moved = true; if (this.drag.moved) { const k = 5.2 / Math.min(this.stage.w, this.stage.h); this.turn(dx * k, dy * k); this.vel.x = this.vel.x * 0.5 + dx * k * 30; this.vel.y = this.vel.y * 0.5 + dy * k * 30 } this.drag.x = e.clientX; this.drag.y = e.clientY; this.lastTouch = 0 }
        else if (e.pointerType === 'mouse') { this.aim(e); c.style.cursor = this.ray.intersectObject(this.pip.hit, false).length ? 'pointer' : 'grab' }
      }
    })
    const up = (e: PointerEvent) => {
      this.touches.delete(e.pointerId); if (this.touches.size < 2) this.pinch = 0
      if (this.pen?.id === e.pointerId) { this.pen = null; this.ink.end(); this.sound.scratch(0); this.hold(this.strokes.at(-1)!.at(-1)!, 0.16); this.quiet = 0.0001; const L = this.strokes.reduce((n, s) => n + strokeLength(s), 0); if (L < 0.12) { const at = this.strokes[0]![0]!; this.tapped(at); return } this.ui.tools(true); setTimeout(() => this.prepare(), 60) }
      if (this.drag && this.state === 'world') { if (!this.drag.moved && e.timeStamp - this.drag.t < 600 && e.type === 'pointerup') this.touch(e); this.drag = null }
    }
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)
    c.addEventListener('wheel', (e) => { if (this.state === 'world') { e.preventDefault(); this.zoomTo = clamp(this.zoomTo * Math.exp(-e.deltaY * 0.0012), 0.8, 1.7); this.lastTouch = 0 } }, { passive: false })
    c.addEventListener('contextmenu', (e) => e.preventDefault())
    // Safari would otherwise zoom the page while someone draws or turns the planet
    c.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault() }, { passive: false }); document.addEventListener('gesturestart', (e) => { if (this.state !== 'letter') e.preventDefault() })
    document.addEventListener('visibilitychange', () => { this.sound.hush(document.hidden); this.last = 0 })
    addEventListener('keydown', (e) => { if (e.target instanceof HTMLButtonElement) return; if (this.state === 'desk' && (e.key === 'Enter' || e.key === ' ')) { this.sound.wake(); this.strokes.length ? this.go() : this.tapped({ x: 0, y: -0.3 }) } if (this.state === 'world') { const k = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key]; if (k) { this.vel.x += k[0]! * 5; this.vel.y += k[1]! * 5; this.lastTouch = 0 } } })
    addEventListener('hashchange', () => { if (location.hash.startsWith('#w=') && location.hash.slice(3) !== this.code) location.reload() })
  }
  /** Someone tapped instead of drawing: draw a small journey for them around that spot. */
  private tapped(at: V2) { if (this.state !== 'desk' || this.auto || this.going) return; this.unprepare(); this.demo = 'done'; this.ink.clear(); this.strokes = []; this.auto = { s: littleJourney(at, this.portrait), t: 0, i: 0 }; this.ui.tools(false); this.quiet = 0 }
  /** A shared world: its line draws itself, then the story plays. */
  private play(d: Drawing) { this.demo = 'done'; this.auto = { s: d.strokes.flat(), t: -0.9, i: 0 }; this.shared = d }
  private shared: Drawing | null = null
  private redo() { this.unprepare(); this.ink.clear(); this.strokes = []; this.quiet = 0; this.ui.tools(false); this.desk.release(); this.sound.rustle() }

  private unprepare() { this.built = this.building = false; if (!this.priming) this.jobs = []; if (this.film && this.state === 'desk') { this.film.dispose(); this.film = null; this.stage.scene.add(this.sheet.mesh) } }
  /** Builds the world while the visitor is deciding, so nothing stutters later. */
  private prepare() {
    if (this.film || this.building || this.pen || !this.strokes.length || this.state !== 'desk' || !this.ready) return; this.built = this.priming = false; this.building = true; this.jobs = [() => this.assemble()]
  }
  private bytes: Uint8Array = new Uint8Array()
  private assemble() {
    const bytes = pack({ portrait: this.portrait, strokes: this.strokes }), d = unpack(bytes); if (!d) { this.building = false; return } this.bytes = bytes; this.code = toCode(bytes); const path = trace(d)
    this.jobs.push(() => { const traits = read(path, bytes); this.jobs.push(() => { const world = imagine(path, traits); this.jobs.push(() => this.raise(path, traits, world)) }) })
  }
  private raise(path: Path, traits: Traits, world: World) {
    const low = path.pts.filter((p) => p.y > this.page[1] / 2 - 0.85).length > path.pts.length * 0.03, foot = path.pts.filter((p) => p.y < -this.page[1] / 2 + 0.6).length; this.write(low && foot === 0 ? 'bottom' : 'top')
    this.film = new Film(this.stage, this.sheet, this.desk, this.pip, this.sound, path, traits, { caption: (t) => this.ui.caption(t), greeting: (n) => { if (!this.globe) this.ui.greeting(n) }, arrived: () => { if (!this.globe) this.arrive() } }, world)
    const p = this.film.planet; p.root.visible = p.air.visible = this.pip.group.visible = false; this.jobs.push(...p.steps.splice(0), ...this.warmers(() => p), () => { this.built = true; this.building = false })
  }
  /** Draws hidden things once into a single pixel, so the graphics driver has met every shader before it is needed. */
  private warmers(planet: () => Planet): (() => boolean | void)[] {
    let done = false, asked = 0; const st = this.stage, r = st.renderer, show = (pick: (p: Planet) => THREE.Object3D[]) => () => {
      const p = planet(), on = new Set(pick(p)), was: [THREE.Object3D, boolean][] = [], set = (o: THREE.Object3D, v: boolean) => { was.push([o, o.visible]); o.visible = v }, grow = U.uGrow.value, loose = !p.root.parent; if (loose) st.scene.add(p.root, p.air)
      for (const g of [p.root, p.air]) { set(g, true); for (const c of g.children) { set(c, on.has(c)); if (on.has(c)) c.traverse((x) => { if (x !== c) set(x, true) }) } } for (const o of on) if (o.parent !== p.root && o.parent !== p.air) o.traverse((x) => set(x, true))
      U.uGrow.value = 9; r.setScissorTest(true); r.setScissor(0, 0, 1, 1); r.setViewport(0, 0, 1, 1); st.aim(); r.render(st.scene, st.camera); r.setScissorTest(false); r.setViewport(0, 0, st.w, st.h); U.uGrow.value = grow; for (const [o, v] of was.reverse()) o.visible = v; if (loose) { p.root.removeFromParent(); p.air.removeFromParent() }
    }
    return [() => { if (!asked) { asked = performance.now(); const p = planet(), loose = !p.root.parent; if (loose) st.scene.add(p.root, p.air); this.pip.group.parent ?? st.scene.add(this.pip.group); r.compileAsync(st.scene, st.camera).then(() => { done = true }, () => { done = true }); if (loose) { p.root.removeFromParent(); p.air.removeFromParent() } } return !(done || performance.now() - asked > 2500) },
      ...[0, 1, 2, 3].map((k) => show((p) => p.root.children.filter((_, i) => i % 4 === k))), show((p) => p.air.children.slice(0, 5)), show((p) => p.air.children.slice(5)), show(() => [this.pip.group, this.letter.group])]
  }
  /** While the visitor is still reading the page, builds an example world so its shaders are ready for the real one. */
  private prime() {
    if (this.strokes.length || this.auto) return; const by = pack({ portrait: this.portrait, strokes: [littleJourney({ x: 0, y: -0.3 }, this.portrait)] }), path = trace(unpack(by)!); let w: World
    this.ui.warm(); this.priming = true; this.pip.group.visible = false; this.jobs = [() => { w = imagine(path, { ...read(path, by), river: 0.8, lakes: 0.8 }) }, () => this.sheet.setWorld(w), () => { const p = this.primer = new Planet(w, this.sheet, this.stage.tier); this.jobs.push(...p.steps.map((s) => () => { s(); p.steps.shift() }), ...this.warmers(() => p), () => { this.pip.group.removeFromParent(); this.priming = false }) }]
  }
  private go() { if (this.state !== 'desk' || !this.strokes.length) return; this.going = true; this.ui.tools(false) }
  private begin() { this.cut = false; this.prepare(); if (!this.film || !this.built) return; this.going = false; this.state = 'film'; this.desk.release(); this.stage.renderer.domElement.style.cursor = ''; this.pip.group.visible = true; this.film.update(0); this.sound.pop(); this.ui.film(true); try { history.replaceState(null, '', location.pathname + location.search) } catch { /* sandboxed */ } }
  private skip() { if (this.state === 'meet' && this.meeting) { if (this.meeting.t < M.party) this.meeting.seek(M.party) } if (this.state === 'film' && this.film) { this.film.seek(this.film.mark.plant); this.ui.caption(null) } }
  private arrive() { this.state = 'world'; this.ui.film(false); this.ui.arrived(); this.lastTouch = 0; this.act('idle') }

  // ---- the little world
  private actT = 0; private actName = ''
  private act(name: 'idle' | 'wave' | 'giggle' | 'cheer' | 'spin' | 'sit' | 'toss' | 'fetch') { this.actName = name; this.actT = U.uTime.value; const t0 = this.actT, idle = P.breathe; this.film!.act = (t) => { const s = t - t0; if (name === 'idle') return idle(t); if (name === 'wave') return s < 1.9 ? P.wave(s) : idle(t); if (name === 'giggle') return s < 1.1 ? P.giggle(s) : idle(t); if (name === 'cheer') return s < 2 ? P.cheer(s) : idle(t); if (name === 'spin') { this.pip.facing = Math.floor(s / 0.16) % 2 && s < 1.3 ? -1 : 1; return s < 1.3 ? P.spinPose(s) : idle(t) } if (name === 'toss') return s < 1.5 ? P.toss(s) : idle(t); if (name === 'fetch') return s < 1.95 ? P.fetchAndToss(s) : idle(t); const p = P.sit(t); p.lookY = 0.7; p.lookX = 0.8 * Math.sin(t * 0.3); return p } }
  private turn(dx: number, dy: number) { const s = this.film!.spin; s.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(dy, dx, 0, 'YXZ'))).normalize() }
  private touch(e: PointerEvent) {
    const f = this.film!; this.aim(e); if (this.ray.intersectObject(this.pip.hit, false).length) { const t = U.uTime.value; this.pips = t - this.pipAt < 2.2 ? this.pips + 1 : 1; this.pipAt = t; const n = this.pips % 5; this.act(n === 1 ? 'wave' : n === 2 ? 'giggle' : n === 3 ? 'cheer' : n === 4 ? 'spin' : 'giggle'); this.sound.giggle(); return }
    const flag = f.planet.flag; flag.getWorldPosition(this.v); this.v.y += 0.4; if (this.ray.ray.distanceToPoint(this.v.add(new THREE.Vector3(0.15, 0, 0))) < 0.24) { f.planet.celebrate(false); this.sound.cheer(); this.act('cheer'); return }
    const k = f.planet.poke(this.ray); this.sound.tap(k); if (k === 'whale' || k === 'heartflower') this.act('cheer')
  }
  private openLetter() { if (this.state === 'together') { this.state = 'letter'; this.ui.panel(true); this.sound.whoosh(); this.letter.gone(); this.letter.open(this.meeting!.middle(this.v), this.ui.letterBox(), () => this.sound.rustle(), () => this.ui.letter(true, 'original')); return } if (this.state !== 'world') return; this.state = 'letter'; this.act('toss'); this.zoomTo = 1; this.vel.x = this.vel.y = 0; this.ui.panel(true); setTimeout(() => { this.sound.whoosh(); this.pip.group.updateMatrixWorld(); this.v.set(0.42, 0.72, 0.15).applyMatrix4(this.pip.group.matrixWorld); this.letter.open(this.v, this.ui.letterBox(), () => this.sound.rustle(), () => this.ui.letter(true)) }, 620) }
  private closeLetter() { if (this.state !== 'letter') return; this.ui.letter(false); this.sound.rustle(); this.letter.close(() => { if (this.meeting) { this.state = 'together'; this.ui.panel(false); this.letter.drift(this.meeting.middle(this.v), () => this.meeting!.slot()); return } this.state = 'world'; this.ui.panel(false); this.act('wave'); this.lastTouch = 0 }) }
  private async card(format: 'story' | 'square' | 'wide') { const f = this.film!, spin = f.spin.clone(); f.spin.identity(); const name = f.act; f.act = (t) => { const p = P.wave(0.14); void t; return p }; f.update(0); for (let i = 0; i < 40; i++) this.pip.apply(P.wave(0.14), 0.03); const b = await postcard(this.stage, format, () => this.fit()); f.spin.copy(spin); f.act = name; return b }

  // ---- a few words for the owner, or this world for someone else. Both travel in the same envelope
  mail: Mail; note: Note; private kind: 'note' | 'mail' = 'note'; private request = { id: '', of: '' }; private busy = false
  private hand() { this.pip.group.updateMatrixWorld(); return this.v.set(0.42, 0.72, 0.15).applyMatrix4(this.pip.group.matrixWorld) }
  private compose(kind: 'note' | 'mail') { if (this.state !== 'world') return; this.kind = kind; this.state = 'post'; this.act('fetch'); this.zoomTo = 1; this.vel.x = this.vel.y = 0; this.ui.panel(true); setTimeout(() => { this.sound.whoosh(); this.letter.open(this.hand(), this[kind].formBox(), () => this.sound.rustle(), () => this[kind].write(true)) }, P.FETCHED * 1000) }
  private unwrite() { if (this.state !== 'post' || this.busy) return; this.busy = true; this[this.kind].write(false); this.sound.rustle(); this.letter.close(() => { this.busy = false; this.rejoin() }) }
  private rejoin() { this.state = 'world'; this.ui.panel(false); this.act('wave'); this.lastTouch = 0; document.getElementById(this.kind === 'note' ? 'send' : 'share')!.focus({ preventScroll: true }) }
  /** The envelope is folded and sealed while the letter travels; it is only called sent once the sheet has answered. */
  private submit(w: Words) { const world = toSaved(this.bytes); return this.dispatch([w, world], (id) => post(w, world, id), (url) => this.mail.sent(url)) }
  private leave(n: Left) { return this.dispatch(n, (id) => postNote(n, id), () => this.note.kept(true)) }
  private async dispatch<T>(what: unknown, go: (requestId: string) => Promise<T>, sent: (answer: T) => void) {
    if (this.busy || this.state !== 'post') return; const page = this[this.kind]; this.busy = true; this.sound.rustle(); page.write(false)
    // the same words keep the same number, so trying again after a lost answer never stores them twice
    const of = JSON.stringify(what); if (this.request.of !== of) this.request = { of, id: crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('') }
    const slow = setTimeout(() => this.mail.sealing('Sealing it with care…'), 1900), sealed = new Promise<void>((r) => this.letter.seal(r))
    try { const [answer] = await Promise.all([go(this.request.id), sealed.then(() => this.sound.step(1.6))]); this.request = { id: '', of: '' }; this.state = 'sent'; this.act('cheer'); this.sound.cheer(); this.film!.planet.celebrate(false); this.letter.settle(() => this.beside()); sent(answer) }
    catch (e) { await sealed; this.letter.reopen(page.formBox(), () => page.write(true, e instanceof MailError ? e.code : 'unavailable')); await new Promise((r) => setTimeout(r, 1600)) }
    finally { clearTimeout(slow); this.mail.sealing(''); this.busy = false }
  }
  private unsent() { if (this.state !== 'sent' || this.busy) return; this.busy = true; this.mail.sent(null); this.note.kept(false); this.sound.whoosh(); this.letter.home(this.hand(), () => { this.busy = false; this.rejoin() }) }
  private spot = new THREE.Vector3()
  /** On screen, just beside Pip, on the side without the flag. */
  private beside() { const st = this.stage, v = this.spot.copy(this.pip.group.position); v.x -= 0.4; v.y += 0.3; st.aim(); v.project(st.camera); const u = st.h / (2 * st.shot.dist * Math.tan(0.2443)); return { x: ((v.x + 1) / 2) * st.w, y: ((1 - v.y) / 2) * st.h, w: u * 0.38 } }

  // ---- being a guest in someone else's world
  private visit: Promise<Arrived> | null = null; private from: Arrived | null = null; private globe: Globe | null = null; private host: Pip | null = null; meeting: Meeting | null = null
  /** Their planet is the first thing to be seen, with their Pip on top. */
  private welcome(g: Globe, w: Arrived) {
    this.globe = g; const st = this.stage, pip = this.host = new Pip('terracotta'); this.state = 'hello'; this.sheet.mesh.visible = false; st.studio.uStudio.value = 1; U.uLeaves.value = 0; U.uRim.value = 1; U.uGrow.value = 9; st.light([-2.9, 6.6, 3.5], [0, FLOAT * 0.72, 0], 3.35); st.sky.intensity = 1.42; st.sun.intensity = 2.85; pip.group.scale.setScalar(SMALL); st.scene.add(pip.group); Object.assign(st.shot, worldShot(st.aspect)); this.greet(0); this.mail.hello(w)
  }
  private greet(dt: number) { const g = this.globe!, p = this.host!, t = U.uTime.value; g.place(0, FLOAT + 0.028 * Math.sin(t * 0.9), 0); this.desk.pool(0, 0, 1); ground(g, -0.045, 0, p.group.position).add(g.group.position); p.group.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.12); p.apply(P.offer(t), Math.min(dt, 0.05)); g.planet.update(dt, 1, 0); this.sound.mood(0.8, 0.8) }
  private async create() { if (this.state !== 'hello' || this.busy) return; this.busy = true; this.sound.wake(); this.mail.hello(null); await this.ui.veil(true); this.globe!.show(false); this.host!.group.visible = false; this.sheet.mesh.visible = true; this.state = 'desk'; this.bare(); this.fit(); this.busy = false; await this.ui.veil(false) }
  /** This world is finished: the other one comes into view. */
  private meet() {
    const f = this.film!, g = this.globe!, start = this.meeting = new Meeting(this.stage, this.desk, this.sound, { orb: g, pip: this.host! }, { orb: { group: f.globe, planet: f.planet, sheet: this.sheet, world: f.world }, pip: this.pip }, { letter: (from) => this.letter.drift(from, () => start.slot()), words: (n) => { this.ui.film(false); this.mail.meet(n) }, over: () => this.openTheirs() })
    f.still = true; this.state = 'meet'; document.body.classList.add('met'); g.show(true); if (this.calm) start.seek(M.party); else void this.stage.renderer.compileAsync(this.stage.scene, this.stage.camera).catch(() => {}) // the plane, the bridge and the flowers are waiting out of sight
  }
  private openTheirs() { if ((this.state !== 'meet' && this.state !== 'together') || this.busy) return; this.state = 'theirs'; this.mail.together(true); this.ui.panel(true); this.sound.whoosh(); this.letter.reveal(this.mail.letterBox(), () => this.sound.rustle(), () => this.mail.letter(true)) }
  private closeTheirs() { if (this.state !== 'theirs' || this.busy) return; this.busy = true; this.mail.letter(false); this.sound.rustle(); this.letter.away(() => { this.busy = false; this.state = 'together'; this.ui.panel(false) }) }
  private saveOurs() { const w = this.from!; void this.ui.picture('Our little worlds', 'A postcard of two paper planets joined by a bridge', 'two-little-worlds-2027.png', () => { const e = this.letter.group, on = e.visible; e.visible = false; return ourCard(this.stage, this.meeting!, w.senderName, w.receiverName, () => { e.visible = on; this.fit() }) }) }

  private async again() {
    if (this.state !== 'world' || !this.film) return; await this.ui.veil(true); const f = this.film; this.film = null; f.dispose(); this.pip.group.removeFromParent(); this.state = 'desk'; this.shared = null; this.strokes = []; this.auto = null; this.going = false; this.quiet = 0; this.idle = 0; this.demo = 'done'; this.zoom = this.zoomTo = 1; this.code = ''
    this.bare(); this.fit(); this.ui.reset(); await this.ui.veil(false)
  }
  /** An empty page on the desk, in daylight. */
  private bare() {
    const st = this.stage, u = this.sheet.u; st.scene.add(this.sheet.mesh); st.studio.uStudio.value = 0; U.uLeaves.value = 1; U.uRim.value = 0; U.uGrow.value = -1; st.light([-4.6, 6.2, -2.6], [0, 0, 0], 4.4); st.sky.intensity = 1.5; st.sun.intensity = 3; this.desk.pool(0, 0, 0); this.sound.mood(0, 0)
    this.portrait = st.portrait; this.page = pageSize(this.portrait); this.sheet.orient(this.portrait); this.ink.resize(this.portrait); u.uSoft.value = 1; u.uWrinkle.value = 0.12; u.uGlow.value = 0; u.uErase.value.set(0, 0); u.uWrite.value.set(0, 0); this.write()
  }

  private step(dt: number) {
    if (this.state === 'hello') { this.greet(dt); return } if (this.meeting) { this.meeting.update(dt); return }
    const u = this.sheet.u; if (this.state === 'desk') {
      u.uWrite.value.x = Math.min(1.3, u.uWrite.value.x + dt * 0.95); this.idle += dt
      if (this.auto) { const a = this.auto, speed = Math.max(3.4, strokeLength(a.s) / 2.6); a.t += dt; if (a.t > 0) { let go = speed * dt; if (!a.i) { this.ink.begin(a.s[0]!); a.i = 1; this.strokes = [a.s] } while (go > 0 && a.i < a.s.length) { const p = a.s[a.i]!, q = a.s[a.i - 1]!; go -= Math.hypot(p.x - q.x, p.y - q.y); this.ink.move(p, speed); a.i++ } this.sound.scratch(speed); this.hold(a.s[Math.min(a.i, a.s.length - 1)]!); if (a.i >= a.s.length) { this.ink.end(); this.sound.scratch(0); if (this.shared) { this.strokes = this.shared.strokes; this.portrait = this.shared.portrait } this.auto = null; this.desk.release(); setTimeout(() => { this.prepare(); this.going = true }, 350) } } else this.hold(a.s[0]!, 0.3) }
      else if (this.going) { if (this.ready) this.begin() }
      else if (this.quiet > 0 && !this.pen) { this.quiet += dt; if (this.quiet > 0.4 && !this.film) this.prepare(); if (this.quiet > 0.7) this.desk.release(); if (this.quiet > 3.4) this.go() }
      else if (!this.strokes.length && !this.demo && this.idle > 5.5) { const w = this.page[0] * 0.3, y = -0.35; this.demo = { t: 0, i: 0, s: Array.from({ length: 60 }, (_, i) => ({ x: (i / 59 - 0.5) * 2 * w, y: y + 0.24 * Math.sin((i / 59) * 8.2) })) } }
      else if (this.demo && this.demo !== 'done') { const d = this.demo; d.t += dt; if (d.t < 0.7) this.hold(d.s[0]!, 0.25 * (1 - smooth(0.4, 0.7, d.t))); else { const want = Math.min(d.s.length, Math.floor((d.t - 0.7) * 38)); if (!d.i && want) { this.ink.begin(d.s[0]!); d.i = 1 } while (d.i < want) this.ink.move(d.s[d.i++]!, 9); if (d.i < d.s.length) this.hold(d.s[d.i]!); else if (d.t < 3.4) this.desk.release(); else { this.ink.clear(); this.demo = 'done' } } }
    } else if (this.film) {
      const f = this.film; f.update(dt)
      if (this.state === 'film' && this.calm && !this.cut && f.t > f.mark.fold - 0.1) { this.cut = true; void this.ui.veil(true).then(() => { f.seek(f.mark.plant - 0.3); this.ui.caption(null); void this.ui.veil(false) }) }
      if (this.state === 'film' && this.globe && f.t > f.mark.plant + 3) { this.meet(); return }
      if (this.state === 'sent' && U.uTime.value - this.actT > 3.4) this.act(this.actName === 'cheer' ? 'wave' : 'cheer')
      if (this.state === 'world') {
        this.lastTouch += dt; if (!this.drag) { this.turn(this.vel.x * dt, this.vel.y * dt); this.vel.x *= Math.exp(-2.3 * dt); this.vel.y *= Math.exp(-2.3 * dt); if (this.lastTouch > 7) { f.spin.slerp(new THREE.Quaternion(), 1 - Math.exp(-0.9 * smooth(7, 9, this.lastTouch) * dt)); this.zoomTo = damp(this.zoomTo, 1, 0.7, dt) } }
        const t = U.uTime.value; if (this.actName !== 'sit' && this.lastTouch > 16 && t - this.actT > 4) this.act('sit'); if (this.actName === 'sit' && this.lastTouch < 1) this.act('idle')
        this.bird.t -= dt; if (this.bird.t < 0) { this.bird.on = !this.bird.on; this.bird.t = this.bird.on ? 7 : 24 + Math.random() * 20 }
      }
      if (this.state !== 'film') { this.zoom = damp(this.zoom, this.zoomTo, 7, dt); this.stage.shot.dist /= this.zoom; const home = worldShot(this.stage.aspect); this.stage.shot.y = home.y + 0.28 * Math.max(0, this.zoom - 1); f.planet.perch = damp(f.planet.perch, this.bird.on && this.state === 'world' && this.actName !== 'spin' ? 1 : 0, 1.4, dt); this.v.set(0, 1.03, 0).applyMatrix4(this.pip.group.matrixWorld).sub(f.planet.air.position); f.planet.perchAt.copy(this.v) }
    }
  }
  private frame = (now: number) => {
    requestAnimationFrame(this.frame); if (document.hidden) return; const raw = this.last ? now - this.last : 16; this.last = now; if (this.frozen) return
    this.advance(Math.min(raw, 60) / 1000); this.stage.pace(raw)
  }
  /** For visitors who ask for less motion: the page fades to the finished world instead of folding and flying. */
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private cut = false
  frozen = false
  /** Kept, never shown: it holds on to the compiled shaders. */
  primer: Planet | null = null
  advance(dt: number) { U.uTime.value += dt; this.step(dt); if (this.jobs.length && !this.pen && !(this.auto && !this.shared)) { const j = this.jobs.shift()!; if (j()) this.jobs.unshift(j) } this.desk.update(dt, this.stage.studio.uStudio.value); this.letter.update(dt); this.ink.flush(); this.sound.update(); this.stage.render() }

  /** For the tests: draws a line and jumps to a moment of the film. */
  debug = {
    draw: (s: Stroke[]) => { this.demo = 'done'; this.unprepare(); this.ink.clear(); this.strokes = s; this.ink.draw(s); this.sheet.u.uWrite.value.x = 1.3 },
    finish: () => { this.prepare(); for (let i = 0; i < 80 && this.jobs.length; i++) { const j = this.jobs.shift()!; j() } },
    at: (t: number | string, wait = 0) => { if (this.state === 'desk') { if (!this.film) { this.jobs = []; this.prepare() } this.debug.finish() } if (this.state === 'desk') this.begin(); const f = this.film!; let T = typeof t === 'number' ? t : 0; if (typeof t === 'string') { const m = /^(\w+)([+-][\d.]+)?$/.exec(t)!; T = (m[1] === 'journey' ? 0 : f.mark[m[1] as keyof Film['mark']]) + +(m[2] ?? 0) } if (T > 1) f.seek(Math.max(0, T - 0.8)); this.frozen = true; const n = Math.round((T - f.t) * 60); for (let i = 0; i < n; i++) { U.uTime.value += 1 / 60; f.update(1 / 60) } for (let i = 0; i < wait * 60; i++) { U.uTime.value += 1 / 60; f.update(1 / 60) } this.advance(0) },
  }
}

/** No 3D here: the message still arrives. */
function plain() { document.body.classList.add('plain'); const a = document.querySelector('#plain article')!; if (!a.childElementCount) for (const t of MESSAGE) { const p = document.createElement('p'); p.textContent = t; p.style.whiteSpace = 'pre-line'; a.append(p) } }
const canvas = document.getElementById('view') as HTMLCanvasElement
try { const app = new App(canvas); if (DEV) Object.assign(window, { app, U, THREE }); app.load().catch((e) => { console.error(e); app.ui.trouble() }) } catch (e) { console.error(e); plain() }
