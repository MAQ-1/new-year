// The envelope and the cards, from a shared starting point. node tests/letter.mjs <out> <w>x<h> ...
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { shapes } from './shapes.ts'
const [out, ...sizes] = process.argv.slice(2), url = process.env.URL_ ?? 'http://localhost:5230/'; mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
await Promise.all(sizes.map(async (z) => {
  const [w, h] = z.split('x').map(Number), phone = w < 700, ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone, acceptDownloads: true }), p = await ctx.newPage(); p.on('pageerror', (e) => console.log(e.stack))
  await p.goto(url + '?dev'); await p.waitForFunction(() => window.ready); await p.waitForTimeout(800); await p.screenshot({ path: `${out}/${w}-desk.png` })
  await p.evaluate(async (s) => { const a = window.app; a.debug.draw([s]); a.debug.at('end'); a.arrive(); a.debug.at('end', 5) ; a.film.act = null; a.act('idle') }, shapes.loops); await p.waitForTimeout(200)
  // step the letter by hand so every picture is an exact moment
  await p.evaluate(() => { const a = window.app; a.ui.panel(true); a.state = 'letter'; const v = a.pip.group.localToWorld(new window.THREE.Vector3(0.42, 0.72, 0.15)); a.letter.open(v, a.ui.letterBox(), () => {}, () => {}); a.letter.tl.pause() })
  for (const t of [0.35, 0.8, 1.25, 1.6, 1.85, 2.1, 2.4]) { await p.evaluate((t) => { window.app.letter.tl.time(t, true); window.app.advance(0) }, t); await p.waitForTimeout(60); await p.screenshot({ path: `${out}/${w}-letter-${t}.png` }) }
  if (phone) for (const f of ['story', 'square', 'wide']) { const u = await p.evaluate(async (f) => { window.app.letter.g.visible = false; const b = await window.app.card(f); return await new Promise((r) => { const x = new FileReader(); x.onload = () => r(x.result); x.readAsDataURL(b) }) }, f); (await import('node:fs')).writeFileSync(`${out}/card-${f}.png`, Buffer.from(u.split(',')[1], 'base64')) }
  await ctx.close()
})); await b.close()
