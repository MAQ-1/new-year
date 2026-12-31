import * as THREE from 'three'
import { ASCIIEngine, LOOK, type Frame, type World } from '../ascii/ASCIIEngine.ts'
import { WordPortrait } from '../ascii/WordPortrait.ts'
import { CameraService, readPhotograph } from '../systems/CameraService.ts'
import { preloadDetail, regionMap, worldMap } from '../systems/EarthMap.ts'
import { prepareBody } from '../systems/Figure.ts'
import { locate } from '../systems/LocationService.ts'
import { Choices, Corner, ICONS, Letter, share } from '../ui/Interface.ts'
import { TextOverlay } from '../ui/TextOverlay.ts'
import { clamp, damp, easeIn, lerp, smooth, smoother, span } from '../utils/math.ts'
import { City } from '../worlds/City.ts'
import { Cosmos } from '../worlds/Cosmos.ts'
import { ANYWHERE, Earth, type Place } from '../worlds/Earth.ts'
import { Singularity } from '../worlds/Singularity.ts'
import { Solar } from '../worlds/Solar.ts'
import { Star } from '../worlds/Star.ts'
import { AudioManager, type Mood } from './AudioManager.ts'
import { InputManager } from './InputManager.ts'
import { QualityManager } from './QualityManager.ts'

const $ = (id: string) => document.getElementById(id)!
const HOLD_SECONDS = 2.6
/** A press shorter than this, in milliseconds, is a tap: whatever it touched carries on by itself. */
const TAP = 500
/** The meridian that faces the visitor when Earth first appears. */
const FACING = 0.4

type Cue = [from: number, to: number, text: string, big?: boolean]
type Shot = {
  /** Length on its own clock, in seconds. Infinity waits for the visitor. */
  length: number
  /** How fast that clock runs. */
  rate?: number
  cues?: Cue[]
  mood?: Mood
  enter?: () => void
  leave?: () => void
  frame: (t: number, dt: number) => void
  next?: string
  /** For visitors who prefer less motion: still moments that stand in for the journey between them. */
  stills?: number[]
}

/** Directs the whole film: one clock, one camera, one shot flowing into the next. */
export class Application {
  private renderer: THREE.WebGLRenderer
  private engine: ASCIIEngine
  private quality: QualityManager
  private input: InputManager
  private audio = new AudioManager()
  private text = new TextOverlay()
  private choices = new Choices()
  private letter: Letter
  private corner: Corner
  private lens = new CameraService()
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  private map: { value: THREE.Texture | null } = { value: null }
  private sing!: Singularity
  private cosmos!: Cosmos
  private solar!: Solar
  private earth!: Earth
  private city!: City
  private portrait!: WordPortrait
  private star!: Star
  private still: THREE.WebGLRenderTarget | null = null
  private useStill = false
  private ready = new Set<string>()

  private frame: Frame = { a: null, b: null, mix: 0, look: { ...LOOK }, time: 0 }
  private shots: Record<string, Shot>
  private shot = 'open'
  private t = 0
  private time = 0
  private last = 0
  private origin = new THREE.Vector2()
  private place: Place = ANYWHERE
  private starFrom = new THREE.Vector2()
  private wished = 0
  /** Tapped rather than held: the hold completes on its own. */
  private tapped = false
  /** How far the last small Earth has faded in behind the letter. */
  private dawn = 0
  private fired = new Set<string>()
  private skipping = false
  private lost = 0
  private frozen = false
  private raf = 0

