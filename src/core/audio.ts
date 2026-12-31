import { clamp, mix } from './math.ts'

const LOUD = 1.8
/** Every sound is synthesised here: filtered noise for paper and pencil, plucked sines for the music box. Nothing is downloaded. */
export class Sound {
  on = true
  private c: AudioContext | null = null; private out!: GainNode; private wet!: GainNode; private noise!: AudioBuffer
  private pencil: { g: GainNode; f: BiquadFilterNode } | null = null; private air: { room: GainNode; wind: GainNode } | null = null
  private next = 0; private bar = 0; private playing = 0; private birdAt = 0; private nature = 0; private creaks = 0

  constructor() { try { this.on = localStorage.getItem('sound') !== 'off' } catch { /* private mode */ } }
  /** Must be called from a real tap or click. */
  wake() {
    if (this.c) { if (this.c.state === 'suspended' && !document.hidden) void this.c.resume(); return }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!C) return
    const c = this.c = new C(), comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.connect(c.destination)
    this.out = c.createGain(); this.out.gain.value = this.on ? LOUD : 0; this.out.connect(comp)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // a small warm room
    const len = c.sampleRate * 1.9, ir = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); let lp = 0; for (let i = 0; i < len; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.32; q[i] = lp * (1 - i / len) ** 3.2 } }
    const rev = c.createConvolver(); rev.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 0.5; this.wet.connect(rev); rev.connect(this.out)
    const loop = (type: BiquadFilterType, f: number, q: number, g: number) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; a.gain.value = g; s.connect(b).connect(a).connect(this.out); s.start(0, Math.random()); return { g: a, f: b } }
    this.pencil = loop('bandpass', 2600, 0.9, 0); const room = loop('lowpass', 190, 0.4, 0), wind = loop('bandpass', 420, 0.7, 0); this.air = { room: room.g, wind: wind.g }; room.g.gain.setTargetAtTime(0.028, c.currentTime, 1.5)
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 170; lfo.connect(lg).connect(wind.f.frequency); lfo.start()
  }
  toggle() { this.on = !this.on; try { localStorage.setItem('sound', this.on ? 'on' : 'off') } catch { /* private mode */ } this.wake(); if (this.c) this.out.gain.setTargetAtTime(this.on ? LOUD : 0, this.c.currentTime, 0.08); return this.on }
  hush(hidden: boolean) { if (!this.c) return; void (hidden ? this.c.suspend() : this.c.resume()) }

  /** Pencil on paper; louder and brighter with speed, in page units a second. */
  scratch(speed: number) { if (!this.c || !this.pencil) return; const t = this.c.currentTime, k = clamp(speed / 7); this.pencil.g.gain.setTargetAtTime(k > 0 ? 0.035 + 0.12 * k ** 0.7 : 0, t, k > 0 ? 0.018 : 0.05); this.pencil.f.frequency.setTargetAtTime(1700 + 2600 * k + Math.random() * 500, t, 0.03) }
  private tick(f: number, q: number, gain: number, dur: number, when = 0, type: BiquadFilterType = 'bandpass', wet = 0.12) { const c = this.c; if (!c || !this.on) return; const t = c.currentTime + when, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b).connect(g); g.connect(this.out); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.wet) } s.start(t, Math.random() * 1.8, dur + 0.02) }
  private pluck(f: number, gain: number, when = 0, dur = 1.6, tone = 0.35) { const c = this.c; if (!c || !this.on) return; const t = c.currentTime + when; for (const [m, a, d] of [[1, 1, 1], [2.004, tone, 0.55], [4.02, tone * 0.32, 0.22]] as const) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * d); o.connect(g); g.connect(this.out); g.connect(this.wet); o.start(t); o.stop(t + dur * d + 0.05) } }
  step(k = 1) { this.tick(mix(900, 1300, Math.random()), 1.4, 0.075 * k, 0.045); this.tick(240, 1, 0.05 * k, 0.05) }
  hop() { this.pluck(520, 0.035, 0, 0.25, 0.1); this.tick(1500, 0.8, 0.05, 0.09) }
  pop() { this.pluck(392, 0.07, 0, 0.5, 0.15); this.pluck(587, 0.05, 0.07, 0.5, 0.15); this.tick(2200, 0.6, 0.07, 0.08) }
  /** Paper being handled: `force` 0..1 is how violently it moves right now. Called every frame while folding. */
  crumple(force: number, dt: number) { if (!this.c) return; this.creaks += dt * (6 + 95 * force) * (force > 0.03 ? 1 : 0); while (this.creaks > 1) { this.creaks--; const r = Math.random(); this.tick(mix(1100, 6200, r * r) * (0.7 + 0.5 * force), mix(0.7, 3.2, Math.random()), (0.02 + 0.13 * force * Math.random()) * mix(1, 0.45, r), mix(0.008, 0.07, Math.random() ** 2), Math.random() * 0.05, Math.random() < 0.25 ? 'highpass' : 'bandpass', 0.18) } }
  rustle() { for (let i = 0; i < 9; i++) this.tick(mix(1400, 4200, Math.random()), 0.9, 0.05, 0.05, i * 0.035 + Math.random() * 0.03) }
  chime(i = 0) { const s = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5]; this.pluck(s[i % s.length]! * (i >= s.length ? 1.5 : 1), 0.034, 0, 2.2, 0.25) }
  tap(kind: string | null) {
    if (kind === 'pine' || kind === 'leaf' || kind === 'bush') this.rustle(); else if (kind === 'house' || kind === 'lighthouse') this.pluck(698, 0.05, 0, 0.7, 0.4); else if (kind === 'windmill') { this.tick(500, 0.8, 0.09, 0.35); this.pluck(330, 0.04, 0.05, 0.6) }
    else if (kind === 'flower' || kind === 'heartflower') this.pluck([784, 880, 1047, 1175][Math.floor(Math.random() * 4)]!, 0.05, 0, 0.8); else if (kind === 'mountain' || kind === 'rock') this.tick(300, 1.2, 0.12, 0.09); else if (kind === 'whale') { this.pluck(196, 0.08, 0, 1.4, 0.1); this.pluck(174.6, 0.06, 0.4, 1.6, 0.1) } else if (kind) this.pluck(587, 0.045, 0, 0.5)
  }
  giggle() { [0, 0.09, 0.18].forEach((w, i) => this.pluck(740 + i * 90 + Math.random() * 40, 0.045, w, 0.22, 0.12)) }
  cheer() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.pluck(f, 0.07, i * 0.09, 1.8)); for (let i = 0; i < 3; i++) { this.tick(1800, 0.5, 0.09, 0.22, 0.35 + i * 0.75, 'bandpass', 0.4); this.pluck([880, 1046, 1318][i]!, 0.045, 0.38 + i * 0.75, 1.3) } }
  whoosh() { const c = this.c; if (!c || !this.on) return; const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; b.type = 'bandpass'; b.Q.value = 0.8; b.frequency.setValueAtTime(300, t); b.frequency.exponentialRampToValueAtTime(1500, t + 0.4); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.25); g.gain.linearRampToValueAtTime(0, t + 0.6); s.connect(b).connect(g).connect(this.out); s.start(t); s.stop(t + 0.65) }

  /** How much music and how much outdoors, 0..1. */
  mood(music: number, nature: number) { this.playing = music; this.nature = nature; if (this.c && this.air) this.air.wind.gain.setTargetAtTime(0.022 * nature, this.c.currentTime, 1.2) }
  /** A slow music-box piece in F that never repeats exactly: four chords, a broken figure, now and then a melody note. */
  update() {
    const c = this.c; if (!c || c.state !== 'running') return; const t = c.currentTime
    if (this.nature > 0.3 && t > this.birdAt) { this.birdAt = t + 2.5 + Math.random() * 5; const b = 2300 + Math.random() * 1300, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), w = t + i * 0.13; o.frequency.setValueAtTime(b, w); o.frequency.exponentialRampToValueAtTime(b * (1.12 + Math.random() * 0.25), w + 0.045); o.frequency.exponentialRampToValueAtTime(b * 0.94, w + 0.09); g.gain.setValueAtTime(0, w); g.gain.linearRampToValueAtTime(this.on ? 0.013 : 0, w + 0.02); g.gain.linearRampToValueAtTime(0, w + 0.1); o.connect(g); g.connect(this.out); g.connect(this.wet); o.start(w); o.stop(w + 0.12) } }
    if (this.playing < 0.02) { this.next = 0; return }
    if (!this.next || this.next < t - 0.5) this.next = t + 0.08
    const beat = 0.43, chords = [[174.61, 261.63, 329.63, 392], [146.83, 220, 293.66, 349.23], [116.54, 233.08, 293.66, 349.23], [130.81, 196, 261.63, 392]], tune = [698.46, 783.99, 880, 1046.5, 1174.7, 587.33]
    while (this.next < t + 0.3) { const w = this.next - t, k = this.bar % 8, ch = chords[Math.floor(this.bar / 8) % 4]!, v = this.playing; if (k === 0) { this.pluck(ch[0]!, 0.062 * v, w, 3.4, 0.12); this.pad(ch, 0.012 * v, w, beat * 8) } if (k !== 0 && (k !== 5 || Math.random() < 0.6)) this.pluck(ch[1 + ((k * 2 + Math.floor(this.bar / 8)) % 3)]!, 0.032 * v * mix(0.8, 1.1, Math.random()), w + Math.random() * 0.012, 1.5, 0.22); if ((k === 2 || k === 5 || k === 6) && Math.random() < 0.42 * v) this.pluck(tune[Math.floor(Math.random() * tune.length)]!, 0.026 * v, w, 2, 0.3); this.bar++; this.next += beat }
  }
  private pad(ch: number[], gain: number, when: number, dur: number) { const c = this.c; if (!c || !this.on) return; const t = c.currentTime + when; for (const f of ch.slice(1)) for (const d of [-0.9, 0.9]) { const o = c.createOscillator(), g = c.createGain(), b = c.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = f + d; b.type = 'lowpass'; b.frequency.value = 900; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur * 1.15); o.connect(b).connect(g); g.connect(this.out); g.connect(this.wet); o.start(t); o.stop(t + dur * 1.2) } }
}
