import { clamp } from '../utils/math.ts'

/** How loud each part of the air is, 0..1. */
export type Mood = { pad?: number; bright?: number; wind?: number; city?: number; rain?: number; birds?: number; music?: number }
const SILENT = { pad: 0, bright: 0, wind: 0, city: 0, rain: 0, birds: 0, music: 0 }

// Semitones above D. A slow turn through four chords that never quite resolves until it does.
const CHORDS = [[0, 7, 16, 21], [-3, 9, 12, 19], [-7, 5, 12, 21], [-5, 7, 14, 23]]
const MELODY = [[16, 21, 24, 28], [19, 24, 28, 21], [17, 21, 24, 28], [14, 19, 26, 23]]
const hz = (semi: number) => 73.416 * Math.pow(2, semi / 12)

/** The whole soundtrack, synthesised as it plays. There are no audio files. */
export class AudioManager {
  on = localStorage.getItem('sound') !== 'off'
  private ctx: AudioContext | null = null
  private out!: GainNode
  private dry!: GainNode
  private wet!: GainNode
  private noise!: AudioBuffer
  private layer = {} as Record<'wind' | 'city' | 'rain' | 'pad', GainNode>
  private padFilter!: BiquadFilterNode
  private voices: OscillatorNode[] = []
  private pull: { gain: GainNode; low: OscillatorNode; high: OscillatorNode; filter: BiquadFilterNode } | null = null
  private mood = { ...SILENT }
  private step = 0
  private next = 0
  private bird = 0
  private timer = 0

