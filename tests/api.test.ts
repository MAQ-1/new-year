import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { type Server, createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { SECRET, type Script, script, serve } from './script.ts'
import { shapes } from './shapes.ts'
import { fromSaved, pack, read, toSaved, trace, unpack } from '../src/draw/path.ts'
import { imagine } from '../src/world/layout.ts'
import { checkLetter, count } from '../shared/rules.js'

const bytes = pack({ portrait: true, strokes: [shapes.wave!] }), saved = toSaved(bytes), letter = { senderName: 'Tanmay', receiverName: 'Rahul', message: 'Happy New Year bhai!' }
let g: Script, google: Awaited<ReturnType<typeof serve>>, site: Server, at = '', ip = 0; const logs: string[] = [], error = console.error
const load = async (f: string) => (await import(new URL(f, import.meta.url).href)).default as (q: unknown, s: unknown) => Promise<void>
before(async () => {
  console.error = (...a: unknown[]) => { logs.push(a.join(' ')) }
  const post = await load('../api/worlds/index.js'), note = await load('../api/notes.js'), get = await load('../api/worlds/[id].js')
  site = createServer((q, s) => void (q.url === '/api/worlds' ? post(q, s) : q.url === '/api/notes' ? note(q, s) : get(q, s))); await new Promise<void>((r) => site.listen(0, '127.0.0.1', r)); at = `http://127.0.0.1:${(site.address() as { port: number }).port}`
})
after(() => { console.error = error; site.closeAllConnections(); site.close(); google?.close() })
beforeEach(async () => { google?.close(); g = script(); google = await serve(g); Object.assign(process.env, { GOOGLE_SCRIPT_URL: google.url, GOOGLE_SCRIPT_SECRET: SECRET, APP_BASE_URL: 'https://example.com' }); logs.length = 0; ip++ })

const send = async (b: unknown, h: Record<string, string> = {}, text?: string, to = 'worlds') => { const r = await fetch(`${at}/api/${to}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': `10.0.0.${ip}`, ...h }, body: text ?? JSON.stringify(b) }); return { status: r.status, headers: r.headers, ...(await r.json() as { success: boolean; id: string; shareUrl: string; error?: string; fields?: unknown }) } }
const open = async (id: string) => { const r = await fetch(`${at}/api/worlds/${id}`, { headers: { 'x-real-ip': `10.1.0.${ip}` } }); return { status: r.status, headers: r.headers, body: await r.json() as { success: boolean; error?: string; world: typeof letter & typeof saved } } }
const row = (n = 2) => g.messages().rows[n - 1]!.map((c) => c.v), all = (o = {}) => ({ ...letter, ...saved, ...o })

test('a letter is stored in the agreed columns and comes back whole', async () => {
  const r = await send(all()); assert.equal(r.status, 201); assert.match(r.id, /^[A-Za-z0-9]{22}$/); assert.equal(r.shareUrl, `https://example.com/w/${r.id}`)
  assert.deepEqual(g.messages().rows[0]!.map((c) => c.v), ['ID', 'SenderName', 'ReceiverName', 'Message', 'CreatedAt', 'Status', 'PlanetSeed', 'DrawingData', 'WorldVersion', 'ShareLink', 'PlanetConfig'])
  const v = row(); assert.deepEqual([v[0], v[1], v[2], v[3], v[5], v[6], v[8], v[9]], [r.id, 'Tanmay', 'Rahul', 'Happy New Year bhai!', 'Active', saved.planetSeed, '1', r.shareUrl]); assert.match(String(v[4]), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+05:30$/); assert.ok(Math.abs(Date.parse(String(v[4])) - Date.now()) < 5000, 'IST means the same moment')
  assert.ok(String(v[7]).length < 5000, 'far below the 50,000 character cell limit')
  const o = await open(r.id); assert.equal(o.status, 200); assert.equal(o.headers.get('cache-control'), 'private, no-store'); assert.deepEqual(o.body.world, { id: r.id, ...letter, ...saved })
})
const leave = (b: unknown, h = {}) => send(b, h, undefined, 'notes'), notes = () => (g.sheets.get('Messages to me')?.rows ?? []).map((r) => r.map((c) => c.v))
test('a message for the owner is stored on its own sheet and has no link', async () => {
  const r = await leave({ senderName: ' Asha ', message: 'पहली line\n=1+1 ❤️', receiverName: 'ignored' }); assert.equal(r.status, 201); assert.deepEqual([r.success, r.id, r.shareUrl], [true, undefined, undefined])
  assert.equal((await leave({ message: 'no name' })).status, 201); assert.deepEqual(notes()[0], ['CreatedAt', 'Name', 'Message']); assert.deepEqual(notes().slice(1).map((v) => v.slice(1)), [['Asha', 'पहली line\n=1+1 ❤️'], ['Anonymous', 'no name']]); assert.match(String(notes()[1]![0]), /\+05:30$/)
  assert.ok(!g.sheets.has('Messages'), 'sent worlds are untouched'); assert.ok(g.sheets.get('Messages to me')!.rows.every((v) => v.every((c) => !c.f)), 'no formulas')
})
test('messages for the owner are checked, stored once and limited', async () => {
  for (const [b, fields] of [[{ message: ' ' }, { message: 'empty' }], [{ senderName: 'x'.repeat(41), message: 'y'.repeat(301) }, { senderName: 'long', message: 'long' }], [{}, { message: 'empty' }]] as const) { const r = await leave(b); assert.equal(r.status, 400); assert.deepEqual(r.fields, fields) }
  assert.equal((await leave({ message: 'x' }, { Origin: 'https://evil.example' })).status, 403); assert.equal((await fetch(`${at}/api/notes`)).status, 405, 'they cannot be read'); assert.equal(g.state.calls, 0)
  const b = { message: '😀'.repeat(300), requestId: 'n'.repeat(20) }; for (let i = 0; i < 2; i++) assert.equal((await leave(b)).status, 201); assert.equal(notes().length, 2); const codes: number[] = []; for (let i = 0; i < 10; i++) codes.push((await leave({ message: `${i}` })).status); assert.deepEqual([codes[0], codes.at(-1)], [201, 429])
})
test('trouble with a message is never called success, also when the script is older than the site', async () => {
  g.state.down = true; assert.equal((await leave({ message: 'very private words' })).status, 503); g.state.down = false; const old = g.raw; g.raw = () => ({ ok: false, code: 'invalid' }); const r = await leave({ message: 'very private words' }); assert.deepEqual([r.status, r.error], [503, 'not_configured']); g.raw = old; assert.ok(logs.some((l) => l.includes('deploy the new version'))); assert.ok(!logs.join().includes('very private'))
})
test('every script and emoji survives, and so do line breaks', async () => {
  for (const message of ['नया साल मुबारक हो, मेरे दोस्त!', 'Bhai tu best hai 😂🔥 chai pe milte hain', '👨‍👩‍👧‍👦❤️🇮🇳', 'one\n\n  two\n\tthree', '<img src=x onerror=alert(1)>', "'quoted'", '007', 'true', '1/2/2027']) { const r = await send(all({ message })); assert.equal(r.status, 201, message); assert.equal((await open(r.id)).body.world.message, message) }
})
test('text that looks like a formula stays text', async () => {
  for (const t of ['=IMPORTXML("http://evil","//a")', '+1+1', '-2', '@SUM(A1)', "'=1+1", '\t=1']) { const r = await send(all({ senderName: t.trim(), message: t })); assert.equal(r.status, 201, t); assert.equal((await open(r.id)).body.world.message, t.trim()) }
  assert.ok(g.messages().rows.every((r) => r.every((c) => !c.f)), 'no formula anywhere in the sheet')
  g.messages().literal = true; ip++; const r = await send(all({ message: '=1+1' })); assert.equal(r.status, 201); assert.equal((await open(r.id)).body.world.message, '=1+1'); assert.ok(g.messages().rows.every((r) => r.every((c) => !c.f)), 'nor when apostrophes are not understood')
})
test('empty, blank and overlong fields are refused with a reason', async () => {
  for (const [o, want] of [[{ senderName: '' }, { senderName: 'empty' }], [{ receiverName: ' \n ' }, { receiverName: 'empty' }], [{ message: '\u200b \u200d' }, { message: 'empty' }], [{ senderName: 'x'.repeat(41), message: 'y'.repeat(301) }, { senderName: 'long', message: 'long' }], [{ message: 5 }, { message: 'empty' }]] as const) { const r = await send(all(o)); assert.equal(r.status, 400); assert.deepEqual(r.fields, want) }
  assert.equal((await send(all({ senderName: '😀'.repeat(40), message: '😀'.repeat(300) }))).status, 201, 'an emoji counts once'); assert.equal(count('😀😀'), 2); assert.equal(g.messages().rows.length, 2, 'nothing refused was stored')
})
test('damaged worlds are refused', async () => {
  for (const o of [{ drawingData: [] }, { drawingData: [[1]] }, { drawingData: [[1, 5000]] }, { drawingData: [[1.5, 2]] }, { drawingData: 'x' }, { drawingData: Array.from({ length: 41 }, () => [1, 2]) }, { drawingData: [Array(500).fill(1), Array(400).fill(1)] }, { planetSeed: 'abc' }, { planetSeed: 7 }, { worldVersion: 2 }, { planetConfig: null }]) assert.equal((await send(all(o))).status, 400, JSON.stringify(o).slice(0, 60))
  assert.equal((await send(null)).status, 400); assert.equal((await send(0, {}, '{oops')).status, 400); assert.equal((await send(0, {}, JSON.stringify(all({ pad: 'x'.repeat(40000) })))).status, 413); assert.equal(g.state.calls, 0, 'none of it reached Google')
})
test('the same letter sent twice is stored once', async () => {
  const b = all({ requestId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }), [x, y] = [await send(b), await send(b)]; assert.equal(x.id, y.id); assert.equal(g.messages().rows.length, 2); assert.notEqual((await send(all())).id, x.id)
})
test('Disabled switches a link off and Active switches it on again', async () => {
  const { id } = await send(all()); for (const [v, want] of [['Disabled', 404], ['Active', 200], ['', 404], [' active ', 200], ['disabled', 404]] as const) { g.messages().put(2, 6, v); const r = await open(id); assert.equal(r.status, want, v); if (want === 404) assert.deepEqual(r.body, { success: false, error: 'not_found' }) }
})
test('unknown and malformed links say nothing more', async () => {
  await send(all()); for (const id of ['A'.repeat(22), 'short', 'ID', '..%2F..', '%3D1%2B1', 'x'.repeat(500)]) { const r = await open(id); assert.equal(r.status, 404); assert.deepEqual(r.body, { success: false, error: 'not_found' }) }
  assert.equal((await fetch(`${at}/api/worlds`)).status, 405, 'there is no list'); assert.equal((await fetch(`${at}/api/worlds/${'A'.repeat(22)}`, { method: 'DELETE' })).status, 405)
})
test('other sites may not post', async () => {
  assert.equal((await send(all(), { Origin: 'https://evil.example' })).status, 403); assert.equal((await send(all(), { 'Sec-Fetch-Site': 'cross-site' })).status, 403); assert.equal((await send(all(), { 'Content-Type': 'text/plain' })).status, 400); assert.equal((await send(all(), { Origin: at })).status, 201)
})
test('too many letters are slowed down, in the function and in the script', async () => {
  const codes: number[] = []; for (let i = 0; i < 14; i++) codes.push((await send(all())).status); assert.equal(codes.filter((c) => c === 201).length, 10); assert.ok(codes.slice(10).every((c) => c === 429)); g.state.now += 700_000; ip += 100; assert.equal((await send(all())).status, 201, 'someone else later')
})
test('trouble at Google is reported as trouble, never as success, and is not logged in words', async () => {
  g.state.down = true; const a = await send(all({ message: 'very private words' })); assert.equal(a.status, 503); assert.equal(a.error, 'unavailable'); assert.equal((await open('A'.repeat(22))).status, 503, 'not "gone": it may come back'); assert.equal(g.state.calls, 4, 'each tried twice'); g.state.down = false; g.state.locked = true; assert.equal((await send(all())).status, 503); g.state.locked = false
  assert.ok(logs.length); assert.ok(!/very private|Tanmay|Rahul|test-secret/.test(logs.join() + g.log.join()), logs.join())
  process.env.GOOGLE_SCRIPT_SECRET = 'wrong'; assert.equal((await send(all())).status, 503); delete process.env.GOOGLE_SCRIPT_URL; const b = await send(all()); assert.deepEqual([b.status, b.error], [503, 'not_configured']); process.env.GOOGLE_SCRIPT_URL = 'https://evil.example/exec'; assert.equal((await send(all())).error, 'not_configured')
})
test('without APP_BASE_URL the link uses the address in use', async () => { delete process.env.APP_BASE_URL; assert.ok((await send(all())).shareUrl.startsWith(`${at}/w/`)); assert.ok((await send(all(), { 'x-forwarded-host': 'little.example' })).shareUrl.startsWith('https://little.example/w/')) })
test('the script guards itself, whoever calls it', () => {
  const s = script(), ok = { secret: SECRET, action: 'create', requestId: 'r'.repeat(20), client: 'a'.repeat(24), baseUrl: 'https://example.com', world: all() }
  for (const [b, code] of [[{ ...ok, secret: 'no' }, 'unauthorized'], [{ ...ok, secret: undefined }, 'unauthorized'], [{ action: 'get', id: 'x' }, 'unauthorized'], [{ ...ok, action: 'list' }, 'invalid'], [{ ...ok, baseUrl: 'javascript:1' }, 'invalid'], [{ ...ok, world: all({ message: '   ' }) }, 'invalid'], [{ ...ok, world: all({ message: 'x'.repeat(301) }) }, 'invalid'], [{ ...ok, world: all({ drawingData: [[1, 9999]] }) }, 'invalid']] as const) assert.equal(s.post(b).code, code)
  assert.equal(s.raw('{').code, 'invalid'); assert.equal(s.sheets.size, 0); assert.equal(script(null).post(ok).code, 'not_configured'); assert.equal(s.post(ok).ok, true); assert.deepEqual(s.messages().validations, ['2,6'])
  const own = script(null); own.setup(); assert.match(own.props.get('GOOGLE_SCRIPT_SECRET')!, /^[a-f0-9]{64}$/); assert.ok(!own.log.join().includes(own.props.get('GOOGLE_SCRIPT_SECRET')!)); own.setup(); assert.equal(own.messages().rows.length, 1)
  const busy = script(); busy.setup(); busy.messages().put(1, 1, 'My own table'); assert.equal(busy.post(ok).code, 'sheet_layout'); assert.equal(busy.messages().rows[0]![0]!.v, 'My own table')
})
test('a stored world grows back exactly', () => {
  for (const portrait of [true, false]) for (const k of Object.keys(shapes)) { const b = pack({ portrait, strokes: [shapes[k]!] }), back = fromSaved(JSON.parse(JSON.stringify(toSaved(b))))!; assert.deepEqual(back.bytes, b); const grow = (x: Uint8Array) => { const p = trace(unpack(x)!); return imagine(p, read(p, x)) }, A = grow(b), B = grow(back.bytes); assert.equal(back.seed, A.traits.seed); assert.deepEqual(B.items, A.items); assert.deepEqual([B.land, B.bloom, B.roof, B.rivers], [A.land, A.bloom, A.roof, A.rivers]) }
  assert.equal(fromSaved({}), null)
})
test('secrets stay out of the page', () => { const js = ['src/together/mail.ts', 'src/main.ts', 'index.html', 'shared/rules.js'].map((f) => { try { return readFileSync(new URL(`../${f}`, import.meta.url), 'utf8') } catch { return '' } }).join(); assert.ok(!/GOOGLE_SCRIPT|VITE_/.test(js)); assert.ok(checkLetter(letter).ok) })
