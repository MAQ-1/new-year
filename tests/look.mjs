// Takes screenshots of any state, several screens at once.
// node tests/look.mjs <out-dir> '<name>:<w>x<h>:<js run in the page>' ...
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [out, ...jobs] = process.argv.slice(2), url = process.env.URL_ ?? 'http://localhost:5230/'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
await Promise.all(jobs.map(async (j) => {
  const [name, size, ...rest] = j.split(':'), [w, h] = size.split('x').map(Number), js = rest.join(':'), phone = w < 700
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone }), page = await ctx.newPage()
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text())) console.log(`[${name}] ${m.type()}: ${m.text().slice(0, 1200)}`) }); page.on('pageerror', (e) => console.log(`[${name}] ${e.stack}`))
  await page.goto(url + (process.env.QUERY ?? '')); await page.waitForFunction(() => window.ready, null, { timeout: 25000 }).catch(() => console.log(`[${name}] never became ready`))
  if (js) { const v = await page.evaluate(async (s) => await (0, eval)(`(async()=>{${s}})()`), js).catch((e) => `ERR ${e.message}`); if (v !== undefined) console.log(`[${name}]`, v) }
  await page.waitForTimeout(+(process.env.WAIT ?? 500)); await page.screenshot({ path: `${out}/${name}.png` }); await ctx.close()
}))
await browser.close()
