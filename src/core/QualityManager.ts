import type { EngineSize } from '../ascii/ASCIIEngine.ts'

/** Four rungs. The visitor's device starts on a guess and climbs down only if frames run late. */
const TIERS = [
  { cell: 1.35, dpr: 1, fine: false, particles: 0.28 },
  { cell: 1.15, dpr: 1.5, fine: false, particles: 0.45 },
  { cell: 1, dpr: 2, fine: false, particles: 0.7 },
  { cell: 1, dpr: 2, fine: true, particles: 1 },
]

const guess = () => {
  const mobile = matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency || 4
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  if (mobile) return cores <= 4 || memory <= 3 ? 0 : cores <= 6 && memory <= 4 ? 1 : 2
  return cores <= 4 || memory <= 4 ? 1 : 3
}

export class QualityManager {
  tier: number
  /** Share of particles to draw. Worlds read this every frame, so it can change at any moment. */
  particles: number
  private slow = 0
  private samples = 0
  private quiet = 2
  private readonly locked: boolean
  onchange = () => {}

  constructor(forced: number | null) {
    this.locked = forced !== null
    this.tier = forced ?? guess()
    this.particles = TIERS[this.tier].particles
  }

  size(width: number, height: number): EngineSize {
    const t = TIERS[this.tier]
    const short = Math.min(width, height)
    // Phones get smaller characters, because a small screen needs them to hold a picture.
    const base = short < 500 ? 4.6 : short < 900 ? 6 : short < 1200 ? 7 : 8
    const dpr = Math.min(devicePixelRatio || 1, t.dpr)
    return { width, height, dpr, cell: base * t.cell, fine: t.fine }
  }

  /** Call once per frame with the real time since the previous one, in seconds. */
  sample(dt: number) {
    if (this.locked || dt > 0.25) return
    if (this.quiet > 0) { this.quiet -= dt; return }
    this.samples++
    if (dt > 1 / 40) this.slow++
    if (this.samples < 45) return
    if (this.slow > 20 && this.tier > 0) {
      this.tier--
      this.particles = TIERS[this.tier].particles
      this.quiet = 1.5
      this.onchange()
    }
    this.samples = this.slow = 0
  }
  /** Ignore the next moment: something expensive but one-off is about to happen. */
  pardon(seconds = 1) {
    this.quiet = Math.max(this.quiet, seconds)
    this.samples = this.slow = 0
  }
}
