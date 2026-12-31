import * as THREE from 'three'
import { type Shot, FOV, type Stage, distanceFor } from '../core/stage.ts'
import { FLOAT } from '../core/shots.ts'
import { rng } from '../core/math.ts'

export type Format = 'story' | 'square' | 'wide'
export const SIZES: Record<Format, [number, number]> = { story: [1080, 1920], square: [1080, 1080], wide: [2560, 1440] }
/** One picture at print size with its own camera. The screen is put back before the next frame. */
export function shoot(stage: Stage, shot: Shot, w: number, h: number, restore: () => void): CanvasRenderingContext2D {
  const r = stage.renderer, el = r.domElement, cam = new THREE.PerspectiveCamera(FOV, w / h, 0.5, 60), old = r.getPixelRatio(), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d')!
  r.setPixelRatio(1); r.setSize(w, h, false); stage.aim(cam, shot, w, h); r.getDrawingBufferSize(stage.studio.uRes.value); r.render(stage.scene, cam); c.drawImage(el, 0, 0, w, h); r.setPixelRatio(old); restore(); stage.render(); return c
}
export const HAND = "500 PX Caveat, cursive", SERIF = "560 PX Fraunces, Georgia, serif", SOFT = '#51493F'
/** Grain and a thin printed border, and the pens that letter the card. */
export function print(c: CanvasRenderingContext2D, w: number, h: number) {
  const R = rng(2027), ink = '#342F2A'
  // a breath of paper grain and a thin printed border
  const g = c.getImageData(0, 0, w, h), d = g.data; for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 7; d[i]! += n; d[i + 1]! += n; d[i + 2]! += n } c.putImageData(g, 0, 0)
  const m = Math.min(w, h) * 0.036; c.strokeStyle = 'rgba(121,86,62,.34)'; c.lineWidth = 2.5; c.beginPath(); const side = (x0: number, y0: number, x1: number, y1: number) => { for (let i = 0; i <= 40; i++) { const t = i / 40, x = x0 + (x1 - x0) * t + (R() - 0.5) * 1.6, y = y0 + (y1 - y0) * t + (R() - 0.5) * 1.6; i ? c.lineTo(x, y) : c.moveTo(x, y) } }; side(m, m, w - m, m); side(w - m, m, w - m, h - m); side(w - m, h - m, m, h - m); side(m, h - m, m, m); c.stroke()
  const say = (t: string, x: number, y: number, px: number, font: string, color = ink) => { c.font = font.replace('PX', `${px}px`); c.fillStyle = color; c.textAlign = 'center'; c.fillText(t, x, y) }
  const under = (x: number, y: number, W: number, k: number) => { c.strokeStyle = '#CE7155'; c.lineCap = 'round'; c.lineWidth = 7 * k; c.beginPath(); c.moveTo(x - W / 2, y + 3); c.bezierCurveTo(x - W / 5, y - 10 * k, x + W / 6, y + 11 * k, x + W / 2, y - 5 * k); c.stroke() }
  return { say, under }
}
export const png = (c: CanvasRenderingContext2D) => new Promise<Blob>((ok, no) => c.canvas.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/png'))
/** Photographs the planet again with its own camera at full print size, then letters the card. Nothing on screen is captured. */
export async function postcard(stage: Stage, format: Format, restore: () => void): Promise<Blob> {
  const [w, h] = SIZES[format]
  const shot: Shot = format === 'story' ? { x: 0, y: FLOAT, z: 0, el: 15, az: 0, dist: distanceFor(2 / 0.7 / (w / h)), sx: 0, sy: 0.1 } : format === 'square' ? { x: 0, y: FLOAT, z: 0, el: 15, az: 0, dist: distanceFor(4.35), sx: 0, sy: 0.018 } : { x: 0, y: FLOAT, z: 0, el: 15, az: 0, dist: distanceFor(3.6), sx: 0.17, sy: -0.075 }
  const c = shoot(stage, shot, w, h, restore); await document.fonts.ready; const { say, under } = print(c, w, h), cx = format === 'wide' ? w * 0.235 : w / 2
  if (format === 'story') { say('Even the mess became something beautiful.', cx, 1462, 58, HAND, SOFT); say('Happy New Year', cx, 1592, 114, SERIF); say('2027!', cx, 1716, 126, SERIF); under(cx, 1760, 330, 1.2) }
  if (format === 'square') { say('Happy New Year 2027!', cx, 966, 76, SERIF); under(cx, 994, 500, 0.95) }
  if (format === 'wide') { say('Even the mess became something beautiful.', cx, 590, 62, HAND, SOFT); say('Happy New Year', cx, 726, 124, SERIF); say('2027!', cx, 862, 136, SERIF); under(cx, 906, 330, 1.2) }
  return png(c)
}