  constructor() {
    const q = import.meta.env.DEV ? new URLSearchParams(location.search).get('quality') : null
    this.quality = new QualityManager(q === null ? null : Number(q))
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    // Colours are authored as they appear on screen.
    THREE.ColorManagement.enabled = false
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV
    $('stage').append(this.renderer.domElement)
    this.engine = new ASCIIEngine(this.renderer)
    this.input = new InputManager(document.body)
    this.letter = new Letter((b) => void share(b), (x, y) => {
      this.starFrom.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2)
      this.go('star')
    })
    this.corner = new Corner(() => void this.skip(), () => this.go('wish'), () => this.audio.toggle(), this.audio.on)
    this.shots = this.script()
    this.wire()
  }

  // ------------------------------------------------------------------ the script

  private script(): Record<string, Shot> {
    const f = this.frame, P = () => this.quality.particles
    const see = (a: World | null, b: World | null = null, mix = 0) => { f.a = a; f.b = b; f.mix = mix }
    const once = (key: string, act: () => void) => { if (!this.fired.has(key)) { this.fired.add(key); act() } }
    const none = new THREE.Vector2()
    // The letter does not wait for the planet: whoever skips early reads first, and it fades in once it exists.
    const company = (dt: number, clear: number, gold = 1, glow = 1) => {
      if (!this.ready.has('earth')) return see(null)
      this.dawn = clamp(this.dawn + dt / 2.5)
      see(this.earth)
      this.earth.keep(dt, smooth(this.dawn), clear, gold, glow)
    }

    return {
      // One dot, one hand, and the first gravity.
      open: {
        length: Infinity, mood: {},
        enter: () => {
          this.sing.reset()
          this.star.reset()
          this.portrait?.hide()
          this.fired.clear()
          this.tapped = false
          $('dot').className = $('begin').className = 'on'
        },
        frame: (_t, dt) => {
          see(this.sing)
          const s = this.sing
          s.held = this.input.held || this.tapped
          s.pointer.copy(this.input.at)
          // If the universe is still loading, the mass keeps growing but cannot complete.
          const full = s.update(dt, HOLD_SECONDS, P())
          if (!this.ready.has('cosmos')) s.charge = Math.min(s.charge, 0.94)
          const begun = s.held || s.charge > 0.02 || this.skipping
          $('dot').classList.toggle('on', !begun)
          $('begin').classList.toggle('on', !begun)
          this.audio.tension(s.charge)
          if (full && this.ready.has('cosmos') && !this.skipping) this.go('collapse')
        },
        leave: () => { $('dot').className = $('begin').className = '' },
      },
      // Everything becomes one point. Then nothing happens, for just long enough.
      collapse: {
        length: 0.86, next: 'bang', mood: {},
        enter: () => { this.audio.hush(); this.origin.copy(this.sing.origin) },
        frame: (t, dt) => { see(this.sing); this.sing.collapse = smooth(t, 0, 0.42); this.sing.update(dt, HOLD_SECONDS, P()) },
      },
      bang: {
        length: 10.8, rate: 1.12, next: 'solar', mood: { pad: 0.75, bright: 0.35 }, stills: [1.7, 5.2, 8.6],
        cues: [[4.1, 7.5, 'In a universe this big...']],
        enter: () => this.audio.bang(),
        frame: (t) => { see(this.cosmos); this.cosmos.arrive(t, this.origin, P()) },
      },
      solar: {
        length: 14, rate: 1.2, next: 'earth', mood: { pad: 0.85, bright: 0.55, music: 0.22 }, stills: [2.7, 6.9, 9.4, 13.9],
        cues: [[10.6, 13.9, 'Among countless stars,\non one little planet...']],
        frame: (t) => {
          this.solar.arrive(t)
          if (t < 1.1) { this.cosmos.arrive(10.8, none, P()); see(this.cosmos, this.solar, span(t, 0, 1.1)) } else see(this.solar)
          if (t > 5.6) once('saturn', () => this.audio.rush(0.05))
          if (t > 8.4) once('jupiter', () => this.audio.rush(0.05))
        },
      },
      earth: {
        length: Infinity, mood: { pad: 0.8, bright: 0.5, music: 0.3, wind: 0.2 },
        cues: [[0.5, 1e9, "Let's find your little corner of the universe."]],
        enter: () => this.earth.begin(this.solar.viewLat, FACING, this.solar.sunInView),
        frame: (t, dt) => {
          this.earth.wait(dt)
          if (t < 0.8) { this.solar.arrive(14); see(this.solar, this.earth, span(t, 0, 0.8)) } else see(this.earth)
          if (t > 1.5) this.choices.show('find', [
            { label: 'Find me', act: () => void this.find() },
            { label: 'Continue without location', soft: true, act: () => this.toPlace(ANYWHERE) },
          ])
        },
        leave: () => this.choices.hide(),
      },
      // A quiet turn of the globe while the browser asks its question.
      asking: { length: Infinity, mood: { pad: 0.8, bright: 0.5, music: 0.3, wind: 0.2 }, frame: (_t, dt) => { see(this.earth); this.earth.wait(dt) } },
      fall: {
        length: 9.5, rate: 1.22, next: 'city', mood: { pad: 0.7, bright: 0.35, wind: 0.8, music: 0.15 }, stills: [2.4, 4.4, 6.6],
        cues: [[5, 8.7, 'Somewhere, right here...']],
        frame: (t) => { see(this.earth); this.earth.fall(t) },
      },
      city: {
        length: 19, rate: 1.36, next: 'year', mood: { pad: 0.4, bright: 0.25, wind: 0.45, city: 0.9, music: 0.12 }, stills: [5.2, 12.6, 18],
        cues: [[10.9, 14.5, "There's a person who just lived through another year."], [16.5, 19.4, 'You.', true]],
        frame: (t) => { see(this.city); this.city.descend(t, P()) },
      },
      year: {
        length: 17, rate: 1.14, next: 'stand', stills: [0.3, 2.2, 4.8, 7.6, 10.7, 13.8, 16.4],
        cues: [[1.5, 4.7, 'Some days made you smile.'], [5.5, 8.5, 'Some days tested you.'], [9.2, 12.4, 'Some passed without you even noticing.'], [13.3, 16.7, 'And somehow, here you are.']],
        frame: (t) => {
          see(this.city)
          this.city.year(t / 17, 17, P())
          const y = t / 17, at = (c: number, w: number) => Math.exp(-(((y - c) / w) ** 2))
          this.audio.set({ pad: 0.5, bright: 0.25 + 0.45 * at(0.42, 0.16), music: 0.5, wind: 0.3 + 0.4 * at(0.1, 0.08), birds: Math.max(at(0.27, 0.09), 0.5 * at(0.44, 0.08)), rain: at(0.62, 0.075), city: 0.35 })
          for (let i = 0; i < 5; i++) if (y > 0.735 + i * 0.033) once(`fest${i}`, () => this.audio.firework(i % 2 ? 0.5 : -0.5))
        },
      },
      stand: {
        length: Infinity, mood: { pad: 0.7, bright: 0.3, wind: 0.3, city: 0.3, music: 0.25 },
        cues: [[1.9, 1e9, "Before this year ends,\nthere's someone you should be proud of."]],
        frame: (t) => {
          see(this.city)
          this.city.stand(t, P())
          if (t > 5) this.choices.show('mirror', [
            { label: 'Show me', act: () => void this.lookIn() },
            { label: 'Use a photograph', act: () => $('file').click() },
            { label: 'Continue without camera', soft: true, act: () => this.reflectPerson() },
          ])
        },
        leave: () => this.choices.hide(),
      },
      mirror: {
        length: Infinity, mood: { pad: 0.85, bright: 0.4, music: 0.45 },
        cues: [[3.6, 6.8, 'You.', true], [7.8, 14.5, 'For trying.\nFor learning.\nFor making it this far.']],
        enter: () => { this.portrait.gather(); this.input.onpinch = (s, x, y) => this.portrait.pinch(s, x, y) },
        frame: (t, dt) => {
          see(this.city)
          this.city.stand(20 + t, P())
          f.look.gain = lerp(1, 0.32, smooth(t, 0, 1.2))
          this.mirror(dt, smooth(t, 0, 0.9), 0, 0.25 + 0.75 * smooth(t, 3, 5))
          if (t > 9.5) this.choices.show('keep', [
            { label: "when you're ready", act: () => this.go('lift') },
            { label: 'Save this portrait', soft: true, icon: ICONS.save, act: () => void this.save() },
          ])
        },
        leave: () => { this.choices.hide(); this.input.onpinch = null },
      },
      // The reflection turns to gold and goes up, and the camera goes with it.
      lift: {
        length: 5.4, rate: 1.2, next: 'rise', mood: { pad: 0.8, bright: 0.6, wind: 0.6, music: 0.35 }, stills: [0.8, 4.4],
        enter: () => { this.lens.stop(); this.audio.rush(0.06) },
        frame: (t, dt) => {
          see(this.city)
          this.city.lift(span(t, 1.1, 5.4), P())
          f.look.gain = lerp(0.32, 1, smooth(t, 0.4, 2))
          if (t < 4) this.mirror(dt, 1 - smooth(t, 2.8, 3.9), clamp(t / 2.4) + 0.001, 1)
          else this.portrait.hide()
        },
        leave: () => { this.portrait.hide(); this.portrait.watch(null) },
      },
      rise: {
        length: 6, next: 'depart', mood: { pad: 0.9, bright: 0.65, wind: 0.35, music: 0.35 }, stills: [2.8, 5.4],
        frame: (t) => { see(this.earth); this.earth.rise(t / 6, this.solar.sunInView, this.solar.viewLat, FACING) },
      },
      depart: {
        length: 3, next: 'orbit', mood: { pad: 0.9, bright: 0.65, music: 0.4 }, stills: [2.9],
        frame: (t) => {
          this.solar.depart(t / 3)
          if (t < 0.6) { this.earth.rise(1, this.solar.sunInView, this.solar.viewLat, FACING); see(this.earth, this.solar, span(t, 0, 0.6)) } else see(this.solar)
        },
      },
      orbit: {
        length: 6.4, next: 'turn', mood: { pad: 1, bright: 0.75, music: 0.6 },
        cues: [[0.4, 5.4, 'Another trip around the sun.']],
        frame: (t) => {
          see(this.solar)
          this.solar.orbit(t / 6.4, P())
          for (let i = 0; i < 12; i++) if (t / 6.4 > 0.2 + i * 0.055) once(`month${i}`, () => this.audio.chime(i, 0.035))
        },
      },
      turn: {
        length: 17.2, rate: 1.24, next: 'wish', mood: { pad: 1, bright: 1, music: 1 },
        frame: (t, dt) => {
          this.solar.turn(t, P(), this.calm)
          if (t > 15) { this.dawn = 1; this.earth.keep(dt, smooth(t, 15, 17.2), 1); see(this.solar, this.earth, span(t, 15, 17.2)) } else see(this.solar)
          if (t > 5) once('turn', () => this.audio.rush(0.09))
          if (t > 8.2) once('new', () => [0, 2, 4, 6].forEach((n, i) => setTimeout(() => this.audio.chime(n, 0.08), i * 140)))
          for (let i = 0; i < 12; i++) if (t > 9.1 + i * 0.46) once(`fw${i}`, () => this.audio.firework(i % 2 ? 0.45 : -0.45))
        },
      },
      wish: {
        length: Infinity, mood: { pad: 0.55, bright: 0.35, music: 0.42 },
        enter: () => { this.lens.stop(); this.portrait?.hide(); this.letter.show(this.star.show > 0) },
        frame: (_t, dt) => {
          const s = this.star
          // Coming back from the star: it goes out, and the sky clears before the words return.
          if (s.show > 0) { s.show = Math.max(0, s.show - dt / 0.35); s.update() }
          company(dt, s.show > 0 ? 1 - s.show : 1)
        },
        leave: () => this.letter.hide(),
      },
      // One more star. It will wait.
      star: {
        length: Infinity, mood: { pad: 0.35, bright: 0.3, wind: 0.1 },
        cues: [[2.6, 1e9, 'Make a wish.\nNobody needs to know what it is.']],
        enter: () => { this.wished = 0; this.tapped = false; this.star.reset() },
        frame: (t, dt) => {
          const s = this.star, k = smoother(t, 0.2, 3.4)
          s.show = smooth(t, 0, 0.7)
          // It leaves the page, swings wide across the sky, and stops close by.
          const a = this.starFrom, w = Math.min(0.62, 0.5 / this.engine.aspect + 0.2)
          const bx = w, by = 0.86, u = 1 - k
          s.at.set(u * u * a.x + 2 * u * k * bx, u * u * a.y + 2 * u * k * by + k * k * 0.12)
          s.speed = this.calm ? 0 : Math.sin(k * Math.PI) * 0.5
          const held = (this.input.held || this.tapped) && t > 2.4
          this.wished = clamp(this.wished + (held ? dt / 2.6 : -dt / 1.6))
          s.power = damp(s.power, smooth(this.wished), 7, dt)
          s.update()
          company(dt, 1 - smooth(t, 0.4, 2.2), 1 + this.wished, 1 - 0.35 * this.wished)
          this.audio.wish(this.wished)
          $('hold').classList.toggle('on', t > 2.6 && !held)
          if (this.tapped && this.wished >= 1 && this.ready.has('earth')) this.go('launch')
        },
        leave: () => { $('hold').className = ''; this.audio.wish(0) },
      },
      // Released: up, past the planet, past the Sun, past the galaxy, until there is only the star.
      launch: {
        length: 13.5, next: 'home', mood: { pad: 0.6, bright: 0.5 }, stills: [1, 4.4, 7.8, 11.5],
        cues: [[8.6, 12.9, 'See you on the next trip around the sun.']],
        enter: () => { this.audio.hush(); this.audio.rush(0.16); this.audio.chime(6, 0.1) },
        frame: (t, dt) => {
          const s = this.star
          s.power = Math.max(0.16, 1 - smooth(t, 0.2, 3))
          s.speed = this.calm ? 0 : smooth(t, 0, 0.5) * (1 - smooth(t, 6.5, 9.4))
          const up = 0.12 + 0.42 * Math.sin(smooth(t, 0, 2.4) * Math.PI) * (this.calm ? 0 : 1)
          s.at.set(0, lerp(up, 0, smoother(t, 2.2, 8)))
          s.show = 1
          s.pale = smooth(t, 9.6, 12.6)
          s.update(0.12 * Math.sin(t * 0.9), -1)
          if (t < 3.6) { this.earth.leave(t / 3.6, dt); if (t < 3) see(this.earth); else { this.solar.leave(0); see(this.earth, this.solar, span(t, 3, 3.6)) } }
          else if (t < 5.8) { this.solar.leave(span(t, 3.6, 5.8)); if (t < 5.2) see(this.solar); else { this.cosmos.leave(0, P()); see(this.solar, this.cosmos, span(t, 5.2, 5.8)) } }
          else if (t < 11) { see(this.cosmos); this.cosmos.leave(span(t, 5.8, 11), P()) } else see(null)
          if (t > 7) this.audio.set({ pad: 0.4 * (1 - smooth(t, 9, 12)) })
        },
      },
      // The star becomes a full stop, in the place where the first one was.
      home: {
        length: 3.6, next: 'open', mood: {},
        frame: (t) => {
          see(null)
          const s = this.star
          s.power = 0.16 * (1 - smooth(t, 0, 1.6))
          s.pale = 1
          s.at.set(0, 0)
          s.show = 1 - smooth(t, 1.2, 2.4)
          s.update(0, -1)
          $('dot').classList.toggle('on', t > 1.2)
        },
      },
    }
  }

  // ------------------------------------------------------------------ moving through it

  private go(name: string) {
    this.shots[this.shot].leave?.()
    this.shot = name
    this.t = 0
    const s = this.shots[name]
    if (s.mood) this.audio.set(s.mood)
    s.enter?.()
    this.quality.pardon(0.6)
  }
  /** Which world a shot cannot start without. */
  private needs(name: string) {
    const n: Record<string, string> = { bang: 'cosmos', solar: 'solar', earth: 'earth', fall: 'earth', city: 'city', year: 'city', stand: 'city', wish: 'earth' }
    return n[name]
  }

  private async find() {
    this.go('asking')
    const spot = await locate()
    if (this.shot === 'asking') this.toPlace(spot ?? ANYWHERE)
  }
  private toPlace(p: Place) {
    if (this.shot !== 'earth' && this.shot !== 'asking') return
    this.place = p
    this.earth.aim(p)
    this.go('fall')
    // Finer coastlines for this part of the world. If they do not arrive, the globe simply stays as it was.
    regionMap(p.lat, p.lon, 9).then((r) => this.place === p ? this.earth.setRegion(r.texture, r.half) : r.texture.dispose()).catch(() => {})
  }

  private async lookIn() {
    this.choices.hide()
    const r = await this.lens.start()
    if (this.shot !== 'stand') return this.lens.stop()
    if ('error' in r) return this.reflectPerson()
    const v = r.video, texture = new THREE.VideoTexture(v)
    texture.colorSpace = THREE.NoColorSpace
    texture.generateMipmaps = false
    this.useStill = false
    this.portrait.watch({ texture, width: () => v.videoWidth, height: () => v.videoHeight, flip: true })
    this.go('mirror')
  }
  private async photograph(file: File) {
    try {
      const c = await readPhotograph(file)
      if (this.shot !== 'stand') return
      const texture = new THREE.CanvasTexture(c)
      texture.colorSpace = THREE.NoColorSpace
      this.useStill = false
      // Faces in photographs usually sit above the middle.
      this.portrait.watch({ texture, width: () => c.width, height: () => c.height, flip: false, shiftY: c.height > c.width * 1.45 ? 0.18 : 0 })
      this.go('mirror')
    } catch { this.reflectPerson() }
  }
  /** No camera needed: the person on the roof looks back. */
  private reflectPerson() {
    if (this.shot !== 'stand') return
    this.still ??= new THREE.WebGLRenderTarget(384, 528)
    this.useStill = true
    const t = this.still
    this.portrait.watch({ texture: t.texture, width: () => t.width, height: () => t.height, flip: false })
    this.go('mirror')
  }
  private mirror(dt: number, show: number, rise: number, smile: number) {
    if (this.useStill && this.still) this.city.reflect(this.still, dt, smile)
    this.portrait.update(dt, this.input.px.x, this.input.px.y, show, rise)
  }
  private async save() {
    const blob = await this.portrait.picture()
    const file = new File([blob], 'somewhere-in-the-universe-2027.png', { type: 'image/png' })
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 20000)
  }

  private async skip() {
    if (this.skipping || ['wish', 'star', 'launch', 'home'].includes(this.shot)) return
    this.skipping = true
    this.audio.wake()
    this.audio.hush()
    $('veil').className = 'on'
    await new Promise((r) => setTimeout(r, 750))
    this.dawn = 0
    this.go('wish')
    $('veil').className = ''
    this.skipping = false
  }

  // ------------------------------------------------------------------ running

  private wire() {
    this.input.ondown = () => {
      this.audio.wake()
      if (this.shot === 'mirror') this.portrait.press(this.input.px.x, this.input.px.y)
    }
    this.input.onup = (ms) => {
      this.audio.wake()
      if (this.shot === 'mirror') this.portrait.release()
      if (this.shot === 'open' && ms < TAP) this.tapped = true
      if (this.shot === 'star') {
        if (this.wished > 0.3 && this.ready.has('earth')) this.go('launch')
        // Let go early, or only tapped: the wish still counts, and gathers without the hand.
        else if (ms < Infinity) this.tapped = true
      }
    }
    addEventListener('click', () => this.audio.wake())
    $('file').addEventListener('change', (e) => {
      const i = e.target as HTMLInputElement, file = i.files?.[0]
      i.value = ''
      if (file) void this.photograph(file)
    })
    const fit = () => this.resize()
    addEventListener('resize', fit)
    addEventListener('orientationchange', () => setTimeout(fit, 250))
    this.quality.onchange = fit
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(this.raf)
        this.audio.pause()
      } else {
        this.last = performance.now()
        this.quality.pardon(1.5)
        this.audio.resume()
        this.raf = requestAnimationFrame(this.loop)
      }
    })
    addEventListener('pagehide', () => this.lens.stop())
    const c = this.renderer.domElement
    c.addEventListener('webglcontextlost', () => {
      this.lost = window.setTimeout(() => void this.plain(), 6000)
    })
    c.addEventListener('webglcontextrestored', () => {
      clearTimeout(this.lost)
      this.lost = 0
      this.sing.reset()
      if (this.shot === 'mirror') this.portrait.gather()
      this.resize()
    })
  }
  private async plain() {
    cancelAnimationFrame(this.raf)
    this.lens.stop()
    this.audio.dispose()
    $('stage').replaceChildren()
    const { simple } = await import('../fallback.ts')
    simple()
  }

  private resize() {
    const w = innerWidth, h = innerHeight
    this.engine.setSize(this.quality.size(w, h))
    for (const x of [this.sing, this.cosmos, this.solar, this.earth, this.city]) x?.resize(this.engine.aspect)
    this.portrait?.resize(w, h, w / h, this.quality.particles)
    this.text.measure()
  }

  async start() {
    const body = prepareBody()
    this.sing = new Singularity(this.engine, this.calm)
    this.star = new Star(this.engine)
    this.resize()
    this.last = performance.now()
    this.go('open')
    this.raf = requestAnimationFrame(this.loop)
    await this.load(body)
  }
  /** Builds the rest of the universe behind the opening dot, one piece per breath. */
  private async load(body: Promise<void>) {
    const rest = () => new Promise<void>((r) => setTimeout(r, 30))
    const add = async (name: string, make: () => World | Promise<World>) => {
      await rest()
      const from = performance.now()
      const w = await make()
      const built = performance.now()
      w.resize(this.engine.aspect)
      await rest()
      await this.engine.warm(w)
      if (import.meta.env.DEV) console.info(`${name}: built ${Math.round(built - from)} ms, warmed ${Math.round(performance.now() - built)} ms, ready at ${Math.round(performance.now())} ms`)
      this.quality.pardon()
      this.ready.add(name)
    }
    await add('cosmos', () => (this.cosmos = new Cosmos(this.engine, this.calm)))
    // Without the map there are still oceans, clouds and light: better a blank planet than a broken journey.
    this.map.value = await worldMap(2048).catch(() => null)
    await add('solar', () => {
      this.solar = new Solar(this.engine, this.map, new Date())
      this.solar.setFacing(FACING)
      return this.solar
    })
    await add('earth', () => (this.earth = new Earth(this.engine, this.map, FACING)))
    preloadDetail().catch(() => {})
    await body
    await add('city', () => (this.city = new City(this.engine, this.calm)))
    this.portrait = new WordPortrait(this.engine)
    this.portrait.resize(innerWidth, innerHeight, innerWidth / innerHeight, this.quality.particles)
    this.engine.overlay.add(this.portrait.group)
    if (import.meta.env.DEV) this.expose()
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const real = (now - this.last) / 1000
    this.last = now
    if (this.lost) return
    this.quality.sample(real)
    const dt = Math.min(real, 1 / 15)
    this.step(dt)
  }

  private step(dt: number): void {
    this.time += dt
    const s = this.shots[this.shot]
    if (!this.frozen) this.t += dt * (s.rate ?? 1)
    if (this.t >= s.length && s.next) {
      const need = this.needs(s.next)
      // Slow connection: linger on this shot's last frame until the next place exists.
      if (need && !this.ready.has(need)) this.t = s.length
      else {
        this.go(s.next)
        return this.step(0)
      }
    }
    const f = this.frame, e = this.engine
    f.look.gain = 1
    f.time = e.shared.uTime.value = this.time
    e.lens.w = 0
    let t = this.t, fade = 1
    if (this.calm && s.stills) [t, fade] = this.settle(this.t / s.length, s.stills)
    e.fade = fade
    s.frame(t, dt)
    f.look.halo = f.a === this.city && this.city ? 0.7 : 0
    // A tremor as the mass grows, felt more than seen.
    const q = this.shot === 'open' && !this.calm ? easeIn(this.sing.charge, 3) * 2.4 * e.shared.uPx.value : 0
    e.shake.set(Math.round(Math.sin(this.time * 71) * q), Math.round(Math.cos(this.time * 83) * q))
    const c = s.cues?.find((c) => this.t >= c[0] && this.t < c[1])
    this.text.show(c?.[2] ?? '', c?.[3])
    this.text.update(e, dt, innerHeight)
    const open = this.shot === 'open'
    this.corner.set((!open || this.t > 3) && !this.skipping && !['wish', 'star', 'launch', 'home'].includes(this.shot), this.shot === 'star' && this.t > 1, !open || this.sing.charge > 0.02)
    // Nothing moves on the opening screen until somebody touches it, so nothing needs drawing either.
    if (this.shot === 'open' && this.sing.idle && this.fired.has('still')) return
    if (this.shot === 'open' && this.sing.idle) this.fired.add('still')
    else this.fired.delete('still')
    e.render(f)
  }
  /** Reduced motion: hold each still, dissolve to the next, keep the total time. */
  private settle(u: number, stills: number[]): [number, number] {
    const x = clamp(u, 0, 0.9999) * stills.length, i = Math.floor(x), k = x - i
    return [stills[i] + (k - 0.5) * 0.12, smooth(k, 0, 0.16) * (1 - smooth(k, 0.84, 1))]
  }

  /** Development only: jump to any moment. Removed from production builds. */
  private expose() {
    Object.assign(window, {
      __dev: {
        ready: true,
        app: this,
        shots: Object.keys(this.shots),
        at: () => [this.shot, this.t],
        reflect: () => this.reflectPerson(),
        play: () => { this.frozen = false },
        seek: (name: string, t: number, freeze = true) => {
          this.earth.begin(this.solar.viewLat, FACING, this.solar.sunInView)
          if (['fall', 'city', 'rise'].includes(name)) { this.earth.aim(ANYWHERE); void regionMap(ANYWHERE.lat, ANYWHERE.lon, 9).then((r) => this.earth.setRegion(r.texture, r.half)) }
          if (name === 'mirror' || name === 'lift') { this.shot = 'stand'; this.reflectPerson(); for (let i = 0; i < 160; i++) this.mirror(1 / 60, 1, 0, 1) }
          if (name !== 'mirror' && name !== 'lift') this.portrait.hide()
          if (name !== 'mirror') this.go(name)
          this.t = t
          this.frozen = freeze
        },
      },
    })
  }
}
