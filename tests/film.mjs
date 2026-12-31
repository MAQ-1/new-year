// Renders chosen moments of the film for one drawing on one screen, several jobs at once.
// node tests/film.mjs <out-dir> '<shape>:<w>x<h>:<moment>,<moment>' ...   e.g. wave:390x844:journey+2,fold+1,ball,grow+2,end
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { shapes } from './shapes.ts'
const [out, ...jobs] = process.argv.slice(2), url = process.env.URL_ ?? 'http://localhost:5230/'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
await Promise.all(jobs.map(async (j) => {
  const [name, size, list] = j.split(':'), [w, h] = size.split('x').map(Number), phone = w < 700
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone }), page = await ctx.newPage(), tag = `${name}-${w}`
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text())) console.log(`[${tag}] ${m.type()}: ${m.text().slice(0, 1500)}`) }); page.on('pageerror', (e) => console.log(`[${tag}] ${e.stack}`))
  await page.goto(url + '?dev' + (process.env.QUERY ?? '')); await page.waitForFunction(() => window.ready, null, { timeout: 25000 }).catch(() => console.log(`[${tag}] never became ready`))
  const s = shapes[name].map((p) => (w / h < 0.95 ? p : { x: p.x * 1.33, y: p.y * 0.75 }))
  await page.evaluate((s) => window.app.debug.draw([s]), s)
  for (const [i, m] of list.split(',').entries()) { const e = await page.evaluate((m) => { try { window.app.debug.at(isNaN(+m) ? m : +m) } catch (e) { return e.stack } }, m); if (e) console.log(`[${tag}] ${m}: ${e}`); await page.waitForTimeout(+(process.env.WAIT ?? 450)); await page.screenshot({ path: `${out}/${tag}-${String(i).padStart(2, '0')}-${m}.png` }) }
  await ctx.close()
}))
await browser.close()
