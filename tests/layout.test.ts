import test from 'node:test'
import assert from 'node:assert/strict'
import { pack, unpack, trace, read } from '../src/draw/path.ts'
import { imagine, toPage, toSphere, SUMMIT, FRONT, type World } from '../src/world/layout.ts'
import { gap, dot } from '../src/core/math.ts'
import { shapes } from './shapes.ts'
const build = (name: string) => { const b = pack({ portrait: true, strokes: [shapes[name]!] }), p = trace(unpack(b)!); return imagine(p, read(p, b)) }
const worlds = Object.fromEntries(Object.keys(shapes).map((k) => [k, build(k)])) as Record<string, World>
const count = (w: World, k: string) => w.items.filter((i) => i.kind === k).length

test('page and planet agree with each other', () => { for (const portrait of [true, false]) for (let x = -1.3; x < 1.4; x += 0.26) for (let y = -1.3; y < 1.4; y += 0.31) { const q = toPage(toSphere(x, y, portrait), portrait); assert.ok(Math.hypot(q.x - x, q.y - y) < 0.01, `${x},${y}`) } })
test('worlds', () => {
  console.table(Object.fromEntries(Object.entries(worlds).map(([k, w]) => [k, { trees: count(w, 'pine') + count(w, 'leaf'), homes: count(w, 'house'), peaks: w.peaks.length, lakes: w.lakes.length, rivers: w.rivers.length, bridge: count(w, 'bridge'), flowers: count(w, 'flower'), mill: count(w, 'windmill'), light: count(w, 'lighthouse'), bike: count(w, 'bicycle'), tent: count(w, 'tent'), whale: count(w, 'whale'), all: w.items.length }])))
  for (const [k, w] of Object.entries(worlds)) { assert.ok(count(w, 'house') >= 1, `${k} has a home`); assert.ok(count(w, 'pine') + count(w, 'leaf') >= 6, `${k} has trees`); assert.ok(count(w, 'windmill') + count(w, 'lighthouse') >= 1, `${k} has a landmark`); assert.ok(w.items.some((i) => (i.kind === 'windmill' || i.kind === 'lighthouse' || i.kind === 'house') && dot(i.d, FRONT) > 0.4), `${k} faces us`) }
})
test('the same drawing always gives the same world', () => { for (const k of ['heart', 'scribble', 'dot']) assert.deepEqual(build(k).items, worlds[k]!.items) })
test('different drawings give different ground, not just different colours', () => {
  const names = Object.keys(worlds), probe = Array.from({ length: 200 }, (_, i) => { const y = 1 - (2 * i + 1) / 200, r = Math.sqrt(1 - y * y); return [r * Math.cos(i * 2.4), y, r * Math.sin(i * 2.4)] as [number, number, number] })
  for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) { const A = worlds[names[a]!]!, B = worlds[names[b]!]!, d = probe.reduce((n, p) => n + Math.abs(A.height(p) - B.height(p)), 0) / 200; assert.ok(d > 0.005, `${names[a]} vs ${names[b]}: ${d}`) }
})
test('nothing stands in water, in the road, or in its neighbour', () => {
  for (const [k, w] of Object.entries(worlds)) {
    const solid = w.items.filter((i) => ['house', 'windmill', 'lighthouse', 'pine', 'leaf', 'tent'].includes(i.kind))
    for (const i of solid) { assert.ok(w.height(i.d) > 0.01, `${k} ${i.kind} in water`); assert.ok(w.roadGap(i.d) > 0.04, `${k} ${i.kind} on the road`); assert.ok(gap(i.d, SUMMIT) > 0.18, `${k} ${i.kind} on Pip's hill`) }
    const big = solid.filter((i) => !['pine', 'leaf'].includes(i.kind)); for (const a of big) for (const b of big) if (a !== b) assert.ok(gap(a.d, b.d) > 0.2, `${k} ${a.kind}/${b.kind} ${gap(a.d, b.d)}`)
  }
})