  /** Browsers only allow sound from inside a gesture, so this is called on every press until it works. */
  wake() {
    if (!this.on) return
    if (!this.ctx) {
      try { this.build() } catch { return }
    }
    if (this.ctx!.state !== 'running' && !document.hidden) void this.ctx!.resume().catch(() => {})
  }
  toggle() {
    this.on = !this.on
    try { localStorage.setItem('sound', this.on ? 'on' : 'off') } catch { /* private mode */ }
    if (this.on) this.wake()
    if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.ctx.currentTime, 0.25)
    return this.on
  }
  pause() { void this.ctx?.suspend().catch(() => {}) }
  resume() { if (this.on) void this.ctx?.resume().catch(() => {}) }

  private build() {
    const c = (this.ctx = new AudioContext({ latencyHint: 'playback' }))
    this.out = c.createGain()
    this.out.gain.value = 0.8
    const limit = c.createDynamicsCompressor()
    limit.threshold.value = -14
    limit.ratio.value = 5
    this.out.connect(limit).connect(c.destination)
    this.dry = c.createGain()
    this.dry.connect(this.out)
    // A large, dark room made of decaying noise.
    const len = c.sampleRate * 3.8, ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch)
      let lp = 0
      for (let i = 0; i < len; i++) {
        const t = i / len
        lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.42 * t)
        d[i] = lp * Math.pow(1 - t, 2.6)
      }
    }
    const room = c.createConvolver()
    room.buffer = ir
    this.wet = c.createGain()
    this.wet.gain.value = 0.9
    this.wet.connect(room).connect(this.out)

    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate)
    const n = this.noise.getChannelData(0)
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1

    const bed = (type: BiquadFilterType, f: number, q: number, sway: number, rate: number) => {
      const g = c.createGain(), src = this.hiss(true), fl = c.createBiquadFilter(), lfo = c.createOscillator(), depth = c.createGain()
      fl.type = type; fl.frequency.value = f; fl.Q.value = q
      lfo.frequency.value = rate; depth.gain.value = sway
      lfo.connect(depth).connect(fl.frequency)
      g.gain.value = 0
      src.connect(fl).connect(g).connect(this.dry)
      g.connect(this.wet)
      src.start(0, Math.random() * 3)
      lfo.start()
      return g
    }
    this.layer = { wind: bed('bandpass', 420, 0.8, 210, 0.13), city: bed('lowpass', 170, 0.4, 40, 0.07), rain: bed('highpass', 2600, 0.3, 300, 0.21), pad: c.createGain() }
    this.layer.pad.gain.value = 0
    this.padFilter = c.createBiquadFilter()
    this.padFilter.type = 'lowpass'
    this.padFilter.frequency.value = 500
    this.layer.pad.connect(this.padFilter)
    this.padFilter.connect(this.dry)
    this.padFilter.connect(this.wet)
    for (let i = 0; i < 8; i++) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = i % 2 ? 'triangle' : 'sawtooth'
      o.frequency.value = hz(CHORDS[0][i >> 1])
      o.detune.value = (i % 2 ? 6 : -6) + (Math.random() - 0.5) * 5
      g.gain.value = i % 2 ? 0.085 : 0.03
      o.connect(g).connect(this.layer.pad)
      o.start()
      this.voices.push(o)
    }
    this.next = c.currentTime + 0.3
    this.timer = window.setInterval(() => this.tick(), 90)
    this.apply()
  }
  private hiss(loop: boolean) {
    const s = this.ctx!.createBufferSource()
    s.buffer = this.noise
    s.loop = loop
    return s
  }

  /** Crossfades to a new atmosphere. */
  set(m: Mood) {
    const n = { ...SILENT, ...m }
    if ((Object.keys(n) as (keyof typeof n)[]).every((k) => Math.abs(n[k] - this.mood[k]) < 0.01)) return
    this.mood = n
    this.apply()
  }
  private apply() {
    if (!this.ctx) return
    const t = this.ctx.currentTime, m = this.mood
    this.layer.wind.gain.setTargetAtTime(m.wind * 0.13, t, 1.1)
    this.layer.city.gain.setTargetAtTime(m.city * 0.3, t, 1.2)
    this.layer.rain.gain.setTargetAtTime(m.rain * 0.06, t, 0.8)
    this.layer.pad.gain.setTargetAtTime(m.pad * 0.62, t, 1.4)
    this.padFilter.frequency.setTargetAtTime(260 + 1500 * m.bright, t, 1.6)
  }

  private tick() {
    const c = this.ctx!, m = this.mood
    if (c.state !== 'running') return
    if (c.currentTime - this.next > 1) this.next = c.currentTime + 0.05
    while (this.next < c.currentTime + 0.25) {
      const bar = Math.floor(this.step / 16) % 4, beat = this.step % 16
      if (beat === 0) CHORDS[bar].forEach((s, i) => { for (const k of [0, 1]) this.voices[i * 2 + k].frequency.setTargetAtTime(hz(s), this.next, 0.5) })
      if (m.music > 0.02) {
        // The more music there is, the more often a note falls. Some beats always stay empty.
        const line = MELODY[bar]
        if (beat % 4 === 0 || (beat % 2 === 0 && Math.random() < m.music * 0.75)) this.note(hz(line[(beat / 2) % 4 | 0] + (Math.random() < m.music * 0.22 ? 12 : 0)), this.next, 0.1 * (0.5 + 0.5 * m.music) * (beat === 0 ? 1.2 : 0.8), 2.6)
        if (beat === 0) this.note(hz(CHORDS[bar][0]), this.next, 0.13 * m.music, 4)
      }
      this.step++
      this.next += 0.31
    }
    if (m.birds > 0.05 && c.currentTime > this.bird) {
      this.bird = c.currentTime + (0.5 + Math.random() * 1.7) / m.birds
      const f = 2300 + Math.random() * 1700, k = 1 + Math.floor(Math.random() * 4)
      for (let i = 0; i < k; i++) this.sweep(f * (0.95 + Math.random() * 0.1), f * (1.15 + Math.random() * 0.4), c.currentTime + i * 0.13, 0.075, 0.016 * m.birds, 'sine', Math.random() * 1.6 - 0.8)
    }
  }
  /** A soft felt-hammer tone: a fundamental with two fading partials. */
  private note(f: number, t: number, v: number, long: number) {
    const c = this.ctx!
    for (const [k, a, d] of [[1, 1, 1], [2, 0.28, 0.5], [3.01, 0.1, 0.25]]) {
      const o = c.createOscillator(), g = c.createGain()
      o.frequency.value = f * k
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(v * a, t + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + long * d)
      o.connect(g)
      g.connect(this.dry)
      g.connect(this.wet)
      o.start(t)
      o.stop(t + long * d + 0.05)
    }
  }
  private sweep(a: number, b: number, t: number, long: number, v: number, type: OscillatorType = 'sine', pan = 0) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner()
    o.type = type
    o.frequency.setValueAtTime(a, t)
    o.frequency.exponentialRampToValueAtTime(b, t + long)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(v, t + long * 0.15)
    g.gain.exponentialRampToValueAtTime(0.0001, t + long)
    p.pan.value = pan
    o.connect(g).connect(p)
    p.connect(this.dry)
    p.connect(this.wet)
    o.start(t)
    o.stop(t + long + 0.05)
  }
  private burst(from: number, to: number, long: number, v: number, pan = 0, delay = 0) {
    const c = this.ctx!, s = this.hiss(false), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), t = c.currentTime + delay
    f.type = 'lowpass'
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + long)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(v, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + long)
    p.pan.value = pan
    s.connect(f).connect(g).connect(p)
    p.connect(this.dry)
    p.connect(this.wet)
    s.start(t, Math.random() * 2, Math.min(long, 3.9))
  }
  private get live() { return this.on && this.ctx?.state === 'running' }

  /** Gravity: a low pulse that tightens as the mass grows. level 0 lets go. */
  tension(level: number) {
    if (!this.live) return
    const c = this.ctx!, t = c.currentTime
    if (!this.pull) {
      if (level <= 0.001) return
      const gain = c.createGain(), low = c.createOscillator(), high = c.createOscillator(), filter = c.createBiquadFilter(), hg = c.createGain()
      gain.gain.value = 0
      low.type = 'sine'; high.type = 'sawtooth'; hg.gain.value = 0.16
      filter.type = 'lowpass'
      low.connect(gain)
      high.connect(filter).connect(hg).connect(gain)
      gain.connect(this.dry)
      gain.connect(this.wet)
      low.start()
      high.start()
      this.pull = { gain, low, high, filter }
    }
    const p = this.pull, beat = 0.72 + 0.28 * Math.sin(t * (4 + 22 * level * level))
    p.gain.gain.setTargetAtTime(0.42 * level * beat, t, 0.03)
    p.low.frequency.setTargetAtTime(36 + 30 * level * level, t, 0.05)
    p.high.frequency.setTargetAtTime(55 * Math.pow(2, level * 2.6), t, 0.05)
    p.filter.frequency.setTargetAtTime(120 + 1500 * level ** 3, t, 0.05)
  }
  hush() {
    if (this.pull) this.pull.gain.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.02)
  }
  bang() {
    if (!this.live) return
    const t = this.ctx!.currentTime
    this.sweep(130, 24, t, 3.4, 0.9)
    this.sweep(62, 31, t, 4.6, 0.5, 'triangle')
    this.burst(5200, 70, 3.8, 0.5)
    this.burst(1400, 120, 3.6, 0.22, -0.7, 0.12)
    this.burst(1400, 120, 3.6, 0.22, 0.7, 0.2)
    for (let i = 0; i < 9; i++) this.note(hz(24 + [0, 7, 12, 16, 19, 24, 28][i % 7]), t + 0.9 + i * 0.27, 0.03, 4)
  }
  rush(v = 0.12) { if (this.live) this.burst(260, 2600, 2.4, v) }
  firework(pan: number) {
    if (!this.live) return
    this.sweep(150, 42, this.ctx!.currentTime, 0.5, 0.13, 'sine', pan)
    this.burst(2600, 240, 1.1, 0.06, pan)
  }
  chime(step = 0, v = 0.06) { if (this.live) this.note(hz(28 + [0, 3, 7, 12, 15, 19, 24][step % 7]), this.ctx!.currentTime, v, 4.5) }
  /** The wish gathering: one tone, climbing. */
  wish(level: number) {
    if (!this.live) return
    const c = this.ctx!, t = c.currentTime
    if (!this.pull && level <= 0.001) return
    if (!this.pull) this.tension(0.002)
    const p = this.pull!
    p.gain.gain.setTargetAtTime(0.13 * clamp(level), t, 0.1)
    p.low.frequency.setTargetAtTime(hz(12 + 12 * level), t, 0.12)
    p.high.frequency.setTargetAtTime(hz(24 + 12 * level), t, 0.12)
    p.filter.frequency.setTargetAtTime(400 + 2200 * level, t, 0.1)
  }
  dispose() {
    clearInterval(this.timer)
    void this.ctx?.close()
  }
}
