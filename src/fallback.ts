import { Corner, Letter, share } from './ui/Interface.ts'
import { smooth } from './utils/math.ts'

const LINES: [from: number, to: number, text: string][] = [
  [2.5, 6, 'In a universe this big...'],
  [7, 11, 'Among countless stars,\non one little planet...'],
  [12, 16, "There's a person who just lived through another year."],
  [17, 20.5, 'You.'],
]
const WISH: typeof LINES[number] = [0, 0, 'Make a wish.\nNobody needs to know what it is.']
const BYE: typeof LINES[number] = [0, 0, 'See you on the next trip around the sun.']
/**
 * For browsers without WebGL2: the same dot, the same hand, the same words, on a plain 2D canvas.
 * A few hundred characters fall together, burst, and settle into slowly turning stars.
 */
export const simple = () => {
  const $ = (id: string) => document.getElementById(id)!
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const c = document.createElement('canvas'), g = c.getContext('2d')
  $('stage').replaceChildren(c)
  const letter = new Letter((b) => void share(b), () => { letter.hide(); wish = 0 })
  const corner = new Corner(() => { if (born < 0) born = performance.now(); read = true; letter.show() }, () => { wish = -1; letter.show(true) })
  const N = 520, set = '.,:;*+=~#@%&0123456789'
  const p = Array.from({ length: N }, (_, i) => ({ x: 0, y: 0, vx: 0, vy: 0, a: i * 2.399, r: Math.sqrt((i + 1) / N), ch: set[i % set.length], gold: i % 7 === 0 }))
  let w = 1, h = 1, held = false, charge = 0, born = -1, mx = 0, my = 0, then = performance.now()
  // A tap carries on by itself. wish and sent count seconds on the last screen; below zero, it is not showing.
  let tapped = false, since = 0, waited = 0, wish = -1, sent = -1, light = 1, read = false
  const line = document.createElement('p')
  $('line').replaceChildren(line)
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 2)
    w = innerWidth; h = innerHeight
    c.width = w * d; c.height = h * d
    g?.setTransform(d, 0, 0, d, 0, 0)
  }
  const restart = () => {
    born = wish = sent = -1; charge = waited = 0; held = tapped = read = false
    for (const q of p) { const a = q.a, R = Math.max(w, h) * (0.6 + q.r * 0.5); q.x = w / 2 + Math.cos(a) * R; q.y = h / 2 + Math.sin(a) * R; q.vx = q.vy = 0 }
    $('dot').className = $('begin').className = 'on'
  }
  const down = (x: number, y: number, at: number) => { held = true; mx = x; my = y; since = at }
  const up = (at: number) => {
    if (!held) return
    held = false
    if (born < 0 && at - since < 500) tapped = true
    if (wish > 1 && sent < 0) sent = 0
  }
  const control = (e: Event) => (e.target as Element).closest?.('button, .scroll')
  addEventListener('pointerdown', (e) => { if (!control(e)) down(e.clientX, e.clientY, e.timeStamp) })
  addEventListener('pointermove', (e) => { if (held) { mx = e.clientX; my = e.clientY } })
  addEventListener('pointerup', (e) => up(e.timeStamp))
  for (const n of ['pointercancel', 'blur']) addEventListener(n, () => { held = false })
  addEventListener('keydown', (e) => { if (e.code === 'Space' && !control(e) && !held) { e.preventDefault(); down(w / 2, h / 2, e.timeStamp) } })
  addEventListener('keyup', (e) => { if (e.code === 'Space') up(e.timeStamp) })
  addEventListener('contextmenu', (e) => { if (!control(e)) e.preventDefault() })
  addEventListener('resize', size)
  size()
  restart()
  const loop = (now: number) => {
    requestAnimationFrame(loop)
    const dt = Math.min((now - then) / 1000, 0.05)
    then = now
    if (document.hidden) return
    waited += dt
    if (wish >= 0) wish += dt
    if (sent >= 0) sent += dt
    if (sent > 6) restart()
    corner.set(waited > 3 && !letter.open && wish < 0, wish > 1 && sent < 0, false)
    $('hold').classList.toggle('on', wish > 1.5 && sent < 0 && !held)
    // Nothing moves behind the letter.
    light += ((letter.open ? 0 : wish >= 0 ? 0.3 : 1) - light) * (1 - Math.exp(-dt * 4))
    if (born < 0) {
      const pull = held || tapped
      charge = Math.max(0, Math.min(1, charge + (pull ? dt / 2.4 : -dt)))
      const on = !pull && charge === 0
      $('dot').classList.toggle('on', on)
      $('begin').classList.toggle('on', on)
      if (charge >= 1) born = now
    }
    const t = born < 0 ? 0 : (now - born) / 1000
    if (g) {
      g.clearRect(0, 0, w, h)
      g.font = '13px "IBM Plex Mono", monospace'
      g.textAlign = 'center'
      for (const q of p) {
        if (born < 0) {
          const dx = mx - q.x, dy = my - q.y, r = Math.hypot(dx, dy) + 20, f = held || tapped ? 60000 * (0.2 + charge) / r : 0
          q.vx += ((dx - dy * 0.6) / r) * f * dt * 0.02 * 60 / 10; q.vy += ((dy + dx * 0.6) / r) * f * dt * 0.02 * 60 / 10
          q.vx *= 1 - 1.6 * dt; q.vy *= 1 - 1.6 * dt
          q.x += q.vx * dt; q.y += q.vy * dt
          g.globalAlpha = charge * 0.9
        } else {
          const k = 1 - Math.exp(-t * (calm ? 0.8 : 1.6)), a = q.a + t * 0.02 + q.r * 5, R = q.r * Math.max(w, h) * 0.72 * k
          q.x = w / 2 + (mx - w / 2) * (1 - k) + Math.cos(a) * R
          q.y = h / 2 + (my - h / 2) * (1 - k) + Math.sin(a) * R * 0.62
          g.globalAlpha = (0.25 + 0.5 * Math.abs(Math.sin(t * 0.5 + q.a))) * light
        }
        g.fillStyle = q.gold ? '#FFD594' : '#F5F3EE'
        g.fillText(q.ch, q.x, q.y)
      }
      if (wish >= 0) {
        // Under the hand it brightens; let go, it leaves over the top of the screen.
        const go = sent < 0 ? 0 : smooth(sent, 0, 3)
        g.globalAlpha = smooth(wish, 0, 1) * (held ? 1 : 0.75)
        g.fillStyle = '#FFD594'
        g.font = `${held ? 46 : 36}px "IBM Plex Mono", monospace`
        g.fillText('*', w / 2 + go * w * 0.2, h * (0.44 - go * 0.6) + 18)
      }
      g.globalAlpha = 1
    }
    const cue = born < 0 ? undefined : sent >= 0 ? (sent < 5 ? BYE : undefined) : wish >= 0 ? WISH : read ? undefined : LINES.find((l) => t >= l[0] && t < l[1])
    if (cue) line.textContent = cue[2]
    line.classList.toggle('on', !!cue && (cue === WISH || cue === BYE || smooth(t, cue[0], cue[0] + 0.1) > 0))
    if (t > 21.5 && !read) { read = true; letter.show() }
  }
  requestAnimationFrame(loop)
}
