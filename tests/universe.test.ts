import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heliocentric, longitude } from '../src/systems/astronomy.ts'
import { locate } from '../src/systems/LocationService.ts'
import { GREETING, MESSAGE } from '../src/ui/message.ts'
import { DEG, TAU, angleTo, damp, path } from '../src/utils/math.ts'

const WISH = `Hey, before another year begins, take a second to look back.
Think about everything that happened this year. The good days, the bad ones, the unexpected moments, and the things you thought you'd never get through.
And yet, here you are.
Maybe this year went exactly how you wanted it to. Maybe it didn't even come close. Either way, I hope you're a little proud of yourself.
You deserve to be.
And in the coming year, I hope you spend a little less time worrying about where you should be in life and a little more time enjoying where you are.
Take those random pictures. Go on those unplanned trips. Call that friend you haven't spoken to in a while. Laugh at stupid things until your stomach hurts.
Some of the most ordinary moments today might become your favourite memories someday.
There's so much life left to live, so many people left to meet, and so many good days you haven't even experienced yet.
I really hope this year is kind to you.
And I hope you're a little kinder to yourself, too.
Happy New Year 2027! ❤️
I'm glad you're here.`

test('the wish is word for word', () => {
  assert.equal(MESSAGE.map((p) => p.replace(/\s+/g, ' ')).join('\n'), WISH)
  assert.equal(MESSAGE[GREETING], 'Happy New Year 2027! ❤️')
})

const off = (a: number, deg: number) => Math.abs(angleTo(a, deg * DEG)) / DEG
test('Earth is where the equinoxes and solstices say it is', () => {
  // Seen from the Sun, Earth stands opposite to where the Sun stands seen from Earth.
  assert.ok(off(longitude('earth', new Date('2026-03-20T14:46Z')), 180) < 0.5)
  assert.ok(off(longitude('earth', new Date('2026-06-21T08:24Z')), 270) < 0.5)
  assert.ok(off(longitude('earth', new Date('2026-12-21T20:50Z')), 90) < 0.5)
})
test('Jupiter and Saturn met in the sky on 21 December 2020', () => {
  const d = new Date('2020-12-21T18:00Z'), e = heliocentric('earth', d)
  const seen = (p: 'jupiter' | 'saturn') => { const q = heliocentric(p, d); return Math.atan2(q.y - e.y, q.x - e.x) }
  assert.ok(Math.abs(angleTo(seen('jupiter'), seen('saturn'))) / DEG < 0.3)
})
test('one trip around the Sun takes a year', () => {
  assert.ok(Math.abs(angleTo(longitude('earth', new Date('2026-01-01T00:00Z')), longitude('earth', new Date('2027-01-01T06:09Z')))) / DEG < 0.1)
})

const withGeo = async (geolocation: unknown) => {
  Object.defineProperty(globalThis, 'navigator', { value: { geolocation }, configurable: true })
  return locate()
}
test('a location is blurred to a tenth of a degree the moment it arrives', async () => {
  assert.deepEqual(await withGeo({ getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 29.864912, longitude: 77.896527 } }) }), { lat: 29.9, lon: 77.9 })
})
test('a refused or missing location is simply no location', async () => {
  assert.equal(await withGeo({ getCurrentPosition: (_: unknown, no: () => void) => no() }), null)
  assert.equal(await withGeo(undefined), null)
})

test('easing does not depend on the frame rate', () => {
  let a = 0, b = 0
  for (let i = 0; i < 30; i++) a = damp(a, 1, 3, 1 / 30)
  for (let i = 0; i < 144; i++) b = damp(b, 1, 3, 1 / 144)
  assert.ok(Math.abs(a - b) < 1e-9)
  assert.ok(Math.abs(angleTo(0.1, TAU - 0.1) + 0.2) < 1e-9)
})
test('a camera path passes through its own keys', () => {
  const f = path([{ t: 0, p: [0, 0, 0] }, { t: 1, p: [2, 3, 4] }, { t: 3, p: [1, 1, 1] }]), o: [number, number, number] = [0, 0, 0]
  f(1, o)
  for (const [i, x] of [2, 3, 4].entries()) assert.ok(Math.abs(o[i] - x) < 1e-9)
})
