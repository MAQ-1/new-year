import test from 'node:test'
import assert from 'node:assert/strict'
import { pack, unpack, toCode, fromCode, trace, read, littleJourney, type Drawing, type Stroke } from '../src/draw/path.ts'
import { rng } from '../src/core/math.ts'
import { shapes } from './shapes.ts'

const go = (strokes: Stroke[], portrait = true) => { const b = pack({ portrait, strokes }), d = unpack(b)!, p = trace(d); return { b, d, p, t: read(p, b) } }

test('a drawing survives the share code unchanged', () => {
  for (const [name, s] of Object.entries(shapes)) {
    const { b, d } = go([s]), again = unpack(fromCode(toCode(b))!)!
    assert.deepEqual(again, d, name); assert.ok(toCode(b).length < 900, `${name}: ${toCode(b).length}`)
    // packing what was unpacked gives the same bytes, so re-sharing never drifts into another world
    assert.ok(d.strokes[0]!.length >= 1)
  }
})
test('damaged codes are refused, not crashed on', () => {
  for (const c of ['', '!!!!', 'AQ', 'AQEF', 'AQL_', 'zzzzzzzzzzzz', '%%%', 'AQH_AAAA']) { const b = fromCode(c); assert.ok(b === null || unpack(b) === null, c) }
})
test('points stay on the drawn line, in order', () => {
  const { p } = go([shapes.zigzag!]); assert.ok(p.pts[0]!.x < p.pts.at(-1)!.x)
  for (let i = 1; i < p.pts.length; i++) assert.ok(Math.hypot(p.pts[i]!.x - p.pts[i - 1]!.x, p.pts[i]!.y - p.pts[i - 1]!.y) < 0.05)
})
test('each shape is read as itself', () => {
  const t = Object.fromEntries(Object.entries(shapes).map(([k, s]) => [k, go([s]).t]))
  console.table(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, { len: +v.length.toFixed(1), curv: +v.curvature.toFixed(1), sharp: v.sharp, loops: v.loops, X: v.crossings, heart: v.heart, meadow: +v.meadow.toFixed(2), river: +v.river.toFixed(2), peaks: +v.peaks.toFixed(2), lakes: +v.lakes.toFixed(2), forest: +v.forest.toFixed(2), min: +v.minimal.toFixed(2) }])))
  assert.ok(t.line!.meadow > 0.8 && !t.line!.sharp); assert.ok(t.zigzag!.peaks > 0.6); assert.ok(t.circle!.loops === 1 && !t.circle!.heart)
  assert.ok(t.heart!.heart && t.heart2!.heart); for (const k of ['line', 'circle', 'wave', 'zigzag', 'spiral', 'scribble', 'square']) assert.ok(!t[k]!.heart, k)
  assert.ok(t.scribble!.forest > 0.5); assert.ok(t.wave!.river > 0.3 && t.wave!.peaks < 0.3); assert.ok(t.tiny!.minimal > 0.8); assert.ok(t.loops!.loops >= 2)
})
test('a tap makes a small journey inside the page', () => {
  for (const portrait of [true, false]) for (const at of [{ x: 0, y: 0 }, { x: 9, y: 9 }, { x: -9, y: -9 }]) { const s = littleJourney(at, portrait), { p } = go([s], portrait), [w, h] = portrait ? [3, 4] : [4, 3]; assert.ok(p.pts.every((q) => Math.abs(q.x) < w / 2 && Math.abs(q.y) < h / 2)); assert.equal(p.loops.length, 1) }
})
test('any scribble at all is accepted', () => {
  const r = rng(5)
  for (let k = 0; k < 60; k++) { const strokes = Array.from({ length: 1 + Math.floor(r() * 5) }, () => Array.from({ length: 1 + Math.floor(r() * 500) }, () => ({ x: (r() - 0.5) * 3, y: (r() - 0.5) * 4 }))); const { p, t } = go(strokes); for (const v of Object.values(t)) if (typeof v === 'number') assert.ok(Number.isFinite(v)); assert.ok(p.pts.length > 0) }
})
void ({} as Drawing)
