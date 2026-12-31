import * as THREE from 'three'

/** One hand on the screen: a finger, a mouse button, or the space bar. */
export class InputManager {
  /** -1..1, y up. */
  readonly at = new THREE.Vector2()
  /** CSS pixels. */
  readonly px = new THREE.Vector2()
  held = false
  byKey = false
  readonly touches = new Map<number, { x: number; y: number }>()
  onpinch: ((scale: number, x: number, y: number) => void) | null = null
  ondown: (() => void) | null = null
  /** ms is how long the press lasted, or Infinity when it was interrupted rather than let go. */
  onup: ((ms: number) => void) | null = null
  private gap = 0
  /** When the press began, on the event's own clock: a busy page may hear about it late. */
  private since = 0

  constructor(root: HTMLElement) {
    const isControl = (e: Event) => (e.target as Element | null)?.closest?.('button, a, input, label, .scroll')
    const set = (e: PointerEvent) => {
      this.px.set(e.clientX, e.clientY)
      this.at.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
    }
    root.addEventListener('pointerdown', (e) => {
      if (isControl(e) || (e.pointerType === 'mouse' && e.button !== 0)) return
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.touches.size === 2) this.gap = this.spread()
      set(e)
      if (!this.held) {
        this.held = true
        this.byKey = false
        this.since = e.timeStamp
        this.ondown?.()
      }
    })
    addEventListener('pointermove', (e) => {
      const t = this.touches.get(e.pointerId)
      if (t) { t.x = e.clientX; t.y = e.clientY }
      if (this.touches.size >= 2 && this.gap > 0) {
        const s = this.spread(), [a, b] = [...this.touches.values()]
        this.onpinch?.(s / this.gap, (a.x + b.x) / 2, (a.y + b.y) / 2)
        this.gap = s
        return
      }
      if (t || e.pointerType === 'mouse') set(e)
    })
    const end = (e: PointerEvent) => {
      if (!this.touches.delete(e.pointerId)) return
      if (this.touches.size === 0) this.release(e.type === 'pointerup' ? e.timeStamp - this.since : Infinity)
    }
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    addEventListener('blur', () => { this.touches.clear(); this.release(Infinity) })
    addEventListener('wheel', (e) => {
      if (this.onpinch && !isControl(e)) this.onpinch(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY)
    }, { passive: true })
    addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || isControl(e)) return
      e.preventDefault()
      if (this.held) return
      this.held = this.byKey = true
      this.since = e.timeStamp
      this.at.set(0, 0)
      this.px.set(innerWidth / 2, innerHeight / 2)
      this.ondown?.()
    })
    addEventListener('keyup', (e) => { if (e.code === 'Space' && this.byKey) this.release(e.timeStamp - this.since) })
    // Long presses are part of the piece, so the browser's own long-press menu stays out of the way.
    addEventListener('contextmenu', (e) => { if (!isControl(e)) e.preventDefault() })
    addEventListener('selectstart', (e) => { if (!isControl(e)) e.preventDefault() })
    for (const n of ['gesturestart', 'gesturechange']) addEventListener(n, (e) => e.preventDefault())
  }
  private spread() {
    const [a, b] = [...this.touches.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  private release(ms: number) {
    if (!this.held) return
    this.held = this.byKey = false
    this.onup?.(ms)
  }
}
