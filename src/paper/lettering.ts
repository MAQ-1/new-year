import * as THREE from 'three'
import { pageSize } from '../draw/path.ts'

/** Red channel: the invitation. Green channel: what is written once Pip arrives. Drawn as ink masks, so the words live in the paper. */
export function lettering(portrait: boolean, px: number, after: 'top' | 'bottom', renderer: THREE.WebGLRenderer, ask: [string, string] = ['How was your 2026?', 'Draw it in one line.']): THREE.CanvasTexture {
  const [w, h] = pageSize(portrait), cv = document.createElement('canvas'); cv.width = Math.round(w * px); cv.height = Math.round(h * px)
  const c = cv.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.globalCompositeOperation = 'lighter'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.scale(px, px); c.lineCap = c.lineJoin = 'round'
  const say = (t: string, x: number, y: number, size: number, font: string, color: string, tilt = 0) => { c.save(); c.translate(x, y); c.rotate(tilt); c.font = font.replace('SIZE', `${size}px`); c.fillStyle = color; c.fillText(t, 0, 0); c.restore() }
  const serif = "440 SIZE Fraunces, Georgia, serif", hand = "500 SIZE Caveat, 'Segoe Print', cursive", m = w / 2, k = portrait ? 1 : 1.06
  say(ask[0], m, 0.52 * k, 0.285 * k, serif, '#f00')
  say(ask[1], m, 0.86 * k, 0.262 * k, hand, '#f00', -0.012)
  say('Straight, messy, whatever feels right.', m, 1.075 * k, 0.158 * k, hand, '#d40000', -0.008)
  // a loose arrow into the empty part of the page
  const ax = m + (portrait ? 0.98 : 1.12), ay = 0.98 * k; c.strokeStyle = '#c80000'; c.lineWidth = 0.014
  c.beginPath(); c.moveTo(ax - 0.05, ay - 0.13); c.bezierCurveTo(ax + 0.2, ay - 0.05, ax + 0.2, ay + 0.26, ax - 0.13, ay + 0.4); c.stroke()
  c.beginPath(); c.moveTo(ax + 0.005, ay + 0.41); c.lineTo(ax - 0.14, ay + 0.405); c.lineTo(ax - 0.075, ay + 0.28); c.stroke()
  say("It wasn't always easy, was it?", m, after === 'top' ? 0.5 : h - 0.26, 0.262, hand, '#0f0', -0.014)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t
}
