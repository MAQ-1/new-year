// Pictures of a guest's visit at chosen moments, several screens at once. Needs the pretend Google: see README.
// node tests/pair.mjs <out-dir> '<sender shape>+<guest shape>:<w>x<h>:<moment>,...'   moments: hello, desk, a number (seconds into the meeting), last, letter, card
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { shapes } from './shapes.ts'
import { pack, toSaved } from '../src/draw/path.ts'
const [out, ...jobs] = process.argv.slice(2), url = process.env.URL_ ?? 'http://localhost:5230/'; mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const wide = (s) => s.map((p) => ({ x: p.x * 1.33, y: p.y * 0.75 }))
await Promise.all(jobs.map(async (j) => {
  const [pair, size, list] = j.split(':'), [one, two] = pair.split('+'), [w, h] = size.split('x').map(Number), phone = w < 700, tag = `${pair.replace('+', '-')}-${w}`
  const words = { senderName: process.env.FROM ?? 'Tanmay', receiverName: process.env.TO ?? 'Rahul', message: process.env.MSG ?? 'Happy New Year bhai!\n\nThank you for every late night call, every bad joke and every cup of chai. 😄\nनया साल मुबारक हो!' }
  const r = await fetch(url + 'api/worlds', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': `t${Math.random()}` }, body: JSON.stringify({ ...words, ...toSaved(pack({ portrait: true, strokes: [shapes[one]] })) }) }), a = await r.json(); if (!a.success) return console.log(tag, r.status, a)
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone }), p = await ctx.newPage()
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text())) console.log(`[${tag}] ${m.type()}: ${m.text().slice(0, 900)}`) }); p.on('pageerror', (e) => console.log(`[${tag}] ${e.stack}`))
  await p.goto(`${url}w/${a.id}?dev`); await p.waitForFunction(() => window.ready, null, { timeout: 25000 }).catch(() => console.log(`[${tag}] never became ready`)); await p.waitForTimeout(900)
  let met = false; const snap = (n) => p.screenshot({ path: `${out}/${tag}-${n}.png` })
  for (const m of list.split(',')) {
    if (m === 'hello') { await snap(m); continue }
    if (await p.evaluate(() => window.app.state) === 'hello') { await p.click('#mine'); await p.waitForFunction(() => window.app.state === 'desk'); await p.waitForTimeout(700) }
    if (m === 'desk') { await p.waitForTimeout(900); await snap(m); continue }
    if (!met) { met = true; await p.evaluate(async (s) => { const a = window.app; a.debug.draw([s]); a.debug.at('plant+2.9'); a.frozen = false; while (a.state !== 'meet') await new Promise((r) => setTimeout(r, 20)); a.frozen = true }, w / h < 0.95 ? shapes[two] : wide(shapes[two])) }
    if (+m >= 0) { const e = await p.evaluate(([t, face]) => { const a = window.app; try { const n = Math.round((t - a.meeting.t) * 60); for (let i = 0; i < n; i++) { window.U.uTime.value += 1 / 60; a.meeting.update(1 / 60) } a.advance(0); if (face) { Object.assign(a.stage.shot, a.meeting.shot('face')); a.stage.render() } } catch (e) { return e.stack } }, [+m, !!process.env.FACE]); if (e) console.log(tag, m, e); await p.waitForTimeout(250); await snap(String(m).padStart(5, '0')); continue }
    await p.evaluate(() => { window.app.frozen = false; if (window.app.meeting.t < 12) { window.app.meeting.seek(12) } }); await p.waitForFunction(() => document.querySelector('#theirs.on') || window.app.state === 'together', null, { timeout: 12000 })
    if (m === 'letter') { await p.waitForTimeout(700); await snap(m); continue }
    if (await p.$('#theirs.on')) { await p.click('#xtheirs'); await p.waitForFunction(() => window.app.state === 'together'); await p.waitForTimeout(1200) }
    if (m === 'last') await snap(m)
    if (m === 'card') { await p.click('#keepours'); await p.waitForFunction(() => document.querySelector('.shot img')?.naturalWidth > 0, null, { timeout: 15000 }); await p.waitForTimeout(300); await snap(m); const b = await p.evaluate(async () => [...new Uint8Array(await (await fetch(document.querySelector('.shot img').src)).arrayBuffer())]); writeFileSync(`${out}/${tag}-story.png`, Buffer.from(b)); await p.click('#keep .x') }
  }
  await ctx.close()
}))
await browser.close()
