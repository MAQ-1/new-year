import test from 'node:test'
import assert from 'node:assert/strict'
import { pack, unpack, trace, read } from '../src/draw/path.ts'
import { Journey } from '../src/pip/journey.ts'
import { shapes } from './shapes.ts'
const make = (strokes = [shapes.line!]) => { const b = pack({ portrait: true, strokes }), p = trace(unpack(b)!); return { p, j: new Journey(p, read(p, b)) } }
const cases = Object.fromEntries([...Object.entries(shapes).map(([k, s]) => [k, make([s])]), ['three strokes', make([shapes.line!, shapes.circle!, shapes.wave!])], ['many', make(Array.from({ length: 12 }, (_, i) => [{ x: -1 + i * 0.15, y: -1 }, { x: -0.8 + i * 0.15, y: 0.5 }]))]]) as Record<string, ReturnType<typeof make>>
test('every trip is short, finishes, and never jumps', () => {
  const rows: Record<string, unknown> = {}
  for (const [k, { j, p }] of Object.entries(cases)) {
    let last = j.at(0), worst = 0, spin = 0
    for (let t = 0; t <= j.dur; t += 1 / 60) { const q = j.at(t); for (const v of [q.x, q.y, q.lift, q.rot, q.pose.lean, q.pose.squash, q.pose.footA.x, q.pose.footB.y]) assert.ok(Number.isFinite(v), k); const d = Math.hypot(q.x - last.x, q.y - last.y); worst = Math.max(worst, d); const r = q.rot - last.rot; spin = Math.max(spin, Math.abs(Math.atan2(Math.sin(r), Math.cos(r)))); last = q }
    rows[k] = { seconds: +j.dur.toFixed(1), travel: +j.travel.toFixed(1), step: +worst.toFixed(3), turn: +spin.toFixed(2), reactions: j.reactions.join() }
    assert.ok(j.travel <= 5.8 && j.dur < 8.8, `${k} takes ${j.dur}`); assert.ok(worst < 0.16, `${k} jumps ${worst}`)
    const e = p.pts.at(-1)!; assert.ok(Math.hypot(last.x - e.x, last.y - e.y) < 0.12, `${k} ends at the end of the line`)
  }
  console.table(rows)
})
test('while walking, the feet and body are on the drawn line', () => { for (const k of ['wave', 'zigzag', 'heart', 'circle']) { const { j, p } = cases[k]!; for (let t = 1.2; t < j.arriveAt; t += 0.05) { const q = j.at(t); if (!q.air) assert.ok(Math.min(...p.pts.map((o) => Math.hypot(o.x - q.x, o.y - q.y))) < 0.03, k) } } })
test('reactions belong to the shape', () => { const r = (k: string) => cases[k]!.j.reactions; assert.deepEqual(r('line'), []); assert.ok(r('heart').includes('love')); assert.ok(r('scribble').includes('map')); assert.ok(r('zigzag').includes('stumble')); assert.ok(r('zigzag').includes('nervous') || r('zigzag').includes('shortcut')); assert.ok(!r('circle').includes('love')) })
