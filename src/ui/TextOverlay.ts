import type { ASCIIEngine } from '../ascii/ASCIIEngine.ts'
import { damp } from '../utils/math.ts'

/** Real text above the imagery: selectable by screen readers, always sharp, one thought at a time. */
export class TextOverlay {
  private root = document.getElementById('line')!
  private current: HTMLElement | null = null
  private key = ''
  private box: DOMRect | null = null
  private dark = 0

  show(text: string, big = false) {
    if (text === this.key) return
    this.key = text
    const old = this.current
    if (old) {
      old.classList.remove('on')
      setTimeout(() => old.remove(), 1200)
    }
    this.current = null
    if (!text) return
    const p = document.createElement('p')
    p.textContent = text
    if (big) p.className = 'big'
    this.root.append(p)
    void p.offsetWidth
    p.classList.add('on')
    this.current = p
    this.box = p.getBoundingClientRect()
  }
  measure() { this.box = this.current?.getBoundingClientRect() ?? this.box }

  /** Quietens the characters directly behind the words. */
  update(engine: ASCIIEngine, dt: number, height: number) {
    this.dark = damp(this.dark, this.current ? 0.86 : 0, this.current ? 2.4 : 1.6, dt)
    engine.scrimStrength = this.dark
    const b = this.box, k = engine.shared.uPx.value
    if (b) engine.scrim.set((b.left + b.width / 2) * k, (height - b.top - b.height / 2) * k, (b.width / 2 + 40) * k, (b.height / 2 + 34) * k)
  }
}
