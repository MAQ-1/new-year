import type { Meeting } from '../together/meeting.ts'
import type { Stage } from '../core/stage.ts'
import { HAND, SERIF, SOFT, png, print, shoot } from './postcard.ts'

/** Both worlds on one tall card. The message itself is private and stays out of it. */
export async function ourCard(stage: Stage, meeting: Meeting, from: string, to: string, restore: () => void): Promise<Blob> {
  const w = 1080, h = 1920, c = meeting.photograph((shot) => shoot(stage, shot(w / h), w, h, () => {})); restore(); await document.fonts.ready
  const { say, under } = print(c, w, h), names = `${from} & ${to}`
  // a few cut-paper scraps in the corners, clear of the words
  const scrap = (x: number, y: number, s: number, r: number, col: string) => { c.save(); c.translate(x, y); c.rotate(r); c.shadowColor = 'rgba(74,48,28,.28)'; c.shadowBlur = 5; c.shadowOffsetY = 3; c.fillStyle = col; c.beginPath(); c.moveTo(-s, -s * 0.45); c.lineTo(s * 0.9, -s * 0.55); c.lineTo(s, s * 0.4); c.lineTo(-s * 0.85, s * 0.55); c.closePath(); c.fill(); c.restore() }
  for (const [x, y, s, r, k] of [[128, 150, 15, 0.5, '#CE7155'], [232, 226, 11, -0.7, '#EBC366'], [958, 142, 14, -0.4, '#5A94B0'], [862, 236, 11, 0.9, '#E6AA9E'], [540, 128, 10, 0.2, '#91A77B'], [112, 1408, 12, 1.1, '#5A94B0'], [968, 1420, 13, -0.9, '#EBC366'], [130, 1792, 12, 0.3, '#E6AA9E'], [950, 1800, 12, 0.7, '#CE7155']] as const) scrap(x, y, s, r, k)
  say('Two little worlds.', w / 2, 1530, 84, SERIF); say('One beautiful memory.', w / 2, 1630, 84, SERIF); under(w / 2, 1670, 360, 1.05)
  let px = 76; for (; px > 30; px -= 2) { c.font = HAND.replace('PX', `${px}px`); if (c.measureText(names).width < w * 0.82) break } say(names, w / 2, 1786, px, HAND, SOFT)
  return png(c)
}
