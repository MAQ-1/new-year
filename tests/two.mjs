// Acceptance tests for sent worlds, with real input. Needs the pretend Google and a site pointed at it (see README).
// node tests/two.mjs [group ...]     groups are independent and can run side by side. OUT=<dir> also keeps pictures.
import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { shapes } from './shapes.ts'
import { pack, toSaved, unpack, trace, read } from '../src/draw/path.ts'
import { imagine } from '../src/world/layout.ts'
import { MESSAGE } from '../src/ui/message.ts'
const url = process.env.URL_ ?? 'http://localhost:5230/', google = process.env.GOOGLE ?? 'http://127.0.0.1:5299/control', out = process.env.OUT, only = process.argv.slice(2); if (out) mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0, good = 0; const ok = (v, what) => { v ? good++ : bad++; if (!v) console.log('  FAIL', what); return v }
const open = async (w, h, path = '', o = {}) => {
  const phone = w < 700, { share, ...rest } = o, c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...rest }), p = await c.newPage(); p.setDefaultTimeout(9000); p.errors = []; p.outside = []; p.api = []
  await p.addInitScript((share) => { Object.defineProperty(navigator, 'share', { configurable: true, value: share ? async (d) => { window.shared = d } : undefined }) }, share)
  // every visitor in these tests is someone else, so the real limits stay switched on
  const who = `t${Math.random()}`; await p.route('**/api/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-real-ip': who } }))
  p.on('console', (m) => { if (m.type() === 'error' && !/status of (404|503|429)/.test(m.text())) p.errors.push(m.text().slice(0, 300)) }); p.on('pageerror', (e) => p.errors.push(String(e.stack).slice(0, 400)))
  p.on('request', (r) => { const u = r.url(); if (/^(data|blob):/.test(u)) return; if (new URL(u).host !== new URL(url).host) p.outside.push(u); if (u.includes('/api/')) p.api.push(r) })
  await p.goto(`${url}${path}?dev`); return p
}
const ready = (p) => p.waitForFunction(() => window.ready, null, { timeout: 25000 }), state = (p, s, t = 25000) => p.waitForFunction((s) => window.app.state === s, s, { timeout: t }), snap = (p, n) => (out ? p.screenshot({ path: `${out}/${n}.png` }) : null)
const fit = (s, p) => (p.viewportSize().width / p.viewportSize().height < 0.95 ? s : s.map((q) => ({ x: q.x * 1.33, y: q.y * 0.75 })))
const world = async (p, s = shapes.wave) => { await ready(p); await p.evaluate(async (s) => { const a = window.app; a.debug.draw([s]); a.debug.at('end-0.05'); a.frozen = false }, fit(s, p)); await state(p, 'world') }
const letter = { senderName: 'Tanmay', receiverName: 'राहुल 😊', message: 'Bhai, एक और साल!\n\n  =IMPORTXML("x")\n<img src=x onerror="window.pwned=1"> ❤️' }
const fill = async (p, l = letter) => { for (const k of Object.keys(l)) await p.fill(`#post [name=${k}]`, l[k]) }
const make = async (l = letter, s = shapes.loops) => { const saved = toSaved(pack({ portrait: true, strokes: [s] })), r = await fetch(`${url}api/worlds`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': `m${Math.random()}` }, body: JSON.stringify({ ...l, ...saved }) }); return { ...(await r.json()), saved } }
/** The way to a letter for someone else: Share, then Send someone my world. */
const personal = async (p) => { await p.click('#share'); await p.click('#someone') }
const control = async (o = {}) => (await fetch(google, { method: 'POST', body: JSON.stringify(o) })).json()
const inside = (p, sel) => p.evaluate((sel) => sel.map((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return { s, ok: r.width > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, tall: r.height } }).concat({ s: 'sideways', ok: document.documentElement.scrollWidth <= innerWidth, tall: 99 }), sel)
const fits = async (p, sel, n) => { for (const r of await inside(p, sel)) { ok(r.ok, `${n}: ${r.s} on screen`); ok(r.tall >= 39, `${n}: ${r.s} big enough to touch (${r.tall})`) } }

const sending = async (w, h) => {
  const n = `${w}x${h}`, p = await open(w, h, '', { share: true }); await world(p); await p.waitForTimeout(1200); await fits(p, ['#send', '#open', '#save', '#share', '#again'], n); await snap(p, `send-${w}-1-world`)
  ok(!p.api.length, `${n}: nothing is uploaded before sending`)
  await personal(p); if (out) { await p.waitForTimeout(420); await snap(p, `send-${w}-2-pack`); await p.waitForTimeout(900); await snap(p, `send-${w}-3-throw`) }
  await p.waitForSelector('#post.on', { timeout: 9000 }); await p.waitForTimeout(700); await snap(p, `send-${w}-4-form`); ok((await p.innerText('#post')).includes('Your message is stored and can be viewed by the site owner. Anyone with the link can read it.'), `${n}: privacy notice`)
  await p.click('#post [type=submit]'); ok(await p.locator('#post [aria-invalid=true]').count() === 3 && !p.api.length, `${n}: empty letter is held back`)
  await fill(p); ok(await p.innerText('#left') === `${[...letter.message].length} / 300`, `${n}: counter counts characters`); await snap(p, `send-${w}-5-written`)
  await p.locator('#post [type=submit]').scrollIntoViewIfNeeded(); await p.evaluate(() => { const f = document.querySelector('#post form'); f.requestSubmit(); f.requestSubmit(); f.requestSubmit() }); if (out) { await p.waitForTimeout(1500); await snap(p, `send-${w}-6-seal`) }
  await state(p, 'sent'); await p.waitForTimeout(1500); ok(p.api.length === 1, `${n}: three presses, one letter`); await fits(p, ['#copylink', '#whatsapp', '#native', '#unsent'], `${n} sent`); await snap(p, `send-${w}-7-sent`)
  const link = await p.inputValue('#link'), id = link.split('/').pop(); ok(new RegExp(`^${new URL(url).origin}/w/[A-Za-z0-9]{22}$`).test(link), `${n}: link ${link}`)
  await p.click('#copylink'); ok(await p.evaluate(() => navigator.clipboard.readText()) === link, `${n}: copied`); ok(await p.getAttribute('#whatsapp', 'href') === `https://wa.me/?text=${encodeURIComponent(`I made a little world for you. 🌍\nOpen this when you have a moment ❤️\n${link}`)}`, `${n}: WhatsApp text`)
  await p.click('#native'); ok(await p.evaluate(() => window.shared?.url) === link, `${n}: native share`)
  const row = (await control()).find((r) => r[0] === id); ok(row && row[1] === letter.senderName && row[2] === letter.receiverName && row[3] === letter.message && row[5] === 'Active' && row[9] === link, `${n}: the row is in the sheet`)
  await p.waitForTimeout(300); await p.click('#unsent'); await state(p, 'world', 6000); await personal(p); await p.waitForSelector('#post.on', { timeout: 9000 }); ok(await p.inputValue('#post [name=senderName]') === letter.senderName && await p.inputValue('#post [name=message]') === '', `${n}: ready for the next person`); await p.keyboard.press('Escape'); await state(p, 'world', 9000)
  ok(!p.errors.length, `${n}: console ${p.errors}`); ok(!p.outside.length, `${n}: stays on the site ${p.outside}`); await p.context().close(); return link
}
const visiting = async (w, h) => {
  const n = `${w}x${h}`, sent = await make(), p = await open(w, h, `w/${sent.id}`); await state(p, 'hello'); await ready(p); await p.waitForTimeout(900); await snap(p, `visit-${w}-1-hello`)
  ok(await p.innerText('#hello h2') === `Hey, ${letter.receiverName}!` && await p.innerText('#hello .says') === 'Tanmay saved a little space for you in their world.', `${n}: greeted by name`); await fits(p, ['#mine'], n)
  const bytes = pack({ portrait: true, strokes: [shapes.loops] }), t = trace(unpack(bytes)), want = JSON.stringify(imagine(t, read(t, bytes)).items.map((i) => [i.kind, i.size])); ok(await p.evaluate(() => JSON.stringify(window.app.globe.world.items.map((i) => [i.kind, i.size]))) === want, `${n}: the sender’s world is the same world`)
  await p.reload(); await state(p, 'hello'); await ready(p); ok(true, `${n}: survives a refresh`)
  await p.click('#mine'); await state(p, 'desk'); await p.waitForTimeout(900); ok(await p.evaluate(() => !window.app.globe.group.visible && !document.querySelector('#hello.on')), `${n}: a clean desk`)
  // the guest draws with a real pointer, then the film plays by hand-driven clock
  const pts = await p.evaluate((s) => { const a = window.app, V = window.THREE.Vector3; a.stage.aim(); return s.map((q) => { const v = new V(q.x, 0.013, -q.y).project(a.stage.camera); return [(v.x + 1) / 2 * a.stage.w, (1 - v.y) / 2 * a.stage.h] }) }, fit(shapes.heart, p)); await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.filter((_, i) => i % 3 === 0)) await p.mouse.move(...q); await p.mouse.up(); await p.click('#go'); await state(p, 'film')
  const r = await p.evaluate(async () => {
    const a = window.app, bad = [], c = new window.THREE.Vector3(); let k = 0; a.frozen = true; a.film.seek(a.film.mark.plant + 1); const marks = {}
    while (a.state !== 'theirs' && k++ < 1400) {
      a.advance(1 / 60); const m = a.meeting; if (m) { const A = a.host.group.position, B = a.pip.group.position; if (![A.x, A.y, B.x, B.y, a.stage.shot.dist].every(Number.isFinite)) bad.push(m.t); if (m.t > 5.1 && m.t < 5.13) marks.unfold = m.span.mesh.visible; if (m.t > 7.8 && m.t < 7.83) marks.hug = [A.distanceTo(B), A.y - B.y]; if (m.t > 1 && !marks.seen) marks.seen = [a.globe.group.position.x, a.film.globe.position.x] }
      if (m && [1.7, 4.2, 5.2, 6.4, 7.9].some((x) => m.t >= x && m.t < x + 1 / 60)) { a.stage.aim(); marks[`p${m.t.toFixed(1)}`] = [a.host, a.pip].map((x) => { c.copy(x.group.position); c.y += 0.25; c.project(a.stage.camera); return [c.x, c.y] }).flat().every((v) => Math.abs(v) < 0.97) }
      if (k % 40 === 0) await new Promise((r) => setTimeout(r))
    } a.frozen = false; return { state: a.state, bad, marks, k, calm: a.meeting?.t }
  })
  ok(r.state === 'theirs' && !r.bad.length, `${n}: plays to the letter ${JSON.stringify(r)}`); ok(r.marks.seen[0] < 0 && r.marks.seen[1] > 0, `${n}: sender left, guest right`); ok(r.marks.unfold, `${n}: the bridge unfolds`); ok(r.marks.hug[0] < 0.26 && Math.abs(r.marks.hug[1]) < 0.03, `${n}: they hug on level ground ${r.marks.hug}`); for (const k of Object.keys(r.marks).filter((k) => k[0] === 'p')) ok(r.marks[k], `${n}: both in the picture at ${k.slice(1)} s`)
  await p.waitForSelector('#theirs.on', { timeout: 9000 }); await p.waitForTimeout(600); await snap(p, `visit-${w}-2-letter`)
  const text = await p.evaluate(() => [...document.querySelectorAll('#theirs article p')].map((e) => e.textContent)); ok(JSON.stringify(text) === JSON.stringify([`Dear ${letter.receiverName},`, letter.message, 'Happy New Year 2027! ❤️', `— ${letter.senderName}`]), `${n}: the letter is exact ${JSON.stringify(text)}`); ok(await p.evaluate(() => !window.pwned && !document.querySelector('#theirs article img')), `${n}: the message is text, not markup`)
  await p.locator('#closetheirs').scrollIntoViewIfNeeded(); await p.click('#closetheirs'); await state(p, 'together', 6000); await p.waitForTimeout(1200); await fits(p, ['#keepours', '#readagain', '#another', '#original'], `${n} last`); await snap(p, `visit-${w}-3-last`)
  await p.click('#readagain'); await p.waitForSelector('#theirs.on', { timeout: 9000 }); await p.keyboard.press('Escape'); await state(p, 'together', 6000)
  await p.click('#original'); await p.waitForSelector('#letter.on', { timeout: 9000 }); ok(await p.evaluate(() => document.querySelectorAll('#letter article p').length) === MESSAGE.length, `${n}: the original letter is still there`); await p.click('#close'); await state(p, 'together', 9000)
  await p.click('#keepours'); await p.waitForFunction(() => document.querySelector('#keep .main .tagbtn'), null, { timeout: 15000 }); const d = p.waitForEvent('download'); await p.click('#keep .main .tagbtn'); const path = await (await d).path(), file = readFileSync(path); ok(file.readUInt32BE(16) === 1080 && file.readUInt32BE(20) === 1920 && file.length > 200000, `${n}: postcard is 1080x1920`); if (out) await (await d).saveAs(`${out}/visit-${w}-4-card.png`)
  const s = await p.evaluate(() => { const c = window.app.stage.renderer.domElement; return Math.abs(c.width - innerWidth * window.app.stage.ratio) }); ok(s < 2, `${n}: screen size restored`); await p.click('#keep .x'); ok(!p.errors.length, `${n}: console ${p.errors}`); ok(!p.outside.length, `${n}: stays on the site ${p.outside}`)
  await p.click('#another'); await p.waitForURL((u) => u.pathname === '/'); ok(true, `${n}: a fresh page for the next world`); await p.context().close()
}
/** A few words for the owner: into their own worksheet, and nothing that could be opened by anyone. */
const noting = async (w, h) => {
  const n = `note ${w}x${h}`, p = await open(w, h, '', { share: true }), words = { senderName: w < 700 ? '' : 'Asha 😊', message: `तुम्हारे लिए ❤️ ${w} ${Date.now()}\n=1+1 <b>` }; await world(p); await p.waitForTimeout(1200); await fits(p, ['#send', '#open', '#save', '#share', '#again'], n); ok(await p.innerText('#send') === 'Leave a little piece of you', `${n}: button`); await snap(p, `note-${w}-1-world`)
  await p.click('#send'); await p.waitForSelector('#note.on', { timeout: 9000 }); await p.waitForTimeout(700); await snap(p, `note-${w}-2-form`)
  ok((await p.innerText('#notetitle')) === 'I made this little world for you.\nMaybe you could leave a little piece of yours with me, too. ❤️', `${n}: introduction`); ok(await p.locator('#note input, #note textarea').count() === 2 && !await p.$('#note [name=receiverName]'), `${n}: two fields, no receiver`); ok(await p.innerText('#note [type=submit]') === 'Seal & Send', `${n}: submit label`)
  const press = async () => { await p.locator('#note [type=submit]').scrollIntoViewIfNeeded(); await p.click('#note [type=submit]') }
  await press(); ok(await p.getAttribute('#note textarea', 'aria-invalid') === 'true' && await p.getAttribute('#note input', 'aria-invalid') === 'false' && !p.api.length, `${n}: only the message is required`)
  await p.fill('#note textarea', 'x'.repeat(301)); await press(); ok((await p.innerText('#n2')).includes('300') && await p.innerText('#noteleft') === '301 / 300' && !p.api.length, `${n}: 300 at most`)
  await p.fill('#note input', words.senderName); await p.fill('#note textarea', words.message)
  if (w < 700) { let down = true; await p.route('**/api/notes', (r) => (down ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"error":"unavailable"}' }) : r.fallback())); await press(); await p.waitForSelector('#note:not(.on)', { state: 'attached' }); await p.waitForSelector('#note.on', { timeout: 9000 }); ok((await p.innerText('#note .sorry')).includes('still here') && await p.inputValue('#note textarea') === words.message && !await p.$('#kept.on'), `${n}: trouble keeps the words and never says thank you`); down = false; await p.waitForFunction(() => !window.app.busy); p.api.length = 0 }
  await p.locator('#note [type=submit]').scrollIntoViewIfNeeded(); await p.evaluate(() => { const f = document.querySelector('#note form'); f.requestSubmit(); f.requestSubmit() }); await state(p, 'sent'); await p.waitForTimeout(1500); await snap(p, `note-${w}-3-kept`)
  ok(p.api.length === 1 && new URL(p.api[0].url()).pathname === '/api/notes', `${n}: one request, to the private address`); ok((await p.innerText('#kept')).replace(/\s*\n+/g, '\n').startsWith('A little piece of you is now part of my world.\nThank you for being here. ❤️'), `${n}: thank you`); await fits(p, ['#kept h2', '#unkept'], n); ok(!await p.$('#sent.on') && !/\/w\//.test(await (await p.api[0].response()).text()), `${n}: no link`)
  const rows = await control({ notes: true }); ok(rows.filter((r) => r[1] === (words.senderName || 'Anonymous') && r[2] === words.message).length === 1, `${n}: one row in the sheet, exactly as written`); ok(!(await control()).some((r) => r[3] === words.message), `${n}: not among the sent worlds`)
  await p.click('#unkept'); await state(p, 'world', 6000); ok(await p.evaluate(() => document.activeElement.id) === 'send', `${n}: back where it began`); await p.click('#send'); await p.waitForSelector('#note.on', { timeout: 9000 }); ok(await p.inputValue('#note textarea') === '', `${n}: an empty page again`); await p.keyboard.press('Escape'); await state(p, 'world', 9000); ok(p.errors.every((e) => /503/.test(e)), `${n}: console ${p.errors}`); ok(!p.outside.length, `${n}: stays on the site`); await p.context().close()
}
const groups = {
  note390: () => noting(390, 844), note1440: () => noting(1440, 900),
  send390: () => sending(390, 844), send768: () => sending(768, 1024), send1440: () => sending(1440, 900), visit390: () => visiting(390, 844), visit768: () => visiting(768, 1024), visit1440: () => visiting(1440, 900),
  /** The longest letter anyone may write, on the smallest and flattest screens. */
  async small() {
    const l = { senderName: 'अ'.repeat(40), receiverName: 'W'.repeat(40), message: 'लंबा संदेश 😀 '.repeat(20).trim() }
    for (const [w, h] of [[320, 568], [844, 390]]) { const n = `${w}x${h}`, p = await open(w, h); await world(p); await p.waitForTimeout(1200); await fits(p, ['#send', '#open', '#save', '#share', '#again'], n); await personal(p); await p.waitForSelector('#post.on', { timeout: 9000 }); await fill(p, l); await p.locator('#post [type=submit]').scrollIntoViewIfNeeded(); await p.click('#post [type=submit]'); await state(p, 'sent'); await p.waitForTimeout(1400); await fits(p, ['#copylink', '#whatsapp', '#unsent'], `${n} sent`); await snap(p, `small-${w}-sent`); const link = await p.inputValue('#link'); await p.context().close(); const q = await open(w, h, new URL(link).pathname.slice(1)); await state(q, 'hello'); await q.waitForTimeout(900); await fits(q, ['#mine', '#hello h2'], `${n} hello`); await snap(q, `small-${w}-hello`); ok(!q.errors.length && !p.errors.length, `${n}: console ${q.errors}${p.errors}`); await q.context().close() }
  },
  /** Trouble on the way never loses a word and never looks like success. */
  async trouble() {
    const p = await open(390, 844); await world(p); let mode = 'down', ids = []; await p.route('**/api/worlds', async (r) => { ids.push(JSON.parse(r.request().postData()).requestId); if (mode === 'down') return r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"error":"unavailable"}' }); if (mode === 'offline') return r.abort(); return r.fallback() })
    await personal(p); await p.waitForSelector('#post.on', { timeout: 9000 }); await fill(p)
    for (mode of ['down', 'offline']) { await p.locator('#post [type=submit]').scrollIntoViewIfNeeded(); await p.click('#post [type=submit]'); await p.waitForSelector('#post:not(.on)', { state: 'attached' }); await p.waitForSelector('#post.on', { timeout: 9000 }); ok((await p.innerText('.sorry')).includes('Your words are still here'), `${mode}: says so`); ok(await p.inputValue('#post [name=message]') === letter.message && await p.inputValue('#post [name=receiverName]') === letter.receiverName, `${mode}: words kept`); ok(!await p.$('#sent.on'), `${mode}: no false success`); await snap(p, `trouble-${mode}`); await p.waitForFunction(() => !window.app.busy) }
    mode = 'fine'; await p.click('#post [type=submit]'); await state(p, 'sent'); ok(ids.length === 3 && new Set(ids).size === 1, 'trying again keeps the same number'); ok(p.errors.every((e) => /Failed to load/.test(e)), `console ${p.errors}`); await p.context().close()
  },
  /** Links that lead nowhere, and the owner's switch. */
  async links() {
    const { id } = await make(), rows = await control(), at = rows.findIndex((r) => r[0] === id) + 1, gone = async (path, w = 390, h = 844) => { const p = await open(w, h, path); await p.waitForSelector('#gone.on', { timeout: 20000 }); const t = await p.innerText('#gone'); await snap(p, `gone-${w}`); const r = [t, await p.isVisible('#retry')]; await p.click('#gone a'); await p.waitForURL((u) => u.pathname === '/'); await p.waitForFunction(() => document.querySelector('canvas') && !document.querySelector('#gone.on'), null, { timeout: 25000 }); ok(!p.errors.length, `console ${p.errors}`); await p.context().close(); return r }
    for (const path of ['w/' + 'A'.repeat(22), 'w/nope', 'w/']) { const [t, retry] = await gone(path); ok(t.includes('This little world is no longer available.') && t.includes('Create your own world') && !retry, `${path}: ${t}`) }
    await control({ status: [at, 'Disabled'] }); ok((await gone(`w/${id}`, 1440, 900))[0].includes('no longer available'), 'switched off'); await control({ status: [at, 'Active'] }); const p = await open(390, 844, `w/${id}`); await state(p, 'hello'); ok(true, 'switched on again'); await p.context().close()
    const q = await b.newPage(); await q.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"error":"unavailable"}' })); await q.goto(`${url}w/${id}`); await q.waitForSelector('#gone.on', { timeout: 20000 }); ok((await q.innerText('#gone')).includes('couldn’t be reached') && await q.isVisible('#retry'), 'trouble is not called gone'); await q.close()
  },
  /** Skipping, asking for less motion, turning the phone, and tapping the page instead of drawing. */
  async ways() {
    const { id } = await make(), go = async (o) => { const p = await open(390, 844, `w/${id}`, o); await state(p, 'hello'); await ready(p); await p.click('#mine'); await state(p, 'desk'); await p.evaluate((s) => { const a = window.app; a.debug.draw([s]); a.debug.at('plant+2.8'); a.frozen = false }, shapes.zigzag); await state(p, 'meet'); return p }
    const p = await go({}); await p.waitForTimeout(1700); await p.click('#skip', { timeout: 8000 }); await p.waitForFunction(() => window.app.meeting.t > 7.4, null, { timeout: 3000 }); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(500); ok(await p.evaluate(() => { const a = window.app; return a.globe.group.position.y.toFixed(1) === a.film.globe.position.y.toFixed(1) }), 'turned sideways, the worlds stand side by side'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForSelector('#theirs.on', { timeout: 15000 }); ok(!p.errors.length, `console ${p.errors}`); await p.context().close()
    const q = await go({ reducedMotion: 'reduce' }); ok(await q.evaluate(() => window.app.meeting.t > 7), 'less motion: straight to the meeting'); await q.waitForSelector('#theirs.on', { timeout: 15000 }); await q.context().close()
  },
}
const list = only.length ? only : Object.keys(groups)
for (const g of list) { const t = Date.now(); await groups[g]().catch((e) => ok(false, `${g} stopped: ${e.message.slice(0, 600)}`)); console.log(`${g} ${((Date.now() - t) / 1000).toFixed(1)}s`) }
console.log(`${good} passed, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0)
