// What a sent world may contain. The page and the server both use this file; apps-script/Code.gs repeats it,
// because Apps Script cannot import. tests/api.test.ts checks that the two agree.
export const VERSION = 1
export const LIMITS = { name: 40, message: 300, strokes: 40, points: 400, body: 32_000 }
/** 12 bits for each coordinate, measured from the left and bottom edge of the page. */
export const GRID = 4095
export const ID = /^[A-Za-z0-9]{22}$/

/** Counted the way people count: an emoji or a Hindi letter is never several "characters" of UTF-16. */
export const count = (s) => Array.from(s).length
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g
// joiners alone make a name look empty; inside a word or an emoji they matter
const seen = (s) => s.replace(/[\s\u200B-\u200F\u2060\u00AD\u3164\u115F\u1160\u2800\uFE0F]/g, '').length > 0

export const cleanName = (v) => (typeof v === 'string' ? (v.toWellFormed?.() ?? v).replace(HIDDEN, '').replace(/\s+/g, ' ').trim() : '')
/** Line breaks and spacing inside the message stay exactly as typed. */
export const cleanMessage = (v) => (typeof v === 'string' ? (v.toWellFormed?.() ?? v).replace(/\r\n?/g, '\n').replace(HIDDEN, '').trim() : '')

/** @returns {{ ok: true, letter: { senderName: string, receiverName: string, message: string } } | { ok: false, fields: Record<string, 'empty' | 'long'> }} */
export function checkLetter(b) {
  const letter = { senderName: cleanName(b?.senderName), receiverName: cleanName(b?.receiverName), message: cleanMessage(b?.message) }, fields = {}
  for (const [k, max] of [['senderName', LIMITS.name], ['receiverName', LIMITS.name], ['message', LIMITS.message]]) { if (!seen(letter[k])) fields[k] = 'empty'; else if (count(letter[k]) > max) fields[k] = 'long' }
  return Object.keys(fields).length ? { ok: false, fields } : { ok: true, letter }
}

/** A few words left for the site's owner. Only the message is required. */
export function checkNote(b) {
  const name = cleanName(b?.senderName), note = { senderName: seen(name) ? name : '', message: cleanMessage(b?.message) }, fields = {}
  if (count(note.senderName) > LIMITS.name) fields.senderName = 'long'
  if (!seen(note.message)) fields.message = 'empty'; else if (count(note.message) > LIMITS.message) fields.message = 'long'
  return Object.keys(fields).length ? { ok: false, fields } : { ok: true, note }
}

/** The world itself: a seed, and strokes as flat lists x, y, x, y ... on the grid. */
export function checkWorld(b) {
  if (!b || b.worldVersion !== VERSION || typeof b.planetSeed !== 'string' || !/^\d{1,10}$/.test(b.planetSeed) || +b.planetSeed > 0xffffffff) return null
  const c = b.planetConfig, d = b.drawingData; if (!c || typeof c !== 'object' || typeof c.portrait !== 'boolean') return null
  if (!Array.isArray(d) || !d.length || d.length > LIMITS.strokes) return null
  let points = 0
  for (const s of d) { if (!Array.isArray(s) || !s.length || s.length % 2 || s.length > 510) return null; points += s.length / 2; for (const v of s) if (!Number.isInteger(v) || v < 0 || v > GRID) return null }
  return points > LIMITS.points ? null : { planetSeed: b.planetSeed, drawingData: d.map((s) => s.slice()), planetConfig: { portrait: c.portrait }, worldVersion: VERSION }
}
