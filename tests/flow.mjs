// Goes through the whole thing the way a visitor does, with real pointer input, taking pictures on the way.
// node tests/flow.mjs <out-dir> <w>x<h> [...]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [out, ...sizes] = process.argv.slice(2), url = process.env.URL_ ?? 'http://localhost:5230/'; mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
await Promise.all(sizes.map(async (z) => {
  const [w, h] = z.split('x').map(Number), phone = w < 700, ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone, acceptDownloads: true }), p = await ctx.newPage(), t0 = Date.now()
  const log = (...a) => console.log(`[${w}]`, `${((Date.now() - t0) / 1000).toFixed(1)}s`, ...a), snap = (n) => p.screenshot({ path: `${out}/${w}-${n}.png` })
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) log(m.type(), m.text().slice(0, 400)) }); p.on('pageerror', (e) => log(e.stack))
  await p.goto(url + '?dev'); await p.waitForFunction(() => window.ready); await p.waitForTimeout(1300); await snap('00-desk')
  await p.mouse.move(w * 0.25, h * 0.5); await p.mouse.down(); for (let i = 0; i <= 40; i++) { await p.mouse.move(w * (0.25 + 0.5 * i / 40), h * (0.5 + 0.08 * Math.sin(i / 5))); if (i === 25) await snap('01-drawing') } await p.mouse.up(); await p.waitForTimeout(700); await snap('02-tools')
  await p.click('#go'); await p.waitForFunction(() => window.app.state === 'film'); await p.waitForTimeout(2600); await snap('03-journey'); await p.evaluate(() => { const f = window.app.film; f.seek(f.mark.plant + 5.6) }); await p.waitForFunction(() => window.app.state === 'world', null, { timeout: 15000 }); await p.waitForTimeout(2200); await snap('04-world')
  await p.click('#open'); for (const [i, ms] of [900, 450, 450, 400, 450, 1200].entries()) { await p.waitForTimeout(ms); await snap(`05-letter${i}`) }
  await p.click('#close'); await p.waitForTimeout(700); await snap('06-closing'); await p.waitForFunction(() => window.app.state === 'world'); await p.click('#save'); await p.waitForFunction(() => document.querySelector('.shot img')?.naturalWidth > 0, null, { timeout: 15000 }); await p.waitForTimeout(400); await snap('07-save')
  for (const f of ['story', 'square', 'wide']) { await p.click(`.formats [data-f=${f}]`); await p.waitForTimeout(100); await p.waitForFunction(() => !document.querySelector('.shot').classList.contains('wait')); const d = p.waitForEvent('download'); await p.click('#keep .main .tagbtn'); await (await d).saveAs(`${out}/${w}-card-${f}.png`) }
  await p.click('#keep .x'); await p.waitForTimeout(300); await p.click('#share'); await p.waitForTimeout(400); await snap('08-share'); await p.click('#keep .x'); await p.waitForTimeout(300)
  await p.mouse.move(w * (phone ? 0.5 : 0.7), h * 0.4); await p.mouse.down(); await p.mouse.move(w * (phone ? 0.75 : 0.8), h * 0.42, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(500); await snap('09-turned')
  await p.click('#again'); await p.waitForTimeout(1500); await snap('10-again'); log('done, state', await p.evaluate(() => window.app.state)); await ctx.close()
}))
await b.close()
